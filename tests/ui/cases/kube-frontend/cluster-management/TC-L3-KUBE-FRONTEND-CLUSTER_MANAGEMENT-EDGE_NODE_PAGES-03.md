# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03 边缘节点列表 · 停止调度、污点与终端

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `edge-node-pages`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/edgenodes`
- **需求**: `prd/kube-frontend/cluster-management/edge-node-pages.md`

## 产品功能

行操作提供停止/启动调度、编辑污点与打开终端；选中多行可批量编辑污点。

### 关联需求

- `prd/kube-frontend/cluster-management/edge-node-pages.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03** — 已知边缘节点列表中有可调度节点，当对它执行「停止调度」，则该节点 `spec.unschedulable` 变为 true，状态徽标变为「无法调度」且行操作变为「启动调度」；再执行「启动调度」后 `spec.unschedulable` 不再为 true；行操作「编辑污点」打开与节点页相同的污点编辑器；「打开终端」在非 Running 行禁用，在 Running 行打开节点终端弹窗且连接目标是该节点的 `nodes/exec`；选中多行后「编辑污点」批量作用于所选节点；写操作失败时错误可见且不静默部分成功。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/edge-node-pages.md`](../../../../design/kube-frontend/cluster-management/edge-node-pages.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `story` 对应；改需求即改这里。

### US3 - 排障与调度控制 (Priority: P1)

作为 **集群管理员**，我希望 **在列表行上停止/启动调度、编辑污点、打开节点终端**，并 **对多台节点批量编辑污点**，以便 **不必先进详情才能处理一台出问题的边缘节点**。

**Independent Test**：行操作菜单有三项；停止调度后 `spec.unschedulable` 为 true 且行操作变为启动调度；选中多行后可批量编辑污点；非 Running 节点的终端入口禁用。

## 前置与配置

- 当前账号对节点有 edit 权限
- 集群里有一个 Ready 且带 node-role.kubernetes.io/edge 的节点

## 测试步骤

1. 打开边缘节点列表，记录目标节点原始 spec.unschedulable
2. 行操作点「停止调度」，轮询接口直到 spec.unschedulable 为 true
3. 确认状态列出现「已停止调度」，行操作变为「启动调度」
4. 再点「启动调度」，确认 spec.unschedulable 不再为 true
5. 打开行操作，核对三项：停止调度、编辑污点、打开终端
6. 点「打开终端」，等待终端容器出现并核对 WebSocket 指向 /nodes/<name>/exec
7. 选中该行，确认批量「编辑污点」由禁用变为可用
8. 在 finally 里把 spec.unschedulable 还原为原始值

## 期望结果

- 写操作必须还原原始调度状态

## 失败排查

- 行操作菜单没有「打开终端」：节点不是 Running
- 终端停在连接错误：边缘节点的 edgeStream 未打开

## 产品改版后如何更新自动化

- 选择器：edgenodes:cordon / edgenodes:uncordon / edgenodes:terminal-open / edgenodes:bulk-taints
