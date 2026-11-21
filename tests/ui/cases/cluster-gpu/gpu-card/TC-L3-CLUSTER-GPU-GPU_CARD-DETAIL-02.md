# TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02 显卡详情 · 页签顺序与按需加载

- **用例 ID**: `TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02`
- **级别**: L3  **套件**: `point`
- **模块**: `cluster-gpu` / `gpu-card` `detail`
- **入口**: `{BASE_URL}/clusters/default/gpus/{uuid}`
- **需求**: `prd/cluster-gpu/gpu-card/detail.md`

## 产品功能

四个页签按旧页顺序排列，属性区在页签之外，切换页签时始终可见。

### 关联需求

- `prd/cluster-gpu/gpu-card/detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/cluster-gpu/gpu-card/detail.md`](../../../../prd/cluster-gpu/gpu-card/detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02** — 当打开详情页，则页签顺序为「运行状态、监控、容器组、事件」；默认选中「运行状态」，且属性区在页签**之外**的左侧列，切换页签时属性区始终可见。四个页签中只有「运行状态」在首屏加载数据，其余三个在首次点开时才发起请求。页面标题区不提供刷新按钮。
- **AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-04** — 当打开「容器组」页签，则列表只包含设备分配注解含本卡 UUID 的 Pod，列为名称、项目、状态（含 kubectl 原因）、就绪数、节点、Pod IP、创建时间；空列表显示空态说明而不是空白表。

### 关联设计

- 技术方案 [`design/cluster-gpu/gpu-card/detail.md`](../../../../design/cluster-gpu/gpu-card/detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/cluster-gpu/gpu-card/detail.md`](../../../../prd/cluster-gpu/gpu-card/detail.md)，与用例的 `story` 对应；改需求即改这里。

### US4 - 从这张卡跳到用它的容器组、它的监控与它所在节点的事件

- 监控：五个指标各自一张趋势图，共用时间窗控件。
- 容器组：只列设备分配注解包含本卡 UUID 的 Pod，列集对齐节点详情页的「容器组」页签（名称、项目、状态、就绪、节点、Pod IP、创建时间）。
- 事件：**节点事件**，不是显卡事件——GPU 不是 Kubernetes 对象，没有自己的事件流。页签顶部写明这一点，避免读者以为这些事件都由这张卡引起。

**Independent Test**：依次打开「监控」「容器组」「事件」页签。

## 前置与配置

- 已登录，且在 default 集群
- 目标集群至少有一张 GPU 卡

## 测试步骤

1. 打开 {BASE_URL}/clusters/default/gpus/{uuid}
2. 读取页签栏的文本顺序与当前选中项
3. 记录打开页面时发出的容器组请求数量
4. 依次点击「监控」「容器组」「事件」

## 期望结果

- 页签顺序为：运行状态、监控、容器组、事件
- 默认选中「运行状态」
- 切换任意页签后，左侧属性区仍在原处且内容不变
- 打开页面时不请求容器组列表；点开「容器组」后才出现带 gpuUuid 参数的请求
- 容器组列表的列为：名称、项目、状态（含 kubectl 原因）、就绪、节点、Pod IP、创建时间；列表为空时显示空态说明与「清空搜索与筛选」「刷新」，而不是一张没有表头的空白表

## 失败排查

- 页签顺序不符时检查 GpuDetailPage 的 items 数组顺序
- 属性区随页签消失时，检查它是否被放进了某个 TabsContent 内
- 首屏就请求容器组时，检查 TabsContent 内是否有 tab === 'pods' 的条件渲染

## 产品改版后如何更新自动化

- 页签顺序变化时同步 pages/gpu_cards.py 的 TAB_LABELS 常量
