# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01 边缘节点列表与详情

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `edge-node-pages`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/edgenodes`
- **需求**: `prd/kube-frontend/cluster-management/edge-node-pages.md`

## 产品功能

边缘节点独立列表（正向标签选择器）显示六类列，详情复用节点详情，返回链接回到边缘列表。

### 关联需求

- `prd/kube-frontend/cluster-management/edge-node-pages.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01** — 已知集群至少有一个边缘节点，当打开边缘节点列表，则只显示带 `node-role.kubernetes.io/edge` 标签的节点（行数等于该选择器返回数），每行显示名称（含内网 IP 第二行）、状态（含污点计数）、角色徽标、CPU、内存、容器组与创建时间；创建时间按本地时区格式化而不是原始 RFC 3339 串；点击名称进入节点详情（运行状态页签），返回链接的文案与目标都是边缘节点列表而不是常规节点列表；集群没有边缘节点时显示空态，空态说明指向「添加边缘节点」。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/edge-node-pages.md`](../../../../design/kube-frontend/cluster-management/edge-node-pages.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 找到可能间歇在线的边缘节点 (Priority: P1)

作为 **集群管理员**，我希望 **在一个列表里看到本集群的边缘节点**，以便 **不必先怀疑它们为什么不在常规节点列表里**。

**Independent Test**：打开边缘节点页，行数等于带 `node-role.kubernetes.io/edge` 标签且属于本集群的节点数；点击名称进入详情并看到运行状态。

## 前置与配置

- 已登录且集群至少有一个 edge 标签节点

## 测试步骤

1. 打开集群边缘节点列表，核对行数与标签选择器结果
2. 逐列读取第一行，核对名称/内网 IP、状态与污点计数、角色徽标、CPU、内存、容器组、创建时间
3. 确认创建时间是本地格式而不是 RFC 3339 串
4. 点击第一个边缘节点名称，检查 URL、运行状态页签与返回链接文案
5. 点击返回

## 期望结果

- 只读断言

## 失败排查

- 行数为 0：集群确实没有边缘节点（跳过）
- 详情 404：路由未注册
- 创建时间出现 T/Z：渲染没走 formatTimestamp

## 产品改版后如何更新自动化

- 选择器：edgenodes:surface / edgenodes:link:<name> / edgenodes:metric:cpu:<name>
