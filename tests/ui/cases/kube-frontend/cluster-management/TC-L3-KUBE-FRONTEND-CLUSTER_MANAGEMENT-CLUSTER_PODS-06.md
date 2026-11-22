# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06 集群级容器组 · 资源上限与资源预留（含加速卡）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `cluster-pods`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/pods`
- **需求**: `prd/kube-frontend/cluster-management/cluster-pods.md`

## 产品功能

资源上限与资源预留两列按容器组内全部容器（含初始化容器）求和，CPU/内存/加速卡各按其真实单位显示。

### 关联需求

- `prd/kube-frontend/cluster-management/cluster-pods.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06** — 资源限制与资源请求两列按容器组内全部容器（含初始化容器）求和后逐资源显示；CPU 带「核」、加速卡带「卡」、内存用能整除的最大单位（`1Gi` 而不是 `1024Mi`）；加速卡按集群 `gpu.kinds` 解析成型号（`MLU370`）而不是原始键或截断后的尾段，厂商与完整显示名放在单元格的 `title` 里，卡的显存/算力子资源归属到该卡并按其声明的单位显示（`Mi` 为容量、`%` 为占比）；集群表里没有的厂商键保留完整键名；没有任何容器声明该类型资源时显示 `-`，不显示 0。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/cluster-pods.md`](../../../../design/kube-frontend/cluster-management/cluster-pods.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群里此刻有哪些容器组 (Priority: P1)

作为 **集群管理员**，我希望 **跨项目查看容器组**，以便 **在不知道属于哪个项目时先找到它**。

**Independent Test**：打开集群级容器组页，核对行数等于接口首页条数，项目列等于对象所在命名空间，名称链接带正确 workspace 段。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群里至少有一个声明了资源的容器组；若集群有加速卡，还需有一个声明了加速卡的容器组

## 测试步骤

1. 读集群的 configs/gpu/kinds，记录每个加速卡资源键的 displayName、memoryUnit 与子资源键
2. 用 API 读跨项目容器组，找出声明了 limits/requests 的行（以及声明了加速卡的行，若有）
3. 打开集群级容器组页
4. 读该行两列的每个资源单元格文本

## 期望结果

- 资源列逐资源一行；CPU 带「核」，内存为能整除的最大单位（1Gi 而不是 1024Mi）
- 加速卡只显示型号（MLU370）并带「卡」，不显示原始键（cambricon.com/mlu370）也不显示截断后的尾段；厂商与完整 displayName 在单元格的 title 里
- 加速卡的显存子资源归属到该卡并按其 memoryUnit 显示（% 就带 %，Mi/Gi 就是容量）
- 集群表里没有的厂商键保留完整键名
- 未声明资源的容器组两列显示 -
- 求和包含初始化容器

## 失败排查

- 内存显示 1024Mi：formatQuantity 固定用 Mi 而不是提升到 Gi
- 加速卡显示 mlu370：用了 displayResourceName 截断而不是查 gpu.kinds
- 加速卡显示整段 displayName 被截成 "MLU370 - Camb…"：列宽放不下，应只显示型号
- 加速卡单元格里出现厂商或括号：资源列要窄，厂商应只放在 title
- 悬停没有完整卡名：ResourceCell 的 title 没走 resourceLineTitle
- 显存 50 被当成 50 MiB：没读 memoryUnit，把占比当成了容量
- 加载中先闪原始键：ResourceCell 没在 gpu.kinds 加载期渲染骨架

## 产品改版后如何更新自动化

- 选择器见 pages/cluster_management.py 与 ClusterPodsPage.tsx；单元格句柄形如 cluster-pods:requests:<pod>:<原始资源键>
