# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22 节点列表 · 状态列污点浮层的可读信息

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

看到一个节点「无法调度」时，直接读出是哪条污点造成的、它叫什么。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22** — 已知节点带有一条或多条污点（不论是否因此无法调度），当查看状态列，则状态徽标下方显示「N 条污点」的计数徽标；无污点时该行不出现。污点是调度属性而非状态：`dedicated=gpu` 会让普通工作负载避开一个本来健康的节点，只在「无法调度」时显示计数会把这种常见情况藏起来。悬停计数徽标，则浮层逐条列出这些污点，每条分三部分：可读名（Kubernetes 内置键才有，未知键不臆造）与原始键、值（若为空则不显示该行）、Effect（中文说明 + 原始值）。原始键与原始值以等宽小字保留，因为那是 `kubectl describe` 打印、也是读者要粘走的内容；每条与节点「元数据」页签的污点行同一形态，两处描述同一个对象的方式一致。多条污点之间用分隔线分开，不挤成一段。浮层是反色面板（深色主题下浅底、浅色主题下深底），因此内容**不得自行指定前景色**：可读行继承面板的反色墨水，次要信息（原始键、原始值、字段名）用不透明度降级而不是另一个前景 token；实测对比度不低于 4.5:1（mlu370 实测 13.83:1）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 弄清某个节点为什么不健康 (Priority: P1)

作为 **集群管理员**，我希望 **点开一个节点看到它的状态条件、可分配量与污点**，以便 **判断它为什么不可用、还能不能再调度上去**。

**Independent Test**：从列表点进节点详情，核对条件数、可分配量与节点对象一致。

## 前置与配置

- 当前账号可读节点；至少有一个节点带污点并因此处于「无法调度」状态

## 测试步骤

1. 打开节点列表
2. 悬停状态列里的「N 条污点」计数徽标（节点不必处于「无法调度」）
3. 读取浮层文本，逐条核对可读名、原始键、值、Effect
4. 找到一条值为空的内置污点，确认浮层没有多出一行「值」
5. 找到一条未知键的污点（如 dedicated），确认没有臆造可读名
6. finally 不做写入，用例只读

## 期望结果

- 状态列在状态徽标下方显示「N 条污点」；无污点的节点不显示该徽标
- 节点处于「运行中」时同样显示计数，不只在「无法调度」时
- 浮层逐条列出污点，多条之间有分隔，不挤成一段
- 每条含可读名（内置键才有）与原始键，原始键以等宽小字保留
- 有值时显示「值」行：可读值（如 true → 是）与原始值并存；值为空时不显示该行
- Effect 显示中文说明与原始枚举（如 拒绝调度（仅限新 Pod） / NoSchedule）
- 未知键只显示原始键，不出现臆造的可读名

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
