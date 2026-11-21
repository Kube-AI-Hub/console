# 显卡详情 · 技术方案（L3）

## 概述

单卡详情页由三部分拼成：一个读卡的查询、一个读所属节点的查询、一个读卡级指标的查询。页面的形状
（左属性列 + 右页签）与节点详情页一致，指标块与拓扑矩阵直接复用节点页的组件。

## 关联需求

- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01`
- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02`
- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-03`
- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-04`
- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-05`
- `AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-06`

## 设计目标与非目标

**目标**：旧页的每一项属性、每一个页签、每一张图都有落点；与节点详情页共用组件与视觉语言；
未知、零、未上报三种「没有数字」分开表达。

**非目标**：不新增后端接口；不做卡级事件；不做卡级 vGPU 模式切换。

## 关键约束

- GPU 不是 Kubernetes 对象。它没有事件流，也不能被单独 `kubectl get`；一切「卡级」信息都来自节点上报。
- 卡级字段与节点级字段口径不同，尤其显存：`GpuDevice.memoryTotalMiB` 是**单卡**容量，
  `NodeDetail.nodeInfo.gpuMemoryTotalMiB` 是**该节点全部卡之和**。混用会让一张 24 GiB 的卡显示 192 GiB。

## 方案决策

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01：属性区放在页签之外，与节点详情页同构

- **备选**：① 属性放第一个页签内（迁移前的新版做法）；② 属性在左列、页签在右列（旧页做法）。
- **选定**：②
- **原因**：属性是「这张卡是什么」，页签是「这张卡在做什么」。放在页签内，读者比较两张卡时要来回切页签
  才能看到第二张的型号；放在左列则切换页签时属性始终可见。节点详情页已经是这个形状，两个详情页读起来
  应当像一个产品。
- **被否方案**：① 省一列宽度，但把「始终可见」变成了「要切回去看」。
- **何时重新考虑**：属性项多到一列放不下（超过约 20 行）时，改成两列或折叠分组。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02：节点级四项单独读节点，不复用卡接口

- **备选**：① 让 GPU 接口顺带返回 `nodeInfo`；② 页面再读一次节点。
- **选定**：②
- **原因**：① 要改后端契约，且这四项与卡无关（同一节点上八张卡的驱动版本相同，重复八次是浪费）；
  ② 用已有的节点读，与节点详情页共享 queryKey `['node-detail', cluster, name]`，两个页面之间切换时
  直接命中缓存。
- **被否方案**：① 契约变更成本远大于一次缓存命中的读。
- **何时重新考虑**：若后端开始按卡返回驱动版本（例如同一节点混插不同代卡），则卡接口应当带上它。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-03：拓扑矩阵复用 `NodeTopology`，用序号高亮当前卡

- **备选**：① 为显卡页写一个只画本卡的简化图；② 复用节点页矩阵，把当前卡高亮。
- **选定**：②
- **原因**：互联关系的意义在于「和谁连」，只画一张卡回答不了这个问题。`NodeTopology` 已经带
  cross-highlight、link kind 图例与 tooltip，三厂商 token 都覆盖。
- **关键细节**：矩阵的设备名来自 `gpuTopology` 的对角线（`GPU0` / `MLU0`），由 `topologyRows` 归一；
  页面用 `GPU<index>` 匹配。匹配不到时不强行点亮，读者仍可点击。
- **被否方案**：① 简化图省一次数据依赖，但把「互联」这个信息本身删掉了。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-04：容器组列集对齐节点详情页，不照抄旧卡片

- **备选**：① 保持迁移前的四列（名称/项目/状态/节点）；② 补到七列，对齐节点详情「容器组」页签。
- **选定**：②
- **原因**：旧页的卡片展示了就绪数、Pod IP、创建时间；表格只画四列会让读者为了找「哪个 Pod 占着这张卡」
  而逐个点开。列集与节点详情页对齐，两处对同一批 Pod 的读法一致。
- **不补 CPU/内存列**：那需要额外一次 `podMetrics` 读，而旧页卡片上的 CPU/内存是展开态小图，不是列。
  为两列数字多一次全量读不划算。
- **何时重新考虑**：若读者反馈「要在这张表里比较资源占用」，再加那次读。

## 系统现状

### 数据流

```mermaid
flowchart TD
  Route["/clusters/$cluster/gpus/$name"] --> Card["gpusApi.get(uuid)"]
  Card --> Device["GpuDevice: uuid/index/model/vendor/numa/mode/memory/core/vgpu"]
  Card --> NodeName["device.node"]
  NodeName --> NodeRead["nodesApi.get(name)"]
  NodeRead --> NodeFacts["nodeInfo: driver/engine/splitCount + gpuMode + gpuTopology"]
  Device --> Sidebar["GpuInfoSidebar"]
  NodeFacts --> Sidebar
  Device --> Overview["GpuOverviewPanel"]
  NodeFacts --> Overview
  Overview --> Metrics["rangeMetricsApi.gpuCard(gpu_uuid)"]
  Overview --> Topo["NodeTopology(gpuTopology)"]
```

### 关键模块职责

| 文件 | 职责 |
|---|---|
| `GpuDetailPage.tsx` | 路由参数、两个读、页签切换、错误与「卡不存在」分支 |
| `GpuInfoSidebar.tsx` | 左侧属性区，九项卡字段 + 四项节点字段（条件渲染） |
| `GpuOverviewPanel.tsx` | 运行状态页签：摘要三卡、五指标切换 + 曲线、拓扑 || `GpuPodsPanel.tsx` | 容器组页签，按 `gpuUuid` 过滤，七列 |
| `GpuMonitorPanel.tsx` | 监控页签，五指标各一张图 |
| `gpuFormat.ts` | `formatGpuMemory`（MiB）与 `gpuMemorySampleGib`（字节）两个换算，刻意分开 |

## 仓库落点

- `kube-frontend/apps/console-next/src/pages/cluster/GpuDetailPage.tsx`
- `kube-frontend/apps/console-next/src/pages/cluster/GpuInfoSidebar.tsx`（新增）
- `kube-frontend/apps/console-next/src/pages/cluster/GpuOverviewPanel.tsx`（新增）
- `kube-frontend/apps/console-next/src/pages/cluster/GpuPodsPanel.tsx`
- `kube-frontend/apps/console-next/src/pages/cluster/GpuMonitorPanel.tsx`
- `kube-frontend/apps/console-next/src/pages/cluster/gpuFormat.ts`
- `kube-frontend/packages/locales/src/index.ts`（`cluster.gpu.detail.*` 新增六键）
- 无后端改动。

## 对外契约

- 卡读：`GET /kapis/gpu.kubesphere.io/v1alpha1/gpus?uuid=<uuid>&cluster=<c>` → `items[0]` 或 `null`。
  `null` 是「这张卡不再被上报」，不是失败。
- 节点读：与节点详情页同一接口、同一 queryKey。
- 指标：`GET /kapis/.../nodes/<node>?metrics_filter=<5 个>&gpu_uuid=<uuid>`。
  `gpu_card_memory_usage` 的单位是**字节**。

## 不变量

- 左侧属性区在页签之外，任何页签切换都不卸载它。
- 摘要卡的分母为 0 时值必须是 `-`，不能是 `0%`。
- 除「运行状态」外的页签在首次点开前不发请求。
- 显存样本只在 `gpuMemorySampleGib` 一处换算；两个面板都调它。

## 已知坑

### GOT-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01：显存指标的单位是字节，不是 MiB

`gpu_card_memory_usage` 返回字节。按 MiB 处理（`/1024`）得到 `11868160.00 GiB`，
按「已是 GiB」处理则显示 `12152995840.00 GiB`。正确值是 `12152995840 / 1024³ = 11.32 GiB`，
与摘要卡的 `0 GiB / 24.00 GiB` 对得上。**两张卡的单位不同**：卡清单 `gpuMemoryTotalMiB` 是 MiB，
指标样本是字节。改这块时先拿一张已知容量的卡对账。

### GOT-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02：指标卡与曲线是两次取值，都要换算

曲线用的 `points` 与指标卡上的 `last` 是分别从原始序列取的。只改其中一处会让卡上显示 `11.32 GiB`
而曲线纵轴仍是 `12152995840`——看起来像两个不同的指标。

### GOT-L3-CLUSTER-GPU-GPU_CARD-DETAIL-03：`nodeInfo.virtualCardMode` 不存在

API 客户端把节点的 `virtualCardMode` 映射到 `NodeSummary.gpuMode`（见 `toNodeDetail`），
`nodeInfo` 里没有这个字段。读 `nodeInfo.virtualCardMode` 会类型报错，运行时恒为 undefined。

## 测试与可观测

- 单测：`kube-frontend/apps/console-next/test/gpu-parity.test.tsx` 的
  `mirrors the old page: sidebar facts, four tabs in the old order, and a lit topology` 锁住页签顺序、
  侧栏与页签的兄弟关系、九项卡字段、节点级字段落位、摘要三卡与五指标卡的存在。
- 契约测试：`config/consistency-contracts.test.ts` 保证中英文键集合一致。
- 现场核对：拿一张已知容量的卡，比较摘要卡显存与指标卡显存是否同量级。

## 后续改进

- 卡级指标的「无采样」与「未上报」在摘要卡上目前都显示 `-`，可以加 tooltip 区分。
- 拓扑块可以按「与本卡直连的设备」过滤，减少大节点的矩阵噪声。

## 第二轮调整（2026-11-22）

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-05：一个页面只有一组时间窗控件

- **备选**：① 每张图各自带时间范围与刷新（迁移初版）；② 页签顶部一组控件驱动全部图表。
- **选定**：②
- **原因**：五个指标描述的是同一段时间。各自带选择器意味着「哪个周期」有五个答案，读者比较功率与温度时要先确认两个选择器一致。节点详情页的 19 张图早已是这个形状，显卡页对齐它。
- **实现**：复用 `useNodeMonitorWindow` + `NodeMonitorToolbar`，两张图表面板都传 `showRangePicker={false}` 且不传 `onRefresh`。
- **代价与修正**：`useNodeMonitorWindow` 原本把查询键前缀硬编码成 `node-trend`，导致 GPU 查询永远不被识别为「正在读」，手动刷新因此不出遮罩。现已加 `queryKeyPrefix` 参数（默认仍是 `node-trend`，节点页无需改动）。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-06：健康状态只在标题旁出现一次

- **备选**：① 侧栏属性行 + 标题 Badge 各一份；② 只保留标题旁。
- **选定**：②
- **原因**：同一个判定印两遍，读者会怀疑两处不一致时该信哪个。标题旁是读者第一眼看到的位置，也是它作为「整页结论」的语义位置。
- **连带**：`cluster.gpu.detail.healthHint` 一并删除，而不是留作未引用键——留着会让人以为页面上还有这句话。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-07：页面标题区不放刷新按钮

- **备选**：① 标题右侧一个页级刷新；② 只保留图表工具栏里的刷新。
- **选定**：②
- **原因**：页级刷新只重读对象本身，不重读图表（图表有自己的时间窗），也不重读容器组与事件。点了数字不变，看起来像按钮坏了。真正需要刷新的是图表的窗口，而它已经有一个明确的按钮。
- **连带**：节点详情页标题右侧的刷新按钮同批移除，两个详情页保持一致。

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-08：摘要卡写「已分配/总量」

- **原因**：`核心 0/100` 里的 0 是调度器已分配的核心数，不是卡的实时使用率；而下方「资源用量」里的「GPU 利用率」才是实时值。两个数字并排出现却不区分口径，读者会把它们当成同一个数报了两遍。
- **做法**：摘要卡标签写成 `核心(已分配/总量)`、`显存(已分配/总量)`，并加 tooltip 明说「这是调度器的分配量，不是卡的实时使用量」。vGPU 卡没有同名冲突，保持 `vGPU`。
- **被否方案**：把摘要卡改名成「分配情况」——概括性标题仍不说明分子是什么。

## 验收用例

- `TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01`
- `TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02`
- `TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-03`

### DEC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-09：三件套控件只有一个实现，顺序固定

**问题**：`ChartPanel` 内置了「自动刷新 → 刷新 → 时间范围」，而多图表的页面各自又写了一套工具栏，顺序是「时间范围 → 自动刷新 → 刷新」。同一个控制组在两类页面上顺序相反，且集群概览的单一图表干脆没有自动刷新按钮。

**决策**：

- 抽出 `MonitorControls`，两种布局：`inline`（在图表标题栏右侧）与 `bar`（多图表页签的独立粘性行）。`NodeMonitorToolbar` 保留为 `layout="bar"` 的薄包装，调用点语义不变。
- 顺序统一为 **自动刷新 → 刷新 → 时间范围**。理由：前两个重读当前窗口，第三个换窗口；从左到右是「同一问题再问一次」到「换一个问题」。
- 多图表页签补上标题（「监控」），控件放在标题右侧靠右——与「事件」页签 `ResourceList` 的形状一致。此前工具栏独占一行、没有标题，读起来像页面家具而不是「这五张图共用一个周期」。
- 集群概览的单一图表补上自动刷新：把页面的 `useOverviewRefresh` 的 `auto`/`setAuto` 传进 `OverviewResourcePanel`，再交给 `ChartPanel` 的 `autoRefresh`。

**顺带修正**：`chartPanelLabels` 的自动刷新文案写的是「每 5 秒」，而使用它的页面（概览、显卡、节点）定时器都是 30 秒。已改为 30 秒；集群监控页是唯一 5 秒的页面，它自己拼文案，不经过这个 helper。

**验证**：六个页面逐一量过——控件顺序均为 auto-refresh / refresh / range，最后一枚按钮距标题行右边缘 0px。
