# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21 节点事件 · 原因列的中文说明与原始原因

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

不必记得 BackOff 是什么意思，也能把界面上的原因和 kubectl 输出对上。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21** — 已知节点详情「事件」页签的原因列显示 Kubernetes 的原始原因（如 `BackOff`、`FailedScheduling`），当该原因在内置目录中，则单元格分两行：第一行是中文说明（如「反复重启，正在退避重试」），第二行是原始原因（等宽小字）；原始原因始终可见，不藏在 tooltip 里，因为它正是读者要粘进 `kubectl describe` 和搜索的内容。目录中没有的原因只显示原始原因本身，不臆造说明。原因匹配区分大小写（Kubernetes 原因是 CamelCase 标识符，不是散文）；目录与查找表必须一一对应，任一侧缺项时契约测试失败。目录至少覆盖 Kubernetes 为容器组定义的全部原因（容器等待、容器终止、Pod 级原因，见后端 pod 状态模型）以及节点页会遇到的调度、存储、控制器、服务与节点生命周期原因，不以下列观测到的那批为上限——只覆盖当前集群出现的十几个原因，下一个新原因就又会裸露。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点与事件；节点上至少有一条事件

## 测试步骤

1. 打开该节点的详情，切到「事件」页签
2. 读取「原因」列任一单元格的文本
3. 若该原因在内置目录中，确认单元格同时含中文说明与原始原因
4. 若该原因不在目录中，确认单元格只含原始原因
5. 切换语言到英文，再读同一单元格
6. finally 不做写入，用例只读

## 期望结果

- 已知原因分两行：中文说明在上、原始原因在下（等宽小字）
- 原始原因始终可见，不是只在 tooltip 里
- 未知原因只显示原始原因，不出现臆造的说明
- 中文说明随语言切换器变化，原始原因保持不变

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
