# 节点列表（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/nodes.md)

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-02

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-03
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-04
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-07
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-08
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-09
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-12
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-13
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28

## 概述

节点列表：名称/内网 IP、状态、角色、CPU、内存。

## 设计目标与非目标

Ready、调度与负载独立展示，提供节点终端、局部元数据写入、已上报硬件拓扑和 vGPU 模式配置。非目标：排空、设备发现及生产模式切换验证。节点添加已由 2026-11-17 产品复核重纳，并在后端探测后改为签发 kubeadm join 命令，见本文末「DEC-…-NODES-12」。

## 关键约束

- 集群级集合；`namespace` 为空串。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01 — 容量与监控用量独立读取

**为什么**：Node 容量用于详情，列表使用监控比率与绝对量；指标不可用不能让节点本身消失。

**被否方案**：把可分配容量当作当前负载，或者缺少监控时显示零，会误导调度判断。

**何时重新考虑**：后端提供统一负载快照时，可减少读取次数。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-02 — 关联资源独立读取，按页签延迟加载

**为什么**：容器组、事件与监控均有独立的数据来源，只有打开页签才请求。原生 Pod 查询使用 spec.nodeName 并跟随 continuation，
避免聚合列表忽略过滤条件或只显示第一页；事件同时过滤 Node 类型与名称。趋势复用 ClusterMonitorPage 的窗口和图表，不创建第二套绘图组件。

**被否方案**：四个页签都放出来，Pods 显示空表。空表会被读成「没有容器组」。

**何时重新考虑**：需要按节点排障容器时（那时应有按节点过滤的 Pod 查询）。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05 — 节点协议独立适配，复用终端视图

**为什么**：nodes/exec 是主机权限入口，后端使用 JSON 消息，与原生容器 exec 的通道字节不兼容。
api-client 新 openNodeTerminalSession，只向共享 ExecConsoleDialog 提供 write/resize/close。
握手完成仍可能在创建节点访问 Pod，首次 stdout 才触发 ready；30 秒无输出会失败并关 socket。

**被否方案**：前端创建特权 Pod 再复用容器 exec，会改变授权语义；或复制旧 UI，会重复终端和会话逻辑。

**何时重新考虑**：后端更换节点访问协议时，仅替换传输适配，不改变视图与键盘行为。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06 — 标签与污点只做局部并发写入

**为什么**：节点大部分字段属于 kubelet。PATCH 仅写 labels 或 taints，并携带 resourceVersion。
删除标签使用 null，删除污点使用空数组；发生冲突保留输入，禁止静默覆盖新对象。

**被否方案**：拿旧节点对象整体 PUT，会触碰无关字段；无版本覆盖整份 taints，会丢失并行修改。

**何时重新考虑**：需要批量编辑节点污点时，设计批量事务和逐节点错误反馈。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-03 — 容量必须换算成可读单位

**为什么**：接口按对象原样返回 `255600m` / `3170330328Ki`，直接打印会得到「3083573052660 / 3170330328Ki」——同一个量两种单位，看起来像 bug。
CPU 换算成核（1 位小数），内存与存储换算成 GiB/TiB，pods 显示整数。

**被否方案**：显示原始字符串并加 tooltip。读者要的不是原值，是能比较的量级。

**何时重新考虑**：需要精确字节数用于容量规划时（那时提供切换）。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-04 — 停止调度是行操作，不弹确认

**为什么**：cordon 可逆、不驱逐任何运行中的容器组，只阻止新调度。加确认框会让一件安全操作变得像危险操作，久而久之读者对确认框麻木。
反馈由状态列的「已停止调度」承担，且列表会 invalidate 重取——不是页面记住一次点击。

**被否方案**：弹窗确认。可逆操作不需要二次确认。

**何时重新考虑**：平台提供「排空」（驱逐容器组）时，那才是危险操作，需要确认。

## 系统现状

老页统计、搜索筛选、GPU/显存、容器组、厂商型号、vGPU 与 NTP 已按接口语义迁移，不复制旧 AGPL 实现。

## 仓库落点

- `pages/cluster/NodesPage.tsx`、`nodeListQueries.ts`、`GpuModeDialog.tsx`、`gpuModeConfig.ts`
- `api-client/src/node-list.ts`、`gpu.ts`
- ai-kit `ResourceList`、`MultiSelect`、`InputSearch`、`StatisticsGroup`、`MetricCell`；共享 Pagination 不另造节点版本。
- `packages/api-client/src/storage.ts` 的 `toNodeSummary` / `nodeStatus` / `nodeRole`
- `NodeDetailPage.tsx`、`NodeMetadataDialog.tsx`、`NodeResourcesPanel.tsx` 与共享 `ClusterMonitorPage.tsx`
- `api-client/src/node-terminal.ts`、`node-resources.ts`、`cluster.ts`
- `server/src/upgrade.ts` 仅额外允许版本化 nodes/exec，不允许任意 kapis 升级。
- 后端参考 `kube-server/pkg/kapis/terminal/v1alpha2` 与 `pkg/models/terminal`；本批不更改后端实现。

## 对外契约

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05 — 节点终端

GET `/kapis/terminal.kubesphere.io/v1alpha2/[clusters/<cluster>/]nodes/<node>/exec`；
子协议 binary.k8s.io，token 经 bearer 子协议由 BFF 转 Authorization，不放进 URL。
stdin 为 `{Op:"stdin",Data}`；resize 为 `{Op:"resize",Cols,Rows}`；
stdout 的 Data 原样交给 xterm，toast 报错并关闭连接。远端 shell 由后端选择。

标签、污点与调度 PATCH `/api/v1/[clusters/<cluster>/]nodes/<node>`。
Pod GET 原生集合，fieldSelector=spec.nodeName；事件 GET /events，fieldSelector=involvedObject.kind=Node,involvedObject.name。
节点趋势 GET monitoring v1alpha3 `/nodes/<node>`，指标 CPU/内存用量与总量按时间戳相除、乘 100；容器组数为整数。

## 不变量

状态等于 Ready 条件；角色缺省 `worker`。

## 已知坑

- 没有 Ready 条件的节点（刚接入）不能当作 Ready。
- 角色标签可能有多个，用逗号连接。
- 节点访问 Pod 未启动前 WebSocket 可以已经打开，不能仅以握手成功判定可输入。
- Ubuntu 的 /bin 为符号链接，readline 的尾斜杠补全可能不同；真实补全验证使用 /usr 目录。

## 测试与可观测

E2E 见 `tests/kube-frontend/cluster-management/`；单测覆盖 `nodeStatus` / `nodeRole`。
2026-11-14 在 localhost:5178 构建产物验证 NODES-07 至 10：真实读取统计和监控，模拟分页与模式写入，三档截图。
前端全量 160 条单测、节点 API 8 条、config 契约 12 条以及 ai-kit/Storybook 构建通过。
既有 NODES-01/02/03/06 通过；NODES-05 因上游节点终端没有输出帧而跳过，不计作通过。
API 包与 config 契约测试的严格空值类型错误已在 2026-11-17 修复（仅测试夹具，未放宽规则）；当前 `pnpm typecheck` 全量 0 error。

## 后续改进

节点添加已改为后端签发 kubeadm join（DEC-…-NODES-12，TC-…-NODES-12）；member 硬件读取及模式写入需后端提供明确集群路由后开放。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06`

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-07 — 总览与过滤列表分别缓存

**为什么**：用户要求总览不随筛选变化。stats 与 control-plane 的 queryKey 只有 cluster，列表 key 包含全部条件和分页；基础范围排除 edge。worker 排除 master/control-plane 标签而不是要求 worker 标签。

**被否方案**：从当前页计算健康率或厂商数量，会把分页结果误作整个集群。

**何时重新考虑**：产品明确新增筛选结果统计时，只新增独立标签，不改总览口径。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-09 — 批量采样与共享展示组件

**为什么**：当前页按 node 合并监控采样，转义并锚定 resources_filter；NTP 单独读取全部基础范围节点，以全局中位数计算偏移。ai-kit 只负责纯展示和可选通用属性，不承担指标换算或 API。

**被否方案**：逐节点请求导致 N+1；当前页中位数会随分页改变偏移；复制独立列表破坏统一分页交互。

**何时重新考虑**：后端提供完整节点指标快照时替换批量请求。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10 — 信号提交不等于模式切换完成

**为什么**：GPU PUT 写入 desired 注解后由 agent 异步执行。保存前记录 baseline 时间戳，回读必须匹配新 desired 的模式、参数和 status 时间，不能把旧 completed 当作本次结果。独立五分钟计时停止等待，人工刷新仍可确认晚到结果。

**被否方案**：HTTP 200 立即展示完成；自动重试模式写入可能重复重启设备插件。

**何时重新考虑**：后端提供 requestId 和事务状态接口后，改按 requestId 追踪。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-08 — 节点列表和统计

GET resources.kubesphere.io/v1alpha3/[clusters/<cluster>/]nodes，基础 labelSelector=!node-role.kubernetes.io/edge。
page/limit/sortBy/ascending 控制分页；name 匹配名称或地址；status 为 running/warning/unschedulable；
role=master 覆盖控制面标签；deviceVendor 逗号分隔 OR；xpuModel 不区分大小写包含。
GET 同路径 /stats 返回 total/healthy/厂商数量；控制面数量取 role=master&limit=1 的 totalItems。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-09 — 指标与单位

GET monitoring.kubesphere.io/v1alpha3/nodes，cluster/last=true/limit=-1，metrics_filter 为白名单。
GPU 使用率、用量、总量、分配量：node_gpu_utilisation/usage/total/allocated；
显存：node_gpu_memory_utilisation/usage/total；CPU：node_cpu_utilisation/usage/total；
内存：node_memory_utilisation/usage_wo_cache/total；容器组：node_pod_running_count/quota；
时间：node_time_seconds/node_timex_sync_status。实际请求使用完整 node_ 指标名。
比率乘100；内存和显存为 bytes 换算 GiB；GPU 卡数允许小数。CPU/内存 requests 来自 node.kubesphere.io/*-requests 注解。
非有限采样忽略，真实零保留；缺失或零分母显示 -；NTP 同步1/0/其他分别为真/假/未知。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10 — host 模式配置

PUT /kapis/gpu.kubesphere.io/v1alpha1/device-plugins/gpu/mode?nodeName=<node>，
body 为 {mode,params:Record<string,string>}。success=false 作为失败，success=true 仅代表信号提交。
hami.io/gpu-mode-desired={mode,params,timestamp}；status 注解或 nodeInfo.gpuModeStatus={status,mode,message,timestamp}。
NVIDIA 的 mig 参数 devicesplitcount；hami-core 加 devicememoryscaling/devicecorescaling；
寒武纪 dynamic-smlu 参数 min-dsmlu-unit，env-share 参数 virtualization-num。
API 层禁止 member 写入，页面同步禁用；不静默写 host。

### INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10 — 生产验证只读

B200 模式测试先拦截全部 GPU endpoint，再打开表单；所有 PUT 仅模拟返回，并在结束后核对 desired/status 注解未变。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11 — 身份侧栏与独立节点洞察

**为什么**：系统信息变化少，负载、分配和健康用于排障。NodeInfoSidebar 保留身份与模式入口，NodeResourceOverview 组合 StatisticsGroup、TrendChart、健康和共享容量 Table；硬件页延迟请求 GPU/RDMA，任一失败不隐藏节点。此前未确认 RDMA 契约而不做硬件，本批实际读取确认后独立实现。

**被否方案**：复制旧 AGPL 组件，或把每种故障合并成整页失败；前者违反迁移边界，后者会丢失仍可用的节点事实。拓扑按数组位置排序会将亲和信息误当设备，故采用唯一 X 识别。

**何时重新考虑**：后端提供带设备 ID 的拓扑模型时替换对角身份识别；未识别行仍保留 row-N。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11 — 节点洞察字段与单位

NodeDetail 增加 allocated、allocatedLimits 字符串 map、gpuTopology 行数组，以及 nodeInfo 的可选 cardCount、gpuMemoryTotalMiB（上游 gpuMemoryTotal 为 MiB）、deviceSplitCount。缺失 map 为 {}，heartbeat 缺失为空串；raw 保持原对象供 YAML。Requests/Limits 优先对应 status map，CPU/内存缺失才回退对应注解，不把 Requests 冒作 Limits。比率分母为 Allocatable，允许超配。

GET monitoring v1alpha3 `/nodes/<node>?cluster=<cluster>&last=true` 批量当前指标，趋势同路径按 start/end/step；节点比率乘100，显存/内存/磁盘 bytes 转 GiB，GPUallocated 为卡数。缺失/非有限样本不补零。

GET gpu v1alpha1 `/gpus?nodeName=<node>&limit=-1` 与 rdma v1alpha1 `/ports?nodeName=<node>&limit=-1` 返回集合后再按节点精确过滤。RDMA linkSpeed 为 bytes/s，展示乘8/1e9 Gb/s；healthy 和 rdmaAllocated 为不同后端结论，logical state 不单独代表健康。member 在 API 层拒绝硬件库存路由，不回退 host。

拓扑 CPU Affinity、NUMA Affinity、GPU NUMA ID 独立列；GPU/NIC/MLU 设备列自然排序，未知连接代码保留。唯一 X 识别设备；无唯一 X 显示 row-N，不按数组位置伪造设备。

### INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11 — 范围与健康

gpu02 的测量和分配不能用于 host 集群汇总。Ready True 正常；MemoryPressure/DiskPressure/PIDPressure/NetworkUnavailable False 正常，未知条件为 neutral。NTP 继续使用全部基础范围节点的时间中位数。

新增自动化：TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11；既有 03/06 随表格和元数据页签调整选择器，保留容量、标签回读、清理与趋势采样断言。单测覆盖反向压力条件、超配、缺值、未知拓扑连接和 RDMA 精确身份。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-12 — 节点添加改为后端签发 kubeadm join（2026-11-17 修正）

**新决定**：节点列表提供「添加节点」弹窗，调用 ks-apiserver 新增的 `POST /kapis/resources.kubesphere.io/v1alpha3/nodes/join-command`，展示一条带到期时间的 `kubeadm join` 命令（含 CA hash），由管理员在目标主机执行。不依赖 KubeKey。

**原判断（保留，不删除）**：节点添加曾是「不做」——依据是「节点纳管属于安装器职责」；2026-11-17 产品复核重纳为 KubeKey 向导，入口按集群 `kkName` 显示。

**为什么再次修正**：实际探测发现当前 ks-apiserver（kube-server）没有 KubeKey 集成：`kubekey.kubesphere.io` 组与 CRD 在 B200、mlu370 均 404，按原方案交付会得到一个永远不显示的入口。Kubernetes 原生 kubeadm 加入只需要 bootstrap token 与 CA hash，ks-apiserver 可以安全签发短时 token；这既保留「不离开控制台」的肌肉记忆，也不要求控制台持有主机清单。

**落地约定**：
1. 后端接口：POST，权限按 `create nodes`（resources.kubesphere.io）授权；ttlHours 1-168，默认 24；返回 command/token/server/caCertHash/expiresAt；token 存 kube-system 的 bootstrap token Secret。
2. 页面：入口先按 create nodes 权限检查（IAM，用户身份；明确 false 隐藏、失败 fail-open）；调用失败按 404/405（后端版本不支持；405 是旧后端的 generic GET /nodes/{name} 对 POST 的响应）/403（无权限）/其他分类显示，不统一显示成"加载失败"；命令仅内存展示，不写 URL/日志，关闭即丢弃。
3. 后端未升级的集群仍显示入口但明确说明需要升级后端——这是可行动的依赖说明，不伪装成"不可用功能"。

**被否方案**：控制台 BFF 自己签发 token。会把集群写权限与 CA 处理放进静态前端服务，职责错位，且无法被其他客户端复用。

**何时重新考虑**：ks-apiserver 提供安装器/节点池的声明式接口时，接该接口并保留本命令作为 fallback。

**证据**：后端实现与单测见 [节点加入后端记录](../../../docs/plans/node-add-backend-20261117.md)。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-13 — 统计块用图形表达异构算力（2026-11-18）

**为什么**：原来的统计块是四五个并排的数字（集群节点、控制面、健康率、各厂商计数）。数字本身没错，但它回答不了这一页真正要回答的问题——**这台平台是不是在同时管理几种不同的加速卡**。四个数字排在一起，读者要先读完标签才知道「寒武纪 1」和「NVIDIA 2」是两类硬件；而老 console 的同一位置有厂商图标，一眼就能看出异构。

**做法**：
1. **每个统计项可带前导视觉**。`StatisticItem` 新增可选的 `icon`，`StatisticsGroup` 在标签左侧 40×40 的槽位渲染它。纯增量：不传 `icon` 的调用点（`GpusPage`、`NodeResourceOverview`）外观完全不变。
2. **图标 40px，与老 console 的 `Text` 组件同尺寸**。这不是装饰：统计条是靠比较图形来读的，20px 的标记挨着 18px 的数值会读成项目符号，而不是这一格的主角。统一槽位高度也让四个格子的基线一致。
3. **健康率用环图占前导槽位**，文字部分仍是「指标名 + 百分比」。老 console 这里放 `SimpleCircle`（健康数/总数的双段环），文字列只放数字；照此形状做，整条统计带的读法是统一的「图形 → 名称 → 数值」，而不是一格是图标、一格是百分比旁边恰好有个圆。
4. **每个厂商一项，各带自己的标记**；厂商多于一种时另起一行 `VendorMix`（加速卡在前、CPU 在后，零计数不占位——零意味着没有那种硬件，灰位等于暗示「本该有」）。

**厂商图标直接从 `console/src/assets/gpu-vendors` 搬运。** 那批文件本身是早期从别处引入老 console 的（NVIDIA/昇腾用 simple-icons 路径、燧原/沐曦取自厂商官网 SVG、其余按官方视觉特征手绘），许可已复核，允许在本仓库复用。搬运方式是**逐元素转写**：`vendorMarks.ts` 保留每个源文件的 `viewBox` 与元素类型（path/circle/rect/polygon）、fill/stroke 属性，因此形状与源文件一致，不是重画。

不引 `.svg` 文件而是内联几何：本应用没有 SVGR 插件，为十二个静态字形加一个构建依赖不值得；转写是机械的，且 `viewBox` 必须逐厂商保留——Enflame 是 27×47、MetaX 是 107×88，统一到 24×24 会把四个厂商的比例压变形。

> 更正：本决策最初写成「重新绘制、不是官方 logo」。经确认源文件许可允许复用，改为直接搬运；旧措辞作废。

**被否方案**：
- 保留手绘中性标记。许可允许复用真实厂商标记时，手绘版没有优势，反而与列表页（老 console）不一致。
- 把厂商标记统一成 24×24。见上：会压变形。
- 给零厂商留灰位。见上：零是「没有这种硬件」，不是「缺了一块」。

**何时重新考虑**：厂商数量增长到一行放不下、需要折叠成「+N」时；或需要彩色官方 logo 时（当前是单色 `currentColor`，跟随主题）。

**验证**：`vendor-marks.test.ts` 断言每个厂商几何互不相同、`viewBox` 与源文件一致（含 Enflame 27×47、MetaX 107×88 两个非标准坐标系）、`huawei`/大小写等写法被折叠、未知厂商落到中性标记；`vendor-mix.test.tsx` 断言加速卡排在 CPU 前、零计数不渲染、空集合不渲染、每个标记都有可访问名称。mlu370 实测：四项同 `y`、图标 40px、标签 12px、数值 18px；健康环绘出绿色弧（164 个绿色像素）；寒武纪标记绘出六边形轮廓（263 个 ink 像素）；页面无横向溢出。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14 — 统计块同时是筛选入口（2026-11-18）

**为什么**：统计块回答了「有多少」，但读者看完「控制平面 1」的下一步往往就是「只想看这一个」。此前唯一的路径是去工具条打开「角色」下拉、再选 `master`——统计块和筛选条件明明指的是同一组节点，却要读者自己把两边对应起来。让统计项直接可点，是把「读数」变成「入口」。

**做法**：
1. **`StatisticItem` 新增可选的 `onSelect` / `selected`**，纯增量：不传 `onSelect` 的项（健康率、以及另外两个调用点 `GpusPage` / `NodeResourceOverview`）输出的仍是原来的 `div` + `dt`/`dd`，无按钮、无动效类。
2. **点击是切换，不是单向开关**。控制面切 `role=master`，再点取消；厂商在 `deviceVendor` 这个多选参数里**追加/移除**自己，不是替换——一次点第二个厂商应当得到两类节点，而不是把第一个丢掉。集群节点清空全部筛选（它是总数，它的「筛选」就是没有筛选），仍然可点，因为按厂商筛完的人需要一个显眼的回全量入口。
3. **健康率保持只读**。这个 API 没有「不健康」这个筛选值，点它只能造一个假入口；一个点了没反应的格子比一个只读格子更糟。
4. **可点的格子必须看起来可点**。复用设计系统已有的三套动作原语，不新造动画：`ai-lift`（抬升 + accent 描边）、`ai-spotlight`（指针跟随高光）、`ai-pressable`（按下 `scale(.98)`），选中态用 `border-ai-accent bg-ai-accent/5`，与资源卡一致。三者都已在 `prefers-reduced-motion` 下各自关闭。
5. **是真 `<button>`，不是 `div onClick`**：`aria-pressed` 携带选中态，Tab 可达，Enter/Space 触发。`<button>` 只能放 phrasing content，所以按钮内把 `dt`/`dd` 换成 `span`，并在按钮上补 `aria-label="{名称}: {数值}"`——读屏听到的仍是「控制平面节点: 1」，而不是一个无名按钮。

**为什么筛选走服务端**：统计块和工具条驱动**同一个**查询参数（`role=master`、`deviceVendor=nvidia,cambricon`）。只过滤当前页的行会在第一页看起来对、翻页就错。mlu370 实测 `deviceVendor=cambricon` 返回 1 个节点，与统计数字一致。

**被否方案**：
- 让健康率也可点、点了筛出异常节点。当前 `status` 筛选没有「异常」这个值，要么新造一个后端参数，要么前端拉全量再过滤——两者都超出「统计块是快捷入口」的范围。
- 点击后不改变工具条。工具条的下拉是筛选状态的唯一真相，统计块只是另一个操作入口；不同步会让两处显示互相矛盾。
- 用 `div` + `role="button"`。原生 `button` 自带键盘激活与 `:active`，不必手写。

**何时重新考虑**：后端提供「不健康」筛选值时，健康率可以变成第三个可点项；或统计块项数增长到需要分组时。

**验证**：`nodes-stats-filter.test.tsx` 断言点击设值、再点取消、厂商多选叠加、点集群节点清空、健康率不是按钮（`queryByRole('button', {name: /节点健康率/})` 为 null 且存在 `progressbar`）。mlu370 实测：点控制面出现「清除角色」chip、再点消失；点寒武纪出现「清除厂商」chip 且「集群节点」的 `aria-pressed` 回落为 false；选中格子 computed style 为 `border-color: rgb(169,129,248)` + 5% accent 背景；健康率为 `div`、`cursor: auto`、无 `ai-lift`；三个可点格子为 `BUTTON`、`cursor: pointer`、`transition: transform`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15 — 控制面与厂商筛选互斥（2026-11-18）

**为什么**：两个统计项原本各改各的筛选，可以同时点亮「控制平面节点」和「英伟达」。控制面节点通常跑在 CPU 机器上，这个组合筛出来的多半是空集——读者看到 0 行，但页面上没有任何东西说明是这两个条件互相矛盾，只会以为列表坏了。

**做法**：
1. **开控制面就清厂商**：点「控制平面节点」把 `vendor` 置空。控制面只有一个维度，不该再按厂商切分。
2. **开厂商就清控制面**：点任一厂商时，若当前 `role=master` 则把它清掉。
3. **关掉某个 tile 只移除它自己的筛选**。把「控制平面节点」关掉时不清 `vendor`——读者可能在工具条里选过厂商，关一个 tile 不该连带撤销别的控件做的选择。
4. **非 master 的 role 不动**。「NVIDIA 工作节点」是个真问题，所以 `role=worker` + 厂商是允许的组合；只有 `master` 与厂商互斥。
5. **工具条下拉走同一套规则**。`role=master` + 厂商同样矛盾，而只在一个入口生效的规则比没有更糟——读者会看到统计块和旁边的 chip 说法不一致。因此 `NodesPage` 里用 `reconcile()` 统一处理工具条与统计块两条路径。

**被否方案**：
- 两个条件都保留、只把列表显示成空。这是原来的行为，问题正是「空得没有解释」。
- 禁用（灰掉）另一个 tile 而不是清掉。禁用态需要解释为什么不能点，而清掉是读者本来就想要的结果：他点了控制面，就是想看控制面。
- 在列表上方加一句「这两个条件互斥」。事后解释不如事前不让它发生。

**何时重新考虑**：若集群里真的出现带 GPU 的控制面节点、且按厂商筛控制面成为常见需求，改成「允许组合，但空结果时提示是哪个条件导致的」。

**验证**：`nodes-stats-filter.test.tsx` 覆盖双向清除、关闭 tile 不清厂商、以及 tile 的 `aria-pressed` 与 chip 同步。mlu370 `agent` 集群实测（3 节点 / 1 控制面 / 3 英伟达）：先点英伟达出现「清除厂商」，再点控制面后「清除厂商」消失、只剩「清除角色」，英伟达 tile 回落为未选中；反方向同样成立；工具条「角色」下拉选控制平面时也会清掉已选的厂商。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16 — 状态列按 kube-server 的三态，污点进 tooltip（2026-11-19）

**为什么**：状态列原本只反映 `Ready` condition（`Ready` / `NotReady` / `Unknown`），而老 console 与 `kube-server` 表达的是另一组更有信息量的三态。两个具体缺口：

1. **「无法调度」没有独立状态**。节点被 cordon（`spec.unschedulable: true`）后仍然健康、仍在运行容器，只是不再接新 Pod。用 `Ready` 表达会把这件事压成「就绪」，读者看不出它不再接活。
2. **压力类 condition 被忽略**。`MemoryPressure` / `DiskPressure` / `PIDPressure` 为 True 时节点其实不健康，但 `Ready` 可能仍是 True。

**做法**：复刻 `kube-server` 的 `getNodeStatus`（`pkg/models/resources/v1alpha3/node/nodes.go`）：

```go
if node.Spec.Unschedulable { return "unschedulable" }
for _, c := range node.Status.Conditions { if isUnhealthyStatus(c) { return "warning" } }
return "running"
```

- `spec.unschedulable` → `unschedulable`（无法调度）
- 任一 `expectedConditions` 不在期望值 → `warning`（告警）
- 否则 → `running`（运行中）

`expectedConditions` 也照搬：`MemoryPressure`/`DiskPressure`/`PIDPressure`/`NetworkUnavailable` 期望 `False`，`ConfigOK`/`KubeletReady`/`Ready` 期望 `True`。不在表里的 condition 没有期望值，不会让节点变告警。

**为什么在 `api-client` 里算而不是取接口字段**：`kube-server` 的 `getNodeStatus` 只用于**服务端筛选**（`query.FieldStatus`），响应里没有这个字段。实测 `GET …/nodes` 的 item 顶层只有 `apiVersion/kind/metadata/spec/status`，`status` 里也没有 `nodeStatus`。所以列表必须自己推导，且必须与筛选口径一致——否则「筛选无法调度」选出来的行和状态列显示会对不上。

**污点 tooltip**：`taints` 从 `NodeDetail` 上移到 `NodeSummary`，因为列表行也需要它。无法调度时徽章外包 `Tooltip`，逐条列出 `key=value:effect`——污点可能不止一条（`node.kubernetes.io/unschedulable` 是 cordon 产生的，用户还可能手动加别的），只说「无法调度」读者仍不知道原因。格式与老 console 的 `renderTaintsTip` 一致。

**被否方案**：
- 继续用 `Ready`/`NotReady` 并另加一个「已停止调度」副标题。两个事实挤在一列里，且压力类 condition 仍然看不见。
- 照抄老 console 的 JS 版 `getNodeStatus`。它有 bug：`conditions.forEach(item => { health = … })` 是**赋值不是合取**，最终只由最后一个 condition 决定——内存压力为 True 但 Ready 在末尾时会被判成健康。Go 版本才是对的。
- 只在详情页展示污点。列表是读者发现「这个节点不接活了」的地方，答案要在那一行。

**何时重新考虑**：若 `kube-server` 把 `nodeStatus` 放进响应（而不是只用于筛选），改为直接读该字段，删掉本地推导。

**验证**：`nodes-stats-filter.test.tsx` 覆盖三态（含「内存压力 True + Ready True → 告警」这个区分新旧实现的用例）与无法调度时的 tooltip 锚点。mlu370 `agent` 实测：三个节点显示「运行中」；注入 cordon + 两条污点后显示「无法调度」，tooltip 内容为「污点 / node.kubernetes.io/unschedulable=:NoSchedule / dedicated=gpu-a100:NoExecute」，徽章为警示色（琥珀 30 像素、绿色 0 像素）；状态筛选下拉为「全部 / 运行中 / 告警 / 无法调度」，与老 console 截图一致。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-51 — 列表固定首末列与列口径提示（2026-11-19）

**为什么**：节点列表有十几列，横向滚动时读者失去参照——滚到右边看 GPU 数字，就不知道这一行是哪台机器了；要操作这一行，还得滚回去。同时，「GPU 用量」这类表头只有两三个字，装不下「实时利用率」与「调度器已分配」的区别，而这个区别正是数字被误读的原因。

**做法**：
1. **`ListColumn` 新增 `pin: 'start' | 'end'`**，只支持首末各一列。`ResourceList` 把选择框列固定到左、`rowActions` 生成的列固定到右——这两个是读者最常回看的锚点，不该要求每页手写。业务列由页面自己声明（节点列表固定 `name`）。
2. **固定列不可隐藏**。它是定位行的锚点，能隐藏就失去意义。在类型、列选择器、渲染过滤三处强制：`pin` 与 `hideable: true` 同时写在类型上编译失败；选择器只列 `hideable` 列（`ResourceList.tsx:619` 原有逻辑）；`visibleColumnKeys` 过滤显式放行 `pin` 列，挡住列选择器引入前存下的旧 key 列表。
3. **不做多列累加**。多列需要按可见列顺序累加 `left` 偏移，而列会被隐藏、被过滤，且 `<th>` 实际宽度未必等于声明宽度，累加会漂移。首末各一列不需要偏移计算。唯一的偏移来自两个内置前置列（`w-8` / `w-10`），宽度是文件内的字面量，所以用常量表 `PIN_LEFT` 而不是测量值。
4. **保持 `border-collapse`**。sticky 单元格在 collapse 模式下边框会随单元格滚走，所以固定列不画分隔线，改用不透明背景（挡住下层内容）+ 右侧固定列的 inset 阴影（`rgb(var(--ai-line))`，不是写死的黑色，浅色主题下也看得见）。改 `border-separate` 要重做全表现有边框，73 个调用点都受影响，收益只有一条线。
5. **固定列必须有 `width`**，否则内容变化时列宽跳动，固定反而更干扰。缺失时 `ResourceList` 放弃固定并 `console.warn`（按列 key 去重，避免每次渲染刷屏）。
6. **`hint` 渲染为表头旁的信息按钮**，用 `Tooltip`（键盘可达），不是 `title` 属性（只在悬停时出现、键盘不可达）。排序按钮与提示按钮是**兄弟节点**，不是嵌套——`<button>` 套 `<button>` 是非法 HTML，且点击目标会变歧义。提示按钮 `stopPropagation`，点它不会触发排序。

**被否方案**：
- 给所有列表一次性开 `pin`。固定列会吃掉窄屏表格的可视宽度，只有列多到需要横向滚动的页面才该开。
- 用 `title` 属性做提示。移动端没有 hover，键盘用户也拿不到。
- 多列固定。见第 3 点，偏移无法可靠计算。

**何时重新考虑**：当某页确实需要固定三列以上时，改为测量真实列宽（`ResizeObserver`）并累加偏移，而不是继续用常量。

**验证**：`packages/ai-kit/test/list-pinning.test.tsx` 10 条覆盖：start 列的 th/td 都带 `sticky left-0` 与不透明背景、`rowActions` 末列自动 `sticky right-0`、无 pin 的表格 DOM 不变、第二个同侧 pin 被忽略并告警、无 width 的 pin 被放弃并告警、固定列不被 `visibleColumnKeys` 滤掉、选择器不提供固定列、hint 渲染信息按钮、点 hint 不触发排序、无 hint 不渲染按钮。ai-kit 全量 253 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17 — 厂商统计项分组显示（2026-11-19）

**为什么**：统计条是「总数 / 控制面 / 健康率 / 昇腾 / 昆仑芯 / 英伟达」七项平铺。前三项回答「有多少节点、健不健康」，后几项回答「分别是什么硬件」——两组是不同的问题，平铺时厂商计数读起来像前三个数字的续篇，异构这件事反而被稀释。

**做法**：
1. `StatisticItem` 新增可选的 `group` / `groupLabel`，纯增量：不传就是原来的平铺行，另两个调用点（`GpusPage`、`NodeResourceOverview`）零改动。
2. **相邻同类项**包进一个 wrapper，wrapper 之间画一条竖线（`border-l`）。分组是**结构 + 分隔线**，不是标题。
3. 组标签只作 `aria-label`，不做可见文字。

**为什么标题不做成可见文字**：先做成可见标题试了一版——它在 946px 宽的统计条里占掉约 100px，直接把厂商组挤到第二行，而第二行只有 3 个小格子，左侧空出大片留白，比平铺更难看。视觉上的分隔由竖线和「图形形状不同」已经足够表达；需要文字说明的读者由 `aria-label` 拿到。

**为什么按相邻而不是按 group 聚合**：`groupRuns()` 只合并**连续**的同类项。跨过一个未分组项去合并会把那个项挪走，等于调用方排好的顺序被组件改写。

**为什么竖线画在 wrapper 上而不是第一个子元素上**：wrapper 是 flex item，可能整体换行。若把线挂在组内第一个格子，组换行时线会跟着跑到新行中间；挂在 wrapper 的 `border-l` 上，线始终在组的左边界。另外第一组不画线——它左边没有东西，一条孤立的竖线读起来像渲染错误。

**被否方案**：
- 可见组标题。见上：挤掉一行。
- 把厂商项塞进第二个 `StatisticsGroup`。两个 `<dl>` 会得到两张独立卡片边框，而不是一条统计带。
- 用 `gap` 加大间距代替分隔线。纯间距在七项里读不出「这里换了问题」，分隔线是明确的边界。

**何时重新考虑**：若统计条宽度稳定大于 1200px、放得下标题而不换行，可以把 `groupLabel` 提升为可见文字，与竖线并用。

**验证**：`statistics-grouping.test.tsx` 覆盖平铺（不传 group 时 DOM 与原先一致、无 wrapper）、相邻合并与顺序、非相邻拆成两段、第一组不画线。mlu370 `agent` 实测（3 节点 / 3 种加速卡）：七项在同一行（`y=165`），竖线位于健康率与第一个厂商格之间（CSS `x=702`，1.25px `rgb(62,76,146)`），组 `aria-label` 为「按算力卡类型」，可见文字中没有该标题。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18 — 批量污点用「公共 + 各节点独有」两级模型（2026-11-19）

**为什么**：老 console 的批量污点弹窗是这个模型，而它不是随便选的。批量加污点的真实场景是「给这五台机器加同一条 `dedicated=gpu:NoSchedule`」——一次操作。但节点各自的污点必须保住：只提供一个公共块，保存时把公共块写进每个节点，等于**删掉所有不属于公共块的污点**，这是静默的数据丢失。

**做法**：
1. **两层**：`commonTaints(nodes)` 取交集作为公共块；`distinctTaints(node, common)` 取每个节点剩下的部分。单选时交集就是它自己的全部污点，两层退化成一层，不需要分支。
2. **合并语义**：`mergeTaints(node, oldCommon, draft)` = `(节点自己的污点 − 旧公共集) + 新公共集`，`perNode` 优先。旧公共集必须在**首次加载时冻结**（`baseline`），不能每次渲染重算——否则读者删掉一条公共污点，重算出的基线又把它算作「本来就有」，删除不生效。
3. **按行编辑，不按 YAML**：详情页的 `NodeMetadataDialog` 用 YAML 编辑整份数组（它在替换一个对象、读者可能想粘贴）。批量是同一个操作重复 N 次，YAML 会让读者手写 N 遍，且看不出「哪一行属于哪个节点」。`TaintEditor` 是「键 / 值 / 效果」行编辑器，效果是下拉而非自由文本——三个合法值不该靠记忆。
4. **未变化不写入**：`taintsUnchanged` 先比对，相同就跳过。每次 PATCH 都会 bump `resourceVersion`，为没变的东西写一次会让其他管理员的乐观锁失败。
5. **逐节点独立写入，带各自 `resourceVersion`**：节点对象归 kubelet 和其他管理员所有。一个 409 不能回滚已经成功的节点——那会把部分成功变成全量失败，而读者无法从错误里知道哪台还需要重试。结果按节点名列出。
6. **提交前整体校验**：键为空或 `key`+`effect` 重复在本地拦下。API 会逐节点拒绝，一个笔误就变成 N 条部分失败；先校验能让「什么都没写」成为一个可推理的状态。
7. **行按 index 做 key，不按 `key`+`effect`**：读者正在编辑的那一行，其身份在打字过程中不断变化，按内容 key 会重挂输入框并丢失焦点。

**为什么列表需要复选框列**：`ResourceList` 的 `selection: 'multiple'` 只在真的存在批量操作时才该开。没有批量动作的复选框列是噪音，还让每行窄 40px。节点列表此前没有批量操作，所以没有选择列；这次加了「编辑污点」才开。

**被否方案**：
- 只做公共块。见上：会删掉节点各自的污点。
- 每个节点一个独立表单、不做公共块。加同一条污点要重复五次，而这正是批量编辑要消除的事。
- 用 YAML 文本域批量编辑。见第 3 点。
- 一条请求写多个节点（服务端批量接口）。ks-apiserver 没有这个接口，且它必须有事务语义才能用；逐节点写入配合逐节点结果已经是可用的部分成功模型。

**成员集群的写入边界**：`nodesWriteApi` 原先手写 `/api/v1/clusters/<cluster>/nodes/<name>`，但 **core 组没有成员集群形态**——实测 `agent` 上该 URL 返回 404，而带集群段的 kapis 代理对 PATCH 返回 405。所以成员集群的节点写入在后端没有可用路径。改为复用 `coreWritePath`，它在请求发出前拒绝成员集群并说明原因，而不是静默写到主集群同名节点上（`paths.ts` 记录的既有事故）。弹窗把这条拒绝翻译成「成员集群的节点无法从控制台写入」，与 409/403 分开显示。

**何时重新考虑**：ks-apiserver 提供成员集群的 core 组写入形态，或提供带事务的批量节点接口。

**验证**：`node-taints.test.ts` 10 条覆盖交集/差集、按 effect 区分、公共块替换且保留独有、按节点删除、无变化判定；`node-taints-bulk.test.tsx` 覆盖勾选两行 → 打开弹窗 → 加公共污点 → 提交，断言两次 PATCH 且 `resourceVersion` 来自详情读取（`rv-a`/`rv-b`）而非列表行。host 集群实测：`njc-0f06-ai02-ds4` 加 `ui-verify=tmp:NoSchedule` 后提示「已更新 1 个节点。」，API 回读一致，清理后 `spec.taints` 为空。`agent` 实测两个节点返回 404 后改为明确的成员集群提示。弹窗实测：标题 14px/600、描述 12px、警告条 40px、公共块 x=180 宽 827、节点块 x=166 宽 853、按钮 36px 高、页面无横向溢出；污点行两个输入框各 296px、效果下拉 176px、删除按钮 36px，同一基线。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-52 — 名称列默认升序，表头循环不得空转（2026-11-19）

**为什么**：节点列表点「名称」表头没有任何反应——`aria-sort` 一直是 `descending`，行顺序不动，也不发请求。后端排序本身是好的（实测 `?sortBy=name&ascending=true/false` 分别返回升序与降序），问题在表头的状态机。

根因是两件事叠加：

1. `NodesPage` 只传了 `defaultSortBy: 'name'`，没传 `defaultOrder`，而 `useResourceListState` 的默认值是 **`desc`**。所以页面初始就是「名称降序」。
2. `Table.cycleSort` 的第三步返回 `sortFallback`，而 `sortFallback` 就是页面默认值 `{name, desc}`。于是第一次点击要求 `{name, desc}`——**和当前状态一模一样**。React 看到 state 没变就不重渲染，查询不重发，表头读起来就是死的。

**做法**：
1. `NodesPage` 显式 `defaultOrder: 'asc'`。名称列的默认是升序，这与 `PersistentVolumesPage` 等页面一致，也符合读者对「按名称」的预期。
2. `Table.cycleSort` 增加守卫：当 `sortFallback` 与当前 `sorter` 相同时，返回 `{key, order: 'asc'}` 而不是原样返回。这样即使某个宿主选了不寻常的默认值，每一次点击都会产生一个**不同的**状态，控件不会静默失效。

**为什么两处都改**：只改 `NodesPage` 能修好这一页，但把「默认值恰好等于循环终点」这个陷阱留给了下一个宿主——它的症状（点击无反应、无报错、无请求）极难从界面推断。循环本身不该产生空操作，这是 `Table` 的职责。

**被否方案**：
- 把 `useResourceListState` 的 `defaultOrder` 全局改成 `asc`。`createTime` 列的默认必须是 `desc`（最新在前），改全局会把那些列表翻过来。
- 让 `sortFallback` 永远取「默认值的反向」。`sortFallback` 的语义是「回到页面初始顺序」，改成反向会让第三次点击回到一个读者从没见过的状态。
- 在 `cycleSort` 里检测「值没变就不调用」。这会让循环在某些默认值下少一个状态，且把判断推给调用方。返回一个不同的值更直接。

**何时重新考虑**：若将来需要「四态」（升 → 降 → 默认 → 无排序），把循环改成显式状态表而不是当前的三分支。

**验证**：`table-sort-cycle.test.tsx` 覆盖升→降→fallback 的正常推进、「fallback 与当前相同则不空转」、以及「fallback 不同时仍返回 fallback」（确保守卫没有吞掉正常路径）。mlu370 `agent` 实测四步：初始 `ascending`（a100-04 / a100-64 / sagesuite-demo）→ 点击 `descending`（sagesuite-demo / a100-64 / a100-04）→ 再点 `ascending` → 再点 `descending`，每次行顺序都真实改变。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19 — 名称/分类列的默认顺序统一为升序（2026-11-19）

**为什么**：NODES-18 修好 `Table.cycleSort` 的空转后，我按「默认列可排序 + 默认 desc」这个条件把全仓列表扫了一遍，另有 8 个页面落在同一个陷阱里：`ClusterListPage`、`CustomResourceDetailPage`、`EdgeNodesPage`、`MultiClusterListPage`、`StorageClassesPage`、`RuleGroupsPage`、`NetworkIsolationPage`（均为 `name`）、`CustomResourcesPage`（`kind`）。

它们在 NODES-18 之后**不再卡死**（守卫已生效，实测存储类页面升→降正常），但初始仍是「名称降序」：第一次点击只是把列表倒过来，读者得点两次才看到自己期望的 A→Z。名称与分类这类列的自然顺序是升序，降序属于「我明确想看倒序」的动作。

**做法**：这 8 个页面显式 `defaultOrder: 'asc'`。`defaultOrder` 的缺省值 `desc` 保持不动——它服务于 `createTime` / `createdAt` 那批（最新在前），那才是多数列表想要的。

**不改的**：
- `ResourceMonitorPage`（`cpu` 降序）：这是「最繁忙的排最前」，降序是语义本身，不是习惯问题。
- `GpuPodsPanel`、`NodeResourcesPanel`（`name` 降序但 `sortableKeys` 为空）：表头不可点，不存在空转，也就没有「点两次才升序」的问题。

**为什么不一刀切改 hook 的默认值**：把 `defaultOrder` 全局改成 `asc` 会把所有按时间排序的列表翻成「最旧在前」，那是更大的错误。默认值该由每个页面的语义决定，而不是由一个全局常量决定。

**何时重新考虑**：若出现按数值降序更自然的新列（用量、副本数），照 `ResourceMonitorPage` 的做法显式写 `desc`，不要依赖缺省值——缺省值只对时间列成立。

**验证**：脚本按「默认列 ∈ sortableKeys 且 order=desc」扫描全部 40 个 `useResourceListState` 调用点，改动后只剩 `ResourceMonitorPage`（有意保留）与两个不可排序列。mlu370 实测：存储类页面初始 `ascending`（juicefs-shared / local-static / openebs-hostpath）点击转 `descending`；集群列表初始 `ascending` 点击转 `descending`，行顺序均真实改变。console-next 320 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20 — 角色是多值的，按角色标签逐条展示（2026-11-20）

**为什么**：老 console 的「角色」是二选一——`isControlPlaneNode(labels)` 为真显示「控制平面节点」，否则「工作节点」。但一个节点可以同时带多个角色标签，本环境实际就是这样：

```
a100-04        -> storage, worker
a100-64        -> storage, worker
sagesuite-demo -> control-plane, storage, worker
```

二选一把 `storage` 藏了：`a100-04` 在界面上只是「工作节点」，读者无从知道它还承担存储角色。新 console 原本直接打印 `node.role`（`control-plane, storage`），信息保住了，但**是英文标签原文**，且与列表页的「控制平面节点 / 工作节点」说法不一致——同一个节点在两个页面有两个身份。

**做法**：
1. 新增 `nodeRoles.ts`，提供 `roleLabel` / `roleLabels` / `isControlPlane`。角色名走文案表：`control-plane` 与 `master` → 控制平面，`storage` → 存储，`edge` → 边缘，`infra` → 基础设施；**表里没有的角色原样显示**，因为集群管理员可以自定义角色，隐藏它比显示原文更糟。
2. 详情页与列表页都用徽章**逐个**展示，不再拼接成逗号串。列表页的列是 `flex flex-col`，多角色竖排——逗号串在窄列里换行位置不可控，竖排让每个角色都读得清、列宽也稳定（实测 84px）。
3. 角色筛选增加「存储」。后端本就支持任意角色：`role=<value>` 匹配 `node-role.kubernetes.io/<value>` 标签（`nodes.go` 的 `query.Field("role")` 分支），所以这是把已有能力暴露出来，不是新增服务端功能。实测 `role=storage` 返回 3 个节点，与标签一致。

**为什么列表页不再显示「工作节点」**:`toNodeSummary` 的 `nodeRole` 已经排除了 `worker`——它是缺省角色，和 `control-plane` 并列时说的是「也是工作节点」，没有增量。列表现在展示的就是这个值，所以 `a100-04` 只显示「存储」。筛选器里保留「工作节点」选项，因为它对应服务端的 `role=worker`（排除控制面），语义不同。

**被否方案**：
- 保持二选一、把 `storage` 放进 tooltip。列表的核心用途就是扫一眼看出谁承担什么，藏进 tooltip 等于没有。
- 用逗号串 + `whitespace-nowrap`。窄列下要么撑宽表格，要么被截断。
- 把 `worker` 也显示出来。三个徽章里有一个是「其他所有节点的默认值」，反而稀释了真正的差异。

**何时重新考虑**：若角色种类增长到一行放不下（例如超过 4 个），列表页改为「首个角色 + `+N`」并在 tooltip 里列全。

**验证**：`node-roles.test.ts` 覆盖已知角色翻译、未知角色保留原文、多角色拆分、空条目丢弃、`master`/`control-plane` 都识别为控制面。mlu370 实测：列表页 `a100-04`/`a100-64` 显示「存储」，`sagesuite-demo` 显示「控制平面」+「存储」两行（y 相差 24px，列宽 84px）；详情页显示同样两个徽章；角色筛选为「全部 / 控制平面节点 / 存储 / 工作节点」，选「存储」返回全部 3 个节点。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-53 — 恢复「资源总量」区块，资源名按读者词汇（2026-11-20）

**为什么**：重建的节点详情页从百分比开始——「CPU 6%」——没有先回答「这台机器多大」。老 console 的阅读顺序是「资源总量 → 资源用量 → 已分配资源」：先看规模，再看占用。异构节点上这个顺序尤其重要：128 核 / 2 TiB / 7 张卡比「CPU 6%」更能说明这是台什么机器。

第二处：分配表的资源列直接打印 API 键（`ephemeral-storage`、`nvidia.com/gpu`），还是等宽字体。那是接口的词汇，不是运维的词汇；老 console 同一批行叫「临时存储」「GPU 总量」。

**做法**：
1. 新增 `NodeTotalsPanel`，放在 `NodeResourceOverview` 的最前面，`data-ai-id="node-detail:totals"`。
2. 只列 `NODE_TOTAL_RESOURCES = ['cpu','memory','pods','ephemeral-storage']`，再加 `nvidia.com/gpu`（有则显示）。**不用 `Object.keys(capacity)`**——那会把 `hugepages-1Gi`/`hugepages-2Mi` 带进来，它们几乎恒为 0，是调优旋钮而非可规划容量，放在「总量」标题下等于暗示它值得关注。
3. `resourceLabelKey()` 是唯一的名称映射，两个区块共用：`ephemeral-storage` → 临时存储、`nvidia.com/gpu` → GPU 总量、`nvidia.com/vgpu` → vGPU。**没有目录项的扩展资源保留原名**（`example.com/foo` 原样显示）——猜一个名字比显示接口标识更糟。
4. 分配表**不过滤**任何资源：它是完整账目，读者要找的资源必须在表里，即使值是 `0`。
   「没列出」和「列出为 0」是两个不同的答案。

**为什么把名称映射放在 `nodeDetailModel` 而不是各自写**：两个区块描述同一批资源，名字不一致会让读者以为是两种东西。一个函数返回 `LocaleKey | undefined`，`undefined` 明确表示「无目录项，用原名」。

**被否方案**：
- 总量区块用 `capacity` 全量键。见上：hugepages 会污染标题的含义。
- 资源名直接用 `t('node.resource.' + key)`。键名跟着 API 取值走，`nvidia.com/gpu` 带点和斜杠，做不成合法键名；且未知扩展资源会缺键报错。
- 把总量做成一行纯文本（老 console 的 `128 Core`）。网格更易扫读，也让五个数字在各断点下保持等宽对齐。

**何时重新考虑**：若出现第二种加速卡资源（如 `amd.com/gpu`），把 GPU 行的筛选从硬编码 `nvidia.com/gpu` 改为「非核心组的计数型资源」。

**验证**：`node-totals-panel.test.tsx` 覆盖总量区块在用量之前、五个名称本地化、hugepages 不出现在总量区块但出现在分配表、未知扩展资源保留原名。mlu370 `agent` 实测：总量区块显示「CPU 总量 128 / 内存总量 2.0 TiB / 容器组总量 300 / 临时存储 1.7 TiB / GPU 总量 7」，五个格在 840px 面板内等宽一行（y 全为 246）；分配表行序为 cpu / memory / pods / ephemeral-storage / nvidia.com/gpu / nvidia.com/vgpu，无 hugepages。console-next 330 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21 — 条件卡片字段数一致，去掉 NTP 的参考说明（2026-11-20）

**为什么**：「节点状态条件」是一个网格，每张卡片三行——名称+徽章、细节、时间。NTP 卡片多了一行「偏移相对集群节点时间中位数」，于是它比邻居高出一行，网格的行高被撑开，六张卡看起来是两套设计。

那句话本身也没有信息量：卡片标题已经是「时间同步/NTP」，数值已经是 `-12s`，读者不需要再被告知这个数字相对什么算——偏移量的定义在这张卡片里是常识，真正的判据是颜色（30s 转黄、120s 转红）和右侧徽章。

**做法**：
1. 删掉 `NodeHealthPanel` 里 NTP 卡片的第四个 `<p>`。
2. 同步删除 `node.health.timeReference` 文案键——只有这一处使用，留着会让下次有人以为它还有用。

**不删的**：偏移数值、时间戳、颜色阈值、`node.list.timeWarning` 的整段告警。偏移仍是这张卡片的核心事实，只是不再用一句话解释它。

**被否方案**：
- 给普通条件卡片也加一行说明凑齐四行。那四行里三行是重复（名称、状态、时间都已显示），为了对齐而增加噪音。
- 用 `min-h` 把 NTP 卡片压到与邻居等高。那只掩盖高度差，内部仍是四行，窄屏换行时又会不一致。
- 把说明做成 tooltip。读者不会 hover 一个没有下划线、没有图标的文本；且那句话的作用是解释数字，不是补充细节。

**何时重新考虑**：若 NTP 卡片将来需要展示多个时钟源或每次同步的历史，卡片本身会变高，那时应改成独立区块，而不是继续挤在条件网格里。

**验证**：mlu370 `agent` 实测六张卡片 `getBoundingClientRect().height` 全为 **90px**，每张都是「标题行 + 2 个 `<p>`」；页面上不再出现「偏移相对集群节点时间中位数」。console-next 330 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-54 — 标签面板与标签栏之间留出间距（2026-11-20）

**为什么**：`TabsContent` 之前是 `TabsPrimitive.Content` 的直接导出，没有任何外边距。标签栏底部是一条 1px 下划线，面板紧贴着它开始——「我在哪个标签」和「里面是什么」之间没有边界，内容看起来像标签的一部分。节点详情页实测：`tablist.bottom = 197`、`totals.y = 197`，间距 **0**。

**做法**：`TabsContent` 改为带 `mt-4` 的包装组件（`React.forwardRef` 透传 ref 与 props），间距落在原语里而不是每个调用点。

**为什么放在原语里**：全应用有 65 个 `TabsContent`，调用点各写一次必然漂移——事实上之前已经有 26 处自己加了 `pt-4` 来补偿，而另外 39 处没有，于是有的页面有间距、有的没有。一个默认值让它们一致。

**为什么是 `mt-4` 而不是 `pt-4`**：`pt-4` 在面板内部，会让面板的背景/边框从下划线处开始，看起来仍然相连；`mt-4` 推开的是面板本身，间隙是页面的背景色，边界清晰。之前那 26 处用 `pt-4` 只是「凑出一点空隙」，没有真正分开。

**为什么同时删掉调用点的 `pt-4`**：`cn` 走 `tailwind-merge`，它只合并同类属性（`mt-*` 与 `mt-*`），`mt-4` 和 `pt-4` 会同时生效——26 处会变成 32px 间距，比其余页面高一倍。已用脚本统一移除这 26 处，只保留非间距类（如 `flex flex-col gap-4`）。

**被否方案**：
- 在 `Tabs` 的 `List` 上加 `mb-4`。列表自带下划线，`mb` 会把下划线与标签文字分开，破坏标签栏本身。
- 只改节点详情页。65 个面板里 39 个仍然贴着，下次有人照着节点页写又会分叉。
- 给 `TabsContent` 加 `space-y`。它作用于子元素之间，不是面板与标签栏之间。

**何时重新考虑**：若某个页面需要「面板与标签栏无缝」的形态（例如面板自带顶部分隔线），该调用点用 `mt-0` 覆盖即可，`tailwind-merge` 会让它生效。

**验证**：`tabs-panel-spacing.test.tsx` 覆盖默认 `mt-4`（含 Radix 保留的非活动面板）、调用点 `mt-8` 覆盖默认而不叠加、非间距类保留、`role="tabpanel"` 仍可访问。mlu370 `agent` 实测节点详情页：标签栏底部 197、面板顶部 213，间距 **16px**（此前 0），「资源总量」区块与下划线之间留白清晰。ai-kit 322 passed、console-next 330 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-55 — 加速卡名称与单位来自后端配置，不内置副本（2026-11-20）

**为什么**：异构节点上「卡数」不是一个资源键就能表达的。NVIDIA 只发布 `nvidia.com/gpu`（卡数），寒武纪把一张卡拆成多个键——`cambricon.com/mlu.smlu.vmemory` 是显存、`.smlu.vcore` 是核心。原样打印时，一行四个形似的标识符，读者分不出哪个是卡数、哪个是显存。

老 console 靠 `globals.config.supportGpuTypeMetadata` 解决：一张 `resourceName → {displayName, memoryName, memoryUnit, vcoresName}` 的表。那份数据不是前端写死的，来自后端接口 `GET /kapis/config.kubesphere.io/v1alpha2/configs/gpu/kinds`（其内容是 `ClusterConfiguration` 的 `gpu.kinds`）。

**做法**：
1. 新增 `platformConfigApi.gpuKinds()`，读那个接口；`useAcceleratorKinds()` 用 TanStack Query 缓存 30 分钟——「这个安装有哪些加速卡」是安装决策，不是分钟级事实。
2. **不内置副本**。先写过一份 28 项的静态表做兜底，随后删除：手工维护的第二份副本一定会和安装器脱节，而脱节的副本比没有更糟——它会用一个集群已经没有的型号去命名资源。读取失败时回退为显示资源键本身，这是诚实的答案。
3. 名称映射（`capacityLabel`）与单位映射（`formatCapacityValue`）都接受 kinds 列表：
   - 键本身是某个 kind → 用它的 `displayName`（`GPU - Nvidia/英伟达`），与老 console 一致；
   - 键是某个 kind 的 `memoryName`/`vcoresName` → kind 名 + 显存/核心总量；
   - 其余保留原键。
4. `memoryUnit` 不总是尺寸：`Mi`/`Gi` 是大小（转 GiB 显示）、`%` 是百分比（寒武纪 smlu 显存）、`*256Mi` 是**256Mi 的块数**（天数、摩尔线程）——把 `*256Mi` 解析成字节会是一次静默的单位改变，所以原样显示为 `40 * 256Mi`。

**总量区块补齐**：老 console 的「GPU 总量 8 卡」「显存总量 192 Gi」来自 `nodeInfo.cardCount` / `nodeInfo.gpuMemoryTotal`（设备插件自己的汇总），不是 capacity 里的资源键；「磁盘总量」来自监控指标 `node_disk_size_capacity`（文件系统大小是测量值，不是可调度资源）。三者都补进区块。

**被否方案**：
- 内置静态表兜底。见上。
- 只按 `resourceName` 前缀判断是否加速卡。`cambricon.com/mlu` 和 `cambricon.com/real-mlu-counts` 在节点上存在但不在 `gpu.kinds` 里，前缀匹配会把它们当成已知型号并给出错误的单位；老 console 只映射表里有的键，保留其余原样。
- 把 `memoryUnit` 统一解析成字节。见上。

**何时重新考虑**：若后端把 `nodeInfo.cardCount` 也并入 `gpu.kinds`（当前是两套数据），总量区块可以只读一处。

**验证**：`node-totals-panel.test.tsx` 覆盖加速卡行用 `displayName` 而非通用「GPU 总量」、总量区块含 `cardCount`/`gpuMemoryTotal`、hugepages 不出现在两处、未知扩展资源保留原名。mlu370 `host` 集群 `njc-0f06-ai02-ds4`（寒武纪 MLU370-S4）实测总量区块：`CPU 总量 128 Core / 内存总量 503.8 GiB / 容器组总量 300 / 临时存储 2.6 TiB / GPU 总量 8 卡 / 显存总量 192.0 GiB / 磁盘总量 3.1 TiB / MLU370 - Cambricon/寒武纪 8`，与老 console 同一节点的八项逐一对应。分配表里 `cambricon.com/mlu.smlu.vmemory` 显示为「vMLU - Cambricon/寒武纪 显存总量」，不在配置表里的 `cambricon.com/real-mlu-counts` 保留原键。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22 — 分配表列出全部资源，含 hugepages（2026-11-20）

**为什么**：NODES-20 把 `hugepages-1Gi` / `hugepages-2Mi` 从分配表里一并去掉了，理由和总量区块相同（恒为 0、是调优旋钮）。这个理由对总量区块成立，对分配表不成立：总量区块是「这台机器多大」的摘要，列一个恒为 0 的旋钮等于暗示它值得规划；而分配表是**完整账目**，读者带着「这个节点的 hugepages 配了多少」来查，表里没有这一行就没法回答。

「没列出」和「列出为 0」是两个不同的答案。前者是信息缺失，后者是事实。

**做法**：分配表不再过滤任何资源键，`hugepages-1Gi` / `hugepages-2Mi` 各占一行，名称分别是「大页内存 (1Gi)」/「大页内存 (2Mi)」——两种页大小是两个资源，合成一个词会让两行看起来重复。

总量区块保持不列 hugepages（NODES-20 的判断不变）。

**被否方案**：
- 两处都列。总量区块会从 8 项涨到 10 项，其中两项恒为 0，稀释了「规模」这个信息。
- 两处都不列。见上：分配表失去完整性。
- 只在 hugepages 非零时才列。这会让表格的行数随节点变化，读者无法靠位置记住一行在哪；且「这次没显示」又回到了「没列出」的歧义。

**何时重新考虑**：若 hugepages 在多数节点上真的被使用（值非零），把它提升为总量区块的一项就有意义了。

**验证**：`node-totals-panel.test.tsx` 断言分配表包含 `hugepages-1Gi` / `hugepages-2Mi` 且显示「大页内存 (1Gi)」，同时总量区块不含它们。mlu370 `host` / `njc-0f06-ai02-ds4` 实测分配表 16 行，其中「大页内存 (1Gi)」「大页内存 (2Mi)」四列均为 0.0 GiB；总量区块仍为 8 项。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23 — 指标区块：加速卡优先、图标定位、悬停解释（2026-11-20）

**为什么**：资源总量与资源用量两块都是「一堆数字」。用量区块原来是 CPU、内存、GPU、显存、容器组、磁盘的顺序，且全是「标签 + 百分比」，没有图形标记，也没有悬停说明。三个问题：

1. **GPU 排在第三、第四位**。这是智算管理平台，读者打开节点页十有八九是来看卡用了多少；把 CPU 放最前等于让最重要的信息排在背景信息之后。
2. **六块纯文字卡片连成一片**。眼睛没有落点，找「显存」要从头读到尾。
3. **只给百分比**。「43%」不说是相对什么，读者要自己回到别处找分母。

**做法**：
1. **排序写死在代码里**，GPU 用量 → GPU 显存 → CPU → 内存 → 容器组 → 磁盘。不随接口字段顺序变化——同一节点每次打开位置一致，跨节点比较也一致。
2. **每块指标一个 `Icon`**：卡数 `gpu`、字节 `memory`/`storage`、核数 `cpu`、计数 `pod`。总量区块同样处理，加速卡的显存/核心子资源分别用 `memory`/`cpu`。
3. **`StatisticItem.tooltip`**（新增字段）给出「名称：具体值（百分比）」。与 `selectHint` 分开：一个解释测量值，一个解释点击会做什么，可点项优先用 `tooltip`。
4. **只读卡片也加悬停反馈**（`ai-spotlight` + `hover:bg-ai-surface-2`），但**不加** `cursor-pointer`、不加 `ai-lift`。点了不会发生任何事的卡片不能装作能点。
5. 总量区块的每个格子改成「图标 + 标签 + 数值」横排，与用量卡片的形状一致，两块读起来是一套系统。

**被否方案**：
- 让 `StatisticsGroup` 自己决定排序。它不知道哪个指标对哪个页面最重要，排序是页面的产品判断。
- 用 `emphasis` 把 GPU 数值放大而不调整顺序。放大解决「更醒目」，解决不了「要往下找」。
- 只读卡片也加 `cursor-pointer` 以「统一交互感」。见上。
- 给指标区块新写一套 hover 动画。`ai-lift` / `ai-spotlight` / `ai-pressable` 已在 `prefers-reduced-motion` 下关闭，另起一套要重复处理这件事。

**何时重新考虑**：若出现「纯 CPU 节点」占多数、且读者在该页主要关心 CPU，可按节点类型调整顺序；但同一类型内仍须固定。

**验证**：mlu370 `host` / `njc-0f06-ai02-ds4` 实测用量区块顺序为 `gpu → gpuMemory → cpu → memory → pods → disk`，6 个 `svg` 图标；总量区块 8 格、图标统一 22px、两行各 6/2；六条 tooltip 文案形如「GPU 显存用量：0.0 GiB / 182.5 GiB（0%）」。产品设计原则写入 `docs/SDD.md` §2「指标区块：优先、有标记、可解释」与 `docs/constitution.md` 的 UI 原则。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-56 — 自建页签全部改用共享 `Tabs`（2026-11-20）

**为什么**：NODES-21 把面板间距放进 `TabsContent` 后，我按 `role="tablist"` 扫全仓，发现 4 个页面绕过了共享控件、自己用 `Button` 拼了一套：

| 页面 | 自建原因（注释里写的） |
| --- | --- |
| `ContainerDetailPage` | 「ui 包没有导出 Tabs 原语」 |
| `WorkloadDetailPage` | 同上 |
| `RoleDetailPage` | 未写原因 |
| `ClusterRoleDetailPage` | 未写原因 |

那句注释在写下时就已过期——`Tabs` 早已导出。代价是真实的：这四处的标签栏用 `flex flex-wrap gap-1`（共享控件是 `flex gap-1`）、高亮用 `border-b-2`（共享控件是 `::after` 伪元素下划线）、面板间距各自 `mt-4` 或没有，于是同一产品里出现了两种页签样式。

**做法**：四处全部改为 `<Tabs items={…}><TabsContent …/></Tabs>`，删掉各自的 `Button` 拼装。

**为什么 `Tabs` 的 `aiId` 承载 `data-ai-id`**：`TabItem.aiId` 渲染到触发器上，页面原有的 `container-detail:tab-trigger:<name>` / `workload-detail:tab-trigger:<name>` 句柄因此保持不变，E2E 与单测不需要改选择器。

**面板句柄要跟着搬**：`<div role="tabpanel" data-ai-id="…:tab:<name>">` 换成 `TabsContent` 时，`data-ai-id` 必须显式带上，否则 `querySelector` 找不到面板。第一版漏了，`container-detail-tabs` 的 4 条用例立刻失败——这正是这类机械替换值得有测试的原因。

**Radix 的挂载语义改变了懒加载的实现方式**：自建版本用「不渲染」来省请求；Radix 保留所有面板、非活动的加 `hidden`。所以：

- `ContainerDetailPage` 的 `envQuery` 增加 `enabled: Boolean(podDetail) && activeTab === 'env'`；
- `ContainerMonitorPanel` 增加 `active` prop，`useQuery` 用它做 `enabled`。

**为什么不用 `forceMount` 保住「首次访问才挂载」**：试过 `{visited ? <TabsContent forceMount> : null}`，结果监控查询发了**两次**——`visited` 翻转时 Radix 挂载、卸载、再挂载，`range.start/end` 由 `Date.now()` 派生，两次挂载得到两个查询键。把 `enabled` 交给查询本身是稳定的做法，也不再需要 `monitorVisited` 这个状态。

**被否方案**：
- 保留四处自建，只补 `mt-4`。样式分叉会留在产品里，下一次改页签还要改四处。
- 给 `Tabs` 加 `variant` 让自建样式成为第二种合法外观。两种外观没有语义差别，只是历史遗留。
- 用 `forceMount` + 条件包裹。见上：重复请求。

**何时重新考虑**：若某个页签需要与共享控件显著不同的外观（例如顶部分段控件），那应是一个新原语，而不是给 `Tabs` 加开关。

**验证**：`container-detail-tabs.test.tsx` 6 条全过（含「未打开监控页签时零请求」「切走再切回只请求一次」）；`tabs-panel-spacing.test.tsx` 覆盖间距与覆盖规则。mlu370 实测：集群角色详情两个页签切换正常、间距 16px；工作负载详情 6 个页签、可见面板 `workload-detail:tab:overview`、切到「事件」显示空态、间距 16px。全仓 `role="tablist"` 只剩注释里的文字。ai-kit 322 passed、console-next 334 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24 — 总量区块列出全部资源，RDMA 独立成类（2026-11-20）

**为什么**：总量区块原来只列「能命名」的资源——核心四项、已知加速卡、`nodeInfo` 的两个汇总。`rdma/rdma_shared_device_a` 在每台 GPU 节点上都是真实 capacity，但它不在 `gpu.kinds` 里，于是被静默丢掉。读者在这个区块看不到节点有多少 RDMA 设备，只能去分配表翻。

**做法**：
1. 增加第三类「其他」：不属于核心、也不属于任何已知加速卡的资源，按原值列出，`> 0` 才显示。
2. **`rdma/` 前缀识别为 RDMA 类型**：标签统一为「RDMA 设备」，图标用 `network`。`rdma_shared_device_a` 是共享设备插件的实现细节，读者关心的是「有没有 fabric 设备」，不是索引号。其余未知资源保留原始键名，图标用中性的 `computing`。
3. **tooltip 一律显示原始资源名**，三行：显示名 / 数值 / 原始键。**不按「显示名与键名是否相同」做条件**——读者看到「CPU 总量」时并不知道键就是 `cpu`，而 `cambricon.com/mlu370.smlu.vmemory` 更是从显示名推不出来的。显示名给人读，键给 `kubectl` 用。

**顺带修掉一个真实缺陷**：原来的「非零」判断是 `Number(value) > 0`，而 `rdma/rdma_shared_device_a` 的值是 `1k`——`Number('1k')` 是 `NaN`，所以这一行即使被纳入也会被过滤掉。改用 `quantityToNumber` 解析 K8s quantity。这个 bug 只在带后缀的值上出现，而 RDMA 恰好都是。

**被否方案**：
- 只在分配表展示 RDMA。总量区块的职责是「这台机器有什么」，RDMA 设备数是其中一项。
- 给每个未知资源按前缀猜一个类型。猜错比显示原名更糟；只有 `rdma/` 是确定的（插件约定），其余保持中性。
- tooltip 只显示原始键不显示值。值和键是两类信息，读者排查时两者都要。

**何时重新考虑**：若 `gpu.kinds` 开始收录 RDMA 类设备，把前缀判断换成查表，删掉特判。

**验证**：`node-metric-blocks.test.tsx` 覆盖「无法命名的资源仍列出」「RDMA 显示为 RDMA 设备且图标为 `#icon-network`」「tooltip 含原始键」「`1k` 不被当作 0」。mlu370 `agent` / `a100-64` 实测：总量区块 8 格，末格为「RDMA 设备 1」，图标 `#icon-network`，tooltip 为 `RDMA 设备: 1 · 资源名 rdma/rdma_shared_device_a`；`host` / `njc-0f06-ai02-ds4` 的 `cambricon.com/real-mlu-counts 8` 以中性图标列出，tooltip 为原始键。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25 — 总量 tooltip 一律三行，含原始资源名（2026-11-20）

**为什么**：NODES-24 的 tooltip 只在「显示名与键名不同」时才追加键名。这个条件判断错了：读者看到「CPU 总量」时并不知道键就是 `cpu`，而这正是他要输入 `kubectl` 的东西；「临时存储」对应 `ephemeral-storage` 也不是常识。条件省下的是几个字符，代价是读者在最常见的那几行上得不到键名。

**做法**：
1. tooltip 改为三行：**显示名 / 数值 / 原始键**。`totalTooltipLines()` 返回这三行，页面与测试共用同一份定义。
2. 原始键用 `font-ai-mono` + `break-all`：`cambricon.com/mlu370.smlu.vmemory` 这类键很长，不换行会把 tooltip 撑宽。
3. `nodeInfo.cardCount` / `gpuMemoryTotal` / 磁盘总量这三个非 capacity 来源的格子，第三行写**来源字段**（`status.nodeInfo.cardCount`、`node_disk_size_capacity`）——读者问「这个数从哪来」时，答案就是它能查的地方。
4. 用 `Tooltip` 组件（Radix）替代原生 `title` 属性：原生 tooltip 不支持多行排版与等宽字体。

**被否方案**：
- 保留「不同才显示」的条件。见上。
- 用 `\n` 塞进原生 `title`。浏览器对原生 tooltip 的换行支持不一致，且无法给键名用等宽字体。
- 只在悬停显示名时用 `title`、键名放别处。一个数字的来源与身份应在同一处。

**何时重新考虑**：若 tooltip 内容继续增长（比如加采集时间、单位说明），改为结构化卡片而不是继续加行。

**验证**：`node-metric-blocks.test.tsx` 用 `totalTooltipLines()` 断言三行内容（含 `cpu` 这种「显示名与键名看似相同」的用例）；Radix portal 在 jsdom 下不打开，所以悬停行为在浏览器验证。mlu370 `agent` / `a100-64` 实测悬停 RDMA 格子，tooltip 为三行：`RDMA 设备` / `1` / `rdma/rdma_shared_device_a`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26 — Tooltip 内容用继承色，不写 `text-ai-fg-*`（2026-11-20）

**为什么**：总量 tooltip 的第一版三行分别是 `text-ai-fg` / `text-ai-fg-secondary` / `text-ai-fg-muted`。而 `Tooltip` 是**反色**的——`bg-ai-fg` 配 `text-ai-bg`：前景色当背景，背景色当文字。于是深色文字画在深色背景上，「128 Core」和 `cpu` 两行几乎不可见，只有第一行因为字重勉强能看出形状。

**做法**：
1. content 内不指定文字颜色，继承 Tooltip 的 `text-ai-bg`。
2. 三行的层级改用 `opacity`（1 / 0.9 / 0.7）而不是三种前景色——反色面板里换颜色只会越换越暗。
3. 这条同时写进 `docs/SDD.md` §2 的反例表：`Tooltip` content 里写 `text-ai-fg-*` 是可见的坑。

**为什么没在 `Tooltip` 组件里改**：`bg-ai-fg` + `text-ai-bg` 是设计系统的既有约定（`Tooltip.stories.tsx` 里所有示例都靠它），单为这一处改成常规配色会让 Tooltip 与 `Popover` 的观感分叉。要改应该整体改，不是在这个页面破例。

**被否方案**：
- 给这个 Tooltip 传 `className` 覆盖成常规配色。同一种组件两种观感，读者会以为是两个东西。
- 用 `Popover`（`trigger="click"`）代替。这是辅助说明，不是需要停留的操作面板。
- 把三行压成一行。键名很长，单行会被撑宽或截断。

**何时重新考虑**：若产品决定 Tooltip 统一改成常规配色（深底浅字或浅底深字其一），这条约束随之消失，但要一次改完所有使用点。

**验证**：mlu370 `agent` / `a100-64` 实测悬停「CPU 总量」格子，computed style 为背景 `rgb(222,235,246)`、三行文字均 `rgb(11,24,77)`，opacity 依次 1 / 0.9 / 0.7；截图三行清晰可读。console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27 — 状态条件整卡悬停、指标图标放大（2026-11-20）

**为什么**：两处尺寸与交互不匹配。

1. **图标 22px 小于它旁边的文字**。统计条上的指标图标是 40px（NODES-13 定的），节点详情页的图标却是 22px——同一类信息在两页大小不同，看起来像两个组件。
2. **tooltip 只挂在 32px 的图标上**。一张条件卡片读起来是一个整体（图标、名称、状态、reason、时间），读者想知道「内存压力」是什么时，指的是那个词，不是旁边的图。把悬停区限制在图标上还有第二个问题：图标看起来是装饰，没有任何迹象表明它能交互。

**做法**：
1. **图标统一放大**：总量区块与状态条件 32px（槽位 40px），用量卡片 36px，分配表 20px。分配表小一号是行高限制——40px 的标记会让每一行都撑开。
2. **tooltip 包住整张卡片**，`cursor: help` 放在卡片上。图标不再是唯一的触发点。
3. 卡片加 `ai-spotlight` + `hover:bg-ai-surface-2`，与总量格子同一套动效。
4. **分配表行加 `spotlightRows`**（`Table` 新增可选 prop，默认关闭）：短表逐行阅读时，跟随指针的高光让当前行浮出来；长列表保持安静，`hover:bg` 已足够。

**为什么 `spotlightRows` 默认关闭**：几百行的数据表每行都带一个伪元素高光，滚动时会不断重绘；而那张表的读者是在扫，不是在某一行停留。只有像节点资源分配这种「每行是一个独立事实」的短表才需要。

**被否方案**：
- 让 `Table` 无条件加 spotlight。见上。
- 保留图标级 tooltip、只是放大图标。悬停区还是不对，读者仍然要去够那个图标。
- 用原生 `title` 代替 Tooltip。不支持多行与富排版。

**何时重新考虑**：若条件卡片的悬停与点击产生冲突（比如以后卡片本身可点进详情），需要把 tooltip 退回图标，避免「点一下既开 tooltip 又跳转」。

**验证**：mlu370 `agent` / `a100-04` 实测：五个条件图标均 32px；卡片 `cursor: help`、类名含 `ai-spotlight`；从卡片右半部（远离图标）悬停仍能打开 tooltip，内容四行（名称 / 含义 / reason / 心跳）；分配表行含 `ai-spotlight`。console-next 339 passed，ai-kit 322 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28 — 表格行不能带定位类；条件卡图标居中（2026-11-20）

**为什么**：两个可见缺陷，一个是我上一轮引入的。

1. **分配表表头与行内容错位**：资源名落在「总量」列下，整行右移一列。根因是 `spotlightRows` 把 `.ai-spotlight` 加到了 `<tr>` 上，而这个类含 `position: relative`——`table-layout: auto` 依赖每一行都是普通表格行，行变成定位元素后浏览器不再对齐表头与表体，body 的首个单元格被推到第二列。实测 `td.offsetLeft` 从 0 变成 200（正好是资源列宽）。
2. **条件卡图标顶端对齐**：图标是 32px，右侧文字是三行（名称、reason、时间），`items-start` 让图标吊在卡片上方，视觉重心偏了。

**做法**：
1. 行的悬停强调改用**首个单元格的 inset 阴影**（`[&>td:first-child]:shadow-[inset_2px_0_0_0_...]`），不引入任何定位上下文，因此不影响列宽。`spotlightRows` 保留，语义变成「加强行悬停」。
2. 条件卡从 `items-start` 改 `items-center`，图标与文字块垂直居中对齐（实测两者中心偏差 0px）。
3. **光标改回默认**：卡片是「会自我解释的只读信息」，不是控件；`cursor: help` 在多数人眼里读作「可以点」。

**为什么用 inset 阴影而不是伪元素**：`<tr>` 上的 `::before` 需要 `position: relative` 才能定位，那正是问题本身。inset 阴影画在 `td` 上，`td` 本来就是普通表格单元格，无需定位。

**被否方案**：
- 行级 `::before` + `relative`。就是出问题的写法。
- 给表格改成 `table-layout: fixed`。会改变所有表格的列宽行为，且需要为每一列指定宽度。
- 去掉行悬停强调，只保留 `hover:bg`。可行但弱；用户要求「hover 有动效」。

**何时重新考虑**：若将来 `Table` 需要整行高亮（例如选中整行时填充色），用背景色而不是定位元素——背景不参与布局。

**验证**：`table-row-positioning.test.ts` 从源码层断言行的 className 字面量里不含 `ai-spotlight` / `relative` / `absolute` / `fixed`，且强调条确实画在 `td:first-child` 上（jsdom 不做表格布局，渲染测试抓不到这个 bug）。mlu370 `agent` / `a100-04` 实测：表头与行的列 x 坐标完全一致（523 / 723 / 845 / 983 / 1150），`firstTdOffsetLeft` 为 0；条件卡图标与文字块中心均 1031，偏差 0；卡片 `cursor: auto`。ai-kit 324 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29 — 指标统一为 `MetricCard`，`StatisticsGroup` 改为编排层（2026-11-20）

**为什么**：产品里每一处「几个数字并排」都是同一个想法，却长成了四套实现：

| 位置 | 组件 | 图标 | 主值 | 副值 |
| --- | --- | --- | --- | --- |
| 节点统计条 | `StatisticsGroup` | 40px | 18px | 一行 |
| 节点资源总量 | 页面内 `<dl>` | 32px | 18px | 只在 tooltip |
| 节点状态条件 | 页面内 `<div>` | 32px | —（Badge） | 两行 |
| 概览资源卡 | 页面内 `Card` | 22px（环内） | 16px / 36px | 三行 |

四种图标尺寸、三种主值字号、副值有的在卡上有的只在 tooltip。另有两处完全手写（`ClusterStatusSection` 的在线环、`GatewayDetailPage` 的 CPU/内存）。

**为什么不能直接用 `Card`**：三件关键能力它没有。
1. 没有 `dt`/`dd` 语义——指标是「名称—数值」对，`Card` 是通用容器。
2. 没有状态枚举（loading / error / unknown）。「未上报」与 `0` 是两个事实，这是产品反复强调的不变量。
3. `interactive` 把 `cursor-pointer` 与 `ai-lift` 绑在一起——对「能打开的卡」正确，对「只会在悬停时解释自己的读数」错误。这次踩过：`cursor-help` 被读者当成「可以点」。

**做法**：
1. 新增 `MetricCard`（`packages/ai-kit/src/primitives/MetricCard.tsx`），两个变体 `tile` / `figure`，一个 `status` 槽放徽标，`hover` 与 `onSelect` **正交**。
2. `StatisticsGroup` 保留 `items[]` API 不变，内部改成「编排」：分组、`<dl>` 包裹、`unknownLabel` 传给每个 `MetricCard`。`MetricCard` 通过 context 知道自己在 `<dl>` 里，决定用 `dt`/`dd` 还是 `span`。
3. 已迁移：节点资源总量、节点状态条件（含 NTP 卡）。`GpusPage` 与 `NodeResourceOverview` 因 API 未变而零改动。

**为什么用 context 判断 `dt`/`dd`**：`<dl>` 只能包含 `dt`/`dd`（可包 `div`），而 `MetricCard` 单独使用时不能输出它们。让每个 item 传一个 `inDefinitionList` 布尔等于把「调用方已经用 `StatisticsGroup` 声明过的事」重复一遍，两者迟早不一致。

**为什么可点项在 `<dl>` 里也用 `span`**：`<button>` 只能包含 phrasing content，`<dt>` 不是。所以控制态一律 `span` + `aria-label`，读屏仍能听到「英伟达: 3」。

**被否方案**：
- 三个组件（`MetricTile` / `MetricFigure` / `MetricStat`）。DOM 骨架相同，差别只在尺寸与副值行数；三个组件意味着三份 state、tone、aria 逻辑——正是漂移的原因。
- 直接扩展 `Card`。见上：会同时改到所有非指标的 Card 用法。
- 保留 `StatisticsGroup` 旧实现、`MetricCard` 独立。两套表达同一件事，违反「一个事实只有一个家」。

**何时重新考虑**：若出现第四种形状（例如带 sparkline 的行内指标），先看能否用 `figure` 槽表达；不能再加变体，不要加组件。

**验证**：`metric-card.test.tsx` 7 条覆盖只读/可点分离、状态三态（含「未上报 ≠ 0」）、`dl` 内外的标签差异、`<button>` 里不用 `dt`。Storybook `Components/MetricCard` 提供 9 个样例（basic / detail / states / tones / status / selectable / tooltip / figure / in-group），实测渲染正常。ai-kit 331 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30 — Tooltip 的 trigger 必须是单个元素，不能是 Fragment（2026-11-20）

**为什么**：`MetricCard` 的 tooltip 在 Storybook 里弹不出来。根因是 `Tooltip` 用 `Trigger asChild`，它把 props 与 ref 合并到**唯一的子元素**上；而 `MetricCard` 把 tooltip 包在了 `body`（一个 Fragment）外面——Fragment 接不住 ref，触发器等于没挂上。

同一处代码在节点资源总量里也是同一个 bug，只是当时没人去悬停验证。

**做法**：
1. 先构造 tile 元素（`<button>` 或 `<div>`，二选一），再交给 `wrap` 包 tooltip。这样传给 `asChild` 的永远是单个元素。
2. 顺带把 spotlight 的 ref 移到最外层包装 div——`useSpotlight` 的 `RefObject<T | null>` 在本包的 React 18 类型下不能直接挂到 `<button>`，而外层 div 也是概览资源卡既有写法。

**为什么不在 `Tooltip` 里兜底**：`asChild` 的语义就是「把这个元素当成我的触发器」。组件无法知道一个 Fragment 里该选哪个孩子，猜错会让 tooltip 挂到错误的位置。调用方给单个元素是唯一明确的契约。

**被否方案**：
- 给 `MetricTooltip` 内部再包一层 `<span>`。会多一层 DOM，且 `display` 语义（flex 布局）会被打断。
- 改成 `trigger="click"`（Popover）。指标是只读读数，悬停即解释才是对的交互。

**何时重新考虑**：若 `Tooltip` 需要支持多子元素触发器，应显式要求调用方传一个包裹元素，而不是让组件去猜。

**验证**：Storybook `Components/MetricCard` 的 `with tooltip` 实测悬停弹出三行内容（`MLU370 - Cambricon/寒武纪` / `8` / `cambricon.com/mlu370`）；`metric-card.test.tsx` 新增一条断言「承载 tile 类名的元素本身就是 tooltip trigger（`data-state` 存在且是元素节点）」，因为 jsdom 打不开 Radix portal，只能验结构。ai-kit 332 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31 — 指标卡撑满单元格；选中态不能被宿主 className 覆盖（2026-11-20）

**为什么**：概览的「集群资源总量与用量」六张卡尺寸各不相同——宽 166/177/186/201/202px，高 106 与 140 两种。而且点选一张卡后，**六张卡看起来完全一样**，读者无法知道下方趋势图正在看哪个资源。

三个独立原因：

1. `MetricCard` 的两层容器都只有 `min-w-0`，在 grid 里按内容收缩而不是填满单元格；`figure` 变体的内容是 `items-start`，卡片拉高后内容吊在顶部。
2. 资源有不同的 facts 数量（GPU 有已使用/已分配/总计，容器组只有两项），grid 未设 `auto-rows-fr`，于是同一行出现两种高度。
3. **选中态被宿主覆盖**：`ResourceMetricCard` 传了 `className="border-ai-line bg-ai-surface-2 p-3"`，而 `cn()` 里 `className` 在最后——它把选中态的 `bg-ai-accent/10` 和 `border-ai-accent` 都盖掉了。实测点击前后六张卡的 `bg` 与 `border` 完全相同。

**做法**：
1. 两层容器加 `h-full w-full`；`figure` 变体的对齐从 `items-start` 改为 `items-center`（卡片撑满后顶部对齐会留下大片空白）。
2. grid 加 `auto-rows-fr`，同一行的卡片等高。
3. **默认表面移进 `MetricCard`**（`border-ai-line bg-ai-surface-2`），宿主只传 padding。凡是「选中态会改的属性」，都不能由宿主在 `className` 里声明——`cn()` 的后者胜出，这个顺序会让选中态静默失效。
4. 选中态用 accent 描边 + 10% accent 背景。曾试过再加一条左侧 inset 阴影，但 `ai-lift` 已经占用 `box-shadow`，那条从未绘制出来，遂删除而不是留一个不生效的声明。
5. `figure` 变体的主值从 16px 提到 20px——它比上方的名称还小，读者的视线落在名字而不是数字上。
6. 概览卡补回 `ariaLabel`（资源名，不含数值）：这组卡是下方趋势图的 tab，读屏用户不该因为一次数据刷新就听到不同的按钮名。

**为什么 `facts` 要成为独立槽位**：把 `已使用 / 已分配 / 总计` 挤进一行 `detail` 会变成一句话（`已使用 118.1GiB · 总量 276.4GiB`），而六张卡并排的意义正是**比较**——三个带标签的格子让两行的数字能直接对位，老 console 也是这么排的。

**被否方案**：
- 让宿主继续传 `bg`/`border`，选中态用 `!important`。会在别处埋下同类的覆盖问题。
- 固定每张卡的 facts 数量（缺的补空）。信息量不同的卡硬凑成一样，是为了对齐而撒谎。
- 把 tab 语义做成真正的 `role="tablist"`。这组卡同时承载数值，纯 tab 会丢掉读屏对数值的播报；`aria-pressed` 的按钮更贴合「既是读数又是开关」。

**何时重新考虑**：若卡片需要表达「已选中但不可点」等更复杂的状态，再引入显式的 `state` 枚举，而不是继续叠加视觉类。

**验证**：mlu370 / dev 实测六张卡全部 `266×144`（修复前 166–202 × 106/140），主值 20px；点击后选中卡 `bg=oklab(…/0.1)`、`border=rgb(169,129,248)`、`aria-pressed=true`，未选中卡 `bg=rgb(58,73,143)`、`border=transparent`。ai-kit 332 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32 — facts 的列数按项数决定（2026-11-20）

**为什么**：`facts` 用 `grid-cols-2`，但资源携带的项数不同——GPU / CPU / 内存是三项（已使用 / 已分配 / 总计），容器组 / 磁盘是两项。三项塞进两列时第三项换行，卡片里出现「两项一行 + 一项单独一行」，与旁边两项的卡读起来是两种布局。

**做法**：`gridTemplateColumns: repeat(${facts.length}, minmax(0, 1fr))`——有几项就几列，每列等宽。实测三项时列宽 49px，`已使用`（10px 字号）恰好放得下，`scrollWidth` 与 `clientWidth` 相等，没有截断。

**被否方案**：
- 固定三列。两项的资源会留一个空列，看起来像缺了一项。
- 让标签换行（去掉 `truncate` / `nowrap`）。`已使用` 折成两行会让三个格子的高度不齐。

**何时重新考虑**：若某个资源有四项以上事实，单行列宽会不够；届时改为两行或缩短标签，而不是继续挤。

**验证**：mlu370 / dev 实测 GPU 卡三项 `y` 坐标一致（同一行），列宽各 49px 且无截断；ai-kit 332 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33 — 指标卡兼作 Tab 时的选中态（2026-11-20）

**为什么**：概览页的六张资源卡选择下方趋势图绘制哪条曲线，本质是 Tab。原选中态只有 `bg-ai-accent/10`，叠在 `surface-2` 上只让底色移动了 3 个 RGB 点（`61,73,139 → 58,65,132`），读者看不出哪张卡被选中。

**做法**：三处线索同时给——`border-ai-accent` 边框、`bg-ai-accent/25` 底色、`shadow-[inset_0_1px_0_...]` 顶部内高光；选中卡的名称从 `fg-muted` 提到 `fg`，数值（中性 tone 时）转为 `text-ai-accent`。

**一个必须记住的坑**：`HOVER_CLASS` 里的 `hover:bg-ai-surface-2` 特异性是 `(0,2,0)`，高于普通 `bg-ai-accent/10` 的 `(0,1,0)`。hover 选中的卡时，底色会被改回**未选中**的填充——读者正盯着它的时候，它变成了灰色。所以选中分支必须自带 `hover:bg-ai-accent/30` 才能压过。用 `CSS.forcePseudoState` 强制 hover 实测：`accent/30`，不再回退。

**为什么不复用 `Tabs`**：`Tabs` 输出的是 `role="tab"` + `aria-controls` + 面板 `role="tabpanel"` 的完整语义，而这六张卡同时还承载图标、环图和三组数字，放进 tablist 会让读屏把每个数字念成 tab 名。现在用 `aria-pressed`（切换按钮语义）表达选中，`aria-label` 只念资源名，不念会随轮询变化的数值。

**验证**：5178 实测六卡 `358×109` 等大、选中卡 `aria-pressed="true"` 且底色 `accent/25`、hover 时 `accent/30`；点 CPU 后仅它 `pressed`、图表标题变为「CPU · 使用率趋势」。ai-kit 365 passed，console-next 339 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-34 — 指标带的宽度由容器决定（2026-11-20）

**为什么**：`MetricCard` 的包裹层带 `h-full w-full`，为的是在概览页的网格里撑满单元格。`StatisticsGroup` 的 `<dl>` 是 `flex flex-wrap` 而不是网格，同一个 `w-full` 在这里不是「填充」而是「独占一整行」——三个计数各占 822px 纵向堆叠，厂商分组被挤到自己一行，154px 的带子撑成 432px。

**做法**：修在容器上，`StatisticsGroup` 给 `<dl>` 和每个分组 `div` 加 `[&>div]:w-auto`。`MetricCard` 保持原样：它在网格里该撑满就撑满，被放进行里时由行决定宽度。

**被否方案**：在 `MetricCard` 里读 `InDefinitionList` context 来切换 `w-full`。那是让组件感知自己被挂载在哪里——同一个 tile 在 `<dl>` 外仍然会错，而且把布局环境的知识塞进了展示组件。

**注意**：分组 `div` 也是 `<dl>` 的直属子元素，会被 `[&>div]:w-auto` 命中。这里正好需要（它本来就该按内容宽度），但若将来给分组加 `w-full`，会与本规则冲突。

**验证**：5174 实测 `<dl>` 高 154px、三个计数同一行（`y=165`，118/142/128px）、厂商三项同一行（`y=235`，94/106/106px）；概览页仍 `266×110` 等大平铺。ai-kit 366 passed，console-next 339 passed。

### GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-03 — 登录请求不能带 token（2026-11-20）

**现象**：登录页提示 `Unauthorized: signature is invalid`，密码正确也一样。

**原因**：`api-client` 的 `request()` 给**每个**请求都附加 `Authorization`，登录也在内。ks-apiserver 先校验 token、再读请求体，于是一个别的集群签发的残留 token 让登录直接 401，密码根本没被检查。跨集群才会触发——同一个集群的 token 验签通过，所以本地 `ka.watering.ai` 复现不出来；用 A100 的 token 打 B200 的登录接口，稳定复现 401。

**做法**：`RequestOptions.anonymous`，登录传 `true`。另在登录失败时 `clear()` 本地 token，否则失效值会一直留着，读者反复重试同一个密码。

**为什么不让调用方传 `headers: { Authorization: '' }`**：`request()` 显式丢弃调用方的 `authorization`/`accept`（防止页面冒充别的会话），这条路是堵死的，只能加一个由 client 自己遵守的开关。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-37 — 资源用量与趋势合并为一个块，卡片即切换入口（2026-11-21）

**为什么**：运行状态页签原本是三个互不相干的区块——资源总量、资源用量平铺格、资源趋势图。用量格只读，趋势图自带一个指标下拉。同一个问题（「这块卡/内存现在多满、刚才怎么变的」）要用两套控件回答：读者先在下拉里找到「内存」，再去上面的格子里看内存的数字，两个动作之间没有任何视觉联系。

**做法**：
1. **合并成一个 `node-detail:usage-block`**：标题「资源用量」+ 提示「点击卡片查看该指标的趋势」，下方是卡片网格，再下方是趋势图，中间一条分隔线。资源总量仍是独立 section——它是「这台机器有多大」，与「用了多少」是两个问题，合进去会让标题名不副实。
2. **卡片用 `MetricCard` 的 `figure` 变体**：图形 + 名称 + 百分比 + 已用/总计双列（GPU 多一行已分配）。与概览页资源卡同款，跨页读法一致。
3. **卡片即切换入口**：`onSelect` 设 `selected`，`MetricCard` 已把选中卡的数值染成 accent 色并加 accent 描边与内阴影。趋势图接收 `metric` 受控，**不再渲染下拉**。
4. **默认选第一张卡**（GPU 节点即 GPU 用量，CPU 节点即 CPU），不硬编码 key。
5. **趋势图加自动刷新**：5 秒定时器，复用 `ChartPanel` 已有的 `autoRefresh` 开关与文案键。

**三个必须守住的技术点**：

- **定时器要推进时间窗，不能只重发查询**。`resolveRange` 每次渲染读一次 `Date.now()`，所以定时器必须递增一个 tick 并让它进 `useMemo` 依赖，否则永远查询同一个冻结窗口——图会「刷新」但数据不动。
- **自动刷新必须把 `staleTime` 降到 0**。原来是 60 秒，5 秒的 tick 会被判定为新鲜、不发请求，开关看起来生效而实际什么都没做。
- **自动刷新不蒙层**。`state` 只在 `ownRefresh` 时为 `refreshing`，定时器 tick 保持 `ready`。与 `useOverviewRefresh` 的既有规则一致：蒙层代表「人点的」，每 5 秒闪一次会 strobe。

**资源总量同步调整**：顺序从 `core → reported → accelerators → others` 改为 `accelerators → reported → core → others`，网格 `xl:grid-cols-6` 改 `xl:grid-cols-4`。理由与用量卡一致：AI 节点上加速卡是识别机器的特征，128 核是所有节点都有的背景；六列时短数值挤成一片文字，加速卡行在 1280 会断在组中间。

**被否方案**：
- 保留下拉、只把两个区块的边框连起来。视觉上相邻不等于行为上相关，读者仍要在两处操作。
- 把资源总量也并进去。标题会变成「资源用量」却装着总量，或者反过来。
- 自动刷新用 `refetchInterval` 而不推进窗口。省一个 state，但查询窗口冻结，曲线右端不动。

**何时重新考虑**：若将来趋势图要同时画多条曲线（例如 CPU 与内存叠加对比），卡片的选择语义会从「单选」变成「多选」，那时需要重新设计选中态与图例。

**验证**：`node-metric-blocks.test.tsx` 覆盖卡片可点、默认选中第一张、点内存卡后趋势切到内存且只有一张图、用量块同时包含卡片与曲线、自动刷新开关存在且初始为关。`node-totals-panel.test.tsx` 改为断言加速卡在前。mlu370 实测见交付记录。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-35 — 节点监控分六组、十九张图（2026-11-21）

**为什么**：旧 console 的节点监控是十八个同权区块平铺一列。读者打开这一页通常带着一个具体问题（卡是不是跑满了 / 网络有没有丢包 / 磁盘是不是要满），而平铺让十九张图里没有一张比别的重要。分组把问题先摆出来，再给证据。

**做法**：

1. **六组**：GPU、CPU 与负载、内存、磁盘、网络、RDMA。组标题只做分区，不折叠——折叠会让「展开全部」成为一次额外点击，而这一页的全部内容就是这十九张图。
2. **`GPU_ALLOCATION_RATE` 与 `GPU_ALLOCATION_COUNT` 不合并**。旧页是两张，新页此前合成一张「GPU 分配量」。它们量纲不同（每卡分配率之和 vs 卡当量），一个回答「卡被切成几份、用了多少」，另一个回答「等效占用了几张整卡」。合并后只剩一个数，两个问题都要靠猜。
3. **容器组放在 CPU 与负载组**。它和 CPU、负载回答同一个问题——这台机器还能接多少活；放进内存组会让内存组只剩一张图，而 CPU 组只有两张。
4. **RDMA 四张图分开**。吞吐、端口状态、错误、拥塞是四个不同的故障面：吞吐低可能是业务没跑，端口 down 是链路问题，错误涨是链路质量，拥塞是交换侧背压。旧页就是分开的，合起来会把「端口 down」藏进一条吞吐曲线里。
5. **`node:ib_*` 是每节点一条汇总序列**，不是每端口一条。端口状态图因此画「up 端口数 / 总端口数」两条计数线，并在副标题写明是按节点汇总的 recording rule，避免读者把两条线当成两个端口。
6. **GPU 功耗与温度按卡分线**，用 `device_index`（缺失时退 `uuid`）作身份，图例写「卡 0 … 卡 6」。旧页用 uuid 作图例，一条图例 40 个字符，七条就换行成一片。

**被否方案**：

- 十九张图平铺（现状）：没有优先级，也没有「先看 GPU」的读法。
- 把 GPU 四张合并成一张多线图：利用率是百分比、分配量是卡当量、功耗是瓦，同一纵轴会压扁其中两条。
- RDMA 合并成两张：见第 4 条，四个故障面互相掩盖。
- 无 RDMA 的节点整组隐藏：读者无法区分「这台机器没有 RDMA」与「页面没做 RDMA」。

**何时重新考虑**：某组指标继续增长（例如按 NUMA 拆分内存）到一屏放不下时，把该组做成页内折叠或二级页签；或后端提供按端口的多序列时，端口状态图改为每端口一条线。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-36 — 十九张图共用一套时间范围 / 自动刷新 / 刷新（2026-11-21）

**为什么**：`ChartPanel` 自带时间窗、刷新与自动刷新开关。七张图时这意味着页面上有七套控件；十九张就是十九套。读者想停住时间窗要滚到每一张图各点一次，而且七张图可以各自停在不同的时间范围——同一屏的曲线描述的不是同一段时间。

**做法**：

1. **页签顶部一个粘性工具栏**：时间范围、自动刷新、刷新。粘性是因为十九张图高于任何视口，滚到 RDMA 组时读者仍要能停住时间窗。十九个 `ChartPanel` 一律 `showRangePicker={false}`，不传 `onRefresh`。
2. **自动刷新默认开启、每 30 秒**。与集群概览一致，而不是集群监控页的 5 秒：这一页一次请求十九个指标，经 agent 打成员集群的 Prometheus，mlu370 上实测单次 0.1s 到数秒；5 秒会在慢链路上叠加请求，而一个 30 秒窗口在 5 秒里最多多三分之一个采样点。
3. **自动 tick 只滚动窗口、不显示遮罩**。滚动窗口每个 tick 都会让查询键变化，若每次都画遮罩，页面会以 30 秒为周期抽搐。只有人手点击「刷新」才把 `manual` 置真，遮罩也只跟随它——这条与集群概览、集群监控用的是同一条规则。
4. **自定义时间范围禁用自动刷新**。固定区间的两端不动，每 30 秒重取同一段既没有新数据，也会让读者以为「自动刷新开着但没效果」。禁用并在按钮旁写明原因，比静默忽略诚实。
5. **标签页隐藏时暂停，回来立即补一次**。后台标签继续轮询成员集群的 Prometheus 是纯成本；回到前台正是读者想要最新数据的时刻。
6. **查询键含窗口的 tick**。若用 `refetch()` 推进窗口，请求可能早于 React 应用新的 `range`，读到上一段；把 tick 放进键，一次 tick 就是一次新读取，配合 `placeholderData` 让旧曲线留到新数据落地。
7. **失败只出一块错误面板**。十九张图共用一个请求，失败是一个事实；十九个重试按钮会暗示十九个问题。

**被否方案**：

- 每张图各自一套控件（现状）：十九套控件，且同屏曲线时间范围不一致。
- 自动刷新 5 秒：见第 2 条，慢链路上会叠加。
- 自动 tick 也画遮罩：每 30 秒闪一次，比没有反馈更糟。
- 自定义区间下让自动刷新「照常运行」：重取同一段，看起来在工作、实际没有。
- 用 `refetchInterval` 让 React Query 自己轮询：窗口冻结，曲线右端不动——这正是本批要修的问题。

**何时重新考虑**：状态数据有服务端推送（watch/SSE）时，把轮询降为推送 + 手动刷新；或读者需要按组独立窗口时，另立批次而不是把「共用」当成永久形态。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-35 — 节点监控的指标、单位与序列身份

| 组 | 图 | 指标 | 单位 / 格式化 |
| --- | --- | --- | --- |
| GPU | GPU 用量 | `node_gpu_utilisation` | 比率 ×100 → `%`，保留 1 位小数 |
| GPU | GPU 显存用量 | `node_gpu_memory_utilisation` | 同上 |
| GPU | GPU 已分配 | `node_gpu_allocated` | 两位小数（分配率之和，不是整数卡数） |
| GPU | GPU 分配率 | `node_gpu_allocation_rate` | 比率 ×100 → `%` |
| GPU | GPU 功耗 / 温度 | `gpu_card_power` / `gpu_card_temperature` | 每卡一线，`W` / `°C`，取整 |
| CPU | CPU 使用率 | `node_cpu_utilisation` | 比率 ×100 → `%` |
| CPU | 平均负载 | `node_load1` / `load5` / `load15` | 小数两位；它是「负载 ÷ 核数」，副标题写明 1.00 = 全核满载 |
| CPU | 容器组 | `node_pod_utilisation` | 比率 ×100 → `%` |
| 内存 | 内存使用率 | `node_memory_utilisation` | 比率 ×100 → `%` |
| 磁盘 | 磁盘使用率 / inode | `node_disk_size_utilisation` / `node_disk_inode_utilisation` | 比率 ×100 → `%` |
| 磁盘 | IOPS | `node_disk_read_iops` / `write_iops` | 取整 |
| 磁盘 | 磁盘吞吐 | `node_disk_read_throughput` / `write_throughput` | `formatBytesPerSecond` + `/s` |
| 网络 | 网络流量 | `node_net_bytes_transmitted` / `received` | 同上 |
| RDMA | 吞吐 | `node_ib_tx_bytes` / `rx_bytes` | 同上 |
| RDMA | 端口状态 | `node_ib_port_up` / `port_total` | 计数；每节点汇总 |
| RDMA | 错误 | `node_ib_rx_errors` / `link_downed` / `discards` / `vl15_dropped` | 计数 |
| RDMA | 拥塞 | `node_ib_retrans` / `out_of_sequence` / `slow_restart` | 计数 |

**序列身份**：`gpu_card_*` 是 metric family，一个结果里每张卡一条序列。`rangeMetricsApi.cluster()` 会把同一指标的所有序列拼成一个点数组——七张卡的功耗会变成一条锯齿线。因此新增 `rangeMetricsApi.nodeLabeled()`，保留 `metric` 与 `labels`，由 `device_index`（缺失退 `uuid`）分线。其余十七张图仍是每节点一条序列，继续走 `cluster({ scope: 'node' })`；两次读取放在同一个 `useQuery` 的 `queryFn` 里并发，所以 loading / refreshing / error 是一套状态。

**空与缺失**：某指标没有序列时该图显示「本节点未上报该指标」，不画零线、不留空轴。`ChartPanel` 新增可选 `emptyText` 承载这句话；不传时仍是原行为（兼容既有调用点）。整页读取失败只渲染一个 `ResourceErrorPanel`。

**仓库落点**：`apps/console-next/src/pages/cluster/nodeMonitorCharts.ts`（目录、单位、身份合并）、`NodeTrendPanel.tsx`（两种形态与分组网格）、`NodeMonitorToolbar.tsx`（一套控件）、`useNodeMonitorWindow.ts`（30 秒窗口与手动信号）、`packages/api-client/src/cluster.ts`（`nodeLabeled` + `LabeledSeries`）、`packages/ai-kit/src/charts/ChartPanel.tsx`（`emptyText`）。

**验证**：`node-labeled.test.ts` 断言路径、参数、按 `device_index` 分出三条、NaN 丢弃、不发送 `?cluster=` 与 `gpu_uuid`；`node-monitor-panel.test.tsx` 断言六组十九图、负载三线、功耗七线且图例可区分、空态文案、单一错误面板、自定义区间禁用自动刷新、30 秒 tick 推进窗口且无 `:refreshing`、手动刷新出现 `:refreshing`；mlu370 实测见交付记录。

### GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-04 — 监控页签卸载后窗口复位（2026-11-21 实测发现）

**现象**：在「监控」页签把时间范围选成「最近 10 分钟」，切到「运行状态」再切回来，选择器回到「最近 1 小时」，自动刷新开关也回到默认。

**原因**：页签是懒挂载的——离开即卸载（这是 `DEC-...-NODES-02` 的结论，避免未打开页签发请求）。窗口状态原本在 `NodeTrendPanel` 内部，组件卸载即丢失，回来的是一个新实例。

**做法**：把 `range` / `auto` 提升到 `NodeDetailPage`，通过 `NodeTrendPanel` 的 `window` 属性传入（受控），面板内部只在未传时用本地状态。切换节点时随其余页面状态一起复位到 1 小时 / 自动刷新开——换一台机器是另一个问题，不该继承上一台的时间窗。

**被否方案**：
- 用 `forceMount` 保住面板。会重新引入「未打开页签也挂载并请求」的问题，`DEC-...-NODES-02` 已经否过一次。
- 写进 URL 或 localStorage。时间窗是浏览状态，不是可分享的页面身份；写 URL 会让返回键在时间范围上倒退，写存储会让下次打开莫名停在上次的范围。
- 接受复位并改需求。这是读者会注意到的退步（刚选好的范围没了），且提升一层状态的成本很低。

**验证**：`node-monitor-panel.test.tsx` 的「window survives an unmount」用受控窗口渲染并断言选择器跟随宿主状态；`TC-...-NODES-15` 在 5178 实测切页签往返后仍显示「最近 10 分钟」且自动刷新保持开启。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-38 — 自动刷新是「曲线动」，不是「骨架闪」（2026-11-21）

**为什么**：合并后的用量块里，趋势图默认开启自动刷新（每 30 秒）。实测发现每次 tick 曲线会闪一下骨架——用户看到的是「图在重新加载」，而不是「数据在往前走」。老 console 的行为是曲线自己变形，不闪。

根因是状态判断写错了对象：

```ts
const state = query.isPending ? 'loading' : ...   // 错
```

自动刷新通过**改 queryKey**（tick 进 key）来触发新读，而 TanStack 会把新 key 视为一个全新查询：`status` 为 `pending`。即使 `placeholderData` 已经把上一条曲线交给它、`data` 非空，`isPending` 仍为 true。于是每次 tick 都满足「骨架」条件。

**做法**：
1. `state` 的判据从 `query.isPending` 改为 `query.data === undefined`——**「有没有东西可画」才是 `loading` 的定义**，而不是「这个查询对象有没有成功过」。用量卡片的 `MetricState` 同理。
2. 自动刷新期间保持 `ready`，曲线由 `TimeSeriesChart` 自己过渡到新形状；只有 `window.manual`（人点刷新）才是 `refreshing`，也只有那时才画蒙层。这与 `useNodeMonitorWindow` 的既有约定一致：蒙层代表「人点的」，每 30 秒闪一次会 strobe。
3. 顺带修文案：`chartPanelLabels` 是给集群监控页（5 秒）写的共享文案，节点页复用它导致按钮写着「每 5 秒」而实际 30 秒。节点页覆盖 `autoPauseLabel` / `autoResumeLabel` 为 `node.monitor.*`。

**为什么 `isPending` 看起来是对的**：它在「首次加载」时确实为 true，而首次加载确实该显示骨架。错误只在「key 变了但数据还在」这个第二种情形里暴露——而那恰好是自动刷新的唯一路径。`query.data` 同时覆盖两种情形且不需要额外 flag。

**被否方案**：
- 把 tick 从 queryKey 里拿掉、改用 `refetch()`。这样 `isPending` 不变、骨架不闪，但窗口会冻结：`resolveRange` 在 key 不变时不会重算，曲线右端不动——「刷新了但数据没变」比闪一下更难察觉。
- 给 `ChartPanel` 传 `state={query.isFetching ? 'refreshing' : ...}`。`isFetching` 在首次加载时也为 true，会让首屏画蒙层而不是骨架，把两种状态对调了。
- 在 tick 时保留旧 `state` 直到数据落地。需要额外 state 记住上一次值，而 `query.data` 已经是那个值。

**何时重新考虑**：若将来趋势图改为订阅式（WebSocket 推点），`data` 会持续存在，`loading` 只在建连阶段出现，这条判断仍然成立；但那时 `refreshing` 的语义要重新定义——「正在等下一帧」与「正在等一次请求」不是一回事。

**验证**：`node-monitor-panel.test.tsx` 新增两条——「keeps the drill-down plot on screen through an auto tick」（单图形态过 tick 后仍 `ready`、无 `:loading`、无 `:refreshing`）与「states this page's own cadence」（按钮文案含「30 秒」且不含「5 秒」）。mlu370 实测：开启自动刷新后 70 秒内观察 DOM 变化，`data-ai-state` 一次都没变过（始终 `ready`），`[data-ai-id$=":loading"]` 与 `[data-ai-id$=":refreshing"]` 均未出现；请求间隔 30 秒，按钮 `aria-label` 为「暂停自动刷新（每 30 秒）」。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-57 — 容量与分配表的 GPU / CPU 行补单位（2026-11-21）

**为什么**：「容量与资源分配」表的四列在 GPU 行显示成裸数字——`7 | 7 | 7 (100%) | 7 (100%)`，而相邻行是 `128 Core`、`2.0 TiB`。读者得记住哪一行按张算、哪一行按核算。老 console 同一行是 `7 卡 (100%)`。

CPU 行有同类问题但只在前两列：容量列写了 `Core`（`formatCapacityValue` 特意加的），Requests/Limits 列没有（`allocationText` 走 `formatQuantity`，它对 `cpu` 只返回数字）。同一行里 `128 Core` 与 `88.7` 并排。

**根因**：单位是**资源类型的属性**，而 `formatQuantity` 只能按键名猜——它认识 `cpu` / `memory` / `ephemeral-storage`，对 `nvidia.com/gpu` 走 `formatCount` 返回纯数字。

**做法**：
1. `formatCapacityValue` 增加可选的 `cardUnit`：加速卡主资源（`nvidia.com/gpu`）用它渲染 `${count} ${cardUnit}`。
2. `allocationText` 同样增加 `cardUnit`，并对 `cpu` 补 `Core`——与容量列的写法对齐。
3. `NodeAllocationPanel` 的 `unitFor(key)` 从「返回 memoryUnit」改为「返回 `{memoryUnit?, cardUnit?}`」，由 `acceleratorByResource(kinds, key)` 判定是不是卡数资源（`vcores` 子资源不算）。
4. `NodeTotalsPanel` 的加速卡行同样传 `cardUnit`，两处一致。

**为什么单位由 `acceleratorKinds` 决定而不是硬编码 `nvidia.com/gpu`**：加速卡种类来自平台下发的 `gpu.kinds` 表，`resourceName` 是哪种卡就按哪种卡算。硬编码会在接入第二家加速卡时漏掉。

**被否方案**：
- 在 `formatQuantity` 里加 `nvidia.com/gpu` 分支。它是通用格式化函数，不该知道具体厂商的资源名；而且下一种加速卡还要再加一个分支。
- 只修 GPU、不动 CPU。同一行里两种单位风格并存，比两列都没单位更混乱。
- 给容器组也加单位（`255 个`）。容器组是纯计数，老 console 也不加；加单位是噪音。

**何时重新考虑**：若某种加速卡的主资源不是「张数」（例如按算力百分比出售），`cardUnit` 应改为由该 kind 的元数据声明，而不是一律用「卡」。

**验证**：`node-totals-panel.test.tsx` 新增三条——加速卡四列都带 `卡`、CPU 的 Requests/Limits 带 `Core`、容器组保持无单位。fixture 补了 `allocated` / `allocatedLimits`，否则 Requests 列是 `-`、断言会空过。mlu370 实测 `agent` 集群 `sagesuite-demo`：GPU 行 `7 卡 | 7 卡 | 7 卡 (100%) | 7 卡 (100%)`，CPU 行 `128 Core | 127.6 Core | 88.7 Core (70%) | 272.6 Core (214%)`，容器组行 `300 | 300 | 255 (85%) | 255 (85%)`。console-next 362 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-39 — 加载/刷新/空态由 ChartPanel 统一判定（2026-11-21）

**为什么**：四条规则（首屏占位条、点刷新遮罩、自动刷新曲线动画、切指标占位条）原本由五个宿主各自推导，已经分叉：

| 宿主 | 旧推导 | 后果 |
| --- | --- | --- |
| `NodeTrendPanel` | `isError → data===undefined → manual` | 规则正确，但只有这一处 |
| `GpuMonitorPanel` | `isPending → isError → isFetching ? refreshing` | **自动刷新也画遮罩** |
| `GpuResourcePage` / `ProjectOverviewPage` / `ClusterOverviewTab` | 同上 | 同上 |

`isFetching` 分不出「人点的」和「时钟的」，于是每次自动 tick 都盖一层遮罩——正是 `ChartPanel` 注释里说会 strobe 的行为。五份推导意味着改一条规则要改五处，而其中一处漏改就会让同一动作在两个页面表现不同。

**做法**：
1. `ChartPanel` 新增三个原始信号 `pending` / `fetching` / `error`，由组件自己推导状态；`state` 保留给 story 与静态宿主。
2. **`fetching` 不参与视觉**：它区分「有请求在飞」与「什么都没发生」，而这个区别只通过 `manualRefresh` 可见。把 `fetching` 直接映射成 `refreshing` 就是旧代码的错误。
3. **`pending` 的语义是「没有东西可画」而不是「有请求在飞」**：tick 改 queryKey 会产生一个 `status: pending` 的新查询，即使 `placeholderData` 已经把上一条曲线交过来。宿主必须传 `data === undefined`。
4. **切换指标时丢弃 placeholder**：`NodeTrendPanel` 的 placeholder 按指标过滤（比较 queryKey 的指标槽），否则切卡后会用旧指标的曲线配新指标的标题——一条 GPU 曲线标着「内存使用率」。

**空态为什么必须分两种**：`ChartPanel` 原来用同一个 `emptyText` 兼作两件事，兜底值是 `labels.loading`：

```tsx
emptyText={emptyText ?? labels.loading}
```

实测五个宿主里有四个完全没传 `emptyText`，于是一个「本节点没有 RDMA 计数器」的图表会**永远显示「加载中」**。三种「没有曲线」是不同事实：

| 事实 | 含义 | 读者该做什么 |
| --- | --- | --- |
| 还在加载 | 结果未知 | 等 |
| 未上报 | 这个对象没有该指标 | 换指标，或查 exporter |
| 窗口无采样 | 指标有，但这段时间没点 | 换时间窗 |

因此拆成 `notReportedText` / `noSamplesText`，按「有没有任何一条线带点」选择，默认取 `labels.notReported` / `labels.noSamples`，**不再兜底成 `labels.loading`**——`loading` 是 `state` 的事，`emptyText` 只在 `state !== 'loading'` 时才被画出来。

**被否方案**：
- 在宿主里保留推导、只把三处 `isFetching` 改掉。这样能修好今天的问题，但下一处新图表仍会各写一遍。
- `fetching` 直接映射成 `refreshing`，靠宿主传 `manualRefresh` 覆盖。两个信号表达同一件事，迟早会有一个被漏传。
- 空态只保留一个字符串、由宿主自己判断该说什么。宿主确实更了解，但**默认值**必须是对的，否则漏传就是「永远加载中」；现在默认按数据形状给出，宿主只在知道更多时覆盖。

**何时重新考虑**：若后端能明确告知「该对象是否支持该指标」（例如返回 `supported: false`），`notReported` 可以由服务端给出，届时不需要靠「有没有 series」推断。

**验证**：`chart-panel-state.test.tsx` 八条（首屏骨架、点刷新遮罩、自动刷新无遮罩无骨架、错误分支、显式 state、两种空态、有数据时不画空态标记）。`node-monitor-panel.test.tsx` 新增「换指标出占位条」与「未上报文案」两条。mlu370 实测：自动 tick 期间 `data-ai-state` 始终 `ready`、无 `:loading` 无 `:refreshing`；点刷新出现 `refreshing` 与遮罩；切到「内存」卡出现 `loading` 后转 `ready` 且标题变「内存使用率」；`a100-04`（无 GPU）的监控页签显示「本节点未上报该指标」而不是「加载中」，骨架数量为 0。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-40 — 图例切换按「谁拥有」分流（2026-11-21）

**为什么**：监控页签里「GPU 功耗」「GPU 温度」这类每卡一条曲线的图表，点图例没有任何反应——曲线不消失，`aria-pressed` 也不变。实测 `njc-0f06-ai02-ds4`：8 条曲线，点「卡 0」后仍是 8 条，按钮仍是 `pressed`。

根因在 `TimeSeriesChart` 的状态归属判断：

```ts
const isHidden = (key: string): boolean => ownHidden.has(key);   // 只读本地集合
```

当 `ChartPanel` 传了 `onToggleSeries` 时，`toggleLegend` 走宿主分支后立即 `return`，**本地集合永远不更新**。于是：

1. 点击 → `ChartPanel.toggle` → 更新它自己的 `hidden` 状态
2. `ChartPanel` 重渲染，`plotted[i].hidden = true`
3. `TimeSeriesChart` 收到新的 `series`，但 `isHidden` 只看 `ownHidden`（空的）
4. `plotted` 里 `hidden` 被重算成 `false` —— 曲线照画，按钮照旧

**做法**：按「谁拥有这组开关」分流，而不是把两个来源并起来：

```ts
const isHidden = (key: string): boolean => onToggleSeries
  ? series.some((entry) => entry.key === key && entry.hidden === true)   // 宿主拥有
  : ownHidden.has(key);                                                  // 图表拥有
```

**为什么不用并集**：并集会让「宿主传入 `hidden` 但没传回调」的图表**永久隐藏那条线**——读者再也点不回来。而现有测试 `starts from the hidden prop and lets the reader bring that line back` 正是这个契约：`hidden` 只是**初始种子**，读者点击必须能覆盖。两条路径互斥才能同时满足。

**顺带补上宿主侧的最后一条保护**：`TimeSeriesChart` 原本有「不能隐藏最后一条有数据的曲线」的守卫，但它只检查本地集合——宿主接管时该守卫被完全绕过，读者可以把 8 条线全关掉，图表塌成空态，读起来像「数据没了」。`ChartPanel.toggle` 现在做同样的判断。

**被否方案**：
- 让 `ChartPanel` 不传 `onToggleSeries`、改用图表自己的集合。这样 `ChartPanel` 就无法在 series 变化时重置（它现在按 `seriesKey` 重置），跨指标会带着隐藏状态过去。
- 把 `hidden` 从 `series` 里拆成独立 prop。`TimeSeriesChart` 的 `series[i].hidden` 是既有契约，拆掉要改所有调用点，收益只是让「谁拥有」更显式一点。

**何时重新考虑**：若将来需要「宿主与读者都能改、且以最后写入为准」，那是一个真正的受控/非受控混合组件，需要 `hidden` + `onHiddenChange` 一对，而不是靠当前这种种子语义。

**验证**：`time-series-legend.test.tsx` 新增「applies the `hidden` prop the host sends back」——模拟宿主在回调后回传 `hidden: true`，断言曲线隐藏且 `aria-pressed` 变 `false`。mlu370 实测（`njc-0f06-ai02-ds4` 监控页签）：点「卡 0」曲线 8→7、`aria-pressed` `true`→`false`、`data-ai-legend-hidden` 变 `true`；再点一次 7→8 并恢复 `pressed`。ai-kit 378 passed，console-next 368 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-41 — 容器组页签按旧卡片补齐七列，容器列表用弹窗而不是行内展开（2026-11-21）

**为什么**：这一页的容器组列表在迁移时退化成了「名称 / 项目 / 状态」三列。旧 console 在这一页渲染的是**卡片**（`components/Cards/Pods`），卡片上还有容器组 IP、每容器组的 CPU/内存读数、以及可展开的容器列表——它们不是装饰，是「这个节点上哪个容器组在吃资源、哪个容器在重启」的答案。

数据一直存在：`WorkloadSummary` 早在做容器组列表时就带了 `podIP` / `node` / `statusReason`（`podPlacement`），容器则在同一份 pod 对象里。**这是渲染缺口，不是读取缺口**——同一个类型在集群级容器组页（6 列）和项目级容器组页（8 列）都画了 IP，只有这个消费面没画。

**列与顺序**：名称 → 项目 → 状态（徽标 + kubectl 原因副行）→ 容器组 IP → CPU → 内存 → 容器。项目列保留：一个节点上跑多个项目的容器组，这是该页签原有列。**不加「节点」列**：旧卡片在 `/nodes` 路径下就主动隐藏了节点列（`location.pathname.indexOf('/nodes')` 判断），本页签已经在节点上下文中。

**被否方案一：行内展开容器列表**（照旧卡片的交互）。`ResourceList` 没有行展开槽，为**一个页面**加一套展开 API 违反迁移指南 §5「抽象等到第二个使用者出现」；而容器列表的信息量（八列）本来就适合独立容器。改为从「容器」列点开弹窗，弹窗内容与旧卡片逐字段对齐。**何时重新考虑**：出现第二个需要行内展开的列表时，再给 `ResourceList` 加槽位，两处一起迁。

**被否方案二：只补 IP、不做监控列**。旧卡片的四张小图是「这个容器组忙不忙」的唯一线索，只补 IP 等于把最关键的一半留空。监控值来自 `nodes/<node>/pods`（旧 console 同一路径，`stores/monitoring/pod.js` 的 `getApi`），一次请求覆盖该节点全部容器组，不是每行一次。

**不变量**：
1. **未采集 ≠ 0**。某容器组没有该指标时显示 `-`，不显示 0；监控接口整体失败时列表照常可用，只在表格上方说明「监控不可用」——行本身仍然是真的，不能因为指标缺失把列表换成错误页。
2. **集群段在路径里**。`/kapis/clusters/<c>/monitoring.../nodes/<node>/pods`，不用 `?cluster=`：监控 handler 只读路径参数，查询参数会被忽略并由主集群作答（宪法 C6）。
3. **容器计数按已上报状态算**。没有 `containerStatuses` 的容器组显示 `-` 而不是 `0/0`。
4. **格式化只有一份**。CPU 与内存的数值格式抽到 `lib/metrics.ts`，与「应用资源监控」共用——两页各写一份必然分叉（迁移指南 §3.2）。

**待环境核实**：`nodes/<node>/pods` 的请求形状取自旧 console 源码，本轮没有可用集群（mlu370 缺凭据、A100/B200 跑重构前构建），因此**监控两列的正分支未在真实环境验证**；失败路径由单元测试与「监控不可用」提示覆盖，不会静默显示 0。


### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-42 — 元数据页签：三区块、搜索、友好名，注解只读（2026-11-21）

**为什么**：旧 console 的节点元数据页是两张只读卡片（`LabelsCard`、`AnnotationsCard`），标签平铺成几十个 `key=value` 小块，注解**根本没有**——新 UI 只有标签和污点，注解完全缺失。同时新 UI 的标签区是一串纯文本 chip，没有搜索、没有可读名称，`feature.node.kubernetes.io/pci-10de.present` 和 `nvidia.com/cuda.runtime-version.full` 混在一起，读者找一条标签只能逐行扫。

**旧页能力清点**（先做，避免把增强当成复刻，也避免把缺失当成有意省略）：

| 旧能力 | 迁移前 | 归宿 |
| --- | --- | --- |
| 标签卡片 | 有，纯文本 chip | 元数据页签 · 标签区（增强：搜索 + 友好名 + 可编辑） |
| 注解卡片 | **完全缺失** | 元数据页签 · 注解区（新增，只读 + 搜索） |
| 污点 | 有，一行 `key=value:effect` | 元数据页签 · 污点区（增强：结构化表格 + Effect 说明） |

> 旧元数据页**没有**污点、没有搜索、没有编辑；污点在旧页的运行状态页签下。本页的搜索、友好名与编辑入口是产品增强，不是旧能力。

**做法**：

1. **三区块共用一个 `KeyValueSection`**。标签与注解只差「能不能编辑」，写两份必然在搜索、空态、值格式化上分叉——旧 console 的两张卡片已经分叉过一次（标签有卡片壳、注解没有）。
2. **搜索同时匹配键、值与友好名**。只搜键会漏掉「输入控制平面找 role 标签」这种最常见的用法。
3. **友好名是显示层映射，不是翻译**。`nodeLabels.ts` 精确匹配一张表，未列出的键原样显示——给 `my-team/gpu-pool` 臆造一个中文名比显示原键更糟，读者会认不出自己的标签。友好名在前、原始键随后并以等宽字体呈现：显示名给人读，键名给 `kubectl` 用。
4. **布尔与空值显示为「是 / 否 /（空）」**。角色标签的值是空串，`node-role.kubernetes.io/worker=` 会让读者怀疑标签坏了。
5. **注解只读**。注解是控制器写自己做了什么的地方（设备清单、CUDA 版本、准入结果）。手工改会让节点与写它的组件脱节，而页面上没有任何东西能告诉读者该重跑哪个组件。产品确认只读。
6. **污点用表格而非 `key=value:effect` 字符串**。三个字段只有放在一起才有意义，但 Effect 需要独立一列才能承载中文名与说明；粘在键后面就没有位置放 tooltip。
7. **Effect 中文按语义定稿**（见 NODES-43）。

**被否方案**：
- 把注解做成可编辑。见上：编辑注解的失败模式（组件与节点脱节）在页面上不可见。
- 友好名做成完整翻译（每个键一个 `t()` 文案）。键空间是开放的，第三方设备插件随时新增；翻译表会变成一张永远不全的清单。
- 标签保持 chip 平铺、只加搜索。chip 的 `max-w-full truncate` 让长键值只能靠 title 看全，而这一页的用途正是读键值。

**何时重新考虑**：若节点标签数量稳定在个位数，chip 平铺比列表更省空间；或注解出现「用户自定义、需要手改」的类别时，给那一类单独开编辑入口。

**验证**：`node-metadata-panel.test.tsx` 覆盖搜索匹配键/值/友好名、无匹配文案、未知键原样显示、布尔与空值格式化、注解区无编辑入口；`node-controls.test.tsx` 覆盖标签编辑可改已有值。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-43 — 污点编辑只有一份，Effect 文案按「对存量 Pod 的影响」写（2026-11-21）

**为什么**：同一个字段有两套编辑器——节点列表用 `NodeTaintsBulkDialog`（结构化行编辑），节点详情用 `NodeMetadataDialog`（textarea 写 YAML）。两条写路径意味着两套校验、两种错误提示，而且 YAML 路径无法告诉读者 `NoExecute` 会驱逐正在运行的 Pod。截图里的 Effect 字段还被压成两行（「阻止调度并驱逐现有 / 容器组」）。

**做法**：

1. **详情页复用 `NodeTaintsBulkDialog`**，传 `names=[node.name]`。该组件在单节点时已走「只有公共区块、不渲染每节点折叠」的分支，无需为详情页加参数。
2. **`NodeMetadataDialog` 只留标签**。删掉 `kind` 参数与污点的 textarea 分支，避免第三条写污点的路径。
3. **`Select` 触发器加 `whitespace-nowrap`**。根因在共享组件：触发器自身允许换行时，内层 `truncate` 会先换行再截断。修在 `Select` 上，所有长选项下拉一起受益。
4. **Effect 字段 `w-44` → `w-56`**。`尽量不调度（软性限制）` 约需 190px，176px 放不下。
5. **三种 Effect 的文案按「对存量 Pod 的影响」定稿**，因为这才是读者判断的依据：

| Effect | 中文 | 对已经在运行的 Pod |
| --- | --- | --- |
| `NoSchedule` | 拒绝调度（仅限新 Pod） | 不受影响 |
| `PreferNoSchedule` | 尽量不调度（软性限制） | 不受影响，且没有其它节点时仍会调度上来 |
| `NoExecute` | 禁止运行并驱逐 | **会被驱逐**（没有对应容忍度时） |

直译「不执行」是最危险的错法：读者会理解成「Pod 里的程序不运行了」，而它的真实含义是「这里不欢迎你，而且要把你赶走」。中文名里保留「拒绝 / 尽量 / 驱逐」三个动作词，说明里补「存量 Pod 会怎样」。

**被否方案**：
- 详情页保留 YAML 编辑、只改文案。两条写路径的问题不会因为文案变好而消失，且 YAML 里没有位置放每行的说明。
- 把 Effect 说明做成一整段常驻文字。三个 Effect 的说明并列时读者仍要自己对号入座；挂在选项与列表单元格上，读到哪个看哪个。
- 只把 `w-44` 加宽、不改 `Select`。别处长选项仍然会折行。

**何时重新考虑**：若 K8s 新增 Effect 类型，`TAINT_EFFECTS` 与三句说明要一起加；文案表与常量表分开维护时容易漏一边。

**验证**：`node-controls.test.tsx` 断言详情页与列表页打开的是同一个对话框（`node-taints-bulk:surface`）、Effect 三种中文与说明存在、下拉在 176px 下不折行（computed `white-space: nowrap`）。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-47 — 事件原因：中文说明在上，原始 token 留在下面（2026-11-22）

**为什么**：`BackOff`、`FailedScheduling` 这些原因对熟悉 Kubernetes 的人也是缩写，对不熟悉的人等于没写。但只换成中文同样不行：原始原因是读者要粘进 `kubectl describe`、要在搜索框里敲的字符串，把它藏进 tooltip 会打断他正要做的对照。

**做法**：

1. **两行同格**：第一行中文说明（`text-ai-fg`），第二行原始原因（`font-ai-mono text-[11px] text-ai-fg-muted`）。与标签、污点行的「可读名 + 原键」同一形态，读者不需要为同一件事学第二种排版。
2. **目录覆盖集群实际会发出的原因**：以 `kube-server` 的 pod 状态模型为下限，加上节点相关原因（`NodeNotReady`、`NodeNotSchedulable` 等）。实测集群 104 条事件里 17 个不同原因，目录按「见过的 + 文档列出的」取并集，不做无限枚举。
3. **未知原因只显示原 token**。与 `statusLabel` 同一规则：Kubernetes 还在新增原因，臆造一句说明比显示生 token 更糟。
4. **大小写敏感**。原因是 CamelCase 标识符，`backoff` 不是 API 会发的值；折叠大小写会把 fixture 里的拼写错误藏起来。
5. **目录与查找表用契约测试钉住双向一致**：`event-reason-contract.test.ts` 检查「有映射必有文案」「有文案必有映射」。漏一侧在运行时都不报错——要么标签永远不出现，要么单元格回退成 key 本身——所以只能静态检查。

**被否方案**：
- 只显示中文。原始原因消失后，读者没法把界面上的词和 `kubectl` 输出对上。
- 只显示原始原因 + tooltip 中文。tooltip 要悬停才出现，扫读一列事件时等于没有说明；而且这一列的信息密度本来就低，多一行不占额外宽度。
- 在列头放一个「原因说明」链接指向文档。把一次扫读拆成一次跳转。

**验证**：`status-labels.test.ts` 覆盖已知原因的翻译、未知原因返回 `undefined`、大小写敏感；`event-reason-contract.test.ts` 覆盖目录与映射的双向一致，以及 Kubernetes 文档列出的 pod 原因全部在册。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-46 — 污点的键：列表显示可读名，编辑用可搜索的组合框（2026-11-22）

**为什么**：污点的键和标签一样，绝大多数是 Kubernetes 自己写的长串——`node.kubernetes.io/memory-pressure`、`node.cloudprovider.kubernetes.io/uninitialized`。列表里只显示原键时，读者要逐字比对才知道这是「内存压力」；编辑时靠手打，`memory-pressure` 打成 `memorypresure` 不会报错，只会变成一个永远不生效的污点。旧 console 的污点编辑三个字段都是纯输入框，没有这个问题的解法。

**做法**：

1. **可读名复用 `nodeLabels.ts` 的 `FRIENDLY` 表**，不新建一张污点专用的表。污点的键也是人会粘进 `kubectl` 的键，同一个键在标签列表和污点列表里叫法必须一致；两张表迟早分叉（旧 console 的标签卡片与注解卡片已经分叉过一次）。
2. **污点列表的键列改成和标签行同构**：可读名在上（`text-xs` 主色），原始键在下（等宽 11px、次要色、`title`）。未知键只显示原键——给 `dedicated` 臆造一个中文名，加它的人反而认不出来。
3. **编辑器里键是组合框，不是下拉选择**（`AutoComplete`）。污点键是自由文本（`dedicated`、`example.com/maintenance`），做成 `Select` 会让最常见的用法变得无法输入；候选列表只是 Kubernetes 内置键的快捷方式。
4. **候选项显示「可读名 + 原始键」两行**，原始键作为选项值，选中后写入的就是原键。列表宽度用 `contentClassName` 放到 `w-80`——原键独占一行，字段本身 9rem 宽会把每条候选折成三行。
5. **过滤同时匹配可读名和原键**。列表把「内存压力」显示在屏幕上，读者照着打却得到「无匹配项」是自相矛盾的；`AutoComplete` 的默认过滤只看 `value`，所以这里传了自定义 `filter`。
6. **候选列表不带 Effect**。行的 Effect 可能已经是有意的选择，从建议里回填会把它悄悄改掉；每个键通常配的 Effect 写在 `COMMON_TAINT_KEYS` 的注释里。
7. **`AutoComplete` 的过滤改用「本次输入的查询词」，不再用字段当前值**。原实现以 `value` 作查询词：一个已经填了 `node.kubernetes.io/not-ready` 的字段，点开只列出这一条，想换键必须先清空。这是共享组件的缺陷（命名空间选择器同样中招），修在 `AutoComplete` 上。

**被否方案**：
- 键做成 `Select`（含 `searchable`）。选项即约束：`dedicated` 这类自定义键会变得无法输入，而它恰恰是最常见的。
- 候选里只显示原始键。那样列表就退化成「帮你少打几个字符」，读者仍要自己认出 `memory-pressure` 是内存压力。
- 候选里自动填 Effect。见上：会覆盖读者已有的选择，而覆盖是静默的。
- 在 `TaintEditor` 里自己实现一个带下拉的输入框。`AutoComplete` 已经解决过 Radix 弹层「点一下就关」的问题（见 `interaction-regressions.test.tsx`），再造一份就是把那些坑重踩一遍。

**何时重新考虑**：若平台开始支持自定义污点模板（例如「维护模式」一键写入固定键值），候选列表应改为读模板而不是硬编码常量；若 Kubernetes 新增内置污点，`FRIENDLY` 与 `COMMON_TAINT_KEYS` 要一起补。

**验证**：`taint-editor-key.test.tsx` 覆盖任意键可输入、候选两行展示、按可读名过滤、选中写原键、已有值的字段打开完整列表、重复行仍可用；`node-metadata-panel.test.tsx` 覆盖污点列表的可读名 + 原键与未知键原样显示；`packages/ai-kit/test/interaction-regressions.test.tsx` 覆盖 `AutoComplete` 打开时不受字段已有值过滤、选中后查询词被清空。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-44 — 元数据行两列对齐，结构化值折叠（2026-11-22）

**为什么**：第一版把键和值放在同一个 flex 行里 `flex-wrap`，长键换行后把值推到下一行，于是**没有两行的值起点是对齐的**——整块读起来像段落而不是表格。值的形态也没被区分：节点上真实的注解是 `hami.io/node-gpu-info`（2877 字符单行 JSON）和 `hami.io/node-mlu-register`（1359 字符数组），原样渲染时一行铺满整个视口，把键挤出屏幕，且换行后的 JSON 无法阅读。

**做法**：

1. **两列网格**：`sm:grid-cols-[minmax(9rem,16rem)_minmax(0,1fr)]`。左列固定区间、右列取剩余宽度，所有行的值起点相同；窄屏堆叠成单列。左列内可读名称在上（`font-medium`，主色）、原始键在下（等宽 11px、次要色）——可读名是扫读用的，原始键是粘进 `kubectl` 用的，两者都要在。
2. **按值形态渲染**（`valueShape`）：
   - 布尔与空值 → 是 / 否 /（空）。裸 `true` 读起来是机器值；角色标签的空值会显示成悬空的 `key=`。
   - JSON（对象或数组）→ 折叠时一行摘要（`N 个字段` / `N 项`），展开时两空格缩进的多行 `<pre>`，`max-h-72` 内部滚动。
   - 逗号分隔且无空格的清单（`nvidia.com/gpu,nvidia.com/vgpu,…`）→ 折叠时「N 项」，展开时每项一行。
   - 其他 → 短的原样显示，超过 120 字符截断并提供展开。
3. **摘要优先于原文**。折叠态显示的是「有东西，有多少」而不是前 120 个字符——读者第一眼要确认的是「这个节点报了几张卡」，而不是 JSON 的前缀。

**为什么用 120 字符做阈值**：低于约 80 的两行值不值得多一个控件，高于约 200 的折叠行本身就是一堵墙。120 是这两者之间的判断，不是测量值。

**被否方案**：
- 一律 `break-all` 换行。2877 字符的 JSON 会变成几十行，把下面 19 条注解推到两屏之外。
- 一律折叠、不给展开。注解里正是排查时要看的内容（设备清单、准入结果），只能看摘要等于把数据藏起来。
- 用 `Collapse` 组件承载每条注解。那是「多个可折叠区块」的列表形态，这里要的是同一张表里少数行可展开；19 个折叠头比 19 行文本更难扫。

**何时重新考虑**：若注解里出现需要语法高亮的结构化格式（YAML、嵌套多层的 JSON），或需要复制单个值时，给展开区加复制按钮与高亮。

**验证**：`node-metadata-values.test.ts` 覆盖四种形态的判定（含「引号包裹的标量不算 JSON」「带空格的逗号串是散文」）、`prettyJson` 的缩进与失败回退、摘要计数；`node-metadata-panel.test.tsx` 覆盖两列结构与只读注解。mlu370 实测：`hami.io/node-gpu-info` 折叠为「12 个字段」，展开后 4375 字符多行；`hami.io/node-mlu-register` 折叠为「8 项」，展开 1834 字符。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-45 — 列表搜索框的清除按钮由一个共享标签驱动（2026-11-22）

**为什么**：`InputSearch` 只在拿到 `clearLabel` 时才渲染清除按钮，而 45 个用 `schema.search` 的列表宿主里有 38 个没传。缺了它，搜索框看起来是完整的，但输入后只能逐字退格——而同一个页面里的搜索框（节点列表）却有按钮。节点详情的「容器组」「事件」两个页签正是这种情况，且因为它在页签里，很容易被当成「页签自带的另一种样式」。

**做法**：

1. **共享标签放在 `useListRefresh` 的 `filterLabels` 里**，与 `clearFilters` 并列。47 个列表宿主已经在 `...listRefresh.filterLabels` 展开它，加一个字段就全部覆盖，不必逐页补 38 行。
2. **`ResourceList` 给一个兜底默认值**（`schema.labels?.clearSearch ?? '清除搜索'`）。ai-kit 不依赖 i18n，它所有内置文案都是中文字面量（`'搜索'`、`'清除'`），所以兜底与相邻代码同构；宿主传了 i18n 文案就优先用宿主的。
3. **按搜索目标命名**，不写泛化的「清除搜索」：节点列表是「清除按名称或 IP 搜索」，节点详情两个页签是「清除按名称搜索」。用的是既有的 `node.filter.clear` 模板（`清除{title}`），与列表页同一套句式。

**被否方案**：
- 逐页补 38 个 `clearSearch`。漏一个就是又一次「看起来完整但用不了」，而且新页面还会继续漏；`clearFilters` 当初也是因为只有三个页面接了才被提到共享对象里。
- 在 `InputSearch` 里给 `clearLabel` 一个默认值。那样每个调用点都「有」清除按钮，但可访问名全是同一个泛化句子，读者听不到「清除什么」；而且会把「宿主必须提供翻译」这件事藏起来。

**验证**：`search-box-contract.test.ts` 三条断言——`ResourceList` 有兜底默认值、`filterLabels` 提供翻译、扫描全仓不留没有清除标签的列表宿主；`node-pods-tab.test.tsx` 在渲染层断言输入后出现 `node-pods:search:clear`、可访问名为「清除按名称搜索」、点击后值清空且按钮消失。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-48 — 事件原因按目录解释，原始枚举保留在同一格（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21`。

**为什么**：原因列原本直接打印 API 的枚举。`BackOff`、`FailedScheduling` 这类词对熟悉 Kubernetes 的人也很简省，对不熟悉的人则是纯噪声——它们说明不了「发生了什么、要不要管」。而列名「原因」是中文，让整列看起来已经本地化了。

**做法**：
1. 目录（`packages/locales` 的 `event.reason.*`）为每个原因给一句话，例如 `BackOff` → 「反复重启，正在退避重试」。
2. 单元格分两行：**中文说明在上**（正文色），**原始枚举在下**（等宽、次要色）。原始值不藏进 tooltip——读者下一步就是把它粘进 `kubectl describe` 或搜索框，藏起来会破坏这个动作。
3. 目录里没有的原因**只显示原始值**，不臆造说明。Kubernetes 持续新增原因，编一句没见过的比给一个可查的 token 更糟。

**覆盖范围**：68 条，不是「当前集群出现的 17 条」。下限取自后端自己的 pod 状态模型（`kube-server/pkg/models/resources/v1alpha3/pod/pods.go` 的 `containerWaitingReasons` / `containerTerminatedReasons` / `podStatusReasons`），再补节点页会遇到的调度、存储、控制器、服务与节点生命周期原因。只覆盖观测到的那批，下一个新原因就又会裸露。

**为什么目录与查找表是两份文件**：locale 存句子（要翻译、要过键存在性检查），`lib/status.ts` 存映射（要参与渲染）。合成一份要么让 locale 承担逻辑，要么让代码承担文案。代价是可能漂移，所以 `event-reason-contract.test.ts` 双向断言：有映射无文案（会渲染出 key 本身）、有文案无映射（死文案，且掩盖「加句子时忘了接线」）。它还固定了上面那批 Kubernetes 文档原因作为覆盖下限。

**被否方案**：
- 只显示中文、不显示原始枚举。读者无法与 `kubectl describe` 对照，也无法搜索。
- 把枚举放进 tooltip。同上：那正是要复制的东西。
- 把映射写进 locale 文件。文案文件里出现分支逻辑，翻译时容易改坏。

**验证**：`status-labels.test.ts` 覆盖大小写敏感（Kubernetes 原因是 CamelCase 标识符，不是散文）、未知原因返回 `undefined` 由调用方显示原值；`event-reason-contract.test.ts` 三条——双向一一对应、Kubernetes 文档原因全覆盖。mlu370 实测节点两条事件渲染为「节点恢复调度 / NodeSchedulable」与「节点停止调度 / NodeNotSchedulable」。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-49 — 事件表的状态与时间列（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22`。

**为什么**：两列都在「看起来没问题」的状态下错了。状态列打印 `Normal`（列名却是中文），时间列只印绝对时刻——而读者看事件时问的是「这是刚发生的吗、反复多少次了」，不是「几点几分」。

**做法**：
1. **类型走 `eventTypeLabel`**，`Normal` → 正常、`Warning` → 一般告警，取值对齐老 console 的 `EVENT_NORMAL` / `EVENT_WARNING`。
2. **次数并进时间列**，按老 console `EventsMapper` 的格式：只发生一次显示「3 分钟前」；两次显示「3 分钟前（近 5 小时发生 2 次）」；更多次显示「42 秒前（近 3 天发生 9 次）」。括号里的跨度是 `firstTimestamp → now`。
3. 绝对时间放进 `title`。

**为什么类型表不并进 `STATUS_LOCALE_KEYS`**：`Warning` 在那张表里是节点条件的「告警」，事件里的 `Warning` 是「一般告警」。同一个词在两处含义不同，合并会让其中一处变错。`status-labels.test.ts` 有一条专门断言两者不相等。

**为什么次数不单列**：孤立的 `× 9` 说明不了这九次发生在一天内还是一个月内。时间与频次是同一个问题的两面，分开就要读者自己在两列之间做除法。

**被否方案**：
- 时间列只显示相对时间、绝对时间进 tooltip。读者需要「精确到分」时（比如和日志对齐）必须悬停，而这一列本来就窄，放得下绝对时刻。
- 次数保留独立列。见上：两列各自正确、合起来没有信息。
- `Warning` 复用节点条件的「告警」。两处含义不同，见上。

**验证**：`status-labels.test.ts` 覆盖两种类型、大小写、未知值原样返回、与节点条件文案不相等；`time-age.test.ts` 覆盖四种时间粒度、跨度无后缀、未来时间不产生负数。mlu370 实测两行事件渲染为「正常 / NodeSchedulable / 42 秒前（近 3 天发生 9 次）」。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-50 — 显卡表补到老 console 的十列，拓扑按连接速度着色（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23`。

**为什么**：节点页要回答「这台机器上是什么卡、怎么配的」。原来的表只有六列，缺的正是**厂商 / 模式 / vGPU / 核心**——这四项说的就是「怎么配的」，而数据本来就在 `GpuDevice` 上，只是没渲染。拓扑则是一张 `NV12` / `PXB` / `NODE` 的矩阵：准确，但四字母 token 读不出「哪条是高速、哪条是跨桥」。

**做法**：
1. 显卡表补到十列，列名与老 console 的 `GpuCardList` 逐字一致（`核心(已分配/总量)`、`显存(已分配/总量)`、`NUMA 节点`）。
2. 显卡 ID 完整显示：不设 `max-w-*`。表格在十列间分配宽度，上限从来不是约束——`max-w-56` 与 `max-w-64` 都仍被裁切。改用 `whitespace-nowrap` 让列按内容申请宽度，11px 等宽下 36 字符需要 238px。
3. 标题右侧放健康汇总「8 / 8 正常」，与 RDMA 区块同形态（实测两个徽章右边缘都在 x=1999）。
4. 拓扑按**速度等级**着色：NVLink 一种、PCIe 一种、跨 NUMA/插槽一种、对角线一种，配图例；原始 token 留在格子里并作 title。悬停十字高亮、其余淡出到 0.4、命中格 `scale(1.04)`；点击设备名锁定。
5. 拓扑标题改为「节点内显卡互联拓扑」。

**为什么列名用每表独立的键**：`cluster.gpu.detail.*` 同时被显卡详情页的属性行读，那里「核心」「vGPU」是字段名、不是带分配比的列。改共享键会让详情页声称一个它没显示的比值。节点页用 `node.hardware.column.*`，显卡列表页用 `cluster.gpu.list.column.*`。

**为什么拓扑标题不写「GPU / NIC」**：那两类设备是矩阵里**恰好**出现的，不是矩阵的定义。寒武纪或昇腾节点上「GPU」读着别扭；「节点内显卡互联拓扑」在两者上都成立。

**被否方案**：
- 拓扑继续用表格。表格是诚实的第一版，但读者要从四字母 token 反推速度，而这一页的问题正是「哪些卡之间有高速连接」。
- 用可见的组标题而不是只靠图例颜色。试过：标题占约 100px，把七个格子挤到第二行，第二行三个小格上方大片留白，比平铺更难看。颜色 + 形状已足够区分。
- 只覆盖当前节点的连接类型（只有 NVLink 与 PCIe）。`NODE`/`SYS` 在别的拓扑里会出现，不留颜色会在那些节点上退化成一色矩阵。

**验证**：`node-topology.test.ts` 覆盖 NVLink 各版本、PCIe 三型与寒武纪/沐曦私有 token、跨 NUMA、对角线、大小写、空值；`status-labels.test.ts` 覆盖列名键与详情页键不共用。mlu370 实测十列齐全、UUID 完整（367px 无裁切）、拓扑 81 格四色分布（42/10/20/9）、悬停时其余行透明度 0.4。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-50 — 污点的值：列表浮层分三行，编辑器按约定给一行帮助（2026-11-22）

**为什么**：污点用 `key=value:effect` 一个字符串表达三件事，读者要记住哪个冒号是哪一段才能把它拆开——「`node.kubernetes.io/memory-pressure` 是内存压力」这件事，在只有原始串的浮层里要逐字比对才看得出来。编辑时则相反：值字段只是一个空输入框，而 `node.cloudprovider.kubernetes.io/uninitialized` 的值必须是 `true`，填错或留空时云控制器不会匹配，界面上没有任何地方说明这一点。

**做法**：

1. **浮层每条污点分三行**：可读名 + 原始键、值（空则不显示）、Effect（中文 + 原始值）。与「元数据」页签的污点行同构，同一个对象在两个屏幕上的读法一致。
2. **原始键与原始值始终可见**，用等宽小字。它们是 `kubectl describe` 打印的内容，也是读者要粘进工单的内容；换成 tooltip 就把一次扫读变成一次悬停。
3. **未知键不臆造可读名**，与标签、污点列表同一规则。
4. **编辑器按「键的约定」给一行帮助**（`COMMON_TAINT_VALUES`）：空值时先说该填什么、再说缺了会怎样；填对后改成确认句，读者不会一直被要求填已经填好的值。
5. **值本身有可读形式时也说明**（`true` → 是 / `false` → 否），但输入框里保留原始字符串——写进节点的是它，替换掉会让读者以为存的是中文。
6. **没有约定就不显示帮助行**。`dedicated=gpu` 这类运维自定义值既无约定也无译文，多一行只是噪音。

**被否方案**：
- 浮层只显示可读名。原始串消失后，读者没法把界面上的词和 `kubectl` 输出对上。
- 浮层保持单行 `key=value:effect`、只把键换成中文。值和 Effect 仍要靠标点分辨，而且长键会把整行折成两三行。
- 编辑器里用下拉列出「常见键值对」。值的取值空间是自由文本，下拉会把 `dedicated=gpu-7号机` 这类真实用法挡在外面；只对值有**固定约定**的键给提示，才不限制输入。
- 把可读值写进输入框（`true` → 是）。写进节点的是 `true`，输入框里显示别的就是撒谎。

**何时重新考虑**：若 Kubernetes 给更多内置污点定义固定值，`COMMON_TAINT_VALUES` 随之扩充；若平台引入自己的污点模板（例如「维护模式」写入固定键值），值提示应改为读模板。

**验证**：`taint-editor-key.test.tsx` 四条新断言覆盖「空值提示应填 true 与后果」「填对后改为确认」「`dedicated=true` 显示是并保留原文」「`dedicated=gpu` 不给提示」；节点列表浮层在注入三条污点的页面上实测输出三行结构（可读名 / 原始键 / 值 / Effect 中文 + 原始值），`uninitialized` 的值显示为「是」+ `true`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-58 — 污点编辑三修：可清空的键、能滚动的候选、成员集群真的能写（2026-11-22）

**为什么**：三个问题都表现为「控件看起来正常，做了却没反应」，而根因都在共享层，不在页面：

1. 键字段只能逐字退格。`node.kubernetes.io/memory-pressure` 是 40 个字符，换一个键要先按 40 次退格。
2. 候选列表渲染了、`overflow: auto`、`scrollHeight` 469px 而可视区 238px，滚轮却纹丝不动。实测 `defaultPrevented` 在每个 wheel 事件上都是 `true`：Radix Dialog 用 `react-remove-scroll` 在 `document` 捕获阶段锁定页面滚动，凡它判定为「对话框之外」的滚轮事件一律 `preventDefault`；弹层 portal 到 `body`，正落在「之外」。
3. 在成员集群节点上清空污点报「成员集群的节点无法从控制台写入」。这条提示来自 `coreWritePath` 的一道**自己加的**拦截，而拦截依据是两次测错的 URL。

**做法**：

1. **`AutoComplete` 增加 `clearLabel` / `clearAiId` / `onClear`**，有值时在字段内右侧画一个与 `InputSearch` 完全相同的 x 按钮（同一个 svg、同一个 24px 点击区、同一个焦点环），清空后保持候选展开——清空通常就是「换一个」的前半句。按钮 `onMouseDown` 阻止默认，避免点击时输入框失焦把列表关掉。
2. **把 `Select.tsx` 里的 `useScrollLockShield` 抽到 `primitives/useScrollLockShield.ts`，`AutoComplete` 一并使用**。它是在弹层自身上挂捕获阶段的 `wheel`/`touchmove` 监听，锁生效时（`body[data-scroll-locked]`）`stopPropagation`，事件不再到达 `document` 上的锁。抽出来而不是复制：`Select` 与 `AutoComplete` 的弹层是同一类问题，复制就是下一次漂移。
3. **`coreWritePath` 改为真正路由到成员集群**：`/api/clusters/<c>/v1/<rest>`。实测（mlu370，集群 `agent`）：
   - `GET/PATCH /api/clusters/agent/v1/nodes/a100-04` → 200（带 `resourceVersion` 的 merge patch）
   - `POST /api/clusters/agent/v1/namespaces/default/configmaps` → 201
   - `PATCH /api/v1/clusters/agent/nodes/a100-04` → 404（这是当初测的那个 URL）
   - `PATCH /kapis/clusters/agent/resources.../nodes/a100-04` → 405
   旧结论「core 组没有成员集群形态」是从后两个 URL 推出来的；成员段的位置和 `clusterScoped` 对 `/apis` 的处理一样——在 API 根与版本之间。
4. **服务端把 `/kube-frontend/api/clusters` 也转发给 ks-apiserver**（`server/routes.js` 与 `portalMounts.js` 的 `NEW_CONSOLE_API_PREFIXES`）。少这一条，请求落到静态资源，浏览器拿到 `index.html` 当 JSON 解析，界面报「Not Found」而服务端其实能写入——这正是第三次实测里看到的现象。
5. **删掉已不可能触发的错误分支与两条文案**（`node.taints.memberUnsupported`）。留着一个「平台不支持」的提示，比没有提示更糟：它教读者放弃一个本来能用的操作。

**被否方案**：
- 只给键字段加清除按钮，候选列表用 `onWheel` 手动改 `scrollTop`。手动滚动会与触控板惯性、`overscroll` 和键盘操作各打一次架；锁的机制是「事件被半路拦下」，正确的修法是在事件路径上解决。
- 在 `TaintEditor` 里另写一个带清除的输入框。`InputSearch` 已经把这个按钮画好了，第三份实现必然在尺寸、焦点环、可访问名上分叉。
- 成员集群保持只读、让读者去用 `kubectl`。旧 console 在同一个环境里能写；把能用的功能说成不能用，是最难被读者发现的那种错误。
- 只改前端路径、不改服务端转发。本地 dev 直连 ks-apiserver 时看起来是好的，部署后才会 404——这正是本地验证会漏掉的那一层。

**何时重新考虑**：若 ks-apiserver 给 core 组加上 `/api/v1/clusters/<c>/...` 形态，两套路径会并存，需要选一套并删掉另一套；若 Radix 换掉 `react-remove-scroll`（或它改了 `data-scroll-locked`），`useScrollLockShield` 的判据要跟着改，`select-scroll-shield.test.ts` 会先红。

**验证**：`taint-editor-key.test.tsx` 覆盖「一键清空」「清空后候选仍展开」「重复行仍可改」；`interaction-regressions.test.tsx` 覆盖「锁生效时滚轮停在弹层、未锁定时照常冒泡」；`member-cluster-paths.test.ts` 与 `node-resources.test.ts` 覆盖成员写入 URL（`/api/clusters/agent/v1/nodes/a100-04`）；`portalMounts` 断言 `/kube-frontend/api/clusters/...` 属于 API 前缀。浏览器实测（预览构建）：候选列表滚轮后 `scrollTop` 从 0 变 200，清除按钮点击后值为空、按钮消失、列表仍在；部署后在 `agent` 集群节点上清空污点，节点 `spec.taints` 变为空且提示「已更新 1 个节点」。

### GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05 — 反色浮层里的前景色，第二次踩同一个坑（2026-11-22）

**现象**：节点列表「无法调度」徽标的污点浮层，文字与背景几乎同色，看不清。截图里只剩下一片浅蓝，`node.kubernetes.io/unschedulable` 勉强能认出轮廓。

**原因**：`Tooltip` 的 hover 面板是**反色**的——`bg-ai-fg` 配 `text-ai-bg`，深色主题下是浅底深字，浅色主题下是深底浅字。浮层内容如果自己写 `text-ai-fg` / `text-ai-fg-muted`，就是前景色画在前景底上：`--ai-fg` 既是面板底色也是文字色，对比度约 1.1:1。

**为什么是第二次**：第一次踩坑后，`MetricCard.tsx` 的 `MetricTooltip` 上写了一段注释，说「包装在这里，宿主就不会再犯」——但那个函数只是把参数原样转给 `Tooltip`，**没有做任何事**。注释描述了一个不存在的防护，于是下一个人（这次是我）照着「组件库已经处理了」的印象写内容，又踩了一次。

**修法（两层）**：

1. **结构性修复**：`Tooltip` 在内容外再包一层，把 `--ai-fg` 重指向 `var(--ai-bg)`，`-secondary` / `-muted` / `-faint` 用 `rgb(var(--ai-bg) / 0.9 | 0.75 | 0.62)`，`--ai-line` 用 `rgb(var(--ai-bg) / 0.25)`。因为这些 token 的消费形式都是 `rgb(var(--x) / <alpha>)`，换变量即可让**任何**子元素自动适配，调用点不必知道面板是反色的。覆盖必须放在内层元素上：`bg-ai-fg` 本身就是 `rgb(var(--ai-fg))`，在面板自己身上改变量会把底色一起改掉。
2. **契约测试**：`packages/ai-kit/test/tooltip-contrast.test.tsx` 与 `apps/console-next/test/tooltip-contrast.test.ts` 扫描所有 `<Tooltip content={...}>`，任何 `text-ai-fg*` 都失败（扫描前先剥掉注释，否则解释「为什么不能用」的注释会误报）。库内与 app 各一份，因为第二次的错误发生在 app 里。

**为什么不能只靠注释**：这个仓库已经有先例——注释写在那里，问题照样复发。可执行的断言才会失败，注释不会。

**实测**：mlu370 `agent` 集群 `a100-04` 的污点浮层，修复前浅底浅字；修复后面板 `rgb(222,235,246)`、文字 `rgb(11,24,77)`，对比度 **13.83:1**（WCAG AA 要求 4.5:1），次要信息用 `opacity: 0.75` 降级约 8:1。

**同类风险**：任何反色表面都有这个陷阱。`Navigation.tsx` 的折叠提示与 `Toggles.tsx` 的角标也用 `bg-ai-fg text-ai-bg`，它们目前只放纯文本，没有前景色类；若将来在其中加内容，契约测试会拦下。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-62 — 当前值走即时读，趋势单独走范围读（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16`、`AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27`。

**为什么**：监控接口对同一个 `nodes/<node>/pods` 路径返回**两种形状**——带 `last=true` 是即时向量（`data.result[].value = [ts, "v"]`），带 `start`/`end`/`step` 是范围矩阵（`data.result[].values = [[ts, "v"], …]`，没有 `value`）。第一版实现发送范围参数却解析 `value`，于是 200 响应里 174 条序列一条也没读到，四列全渲染成 `-`。这个错误在类型上完全合法，在页面上表现为「没有采集」，是最难被发现的一种。

**做法**：
1. **当前值用 `last=true`**，一次请求取 `pod_cpu_usage|pod_memory_usage_wo_cache|pod_gpu_usage|pod_gpu_memory_usage`。实测同一节点：30 分钟范围 758 KB / 166 KB，即时读小 4.5 倍，而且列表列要的本来就是「现在多少」。
2. **两种形状都接受**（`sampleValue`：优先 `value[1]`，回退 `values.at(-1)[1]`），因为部署上两种都见过；非有限值一律 `undefined`，由列渲染 `-`。
3. **趋势是另一次范围读**，`resources_filter` 只带当前页可见的容器组名字。185 个容器组 × 4 指标 × 1 小时约 760 KB，按页限定后降到几十 KB。
4. **窗口固定为最近 1 小时，页签内不提供时间范围控件**。列表上方的周期选择器会被读成「筛选这些行」，而它只影响四张 40px 的小图——是全页签唯一不作用于列表的控件，也因此是最容易被误点的一个。旧 console 的卡片同样只有一段固定窗口，没有选择器。换周期看趋势属于「监控」页签，那里有覆盖整页的时间范围。
5. **时间范围不能每次渲染重新解析**。`resolveRange` 读 `Date.now()`，放在渲染期会让 `end` 每秒变化、查询键随之变化，趋势查询永不停止。现在没有控件可选，窗口只在切换节点时解析一次（`useState` + effect），与 `ContainerMonitorPanel` 同一处理。

**被否方案**：
- 只用范围读、取最后一个点。能工作，但为了一个当前值下载整段历史，而且每行四条曲线会让列表首屏多等一次大响应。
- 每行一次即时读。185 个请求换同一份数据，且行内请求无法共享窗口。
- 在表格上方放 1h/6h/24h 三个档位（本页最初的做法）。试过之后移除：它让页签多出一个与列表无关的控件，点击后表格一行不变、只有小图重画；而且 `presetRange('6h')` 在共享预设表里没有 `6h`，会静默回退到 1 小时，标签换了窗口没换。周期选择属于监控页签。

**何时重新考虑**：若后端提供按节点的批量即时快照（一次返回 pods + 四指标），当前值这一读可以合并；若监控接口改为只返回一种形状，`sampleValue` 的回退分支可以删掉；若产品要求在本页签看更长周期，应复用监控页签的窗口控件而不是另造一套档位。

**验证**：`node-resources.test.ts` 覆盖即时读的请求形状（`last=true`、无 `start`/`step`）、矩阵解析取最后一点、`NaN` 不变成 0、GPU/显存两列、`podTrends` 的 `resources_filter` 与按 `namespace/pod` 归组、空页不发请求；`node-pods-tab.test.tsx` 覆盖四条迷你趋势、无序列的列不画图、页签内不存在 `node-pods:trend-window`；ai-kit `trend-chart.test.tsx` 覆盖 `height` 默认 96 与指定 40。mlu370 实测（2026-11-22）：`host` / `njc-0f06-ai02-ds4` 的 174 条 CPU、174 条内存、1 条 GPU 与 1 条显存序列全部解析成功，页面 CPU 显示 `420 m` 而不是 `-`；页面停留 4 秒期间趋势请求不重复。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-63 — 指标列是「值 + 行内趋势」，不是四个额外列（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27`。

**为什么**：旧卡片每个读数下面画一条 40px 面积图（`Cards/Pods/Item.jsx` → `TinyArea`）。读者看到的是「多少 + 是不是刚涨上去」，两个信息属于同一个问题。若把趋势拆成独立列，表格宽度会翻倍，而且同一条曲线离开它的数字就失去意义。

**做法**：
1. 四个指标列各自在数值下方渲染 `PodSparkline`（`TrendChart`，`height={40}`、`area`、无坐标轴）。数值与曲线同一格，垂直排列。
2. `TrendChart` 新增 `height?: number`（默认 96，即原 `h-24`）。24 单位 viewBox 只缩放，`vectorEffect="non-scaling-stroke"` 保证线宽不变；默认值不变由单测固定。
3. 无序列时 `PodSparkline` 返回 `null`，不画空图也不画零线——数值格已经说了 `-`，再画一条零线是第二个说法。
4. 页签内没有时间范围控件：曲线固定覆盖最近 1 小时，行内也没有第二个选择器（见 DEC-62 第 4 条）。

**被否方案**：
- 独立「趋势」列放一张复合图。读者要来回对照行与图，而且 20 行的复合图无法分辨是哪个容器组。
- 用数值或进度条替代曲线。这正是迁移指南 §1/§2.4 与坑 47 点名的退化：曲线形态是旧页的视觉基线，不能因为「表格里放不下」就换成数字。
- 给 `TrendChart` 传 `className="h-10"` 覆盖高度。`h-24` 与 `h-10` 的 Tailwind 优先级取决于生成顺序，`twMerge` 也只对同类工具类可靠；高度必须是组件契约，而不是调用点的类名赌博。

**何时重新考虑**：若列表改为卡片或支持行展开，趋势可以回到行下方占满宽度；若一个容器组需要多于四条曲线，行内放不下时应改为展开区。

**验证**：`node-pods-tab.test.tsx` 断言 `node-pods:trend:cpu:<pod>` 存在且 `data-ai-points="2"`、`data-ai-trend-height="40"`，无序列的内存格没有趋势节点；ai-kit `trend-chart.test.tsx` 断言默认 96 与显式 40 两种高度、viewBox 与路径不变。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-64 — 容器列表在行内展开，容器行按旧 console 排布（2026-11-22，两轮修订）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30`、`AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26`。

**为什么**：旧卡片在行内展开容器列表（`Cards/Pods/Item.jsx` → `Cards/Containers/Item`），每行是「图标 + 名称/镜像 + 状态 + 重启 + 端口 + 请求 + 上限 + 日志/终端」。第一版做成弹窗（表格没有展开槽位），第二版改成行内展开但仍用通用表格的列序，容器行被摊成十列、图片与资源各占一列。产品复核两次后定为现在这版：**行内展开**，且**容器行的字段与排布照旧 console**。

**做法**：
1. **`Table` 已有 `expandedRow`，`ResourceList` 透出它**，并新增 `rowClickable` 与 `expandAiPrefix`。`expandOnHover` 保留为可选能力但**没有页面使用**。
2. **点击整行展开**（链接/按钮/输入框除外），再点收起，同一时刻至多一行。行首展开按钮保留给键盘与读屏（`aria-expanded` + 稳定句柄）。
3. **悬停展开被移除**。两个实测原因：展开会把指针下方的行推走，预览在表格里向下跳；而且点击时指针必然还在行上，「悬停开、点击关」让点击看起来是坏的。保留 `expandOnHover` 只是因为它已有实现，任何页面都不要传。
4. **`NodePodContainersList` 是唯一的容器表**，行内展开与弹窗都渲染它。四列：容器、状态、重启次数、端口。容器列两行——第一行是容器图标 + 状态点、名称、**紧接名称的日志与终端按钮**、初始化/探针/生命周期标签；第二行是原因或「镜像：…」。
   - **图标用 sprite 的 `docker`**，不是手绘的横线方块：旧 console 的容器行就是 `Icon name="docker"`，自绘的方框在 14px 时读不出是容器。图标框 28px、图形 18px，比单元格文字大一档，作为行的锚点。
   - **图标垂直居中于整行内容**（`items-center`），不是与第一行顶端对齐：28px 的图形对着 14px 的首行会显得下坠，居中是它作为「整行代表」的正确位置。
5. **不展示请求与上限，也不设操作列**。请求/上限在容器自己的详情页；日志与终端是容器列里的图标动作，放在名称之后——它们作用于**这个容器**，所以属于它的身份，而不是表格末尾一列。
6. **日志/终端是带文字的短按钮**（`secondary`，24px 高，内含图标 + 「日志」/「终端」）。第一版是 `ghost` 裸图标（看不出可点击），第二版是 24px 的图标方块（要点开才知道是什么）。文字直接说明了它打开什么，边框说明它可点击，而 24px 的高度仍能坐在名称那一行上。`sm:min-h-0` 必须显式写上：`sm` 尺寸自带 `sm:min-h-9`，只写 `h-6` 会被它撑回 36px，实测行高因此从 64 涨到 76。
7. **状态原因走目录翻译**。`reason` 是 Kubernetes 的 token（`Completed`、`CrashLoopBackOff`、`OOMKilled`），直接打印会在中文页面上留下一格英文——尤其 `terminated` 且退出码 0 的容器，徽标已经写「已完成」，下一行却是 `Completed`。`containerReasonText` 复用事件原因目录，未知原因回退 token 本身（容器行没有第二行可退）；原始 token 留在单元格 `title` 里，便于与 `kubectl describe` 对照。
8. **镜像不设固定上限**：`min-w-0` + `truncate`，只在超出容器列可用宽度时才省略。原先的 `max-w-[22rem]` 会把本来放得下的引用也截断；不设上限也不会撑宽列，因为 `truncate` 以列的可用宽度为准。完整地址与版本在 tooltip 里。
9. **展开区末尾不放「容器详情」说明**。名称本身就是链接，一句重复的说明只增加高度；它曾用于解释「点名称可进详情」，而链接的样式已经说明这件事。
10. **主列表把状态并入名称列**：状态徽标、kubectl 原因、创建时间放在名称单元格第二行，`容器` 与 `创建时间` 两列随之取消。
11. **项目与容器组 IP 合成一列，上下两行**。两者都是「关于同一个容器组的一小段字符串」——一个容器组只属于一个项目、只有一个主地址——各自独占一列时，每列只有十来个字符宽。叠放后整列只占项目那一行的宽度，且与名称格的两行结构一致：上面是身份，下面是限定它的细节。两行各有句柄，IP 的文本仍只含主地址，`+N` 徽标是它的兄弟节点。列表从七列降到六列。

**被否方案**：
- 只保留弹窗。对比两个容器组的容器要开关两次遮罩，比旧页多一步。
- 项目与 IP 保留两列。各自只放十来个字符，却各占一列的宽度；节点上的项目在同一批容器组里往往还重复出现。
- 项目与 IP 并排一行（`ns · 10.233.x.x`）。一行里两个不同量纲的值要靠分隔符区分，且整列宽度变成两者之和，省不下宽度。
- IP 在前、项目在后。读者按「这是哪个项目的」定位，项目是更粗的那一级；且名称格也是「身份在上」。
- 悬停即展开。见做法 3 的两个实测原因。
- 容器行沿用通用十列表格。图片独占一列、请求与上限各拆 CPU/内存两列，会让一行在 1200px 里横向滚动，而旧行是一行读完的。
- 保留请求/上限两列。它们把这一行推到横向滚动，而这两个数字排查时远不如「状态/重启/端口」常用，容器自己的页面已经完整列出。
- 保留末尾操作列。两枚图标占一整列只为了两个动作，而它们作用于名称所指的容器；放到名称之后，眼睛不必横跨整行。
- 镜像只靠 `title` 属性。原生 tooltip 有延迟、键盘不可达；共享 `Tooltip` 两者都解决。
- 状态原因保留英文 token 并在旁边加中文注释。两行文字比一行翻译更吵，而 `title` 已经承载了原始值。
- 图标动作用 `ghost`。省一个边框，但读者看不出可点击——这正是被指出的问题。
- 图标动作用纯图标方块（`size="icon"` + 边框）。可点击了，但两个字形仍要读者猜「这个开日志还是终端」；加两个字比加一个 tooltip 更直接，且 tooltip 保留给需要完整说明的场景。
- 容器图标沿用自绘的横线方块。省一次 sprite 查找，但 14px 下读不出是容器，而旧 console 用的 `docker` 图形本来就在 sprite 里。
- 镜像固定 `max-w`。宽表里放得下的引用也会被截断，读者被迫悬停才能看全。
- 探针/生命周期用 `Tag`。`Tag` 未从 `@kube-ai-hub/ui` 导出，且密集行里带边框的胶囊会被读成状态；用中性小底色的可悬停文本。

**何时重新考虑**：若单容器组容器数多到一行展开过高（20+），给展开区加最大高度与内部滚动，而不是退回弹窗；若列表改为卡片形态，展开区回到卡片下方。

**验证**：ai-kit `component-capabilities.test.tsx` 覆盖「行内链接不触发展开、其余位置点击切换」；`node-pods-tab.test.tsx` 覆盖六列、项目与 IP 同格且上下排列、名称单元格里的状态/原因/时间、行点击展开与收起、`aria-expanded`，以及容器行的四列、状态点、请求/上限列不存在、镜像带 `truncate`+`min-w-0` 且无 `max-w-`、日志/终端在名称单元格内且为带 `border` 的 `BUTTON`、`CrashLoopBackOff` 翻译为「容器反复崩溃重启」且 `title` 保留原始 token、已终止容器不出现 `Completed`、展开区无 `hint` 节点；`node-resources.test.ts` 覆盖初始化容器就绪与多网卡地址解析。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-59 — 标签列只显示运维分类，筛选走服务端 labelSelector（2026-11-22）
**为什么**：运维用标签给机器分类（池、用途、是否开 vGPU），然后按分类批量操作。列表里看不到标签，就无法「先看分类、再选机器」。但节点标签不能全展示：`agent` 集群每节点 44–47 个，其中绝大多数是 `feature.node.kubernetes.io/pci-10de.present`、`nvidia.com/cuda.driver-version.full` 这类由 Kubernetes、NFD、设备插件写入的硬件事实。

**做法**：
1. **只显示分类标签**，判定是 `nodeLabels.ts` 的前缀 deny-list。排除系统与厂商前缀，也排除 `xpu` / `xpu-vendor` / `xpu-model`——「算力卡类型」列已经给出同一事实，重复显示会让一行里出现两遍同样的答案。
2. **deny-list 而非 allow-list**。未知键**保留**：一个没人预料到的键更可能是运维自己写的，而不是新的系统前缀。失败模式因此是「多一个徽标」而不是「需要看的标签看不见」。
3. **最多三个徽标，超出折叠为 `+N`**，浮层逐行列出全部（含已显示的三个）。浮层用 `Popover` 而不是 `Tooltip`：tooltip 只能悬停、不能滚动，而这里要能滚、能选中、能读原始键。
4. **筛选走服务端** `labelSelector`，不在客户端过滤当前页。服务端 `labels.Parse()` 是完整的 Kubernetes 选择器语义（实测 `labelSelector=lubricant-demo/node-purpose=flash-next-training` 返回 1 条、不存在的键返回 0 条），客户端过滤会在翻页时给出错误结果。
5. **同键 OR、跨键 AND**，同键写成 `key in (v1,v2)`。这是唯一容易写错的地方：重复 `key=v1,key=v2` 是 AND，永远查不到，而症状是「空列表」而不是报错。逻辑集中在 `labelSelectorFor()` 一处，并有单测锁住。
6. **选项按集群发现**，与角色筛选同一模式：运维可以给机器打任何标签，固定清单会让他们的标签在筛选里无法选到。`facets()` 一次 `limit=-1` 同时聚合角色与标签，替代原先只聚合角色的 `roles()`，请求数从 2 降到 1。

**已知限制**：表头「全选」只选**当前页**（`Table.toggleAll` 的既有语义），不是跨页。`agent` 集群 3 台时无感；节点上百、筛出 200 台时读者会以为选中了 200 台而实际只有一页。当前用「已选 N 项」让范围可见，不掩盖。跨页全选是独立改动，需要服务端返回全部匹配的主键或在页面上显式提供「选中全部 N 台」。

**筛选控件挂在「标签」列头**，与「状态」「角色」「算力卡类型」一致：字段自己的筛选就该在那个字段旁边，工具条留给不针对单一字段的控件（行搜索、项目范围）。第一版把它放在工具条，理由是「筛选同时决定批量操作的范围」——但那三个列头筛选同样决定批量操作的范围，理由不成立。

连带一个约束：**该列因此不能设 `hideBelow`**。筛选控件渲染在表头内部，列在窄屏隐藏会连带隐藏筛选，读者就再也无法按标签筛选。表格本身横向滚动，列可以留在窄屏，与同样承载筛选的算力卡类型列一致。

**被否方案**：
- 展示全部标签的前 N 个。系统标签会挤掉运维标签，而前者已经有专属列。
- 筛选留在工具条。与同页另外三个字段筛选的形态不一致，读者要在两个地方找同一类控件。
- 客户端过滤当前页。翻页即错。
- 重复 `key=v1,key=v2` 表达 OR。语义是 AND，查不到且无报错。
- 用 `Tooltip trigger="click"` 代替 `Popover`。它内部确实是 Popover，但样式固定为 `max-w-xs` 与 tooltip 内边距，放不下可滚动的键值列表。

**何时重新考虑**：若运维希望自己挑选「哪几个标签固定在列里显示」（而不是按前缀推断），改为在「显示列」里提供标签键勾选；那时前缀表退化为默认建议而不是唯一依据。

**验证**：`node-label-classification.test.ts` 锁住 13 个系统/厂商前缀被排除、`xpu*` 被排除、未知前缀保留、facets 按使用数排序；`node-label-selector.test.ts` 锁住同键 OR、跨键 AND、空值即存在性、含斜杠的键、去重；`node-label-chips.test.tsx` 锁住空态「-」、三个以内全显示、第四个起折叠、浮层列出全部。mlu370 `agent` 实测：标签列显示 `lubricant-demo/node-purpose=flash-next-training` 与 `vgpu=off`（无系统前缀）；筛选 `node-purpose` 后行数 3→1 且请求为 `labelSelector=!node-role.kubernetes.io/edge,lubricant-demo/node-purpose+in+(flash-next-training)`；再选 `vgpu=off` 得到两键 AND；`+3` 浮层列出全部 6 个标签且可滚动；全选后「已选 3 项」且批量编辑污点可用；1024px 以下该列带 `hidden lg:table-cell` 收起。console-next 509 passed。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-60 — 筛选项由服务端聚合，节点选择器改服务端搜索（2026-11-22）

**关联需求**：`AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29`

**为什么**：NODES-59 的筛选选项是客户端拉全量节点后聚合的。`agent` 集群实测单个节点响应体 **33.9 KB**（44 个标签 + 整个 status），按此推算：

| 节点数 | 单次全量读 | 页面实际发生 |
| --- | --- | --- |
| 1000 | 32.3 MiB | 64.6 MiB（roles + facets 各一次） |
| 10000 | **323.4 MiB** | **646.8 MiB** |

而且这份 JSON 要在主线程 `JSON.parse`，再逐条构造对象、遍历 44 万次标签拼 Map 键。10000 节点下页面会冻结数秒，不是「慢一点」而是不可用。

**做法**：
1. **`GET /nodes/stats` 同时返回 facets**。它本来就从 informer 的对象里统计厂商计数，角色与标签聚合是同一批对象上的另一次遍历，不额外读 API。响应保持扁平数值（`total`/`healthy`/`nvidia`…）不变，另加 `roles` 与 `labels` 两个数组——既有调用方读到的数字一模一样。
2. **角色/标签的排除规则移到服务端**。客户端不再看到单个节点，`worker`/`control-plane`/`master` 的排除只能跟着搬。标签**不过滤**：哪些值得展示是展示层的判断，服务端不该编码它。
3. **结果排序**。Go 的 map 迭代是随机的，不排序的筛选下拉会在每次刷新后重排，无法使用。
4. **facets 失败不影响计数**。计数是主答案且已算出；facets 出错时降级为空选项，统计条仍然正确。
5. **显卡页的节点选择器改为服务端分页搜索**。`ListFilter` 新增可选的 `loadOptions(query)`：存在时选项走服务端（250ms 防抖），面板显示「搜索中…」，`options` 被忽略。节点选择器用它，每次发 `?page=1&limit=50`，有输入时追加 `name`，不再 `pageSize: -1`。
6. **空查询返回第一页，不是空列表**。打开面板看到空框，读者无法判断「没有节点」还是「要先输入」，也不知道节点叫什么；第一页 50 条是列表本身就在做的同一次有界读取，不是全量。
7. **只在面板打开时请求**。筛选控件常驻表头，挂载即拉取会让每次进列表页都发一次没人用的请求；按 `open` 触发、每次打开重取，代价是有界的一页，换来的是刚加的节点立刻可见。

**为什么合并进 `/stats` 而不是新端点**：两者都是「这个集群里有什么」的答案，都从同一批对象派生，新端点意味着再走一遍。用户选择了这个方案。

**被否方案**：
- 新增 `/nodes/facets` 端点。多一次遍历，且与 `/stats` 的缓存/失效生命周期要各管一套。
- 保留客户端聚合，只加节点数上限保护。上限之上仍然不可用，等于把问题推给「别用大集群」。
- 节点选择器继续拉全量、只加超时。323 MiB 不是超时能解决的问题。

**已知限制**：`/stats` 的 facets 遍历的是 informer 里缓存的全部节点（受 `labelSelector` 约束）。10000 节点时这是内存里的一次遍历，毫秒级，但响应体随标签组合数增长——若某个集群有上千种不同标签组合，`labels` 数组本身会变大。届时应改为「按前缀/分页返回选项」。

**何时重新考虑**：若 `/stats` 的 facets 响应超过 ~100 KB，或需要按标签前缀分组展示，改为独立的、可分页的选项端点。

**验证**：`nodes_test.go` 的 `TestListFacets` 锁住计数、角色排除、标签不过滤、排序稳定。前端 `list-filters.test.tsx` 锁住「不发 `limit=-1`」「请求带 `name`」「空查询返回空」「IP 作为副行与搜索关键词」；`gpu-parity.test.tsx` 锁住显卡页节点选择器需要先输入才出现选项。Go `resource` 与 `kapis` 包测试通过。

### GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06 — 控制器拥有的污点：写进去会被几秒内删掉（2026-11-22）

**现象**：在「编辑污点」里选 `node.kubernetes.io/unschedulable`，确认后界面提示「已更新 1 个节点」，刷新后节点上没有任何污点。

**原因**：候选列表里的 10 个键归属不同。实测（mlu370 `njc-0f06-ai02-ds4`，每个键写入后观察 7 秒）：

| 键 | 手动写入后 | 归属 |
| --- | --- | --- |
| `unschedulable` | 被删 | node lifecycle controller（cordon 的实现） |
| `not-ready` / `unreachable` | 被删 | node lifecycle controller（心跳） |
| `memory-pressure` / `disk-pressure` / `pid-pressure` / `network-unavailable` | 被删 | kubelet（按实测状态写） |
| `uninitialized` | 保留 | 云厂商 controller（自己不删） |
| `node-role.kubernetes.io/*` | 保留 | 运维/安装器 |

这 7 个描述的是**节点当前状况**，不是「我要求调度器怎么做」。owner 在协调循环里把不一致的状态改回去，所以手写的值活不过下一轮。真正的 cordon 是设置 `spec.unschedulable: true`，由控制器补上污点——实测 `kubectl cordon` 后污点立刻出现，`uncordon` 后立刻消失。

**为什么界面看不出来**：候选里有、能选中、PATCH 返回 200、界面报成功——四层都「成功」，只有结果不成立。读者没有任何线索判断问题在哪。

**修法**：

1. 候选只留运维真的能加的 3 个键（`node-role.*` 两个 + `uninitialized`）。
2. 输入受控键时，值字段下方改为警示（警示色 + `role="alert"`）：`unschedulable` 指向「停止调度」操作，其余说明由控制器按状态写入、会在几秒内被清除。行上带 `data-ai-state="controller-owned"` 供自动化识别。
3. 提交时整批拒绝并说明是哪条键、哪个节点——让「什么都没写」成为一个可以推理的状态，而不是先写再回滚。

**验证**：`taint-editor-key.test.tsx` 断言候选里不再出现受控键、受控键的行显示警示且 `role="alert"`、`unschedulable` 的提示指向「停止调度」；mlu370 实测候选只剩 3 项，输入 `memory-pressure` 出现警示文案。

**顺带**：节点列表的状态列改为**任何状态**都显示「N 条污点」+ 浮层，不再只在「无法调度」时显示——`dedicated=gpu` 会让普通工作负载避开一个健康节点，只在 cordon 时显示会把这种常见情况藏起来。实测两条运维自有污点：行内显示「2 条污点」，浮层逐条列出 `dedicated=gpu`（拒绝调度）与 `example.com/maintenance=batch-7`（尽量不调度）。

### GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-07 — 对话框关闭必须清空草稿，不能指望父组件卸载（2026-11-22）

**现象**：节点详情页第二次打开「编辑污点」，看到的是上一次的编辑内容。

**原因**：`baseline` 与 `draft` 是对话框自己的 state，设计上「打开时冻结、关闭时丢弃」。冻结是为了让 diff 稳定——读者打字时重算 baseline 会把他刚删掉的污点复活。但关闭时只调了父组件的 `onClose()`，没有清 state；父组件虽然会把对话框从树里去掉，`Modal` 的退出动画期间子树仍在，而 React 对同位置同类型的组件会复用实例，于是第二次打开沿用上一次的 `baseline` 与 `draft`。

同一个 bug 还有第二个表现：保存成功后对话框不关闭，所以「第二次打开」其实就是同一次打开。两处都修了。

**做法**：

1. **`dismiss()` 统一出口**：取消、Esc、遮罩点击、保存成功四条路径都先清 `draft` / `baseline` / `outcomes` / `localError`，再调 `onClose()`。让「关闭」自己保证「什么都没带过去」，而不是依赖父组件是否卸载。
2. **`baseline` 记住它描述的是哪组节点**（`baselineOf`）。批量编辑 A 再改 B 时，节点集变了，旧的 baseline 描述的是另一批对象；比对不一致就整组丢弃重来。
3. **保存成功即关闭**（无失败时）。读者要求改的东西已经改完，停在结果页只是让他关一个没话说的面板；列表背后已经显示新状态。失败与「没有变更」两种保留：前者要列出仍需处理的节点，后者若直接消失会被读成保存成功。

**验证**：`node-taints-bulk.test.tsx` 四条——保存后关闭、失败保留并列出节点名、「没有需要写入的变更」时保留、取消后重开只剩节点真实污点。真实页面验证受阻于 mlu370 的 `ks-apiserver` 正在滚动（登录端点 404），代码路径由这四条断言覆盖。

**补充（2026-11-22，同日复现）**：上面的 `dismiss()` 只解决了 state 残留，没有解决**数据**残留。`staleTime: 0` 仍然允许缓存条目同步满足查询，所以第二次打开时 `isPending` 是 false——`baseline` 用上一次的节点冻结，随后到达的新响应已经没有机会（`baseline` 一旦设定就不再重算），页面也不会显示 loading。修法有三处：① 在 `useQueries` 订阅**之前**用 `queryClient.removeQueries` 清掉该节点的缓存（放在 `useState` 惰性初始化器里，每次挂载执行一次，避免 StrictMode 重复执行丢弃刚到的响应）；② `gcTime: 0`，卸载即释放；③ 增加 `waiting`——任一查询 `isPending || isFetching` 即视为未就绪，用它驱动骨架与 `data-ai-state`，而不是用 `isPending`。`baseline` 的初始化条件也从 `loading` 改为 `settled`（已取到且不在请求中）。mlu370 实测：第二次打开 `data-ai-state` 先为 `loading`，随后 `ready`，行数 0、草稿为空，网络读取计数从 5 增至 6。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-65 — 编辑标签与编辑污点共用一套行编辑器（2026-11-22）

**为什么**：同一个「元数据」页签里的两个编辑入口长得像两个产品。污点是 `TaintEditor`——每行 键 + 值 + Effect + 删除，列表下方「添加污点」，整块套一个 `border-ai-line` 的 section；标签却走 `ResourceForm` 的 `key-value` 字段——表单自己的标签行、表单自己的「添加」行、2 列网格、字段级提交行。读者刚在污点对话框里学会「点下面的按钮加一行」，打开标签对话框却要学第二套。

还有一处功能差异被这套差异掩盖：`key-value` 字段的**键**是等宽小字，值也是等宽小字，而元数据页签里同一个标签的键是「友好名 + 原始键」两行。编辑器和它编辑的只读视图对不上。

**做法**：

1. **新增 `LabelEditor`，行结构与 `TaintEditor` 同形**：`flex flex-wrap items-start gap-2` 的行，键与值各 `min-w-[10rem] flex-1`，删除是 `Button variant="ghost" size="icon"` 的垃圾桶图标（同一个 `Icon name="trash"`），列表下方「添加标签」，重复键在行下方 `role="alert"` 标红。
2. **键与值各占一半，撑满整行**。标签的值经常和键一样长（`nvidia.com/gpu.product` / `NVIDIA-A100-SXM4-80GB`），给键一个窄列只会把值挤到换行。实测（1440px 视口、`size="xl"` 对话框、行宽 828px）：两列各 388px，删除按钮 36px，`306 + 388 + 8 + 388 + 8 + 36 = 1128` 与行右边界一致，中间没有空档。
3. **键是组合框，候选来自 `FRIENDLY` 表**。与污点键同一个理由：节点上的标签绝大多数是平台和运维自己写的（`node.kubesphere.io/...`、`example.com/pool`），封闭列表会让常见情况无法输入；候选只放有可读名的键，每条以「可读名 + 原始键」两行展示，搜索同时匹配两者。候选列表 `w-80`，因为两行内容在窄列里会逐条折行。
4. **值用等宽字体**（`font-ai-mono text-[11px]`），与元数据页签的只读值一致；键用正文字体，因为键位置显示的是可读名在前的那一行。
5. **空列表也显示一行**。否则没有标签的节点打开对话框只有一个「添加标签」按钮，读者要先点一下才能开始输入；有标签的节点却直接落在输入框里。此时「添加标签」把这一行算作第一行（不再叠一行空白），空行在填键之前不进入 record。
6. **删除的键仍以 `null` 发送**（沿用原实现）。merge patch 里「不出现」是「保留」，读者删掉的标签必须显式写成 `null`，否则会以为删掉了、其实还在。
7. **提交前校验键的语法**，把 422 提前成本地一条消息，并指出是哪个键。Kubernetes 的标签键规则（可带一个 `/` 前缀、字母数字与 `-_.`、总长 253）不是读者能从字段本身看出来的。
8. **重复键也在这里拦下**。编辑器对外发的是 record，一个键只能有一个值——两行同名时第二行的值会在提交时无声消失。`LabelEditor` 通过 `onDuplicateChange` 把「当前是否有重复」告诉对话框，提交时若为真则停在原地并说明，而不是写一半。
9. **对话框换成 `size="xl"` + `Alert` + 带边框的 section + footer 按钮**，与 `NodeTaintsBulkDialog` 一致：标题、一句说明、警示条、区块标题与提示、编辑器、底部「取消 / 确认」。删掉 `ResourceForm` 的字段级提交行——一个对话框只有一个确认按钮。

**被否方案**：
- 保留 `ResourceForm`，只给 `key-value` 字段加 `wide` 或改宽度。宽度不是根因；根因是「表单字段」与「行编辑器」是两种交互，改宽度只会得到一条更宽的、仍然像表单的行。
- 让 `LabelEditor` 直接复用 `TaintEditor`（传一个 `hideEffect`）。污点的值带 Effect 列与约定帮助行，标签没有；把两套语义塞进一个组件的开关里，下一次改污点就会顺手改到标签。
- 标签值也上候选（常见值列表）。标签值的取值空间比键更开放（版本号、型号、任意分类名），一份候选表只会让读者以为「只能填这些」。

**何时重新考虑**：若标签与注解都开放编辑，`LabelEditor` 与注解编辑器应合并成一个 `KeyValueEditor`，由调用方声明「键是否有候选」「值是否多行」；若对话框里同时出现两个以上列表编辑区，`size="xl"` 不够用时再考虑分区折叠。

**验证**：`label-editor.test.tsx` 十一条——现有标签成行显示、改已有值、加空行并在填键前保留、空列表加第一条时不叠空白行、候选带可读名与原始键、自由键可输入、删除、重复键标红并指名、空键行说明不会写入、空列表自带一行、重复键上报给对话框；`node-controls.test.tsx` 新增一条「重复键时提交被拒且不发请求，改掉重复后提示消失」，与既有 7 条合计 8 条。浏览器实测（mlu370，`host/njc-0f06-ai02-ds4`）：对话框 896×770，行宽 828，键/值各 388，删除按钮 36，1024 / 1280 / 1440 三档视口下 `scrollWidth - clientWidth` 均为 0；候选列表 58 项、容器 `overflow-y: auto`、滚轮后 `scrollTop` 600；「清除键」点击后值为空；重复键两行各一条 `role="alert"`，提交被本地拒绝并显示「有重复的标签键」，改掉重复后提示消失、对话框仍开着；非法键显示具体键名；取消不写入、重开只剩节点真实标签（18 行、无 `example.com/cancel-test`）；「添加标签」后行数 16 → 17。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-66 — 改值与删行留在页内，新增仍进对话框（2026-11-22）

**为什么**：元数据页签最常见的两次操作是「把这个节点的 `example.com/pool` 从 `training` 改成 `inference`」和「删掉一条临时标签」。两者此前都要打开对话框：一次点击进、在 18 行里找到那一行、改、提交、等刷新、再关掉。对话框存在的理由（选键、去重、键语法）在这两次操作里根本用不上——键没变，也没有新增。

但对话框不能整个搬到页内：**新增**标签要先选键，而键是必须唯一的那一列。页内的行编辑器无法表达「这一行的键和上面那行一样」——record 里一个键只有一个值，第二行的值会在提交时无声消失。这正是 `LabelEditor` 的 `onDuplicateChange` 与提交拒绝存在的理由（DEC-65 第 8 条）。所以分工是：**改值 / 删行在页内，新增与批量整理在对话框**。

**做法**：

1. **标签行多两个控件**：值**下方**的「编辑」文本按钮、行尾的垃圾桶图标按钮（与对话框、污点表同一个 `Icon name="trash"`）。编辑链接放在值下面而不是同一行：值列本身就是两列网格的第二列，同一行再塞一个控件会让长值提前换行，而本来就带「展开 / 收起」的值会出现两个并排链接、分不清哪个是编辑。`self-start` 让它贴住值的左边缘，不横向拉伸。
2. **编辑打开弹窗（`LabelValueDialog`），不是行内输入框**。行内版本把值列换成输入框，并在下面追加「保存 / 取消」，于是编辑时整行变高、下方每一行都被推下去——18 条标签里，读者正在改的那一行会从指针下方滑走，也没法再拿它和上下行对比。弹窗让表格保持静止，并把字段宽度交给弹窗（`md`，字段实测 444px），而不是被值列在 1024px 下压到 218px。风格照「编辑标签」：说明行、警示条、带边框区块（可读名 + 原始键 + 值字段 + 一行帮助）、底部「取消 / 保存」。
3. **值字段是组合框，候选 `true` / `false` / `on` / `off`**。多数标签值是运维自己的词（`training`、`NVIDIA-A100-SXM4-80GB`），列表只能是捷径、不能变成约束，所以字段保持自由输入。之所以要这四个：同一个「是」在 Kubernetes 自己的标签里写作 `true`，在 HAMi 与多个设备插件里写作 `on`，写错不会报错——标签照样写进去，读它的选择器只是从此不再匹配。每个候选同时显示原始拼写与可读词（是 / 否 / 开 / 关），因为写进节点的是前者、读者扫的是后者。`编辑标签` 对话框的值字段用同一份候选。
4. **回车不提交**。弹窗里按回车会被 AutoComplete 当成「选中当前候选项」，而单选弹窗里的回车若同时提交，就会在读者只想从列表里挑一个值时把写操作发出去；提交统一走「保存」，与对话框其余部分一致。
5. **每次打开都重新读节点（`useFreshNode`），写入用这次读到的版本**。节点的 `resourceVersion` 在没人碰标签时也会变：kubelet 按周期重写 `status`（条件、容量、已分配资源），每一次都推进版本。于是页面加载时读到的版本在几秒后就是旧的，用它的 merge patch 会被回答
   `Operation cannot be fulfilled on nodes "…": the object has been modified; please apply your changes to the latest version and try again`。
   编辑污点（`NodeTaintsBulkDialog`）早就因为同一原因重新读取；`useFreshNode` 把同一条规则给到三条标签写入路径（编辑值、删除、编辑标签）。要点：
   - 弹窗**每次打开才挂载**，读发生在打开时，不是页面加载时；先骨架、读到之后才渲染表单，避免读到之前就能提交。
   - 读之前 `removeQueries` 丢掉缓存：`staleTime: 0` 仍会让缓存条目同步作答，那等于把上一次访问的版本交给编辑器，冲突原样复现。
   - 读到的版本冻结成状态（`version`），提交时用它；不读 `fresh.node` 的实时值，避免后台刷新在读者眼前换掉版本。
   - 编辑标签对话框只前移**版本**，`baseline`（哪些键被删的差分基线）保持冻结：换掉它会把读者删掉的标签复活。
6. **409 不是读者的错，也不该丢掉输入**。真发生并发更新时，弹窗保留已输入的值与已编辑的行，立即再读一次节点并把版本前移，弹窗内用一句话说明「本次没有写入，已重新读取，请再提交一次」——同一次打开内再按一次即成功（实测 409 → 重试 200，版本 `…851` → `…861`）。把服务端原文抛给读者、或关闭弹窗丢弃输入，都是把系统的时间窗当成用户的错误。
7. **值未变化时保存不发请求**。merge patch 会推进 `resourceVersion`，一次「打开又保存」的空写会让别的管理员的提交变成 409，而读者并没有改任何东西。
8. **值在本地按标签值语法校验**：≤63 字符、字母数字与 `-_.`、首尾为字母数字、允许空串（角色标签的值就是空）。服务端对非法值回 422 且不说是哪个字段。校验函数 `isValidLabelValue` 与键的 `isValidLabelKey` 一起放在 `nodeLabels.ts`，`编辑标签` 对话框提交前也用它——两份正则迟早会漂。
9. **删除必须确认，且确认框显示 `键=值`**。删除没有撤销，而某些标签是承重的（删掉设备插件写的标签，节点上的卡会变得不可调度）。只问「确定删除吗」无法证明读者点的是想删的那一行；显示 `架构 (beta.kubernetes.io/arch)=amd64` 才能。
10. **写入是一条只带这个键的 merge patch**，带节点自己的 `resourceVersion`：kubelet 拥有 Node 的大部分字段，整对象 PUT 会和它抢。删除写 `null`，不是省略（省略在 merge patch 里是「保留」）。
11. **失败留在弹窗内**，显示服务端原话并保留输入：一次标签写失败不该把整页变成错误页，也不该把读者刚输入的值清掉。
12. **搜索在弹窗编辑期间继续生效**。搜索框在区块头部，编辑只影响一行；把搜索禁用会让人以为整块都锁住了。

**被否方案**：
- 页内也允许新增（底部一行空输入）。键必须唯一，而页内编辑器只能事后发现重复；那时读者已经填了值，冲突处理（保留哪一行、合并成什么）没有不武断的答案。对话框里同样的重复在提交前就标红了。
- 保留行内编辑、只把按钮挪到行内别处。问题不是按钮位置，是「编辑时行变高」本身：只要输入框在行里，18 行列表就必然重排。
- 删除不确认、直接发请求，靠 toast 提供撤销。撤销需要保存被删的值并再写一次，而这两次写之间节点可能已被别人改过；确认框更简单也更诚实。
- 值字段用 `Select` 只允许四个候选。标签值绝大多数是运维自己的词，封闭列表会让常见情况无法输入；这四个是捷径，不是契约。
- 值候选只给 `true` / `false`。HAMi 与多个设备插件用 `on` / `off` 写同一个意思，漏掉它们等于让读者继续猜拼写。
- 沿用页面加载时的 `resourceVersion`、只在 409 时提示「请刷新后重试」。刷新是整页重载，读者的搜索与滚动位置都没了，而「重新读一个对象」本来就是一次 GET；把时间窗当用户错误，等于让每次编辑都赌一次 kubelet 的上报节奏。
- 409 后自动重试写入。自动重试会在读者不知情的情况下把修改落到一个「已经不是他打开时那个节点」的对象上；保留输入、让读者自己再按一次，才保留了「这次写的是我看到的状态」这个前提。

**何时重新考虑**：若页内要支持改键，先解决「键冲突时保留哪一行」，再谈把新增搬进来；若标签数量常态超过 100 条，需要的是分页或虚拟列表，而不是更多行内控件；若候选值需要按标签键区分（例如某个键只接受 `true`），把 `COMMON_LABEL_VALUES` 换成键到候选的映射。

**验证**：`node-metadata-panel.test.tsx` 二十一条——「无保存通道时不渲染行内控件」「点编辑打开弹窗且列表不出现输入框」「弹窗只发一个键的 patch，版本取本次读取而非页面加载时的」「每次打开都重新读取，两次写入各用自己那次读到的版本」「弹窗候选含 true/false/on/off」「非法值不写入且弹窗不关闭」「取消不写入、重开回到节点当前值」「值未变化不写入」「删除需确认且确认框显示键值对」「取消删除不写入」等；`node-controls.test.tsx` 八条，其中「打开时重新读取、409 后保持打开并再次读取，重试使用新版本」一条覆盖冲突路径；`label-editor.test.tsx` 十二条；全量 `console-next` 542 条通过。浏览器实测（mlu370，`host/njc-0f06-ai02-ds4`）：弹窗打开前后 16 行的每行高度数组完全相同、列表内 `input` 数为 0；弹窗 512×429，值字段 444×36，1024 与 1440 两档 `scrollWidth - clientWidth` 均为 0；候选四项为「true 是 / false 否 / on 开 / off 关」；非法值「bad value!」在弹窗内标红且弹窗保持打开；`编辑标签` 对话框的值字段同样弹出四个候选。**冲突路径实测**：打开编辑值弹窗时网络里先出现一次节点 GET（`data-ai-state="loading"` → `ready`），随后从页面外把同一节点改成 `external` 制造并发；提交得到 409，弹窗保持打开、输入仍是 `v2`、显示「本次修改没有写入…请再提交一次」，并立刻再 GET 一次（版本 `…851` → `…861`）；在同一次打开内再按保存得到 200，patch 体为 `{resourceVersion: '194681861', labels: {<key>: 'v2'}}`，随后弹窗关闭、行显示 `v2`。删除同样先 GET（读到的版本 `…834`）再 patch 200。深色主题下逐项核对（[弹窗](/tmp/label-shots/x-dark-dialog.png)、[候选](/tmp/label-shots/x-dark-suggest.png)、[非法值](/tmp/label-shots/x-dark-invalid.png)）。UI 用例 `TC-…-NODES-31` 重写为弹窗流程并实测通过，含「弹窗打开前后每行高度相等」的断言。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-66 — 容器组页签的项目与状态在浏览器里筛选（2026-11-22）

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32`。

**为什么**：一个节点上常常跑着几十上百个容器组，来自十几个项目，其中少数在等待或反复重启。「这个项目在这台机器上有什么」「哪个不是运行中」是读者打开这个页签最先问的两个问题，而此前只能靠搜索框逐字匹配名字。

**做法**：
1. **筛选在客户端做**。该页签的容器组列表是一次分页扫完的（`nodeName` 过滤 + `continue`），响应里已经有每一行的 `namespace` 与 `status`；再发一次带 `namespace=` 或状态参数的请求只会重新下载同一份数据。筛选因此是一次 re-render，不是一次往返。
2. **项目选项来自当前节点的行**，不是集群全部项目：读者要选的是「这台机器上有东西的项目」，列出 200 个空项目只会让选择更慢。按名称排序、可输入缩小范围（`searchable`），因为项目名长且多。
3. **状态选项用客户端词表**（`running` / `waiting` / `terminated`），不是 API 的 `Running` / `Pending` / `Succeeded` 阶段：单元格打印的是同一个值经 `statusLabel` 的结果，读者选的词必须与列里看到的一致。
4. **切换节点或页签即清空两个筛选**：上一台机器的项目名在这台上可能不存在，而事件行没有容器组状态可比。
5. **筛选属于「narrowed」**：`schema.narrowed` 同时看搜索与两个筛选，空结果因此说「没有匹配」而不是「没有数据」，并给出清空搜索与筛选的按钮。
6. **顺带修一个既有缺陷**：`statusLabel` 没有 `terminated` 的映射，处于终止阶段的容器组会打印原始 `terminated`。加筛选时选项与列必须说同一个词，这个缺口才暴露出来。

**被否方案**：
- 服务端筛选。该读接口没有状态/命名空间参数（旧 console 的容器组页签也没有），为两个本地筛选新增后端参数不划算；而且分页扫完后本地筛选是即时的。
- 项目选项取集群命名空间列表。读者要选的是本节点上有的项目，全量列表里绝大多数选项选中后是空表。
- 状态选项用 API 阶段名。`Pending` 与单元格里的「等待中」对不上，选完看到的是同一批行换了词。
- 把两个筛选放在列头上。名称单元格已经承载状态，一个两行标题旁边再挂筛选控件会挤；项目与状态都跨行筛选，属于工具栏。

**何时重新考虑**：若单节点容器组数量增长到需要服务端分页（而不是一次扫完），筛选必须随分页下推到服务端，否则只能筛当前页；若状态词表扩充（例如区分 `CrashLoopBackOff`），选项需要跟着改并同步 `statusLabel`。

**验证**：`node-pods-tab.test.tsx` 三条——项目选项来自本节点的行且选中后只剩该项目的行、状态选项为三个且选中后只剩已终止的行、无匹配时显示「没有匹配」并可清空；`status-labels.test.ts` 覆盖 `terminated` 的翻译。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-61 — 健康指标改称「健康比例」，环内放百分比（2026-11-22）

**为什么**：节点列表与边缘节点列表的健康格把**比值**画在环里（`1/1`、`12/16`），把百分比放在值列。这套形状在节点多的时候会坏：`9999/10000` 是 10 个字符，塞进 40px 的环里必须把字号降到 9px，再大就溢出，读起来像渲染故障。

**做法**：与显卡列表的健康格统一——

1. **标签改为「健康比例」**（`node.stats.health` 中英同步改；英文 `Healthy ratio`），与 `cluster.gpu.health` 同名。
2. **值列放比值** `healthy / total`（`1 / 1`），读者一眼看到具体数量。
3. **环内放百分比** `100%`。百分比最多四个字符，任何规模都放得下。
4. **删掉 `healthRatioLabelSize`**。它存在的唯一理由是让比值挤进环里，比值搬走后没有调用点。两个页面各有一份，一起删。

**为什么不让环自适应字号**：字号降到 9px 后仍然会溢出（`99999/100000` 12 个字符），而且同一排格子里出现 9px 与 11px 两种字号，基线对不齐。换指标而不是换字号，问题从根上消失。

**为什么标签叫「比例」而不是「健康率」**：值列现在显示的是比值（`1 / 1`），不是比率（`100%`）。叫「健康率」而显示 `1 / 1` 是名实不符；「健康比例」同时容纳比值与百分比两种读法，也与显卡页一致。

**被否方案**：
- 环内放比值、值列放百分比，只把字号调小。见上：调小也放不下，且破坏基线。
- 只改节点列表、不改边缘节点列表。两页同一格形态不一致，读者会以为含义不同。

**何时重新考虑**：若将来要在环里显示更多信息（如「3 类异常」），应改为环外标签而不是挤进环内。

**验证**：本地 `pnpm dev` 实测节点页：标签「健康比例」、值列 `1 / 1`、环内 `100%`；边缘节点页标签与值列同形态（host 集群无边缘节点时 `0 / 0` 走图标分支，不画环）。console-next 586 passed。
