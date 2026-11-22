# 集群级容器组 · 技术方案（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/cluster-pods.md)

## 概述

跨项目容器组列表：四态统计带、八列列表（含两个资源聚合列）、项目范围与状态筛选，以及写回行自身命名空间的两个行操作。

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08

## 设计目标与非目标

目标：一屏回答「集群里跑着什么、有没有卡住的」，并能进到对象或直接处理它。非目标：容器组创建、就地重启、其余 7 类工作负载的集群页。

## 关键约束

- `GET /kapis/resources.kubesphere.io/v1alpha3/pods`（无 namespace 段 = 跨项目；有段 = 该命名空间）。
- 状态筛选走 kapis 的 `status=` 过滤键，取值是服务端 `getPodStatus` 的 `statusType`：`Waiting|Running|Completed|Error`。**不支持的键会静默返回空页**，所以筛选值只能来自这一张表。
- 项目 → workspace 需要额外读一次命名空间列表（`kubesphere.io/workspace` 标签）。
- 写操作走 `/api/v1`（主集群）或 `/api/clusters/<c>/v1`（成员集群），由 `coreWritePath` 生成。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01 — workspace 由命名空间标签反查

**为什么**：Pod 对象没有 workspace 字段，而新控制台的项目详情链接必须带 workspace 段。一次读入命名空间列表（≤500）建索引，比每行再查一次便宜，也比猜 `public` 正确。
**被否方案**：链接只带项目段。新控制台路由没有这种形态，会落到 Not Found。
**何时重新考虑**：后端提供 projects→workspace 的批量接口时。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02 — 与项目级 Pod 页共用同一套列语义

**为什么**：节点、Pod IP、状态的取值与项目页完全一致（同一 `toWorkloadSummary`），避免两处字段口径分叉；差异只有多一列「项目」和链接的前缀。
**被否方案**：另写一个集群版 mapper。两份映射迟早会不一致。
**何时重新考虑**：集群版需要字段裁剪时。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03 — 复用列表刷新入口

**为什么**：`ResourceList` 已有带进行中状态的刷新按钮；通过当前查询的 `refetch` 保留搜索、排序和页码，也避免重复实现控件。
**被否方案**：刷新整个页面；它会丢失当前列表条件。
**何时重新考虑**：接入可靠的服务端 watch 后，重新评估手动刷新与实时更新的关系。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04 — 共享分页状态与受限占位

**为什么**：`useResourceListState` 管理每页条数，切换时同步回第一页并清空选择；查询键和请求同时包含 pageSize。
分页使用 ai-kit 的现有控件，档位沿用旧版 10/20/50/100，默认保留新 UI 的 20。搜索输入绑定原始 keyword，
查询绑定防抖后的 search。仅同一集群内条件变化保留上次数据；区域 `aria-busy` 与刷新按钮状态标记等待。
跨项目同名对象的 React 行键包含命名空间，已有自动化行句柄保持兼容。
**被否方案**：只更新分页器、不更新查询键；缓存会返回旧档位结果。无条件保留旧数据会把别的集群对象展示到当前页。
**何时重新考虑**：接口改为游标分页时，移除不被支持的档位和跳页入口。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05 — 状态列改用服务端四态，而不是客户端三态

**为什么**：`statusType` 的取值必须与筛选发送的字符串同属一套，否则「已完成」筛选会列出徽标写着「已终止」的行。
`kube-server` 的 `pods.go` 把原因映射成 `Waiting/Running/Completed/Error`，客户端 `podStatus()` 的三态
（`running|waiting|terminated`）是另一套词表——两者并存会让筛选看起来坏了。

实现上把四态分类放进 `api-client` 的 `podStatusType()`，逐分支对齐服务端的 `statusType` 计算：
`Completed` → 已完成；`Succeeded` 在 `Ready` 条件的原因不是 `PodCompleted` 时仍算等待（服务端同样判 Waiting）；
`Running` 但 `Ready` 条件非 True → 等待中；`Failed`/`Error`/`OutOf*` → 错误；其余 → 等待中。

**条件类型是 `Ready`，不是 `PodReady`** —— `corev1.PodReady` 的字符串值就是 `"Ready"`。这一点实现时写错一次，
后果是 Succeeded 的容器组被显示成「等待中」、运行中但未就绪的被显示成「运行中」，由本页 mapper 单测抓出。

**被否方案 A**：把客户端 `podStatus()` 改成四态。它被项目页、节点页签与 GPU 面板共用，改词表会让那三处
的筛选值一起变化，属于跨页返工；保留三态、另加 `statusType` 字段是更小的改动面。
**被否方案 B**：状态列显示原始 `status.phase`（`Succeeded`/`Running`）。英文枚举夹在中文表头里，且与筛选值无关。
**何时重新考虑**：服务端改为返回已本地化的状态词时，前端这张表可以退化成直传。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06 — 统计带用四个 `limit=1` 读，不用全量扫

**为什么**：四个计数只需要 `totalItems`。全量读（`limit=-1`）在主集群是 2.1 MiB / 2.0 秒，
在 10000 个容器组的集群上会到百 MiB 级并在主线程解析；四个 `limit=1` 读在同一集群上共 1.1–1.5 秒，
且每个都是常量大小的响应。

实测（mlu370，2026-11-22）：`host` 单状态 0.25–0.49 秒；成员集群 `agent` 单状态 2.5–7.8 秒。
因此统计带是**独立查询**，失败只影响自己（该格显示 `-`），不阻塞表格；`staleTime` 30 秒，
不随列表翻页重取；但它**跟随项目范围**，否则四个数字与下面的表格对不上。

**被否方案 A**：从列表响应推算四项计数。服务端只回当前页，推算出来的是「本页各状态数量」，不是全集群。
**被否方案 B**：`limit=-1` 一次读全量再本地分组。见上面的体积与解析成本；成员集群上还要多等一次完整往返。
**何时重新考虑**：服务端提供按状态聚合的计数端点时，一次读替换四次。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07 — 资源列在 mapper 里聚合，单位在渲染时补

**为什么**：`podResourceLines` 已经在项目页的容器组详情里用（含初始化容器、按资源求和），
列表与详情共用同一个函数才能保证「列表说 1 核、详情说 1 核」。求和结果落在 `WorkloadSummary.requests/limits`，
每行带 `key`（原始资源键）供页面查集群表。

单位处理分三层，各管一件事：
- `formatQuantity` 把字节和换算成**能整除的最大二进制单位**（`1024Mi` → `1Gi`，`1500Mi` 保持 `1500Mi`），
  这是旧 console 的显示口径，也是 `kubectl` 的口径；
- 单元格补上 CPU 的「核」与加速卡的「卡」，因为裸数字 `CPU: 1` 会被读成 1 毫核或 1 卡；
- **加速卡按集群自己的 `gpu.kinds` 解析**，而不是从键名猜。

**为什么必须查表而不是截键名**：本集群的 GPU 资源是 `cambricon.com/mlu370`，`displayResourceName`
把它截成 `mlu370`——一个既不知道是哪家、也不知道是卡还是别的什么的词。旧 console 同样靠
`supportGpuTypeMetadata`（即这份表的服务端形态）来取名和取单位，而这份元数据在新前端的部署配置里
**并不存在**（`/api/config` 只有 `documents`），所以只能读 kapis 的
`config.kubesphere.io/v1alpha2/configs/gpu/kinds`。实测该端点返回 200 且含本集群的 `MLU370`。

同一张表还带 `memoryName` / `vcoresName` / `memoryUnit`，这是显存子资源能被正确显示的唯一依据：
`cambricon.com/mlu.smlu.vmemory: 50` 是**占比**（`memoryUnit: %`），不是 50 MiB，也不是 50 张卡。

**单元格只显示型号**：平台给的 `displayName` 是 `MLU370 - Cambricon/寒武纪`，140px 的单元格里会截成
`MLU370 - Camb…`，读起来像坏字符串；补上厂商写成「型号（厂商）」——`MLU370（寒武纪）`——又比它修饰的
数值还长，同样放不下。资源列本身窄，且一张卡在同一行里只出现一次，所以单元格只留型号 `MLU370`；
厂商与完整 `displayName` 放进 `title`，需要确认是哪家的时候悬停即可。

**加载期不显示原始键**：`gpu.kinds` 是独立读，比容器组列表慢；先印原始键再换成卡名，是同一个格子
在两个答案之间闪一下。加载中该行渲染骨架，CPU/内存不受影响照常显示。

**被否方案 A**：固定用 Mi 输出内存。旧页写 `1Gi` 时列表写 `1024Mi`，同一对象在两个页面显示不同的数。
**被否方案 B**：把 `displayName` 整段显示。节点页的列够宽可以，140px 的列表列不行（见上）。
**被否方案 C**：内置一份厂商表。运营在 installer 里加一个厂商，内置表就会静默过期并叫错名字。
**被否方案 D**：单元格写「型号（厂商）」`MLU370（寒武纪）`。这是最初的写法，比整段短、比裸型号信息全，但
`MLU370（寒武纪）: 2 卡` 仍长于它修饰的数值，资源列本来就只有约 140px，两列并排后更容易截断；而一张卡
在一行里只出现一次，型号已足够区分，厂商只用于确认归属，放进 `title` 更合适。
**何时重新考虑**：资源列改为可下钻的浮层时，完整 `displayName` 直接放在明细里。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08 — 行操作写入行自己的命名空间

**为什么**：本页的列表没有自己的命名空间（跨项目读的意义就在这里）。用页面的空 namespace 构造写请求，
会得到 `/kapis/.../pods/<name>`——一个没有 `namespaces/<ns>` 段的集合路径，服务端回 404/405，
读起来像「对象不见了」。所以每个写操作都从行取 namespace，批量删除按 namespace 分组后逐个提交，
让部分失败能落到具体项目上。

**被否方案**：把行操作交给项目页处理（跳过去再操作）。多一次跳转，且集群页最常见的用法就是清理卡住的对象。
**何时重新考虑**：服务端提供跨命名空间的批量删除端点时，可以合并成一次请求。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-09 — 删除后补两次重取，等 informer 缓存翻转

**为什么**：kapis 的列表由 informer 缓存提供，删除后缓存约 1 秒才翻转。实测（mlu370，2026-11-22）：

| 时刻 | `/api/v1/.../pods/<name>` | kapis 列表首行 |
| --- | --- | --- |
| 删除前 | 200 | 该对象 |
| 删除后 +0 s | 404 | **仍是该对象**（total 186） |
| +0.5 s | 404 | **仍是该对象** |
| +1 s | 404 | 已消失（total 185） |

只失效一次查询，重新读到的就是这份旧数据——读者删掉的那一行还在屏幕上，看起来像删除没生效。
所以在删除成功后 1.2 秒与 3 秒各补一次失效重取。两次都是 `limit=20` 的小读，且只在写之后发生。

**被否方案 A**：删除后在客户端本地剔除该行。会与随后的服务端分页错位（第 2 页补不上一行）。
**被否方案 B**：一直轮询到消失。多数删除一秒内就完成，长轮询是给正常路径付异常路径的代价。
**何时重新考虑**：服务端改为删除后同步失效缓存，或提供 `?resourceVersion=0` 之类的强一致读时，可以去掉这两次。

## 系统现状

老 console：集群 → 工作负载 → 容器组，列为名称 / 状态 / 节点 / 容器组 IP / 资源上限 / 资源预留 / 更新时间，
行操作是编辑 YAML 与删除，工具栏有「全部项目」选择器，状态筛选四项（等待中 / 运行中 / 已完成 / 错误）。
本页迁移这一页；其余 7 类同模式，按后续轮次补。

## 仓库落点

- 页面：`apps/console-next/src/pages/cluster/ClusterPodsPage.tsx`
- 路由：`routes/kube-frontend.clusters.$cluster/pods/`
- 注册：`areas/registry.ts`（集群工作负载分组）
- 映射：`packages/api-client/src/pods.ts`（`podStatusType`、`podResourceLines`、`podConditions`）
- 列表行：`packages/api-client/src/workloads.ts`（`WorkloadSummary.statusType/requests/limits/podConditions`、`workloadsApi().statusCounts`）
- 共享筛选：`components/projects/useProjects.ts`（`useProjectFilter`）

## 对外契约

| 用途 | 路径 |
| --- | --- |
| 容器组（跨项目 / 单项目） | `/kapis/resources.kubesphere.io/v1alpha3/pods[?namespaces/<ns>]` |
| 状态计数（四次） | 同上，`?limit=1&status=Waiting\|Running\|Completed\|Error` |
| 命名空间（取 workspace） | `/kapis/resources.kubesphere.io/v1alpha3/namespaces` |
| 加速卡元数据（卡名与单位） | `/kapis/config.kubesphere.io/v1alpha2/configs/gpu/kinds` |
| 删除 / 更新 | `DELETE\|PUT /api/v1/namespaces/<ns>/pods/<name>`（成员集群 `/api/clusters/<c>/v1/...`） |
| 实时（仅主集群） | `GET /api/v1/pods?watch=true` |

## 不变量

1. 首页行数 = min(pageSize, total)，默认 pageSize=20。
2. 项目列 = 对象命名空间；名称链接含 workspace 段。
3. 状态列的词与筛选值同属 `Waiting|Running|Completed|Error` 一套。
4. 四项计数各自独立降级：失败显示 `-`，不显示 0。
5. 所有写请求的路径含该行自己的 `namespaces/<ns>` 段。
6. 加速卡的显示名与单位只来自 `gpu.kinds`；查不到时保留完整资源键，不猜。

## 已知坑

- **registry 的 path 必须是单段**：`workloads/pods` 会被契约检查判为带 area 段；用 `pods`。
- **筛选键不支持会静默返回空页**：kapis 把每个未识别的查询键当作 filter，匹配不到就返回空列表。状态值只能来自服务端词表。
- **`Ready` 不是 `PodReady`**：`corev1.PodReady` 的字符串值是 `Ready`，按 `PodReady` 匹配永远拿不到条件。
- **成员集群的 watch 不在 kapis 上**：kapis 对 `?watch=true` 返回普通列表，成员集群的核心组走 `/api/clusters/<c>/v1`。
- **统计带不能等列表**：成员集群单状态读 2.5–7.8 秒，把它串在列表前面会让整页等到十秒。
- **页面句柄与 URL 段不同名**：URL 是 `pods`，surface 句柄是 `cluster-pods:surface`；测试里用 `open_pods()`，不要 `open("pods")`。
- **加速卡的显存不是容量**：`cambricon.com/mlu.smlu.vmemory: 50` 的 `memoryUnit` 是 `%`（占比），按 Mi/Gi 解析会得到 50 字节级的荒谬值。
- **`/api/config` 里没有 GPU 元数据**：新前端的部署配置只返回 `documents`；卡名与单位必须读 `configs/gpu/kinds`。

## 测试与可观测

用例：`tests/ui/specs/kube-frontend/cluster-management/TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-0{1..8}.yaml`
单测：`apps/console-next/test/cluster-pods-page.test.tsx`、`packages/api-client/test/pods.test.ts`（`podStatusType` 七个分支）
可观测点：`cluster-pods:surface`、`cluster-pods:stats`、`cluster-pods:status:<name>`、`cluster-pods:name:<name>`、
`cluster-pods:node:<name>`、`cluster-pods:requests:<name>:<resource>`、`cluster-pods:filter:project`、`cluster-pods:filter:status`。

## 后续改进

- 其余 7 类工作负载的集群页。
- 计数端点（一次读替代四次）。

## 验收用例

- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08

## 本轮验证落点

- 页面与钩子单测：`apps/console-next/test/cluster-pods-page.test.tsx`（统计带、状态词、资源列、写入口）、
  `apps/console-next/test/cluster-list-controls.test.tsx`（分页档位与刷新）。
- mapper 单测：`packages/api-client/test/pods.test.ts`（`podStatusType` 与服务端七个分支对齐、内存单位提升）。
- 稳定句柄：`cluster-pods:stats`、`cluster-pods:stats-retry`、`cluster-pods:status:<name>`、
  `cluster-pods:conditions:<name>`、`cluster-pods:requests|limits:<name>:<resource>`、`cluster-pods:filter:project`、
  `cluster-pods:filter:status`、`cluster-pods:bulk-delete`、`cluster-pods:page-size`。
- 截图：`/tmp/cluster-pods-shots/`（1600 / 1280 / 1024，含统计带、状态筛选、行菜单）。
