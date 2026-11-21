# TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01 显卡详情 · 属性区列出卡自身与节点级字段

- **用例 ID**: `TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01`
- **级别**: L3  **套件**: `point`
- **模块**: `cluster-gpu` / `gpu-card` `detail`
- **入口**: `{BASE_URL}/clusters/default/gpus/{uuid}`
- **需求**: `prd/cluster-gpu/gpu-card/detail.md`

## 产品功能

详情页左侧列出这张卡的全部属性，其中驱动版本、引擎版本、切分数来自节点而不是卡。

### 关联需求

- `prd/cluster-gpu/gpu-card/detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/cluster-gpu/gpu-card/detail.md`](../../../../prd/cluster-gpu/gpu-card/detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01** — 已知集群与一张卡的 UUID，当打开该卡的详情页，则左侧属性区列出卡自身的八项（节点、显卡 ID、序号、型号、厂商、NUMA、模式、显存总量）与节点级的 vGPU 模式；节点同时上报驱动版本、引擎版本、切分数时，这三项也各占一行，未上报时这三行不出现（不是显示 `-`）；显存总量取**卡自己**的 `memoryTotalMiB`，不是节点的 `gpuMemoryTotalMiB`（后者是全部卡之和）；健康状态**不在**属性区，只在页面标题旁出现一次。
- **AC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-05** — 当 UUID 不再被节点上报（卡被移除或 device plugin 停止上报），则页面显示「这张显卡不存在」的说明，而不是空白页或错误页；请求本身失败时才走错误分支与重试。

### 关联设计

- 技术方案 [`design/cluster-gpu/gpu-card/detail.md`](../../../../design/cluster-gpu/gpu-card/detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/cluster-gpu/gpu-card/detail.md`](../../../../prd/cluster-gpu/gpu-card/detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看清单张卡的属性与归属

**Independent Time**：打开 `/kube-frontend/clusters/<c>/gpus/<uuid>`，核对左侧属性区的每一项。
属性分两类，来源不同：
- **卡自身**（来自 GPU 读接口）：健康状态、所属节点、显卡 ID（UUID）、序号、型号、厂商、NUMA、模式、显存总量。
- **节点级**（来自节点读接口）：vGPU 模式、GPU 驱动版本、GPU 引擎版本、设备最大共享/切分数。
第二类必须读节点：GPU 不是 Kubernetes 对象，驱动版本、引擎版本、切分数与 vGPU 模式都是节点上
device plugin 的属性，卡上不带这些字段。后三项按旧页的做法**有条件渲染**——没有就不显示，
而不是印一个 `-`。

## 前置与配置

- 已登录，且在 default 集群
- 目标集群至少有一张 GPU 卡；记下其 UUID 与所属节点

## 测试步骤

1. 打开 {BASE_URL}/clusters/default/gpus/{uuid}
2. 读取左侧属性区每一行的标签与值
3. 打开同一节点的节点详情页，读取 nodeInfo 里的驱动版本、引擎版本与切分数

## 期望结果

- 属性区依次出现：健康状态、节点、显卡 ID、序号、型号、厂商、NUMA、模式、显存总量、vGPU 模式
- 节点一行是指向该节点详情页的链接
- 显存总量等于该卡的 memoryTotalMiB 换算值，不是节点上全部卡的合计
- 节点上报了驱动版本 / 引擎版本 / 切分数时，这三项各占一行且值一致；未上报时这三行不出现（不是显示「-」）
- 若 UUID 已不再被节点上报，页面显示「这张显卡不存在」的说明，而不是空白页或错误页；只有请求本身失败时才显示错误与重试

## 失败排查

- 显存总量显示成节点合计时，检查是否误读了 nodeInfo.gpuMemoryTotalMiB 而不是卡的 memoryTotalMiB
- 驱动版本一行为空时，先确认节点 status.nodeInfo 里是否有 gpuDriverVersion
- vGPU 模式显示为「-」时，检查是否读了 nodeInfo.virtualCardMode（该字段不存在，应读 node.gpuMode）

## 产品改版后如何更新自动化

- 属性项增减时同步 pages/gpu_cards.py 的 SIDEBAR_LABELS 常量
