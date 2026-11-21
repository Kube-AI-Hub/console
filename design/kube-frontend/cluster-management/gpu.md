# 集群显卡 · 技术方案（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/gpu.md)

## 概述

设备与统计读取 GPU v1alpha1。列表服务端分页，单卡详情用 UUID 过滤同一个集合取一条；顶部统计只读不带用户条件的 stats。详情新增按需单卡监控、UUID 关联容器组和所属节点事件，不重新判定健康。

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-02
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-03

## 设计目标与非目标

**目标**：让运维一眼看出哪张卡不健康、属于哪台机器；列表与详情对同一张卡给出同一个结论；带单位的量有明确单位。

**非目标**：不做健康重新判定（判定属 HAMi device plugin，汇总属 gpu-agent）；不做写操作（摘卡 / 重置 / 模式切换）；不做跨集群聚合。

## 关键约束

- 设备来自 GPU v1alpha1，监控来自 monitoring v1alpha3；容器组由 resources v1alpha3 按设备分配注解筛选，页面不解析厂商 register 注解。
- HTTP 只在 api-client：`packages/api-client/src/gpu.ts` 的 `gpusApi` 是唯一入口。
- 列表行数等于当前分页接口 items 数，总量取 totalItems；全量统计独立，不从当前页计算。
- 单卡详情用 `$name = uuid`，数据是 `GET /gpus?uuid=<u>` 的 `items[0]`。
- 显存源单位 MiB，展示换算 GiB 并带单位。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-01 — 单卡详情复用列表接口的 UUID 过滤，不新增单卡路由

**为什么**：服务端只注册了 `GET /gpus`（`kube-server/pkg/kapis/gpu/v1alpha1/register.go`），`GET /gpus/<uuid>` 实测 404。旧 console 的单卡详情就是 `GET /gpus?conditions=nodeName=<node>,uuid=<uuid>` 后取 `items[0]`（`console/src/pages/clusters/containers/Nodes/Detail/GpuDetail/store.js`）。实测集群路径 `GET /gpus?uuid=<uuid>` 也返回同一条，并且**带 `nodeName`/`nodeIP`**（列表路径不是单机路径，但仍会附上节点上下文），所以详情页不需要再用第二个请求查节点，URL 也只需要一个参数（UUID）。

**被否方案**：让 BFF 或 kube-server 新增 `/gpus/<uuid>`。那需要改服务端并重新发布；而两个读法读的是同一个 cache，收益只是 URL 形状更「REST」，代价是一条跨仓库的改动链。

**被否方案**：详情页拉全表再在前端 `find(uuid)`。列表今天没有分页，但一旦分页（或集群变大后必须分页），详情就会漏；而且详情页无法在没有列表状态的情况下独立刷新。

**何时重新考虑**：服务端提供真正的单卡资源（CRD 或 `/gpus/<uuid>`）时，只改 `gpusApi.get`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-02 — 健康比例取 `/gpus/stats` 的服务端汇总，不在前端对列表求和

**为什么**：stats 就是为概览设计的接口（`listGPUModelStats`：`{ total, healthy, "<vendor>-<model>": n }`），与列表读同一个 `clusterGPUCache`，两处不会各说各话。前端对列表求和只在「列表恰好是全量」时成立；一旦列表改为分页或加了过滤，求和会安静地只描述当前页——页面看起来仍然正常，数字却错了。这正是要避免的静默错误。

**被否方案**：`rows.filter(r => r.health).length`。少一次请求，但把「概览口径」绑在了「列表口径」上，分页/过滤一上线就错。

**被否方案**：用 `allocatable - capacity` 反推不健康卡数。只能得出「少了几张」，说不出是哪几张。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-03 — 健康是接口的布尔结论，页面只做映射

**为什么**：健康判定链是 device plugin（XID 事件）→ gpu-agent 汇总 → `hami.io/node-gpu-info` → cache → 接口。页面再做一次判定就是第三份实现，且会和调度器的判定打架。页面对 `health` 只做一个映射：`true → 健康（绿）`，`false → 亚健康（黄）`。

**被否方案**：按 `gpuMemoryUsed`/`gpuCoreUsed` 或 Prometheus ECC 指标「推断」健康。那是另一套判定。

## 系统现状

- 服务端：`kube-server/pkg/kapis/gpu/v1alpha1/` —— `handler.go` 的 `listGPUs`（集群列表 / 单机 `conditions=nodeName`）、`listGPUModelStats`（`/gpus/stats`）；`cache.go` 的 `clusterGPUCache`（node informer 去抖 2 秒刷新，5 分钟兜底）；`types.go` 的 `ClusterGPUDevice`。
- 数据链：HAMi device plugin 的 register 注解（逐设备 health）→ gpu-agent 汇总 → `hami.io/node-gpu-info` → `collectDevicesFromAnnotations` → cache。
- 旧 console：列表 `src/pages/clusters/containers/Nodes/Gpus/index.jsx`（概览 + 表格，UUID 链到 `/clusters/<c>/nodes/<node>/gpus/<uuid>/status`）、单卡 `.../Detail/GpuDetail`、store `src/stores/gpu.js`。
- 新控制台的节点详情已经就绪，因此节点列链接到 `/clusters/$cluster/nodes/$name`。

## 仓库落点

| 层 | 路径 |
| --- | --- |
| api-client | `packages/api-client/src/gpu.ts`（`gpusApi.list/get/stats`、`toGpuDevice`、`toGpuStats`） |
| 页面 | `apps/console-next/src/pages/cluster/GpusPage.tsx`、`GpuDetailPage.tsx`、`gpuFormat.ts` |
| 路由 | `apps/console-next/src/routes/kube-frontend.clusters.$cluster/gpus/{route,index,$name}.tsx` |
| 用例 | `tests/ui/{specs,tests}/kube-frontend/cluster-management/TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-01.*` |

## 对外契约

| 用途 | 路径 | 说明 |
| --- | --- | --- |
| 列表 | `/kapis/gpu.kubesphere.io/v1alpha1/gpus?page=1&limit=20&sortBy=nodeName&ascending=true` | `items[]` + `totalItems`；每项含 `nodeName`/`nodeIP` |
| 单卡 | `/kapis/gpu.kubesphere.io/v1alpha1/gpus?uuid=<uuid>` | 没有 `/gpus/<uuid>`；取 `items[0]`，空即不存在 |
| 汇总 | `/kapis/gpu.kubesphere.io/v1alpha1/gpus/stats` | `{ total, healthy, "<vendor>-<model>": n }` |

字段：`index`、`uuid`、`type`（型号）、`health`（bool）、`gpuMemoryTotal`/`gpuMemoryUsed`（MiB）、`gpuCoreTotal`/`gpuCoreUsed`（百分比）、`vgpuTotal`/`vgpuUsed`、`numa`、`deviceVendor`、`mode`、`nodeName`、`nodeIP`。

## 不变量

1. 列表行数等于接口 `items` 数；健康行数等于 `health:true` 条数——页面不对 `health` 做二次判定。
2. 单卡详情展示的 UUID = URL 参数 = 列表中被点行 UUID。
3. UUID 不在接口结果里时显示「这张显卡不存在」，不显示空白页。
4. 概览数字只来自 `/gpus/stats`；列表失败不拿统计兜底，统计失败不拿列表求和兜底。
5. 显存一律带单位展示（GiB）；总量为 0 显示 `-`。

## 已知坑

- **没有 `/gpus/<uuid>`**：`register.go` 只注册 `GET /gpus`，实测 `/gpus/<uuid>` 404。详情用 `uuid=` 过滤，别照抄其他资源的 `/resource/<name>` 形态。
- **`conditions=nodeName=…` 返回的条目没有 `nodeName`**：单机路径是旧 console 的兼容形态（`GPUDevice` 不带节点字段）；集群路径（本页用的 `uuid=`）才带 `nodeName`/`nodeIP`，详情页因此不需要第二个请求。
- **`health` 的来源有 `omitempty` 历史**：register 注解里 `health:false` 会以字段缺失的形式出现，解析时「缺失 = false」。本接口输出的是 bool，但 `toGpuDevice` 仍按 `=== true` 判定，避免同一条语义在两层被写成两种。
- **被摘的卡不会从列表消失**：device plugin 只把 `health` 改成 false，不删条目；所以「少一行」永远不会发生，症状是「行在、状态黄」。
- **`limit=-1` 才是全量**：接口默认分页（10 条），不传 `limit=-1` 时 15 张卡只回 10 张，行数验收会变成「第一页行数」。
- **GPU 接口没有已确认的 member-cluster 路由**：读取只验证 host，api-client 拒绝 member 请求；不能把 host 数据显示在 member 页面。后续确认路由后再开放。
- **MiB vs GiB**：接口 `gpuMemoryTotal=183359` 是 MiB（≈179 GiB），原样打印会被读成 MB/GB。
- **gpu-agent 挂掉时注解冻结**：接口只剩最后一次汇总，页面显示的是「最后一次已知状态」而不是实时状态；这是「单一汇总者」的代价，页面不提供「重新采集」按钮。

## 测试与可观测

- 2026-11-14：GPU-01/02/03 在 localhost:5178 连接 B200 串行通过；MONITOR-01 与 NODES-08/09 回归通过。多页卡和错误恢复使用拦截响应，没有设备写入。
- console-next 163 条、ai-kit 193 条、GPU API 14 条及 config 12 条通过，Storybook、应用构建与本批严格门禁通过；verify.py --no-e2e 通过。API 包全量测试类型检查仍有两处既有测试错误，详情见 [执行记录](../../../docs/plans/gpu-parity-execution-20261114.md)。
- 用例：`tests/ui/specs/kube-frontend/cluster-management/TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-01.yaml`（spec 一文件一测试：`test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_GPU_01.py`）。
- 可观测点：`cluster-gpus:surface`、`cluster-gpus:health`（`data-ai-total` / `data-ai-healthy` 暴露统计口径）、`cluster-gpus:row:<uuid>`（每行一个 `data-ai-row` 与 `data-ai-id`）、`gpu-detail:surface`、`gpu-detail:uuid`、`gpu-detail:health`、`gpu-detail:node`、`gpu-detail:memory`、`gpu-detail:core`、`gpu-detail:back`、`gpu-detail:missing`。
- 接口侧：`GET /gpus?limit=-1` 的 `totalItems` 与 `/gpus/stats` 的 `total` 应一致（同一 cache）。

## 后续改进

- GPU 拓扑仍需独立迁移和硬件信息契约；不以节点事件冒充显卡专属事件。
- 监控高级缩放、多序列与轴交互尚未实现；当前共享 TrendChart 提供按时间绘图、缺样本断线与文本指标。

## 验收用例

- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-01
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-02
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-03

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-04 — 从全量表升级为服务端筛选分页

**为什么**：旧的“先看全量所以不筛选”取舍限制了设备多时的定位能力。过滤与分页由服务端执行，stats 保持全局；UUID 为精确匹配，空字符串不发送。共享 ResourceList.errorContent 保留失败时的条件编辑，同时隐藏陈旧表格与分页。

**被否方案**：在当前页前端过滤，会遗漏其他页设备；把统计随过滤变化会破坏集群总览口径。

**何时重新考虑**：后端明确提供筛选范围统计时新增独立摘要，不改变全局总览。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-05 — 详情按身份延迟加载，共享趋势图

**为什么**：GPU_UUID 必须同时进入查询键与监控筛选，不能拿节点全部指标绘制单卡图。容器组按 gpuUuid/nodeName 过滤；事件沿用旧页的节点范围并明确文案。TrendChart 上收 ai-kit，由 GPU 和既有 ClusterMonitorPage 共用；只负责有限采样、时间坐标与缺样本断线，单位在应用层换算。

**被否方案**：按节点显示全部 Pod 会误认为任务占用此卡；复制第三份 SVG 会让零值、缺失值与可访问语义漂移。

**何时重新考虑**：后端提供显卡专属事件或 requestId，可新增准确范围。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-02 — 筛选契约

列表支持 page/limit/sortBy/ascending，以及 nodeName 包含、uuid 精确、deviceVendor/type 不区分大小写包含、status=healthy|unhealthy 和节点 labelSelector。厂商为单选，不将逗号当作未经支持的 OR。stats 不传用户条件。member 读取在 API 层拒绝，不静默回退 host。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-03 — 详情资源与指标

GET /kapis/resources.kubesphere.io/v1alpha3/pods?gpuUuid=<uuid>&nodeName=<node>&page=<p>&limit=<n>，返回 items/totalItems，name 支持搜索。
GET /kapis/monitoring.kubesphere.io/v1alpha3/nodes/<node>?cluster=<c>&gpu_uuid=<uuid>&start=<seconds>&end=<seconds>&step=<duration>。
指标为 gpu_card_utilisation、gpu_card_memory_usage、gpu_card_allocation_rate、gpu_card_power、gpu_card_temperature。
利用率与分配率为百分数，不再乘100；显存 bytes/1024^3=GiB，GPU 设备列表另为 MiB/1024=GiB；功率 W，温度摄氏度。
rangeMetricsApi.gpuCard 校验返回样本 node/uuid，忽略其他卡和非有限值；零采样仍绘图，不补零。
事件复用 nodeResourcesApi.events 的 involvedObject.kind=Node/name 过滤。关闭页签卸载 observer，消费 AbortSignal 取消未完成读取。

### INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-03 — 无设备写入

本批只读，不调用模式 PUT、摘卡、重置或创建 GPU 任务；真实 B200 读取与模拟分页、失败响应分别报告。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-06 — 指标项可筛选、字段筛选进表头（2026-11-21）

**为什么**：显卡列表与节点列表是同一个平台上的两个同级清单，交互却分叉了。节点页的统计条是可点的筛选入口、字段筛选挂在表头；显卡页的统计条是纯读数、五个筛选挤在工具栏。读者在节点页学会「点统计条筛列表」，到显卡页点同一位置的数字没有反应。

**做法**：
1. **总数可点击**：清空全部筛选（`type`/`vendor`/`status`/`nodeName`/`labelSelector`）。它是总数，它的「筛选」就是没有筛选。
2. **每个厂商-型号一项，带厂商标记，可点击筛 `type=<型号>`**，再点取消。分组（「按型号」）与节点页的厂商分组同款分隔线。
3. **健康比例保持只读**。接口的 `status` 参数确实支持 `healthy`/`unhealthy`，但统计条在全部健康时点它只会筛出全部——一个永远不改变结果的入口。节点页同样只读。
4. **字段筛选移到表头**：`nodeName`→节点列、`type`→型号列、`vendor`→厂商列、`status`→状态列。`ResourceList` 早有这个能力（`filter.column`），节点页在用，显卡页只是没接。工具栏只留 UUID 搜索与节点标签选择器。

**为什么标签选择器留在工具栏**：它定位的是「这张卡属于哪些节点」，不是某个字段的取值。挂到「节点」列会让同一列出现两个筛选入口。

**为什么点击直接写 `applied` 而不走 250ms debounce**：debounce 是为逐字符输入设计的。点击是一个已完成的决定，走 debounce 会让 tile 的按下态比指针慢四分之一秒。工具栏的文本输入仍走 debounce。

**被否方案**：
- 健康比例做成可点（筛健康/亚健康）。见上：全健康时是无变化的入口。
- 型号筛选叠加厂商（`type` + `vendor` 同时设）。列表接口没有复合筛选参数，且型号名已足够定位；重名型号会一起选中，这是取舍。
- 保留工具栏筛选、只美化统计条。两页交互继续分叉，读者学到的规则不通用。

**何时重新考虑**：后端提供 `vendor+model` 复合筛选时，可让型号项同时设两个条件以消除重名歧义。

**验证**：`gpu-parity.test.tsx` 覆盖点型号发出 `type=`、再点取消、点总数清空、健康比例不是按钮（`queryByRole('button', {name:/健康比例/})` 为 null 且 `[data-stat-key="health"]` 不是 BUTTON）、以及统计条不随筛选变化。mlu370 实测 `host` 集群（8 张寒武纪 MLU370-S4）：统计条为「显卡 8 / 健康比例 100%（环内 8/8）/ 按型号 寒武纪 MLU370-S4 8」，点型号后请求带 `type=MLU370-S4`、表头「型号」筛选 chip `data-active="true"`、tile `aria-pressed="true"`；再点后三者全部复位；点总数同样清空。可点 tile 为 `BUTTON` + `cursor: pointer` + `ai-lift`/`ai-pressable`，健康比例为 `DIV` + `cursor: auto` 且无 `ai-lift`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-07 — 筛选器上收为共享模块；健康环按数量级缩写（2026-11-21）

**为什么**：厂商选项每个页面自己拼一遍，已经漂移过：节点页是「内置厂商 ∪ 集群实际上报的厂商」，显卡页只有内置厂商——运维装了一个控制台不认识的新厂商，节点页能筛、显卡页筛不到。节点筛选是自由文本，读者得先知道节点名才能筛，而输入框也不提示有哪些节点存在。

**做法**：
1. **厂商与节点筛选上收到 `components/resource/listFilters.ts`**，返回 `ListFilter` 描述符而不是组件：`ResourceList` 已经知道怎么渲染（表头或工具栏、单选或多选、带不带搜索框），页面拿到的是一份数据，没法把渲染写错，接新页面只要一行。
   - `useVendorFilter({ discovered, multiple, includeCpu, column })`：内置厂商 ∪ 集群上报的厂商，`searchable: true`。`multiple` 是显式参数而不是从调用方的 API 推断——节点接口按逗号拆分、显卡接口只做单一子串匹配，猜 API 会变成隐式耦合。
   - `useNodeFilter({ cluster, column })`：列出该集群全部节点，可搜索。`pageSize: -1` 一次读完；节点多到需要远程搜索时，改动只落在这个 hook 里。
2. **项目筛选也统一到同一形状**：`useProjectFilter` 从五个位置参数改成具名对象，并支持 `column`（挂表头）。五个位置字符串正是「把 emptyText 传到 title 位置」的成因。
3. **健康环按数量级缩写**：`formatCardCount` 在 ≥1000 时用「千」、≥10000 时用「万」，且**取整不能跨越数量级**——`9994` 不能写成 `10.0千`（读起来是一万），要写成 `1.0万`；`100` 不能写成 `0.1千`（单位与首位数字不匹配）。环内因此恒为不超过 9 个字符（`1.0万/1.0万`），一个字号适配任意规模。精确值仍在 tooltip 与 `data-ai-total`/`data-ai-healthy` 上。

**为什么环内不靠缩字号**：`MetricRing` 的中心是 `absolute inset-0` 的 span，**没有宽度约束**，长文本会溢出圆环而不是换行。节点页按字符数降字号在 5 位数下无解（9px 也放不下 `10000/10000`），所以必须先缩写。

**被否方案**：
- 厂商列表留在各页面、只复制一份常量。这正是已经发生的漂移。
- `useVendorFilter` 自动从 API 推断单选/多选。显卡接口传 `nvidia,cambricon` 匹配不到任何卡，而推断会让这个失败变成静默的空列表。
- 环内只显示百分比、把计数完全移出。百分比在值列已经有了，环内再放一次是重复。

**何时重新考虑**：节点数大到一次拉全量不可接受时，`useNodeOptions` 改成远程搜索（保持返回形状不变）；后端给显卡接口加上逗号分隔的 `deviceVendor` 时，显卡页可改 `multiple: true`。

**验证**：`list-filters.test.tsx` 覆盖厂商并集（内置 + 集群上报 + 未内置的 `acme`）、默认单选与 `multiple` 开关、`includeCpu`、节点筛选是可搜索选择器且可挂表头。`gpu-parity.test.tsx` 覆盖万卡缩写（`formatCardCount(9994) === '1.0万'`、`formatCardCount(100) === '100'`、环内 `1.0万/1.0万`）与节点下拉列出真实节点。mlu370 实测 `host`：表头 5 个筛选 chip（节点/显卡 ID/状态/型号/厂商），节点下拉为「全部节点 + njc-0f06-ai02-ds4」且带搜索框，厂商下拉列出 11 个内置厂商且带搜索框，标签选择器与工具栏搜索框均已移除，环内显示 `8/8`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-GPU-08 — 健康指标布局与亚健康计数（2026-11-22）

**为什么**：健康比例原本把 `healthy/total` 放进 40px 环内、百分比放在值列。两个问题：环心是无宽度约束的绝对定位 span，五位数的卡数必须缩写才能塞进去（`1.0万/1.0万`）；而读者看环时想读的是「占了多少」，不是「几个」——百分比才是环的语义。

同时，卡数总量旁边没有亚健康的独立读数。总数 8 与健康 7 之间要读者自己相减，而亚健康正是需要立刻看见的那一项。

**做法**：
1. **环内放百分比、值列放卡数**。`100%` 四个字符适配任意规模，缩写逻辑（`formatCardCount` / `healthRatioLabel`）随之删除——不再有需要缩写的长文本。值列显示 `8 / 8`（不带「张健康」），因为标签已经是「健康比例」，重复量词既啰嗦又占掉四位数需要的宽度。
2. **新增「亚健康显卡」指标**，紧跟显卡总数。取 `total - healthy`：stats 接口只返回 `total` 与 `healthy`，没有 `unhealthy` 键；为一次减法再发一个请求会引入与旁边总数不一致的可能。
3. **可点击筛 `status=unhealthy`**，再点取消。tile 是数字，读者看到 5 会想看是哪 5 张；状态表头在下拉里，一步之遥。选中态与表头 chip 同步。
4. **零值用中性色，不用绿色**。零亚健康是「没有问题」，不是「成绩」；在一排中性/强调色的指标里给一个绿色计数，会被读成对整机的状态判定，而那是健康环的职责。非零用警示色——万卡里有一张被移出可调度池，仍是需要看见的事实，不该被比例平均掉。

**被否方案**：
- 环内保留 `healthy/total`、百分比移出。环的填充比例与环内的数字对不上，读者要自己换算。
- 值列保留「张健康」后缀。四位数时 `9999 / 10000 张健康` 过宽，而标签已说明含义。
- 亚健康做成只读、只靠状态表头筛选。读者看到数字后还要去别处找入口。
- 零值用绿色表示「全部健康」。绿色在此处是误读源，健康环已经用弧长和颜色表达了整体结论。

**何时重新考虑**：后端在 stats 里返回 `unhealthy` 时改为直接读该字段（省一次减法，且能在口径变化时跟随）；若亚健康指标需要按厂商拆分，改为分组指标。

**验证**：`gpu-parity.test.tsx` 覆盖环内百分比（`67%`、`100%`）、值列 `2 / 3` 且不含「张健康」、亚健康计数 `5`、点击发出 `status=unhealthy` 且 chip 同步、再点取消、零值不出现 success 色。mlu370 实测 `host`（8 张全健康）：统计条为「显卡 8 / 亚健康显卡 0 / 健康比例 100%（环内）8 / 8 / 按型号 寒武纪 MLU370-S4 8」，亚健康 tile 为 `BUTTON` 且值为中性色 `rgb(169,209,234)`；点击后请求带 `status=unhealthy`、tile `aria-pressed="true"`、状态表头 chip `data-active="true"`，再点全部复位。
