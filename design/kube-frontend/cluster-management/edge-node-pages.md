# 边缘节点页面 · 技术方案（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/edge-node-pages.md)

## 概述

`pages/cluster/EdgeNodesPage.tsx` + 路由 `…/clusters/$cluster/edgenodes`，详情复用 `NodeDetailPage`。列表与节点页共用 `nodeCells.tsx`（指标格与污点浮层）、`nodeListQueries`（列表/统计/指标）、`nodeTaints`/`nodeRoles`/`nodeLabels`；接入用 `EdgeNodeJoinDialog` + `edgeNodesWriteApi.join`。

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05

## 设计目标与非目标

目标：边缘节点有独立列表与可达详情，且列表与节点页同构（列、筛选、分页、统计、操作）。非目标：接入/移除的批量与自动发现、设备管理。

## 关键约束

- 常规节点列表用 `labelSelector=!node-role.kubernetes.io/edge` 排除边缘节点，因此边缘列表用正向选择器读同一 kapis 集合。
- 统计必须用同一正向选择器，否则「2/3 健康」会描述一个不同的总体。
- 指标按节点名读，与选择器无关。
- 接入接口的成功判据是响应体的 `status`，不是 HTTP 码。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01 — 详情复用 NodeDetailPage，而不是复制一份

**为什么**：边缘节点的运行状态、硬件、容器组、监控、事件、元数据、终端与常规节点完全同构；复制一份意味着两份终端协议与两套条件渲染，第二份一定会漂移。

**被否方案**：新建 `EdgeNodeDetailPage` 复制页签。

**代价**：`NodeDetailPage` 增加可选 `name` / `backTo` 两个属性，页面在缺省时仍按节点路由取参；返回链接的文案按 `backTo` 取边缘节点或节点。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02 — 列表用反向标签选择器，不改后端

**为什么**：接口本来就能按标签过滤；新增一个边缘专用端点会让「边缘」成为服务端概念，而它目前只是节点标签。

**代价**：`NodeListParams` 增加 `scope?: 'regular' | 'edge'`，默认 `regular` 让既有调用方保持原选择器；`stats()` 同样接受 `scope`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03 — 指标格与污点浮层抽到 nodeCells，两页共用

**为什么**：两页展示同一对象的同一批数字。第一版把 `MetricCell` 与污点浮层各写一份在 `NodesPage` 内，边缘页复制时会得到第二套格式化规则——一个页面读 `43%`、另一个读 `0.43`，或者同一污点在两处叫不同名字。

**被否方案**：边缘页复制 `NodesPage` 的 `metric()` 与 `NodeTaintsTooltip`。

**代价**：`nodeCells.tsx` 接受 `aiPrefix`（`nodes` / `edgenodes`），句柄随页面切换而不重复。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04 — 「已分配 CPU / 已分配内存」并入指标格而不是独立列

**为什么**：旧页把分配量做成两列，但每一列只有一行数字，且与相邻的用量列描述同一件事（`已分配 CPU` 是 CPU 列的 requests 之和）。节点页已经把它做成指标格的第三行；边缘页跟随，列集从八列收敛为六列且不丢信息。

**被否方案**：保留八列以逐字对齐旧页。

**代价**：`column_audit.py` 的 `MERGES` 登记「已分配 CPU → CPU」「已分配内存 → 内存」，棘轮因此可以变短。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05 — 接入弹窗用 join 调用兼作校验，成功判据取响应体

**为什么**：边缘服务没有「检查这个名称是否可用」的端点；它用 `Node name sg in use` / `Node IP … in use` 拒绝一次 join。join 本身不创建节点（节点在 keadm 命令于边缘机器执行后才出现），所以同一次调用既是校验也是取命令，与旧 console 的做法一致。

**被否方案**：前端先用节点列表在本地查重。列表是分页且按标签过滤的，重名节点可能不在当前页或不在边缘集合里，本地查重会漏。

**被否方案**：按 HTTP 状态判断成败。服务现在恰好用 400 表示拒绝，但响应体里已有 `status`，旧 console 读的也是它；读传输层会在服务改状态码时把拒绝当成功。

**代价**：`edgeNodesWriteApi.join` 把 4xx 映射为 `{status:'Failure', message}`，让字段级错误可用；5xx 与网络失败仍然抛出。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-06 — 统计带用边缘选择器，不借用节点页统计

**为什么**：`/nodes/stats` 对选择器敏感。用未加选择器的调用会在只有一台边缘节点的列表上方显示「2/3 健康」，而 3 是整个节点集合——一个关于不同总体的数字比没有数字更糟。

**代价**：`useNodesStats(cluster, scope)` 的查询键带 `scope`，两个页面各自缓存自己的统计。

## 系统现状

老 console 有 `/clusters/:cluster/edgenodes` 列表与详情；新 UI 此前只有常规节点页，边缘节点在列表里不可见（也不应出现）。新页第一版是四列只读表，缺角色/CPU/内存/容器组/分配量与全部写操作，且中英文文案互换。

## 仓库落点

- 页面：`pages/cluster/EdgeNodesPage.tsx`
- 共用单元格：`pages/cluster/nodeCells.tsx`（`NodeMetricCell`、`NodeTaintsTooltip`）
- 接入弹窗：`pages/cluster/EdgeNodeJoinDialog.tsx`
- 详情：`pages/cluster/NodeDetailPage.tsx`（可选 `name`/`backTo`，返回文案随来源）
- 查询：`pages/cluster/nodeListQueries.ts`（`scope`）
- 接口：`packages/api-client/src/node-list.ts`（`NodeScope`、`edgeNodesWriteApi`）
- 路由：`routes/kube-frontend.clusters.$cluster/edgenodes/{route,index,$name}.tsx`
- 导航：registry 集群区域 `edgenodes`

## 对外契约

| 用途 | 路径 / 形式 | 返回类型 | 说明 |
| --- | --- | --- | --- |
| 边缘节点集合 | `/kapis/resources.kubesphere.io/v1alpha3/nodes?labelSelector=node-role.kubernetes.io/edge` | JSON | 分页/排序/`name`/`status` 由服务端执行 |
| 边缘统计 | `/kapis/resources.kubesphere.io/v1alpha3/nodes/stats?labelSelector=node-role.kubernetes.io/edge` | JSON | `total`/`healthy`/厂商键/`roles`/`labels`/`names` |
| 指标 | `/kapis/monitoring.kubesphere.io/v1alpha3/nodes?metrics_filter=…&resources_filter=^(?:<names>)$` | JSON | 按名称读，与选择器无关 |
| 接入/校验 | `GET /kapis/edgeruntime.kubesphere.io/v1alpha1/nodes/join?node_name=&node_ip=&add_default_taint=` | JSON | 成功 `{code:200,status:"Succeeded",data:"<命令>"}`；拒绝 `{code:400,status:"Failure",message:"Node name … in use"}` |

## 不变量

- **INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01**：常规节点列表不出现边缘节点；边缘列表只出现边缘节点。
- **INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02**：详情返回链接的文案与目标都指回边缘列表。
- **INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03**：join 的成功判据是响应体 `status`，不是 HTTP 码。
- **INV-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04**：统计与列表用同一个选择器。

## 已知坑

- **GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01**：kapis 的节点集合还包含不属于本集群视图的节点（如别的边缘节点），列表以标签选择器为准，用例按选择器结果核对行数。
- **GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02**：join 拒绝时 HTTP 是 400，`client.request` 会抛 `ApiError`；不接住它就拿不到 `message` 里的字段名，两种可修的错误会退化成一句通用失败。
- **GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03**：`createdAt` 是 RFC 3339 串，直接渲染会在中文页里露出一格 `2026-11-14T19:05:02Z`；必须过 `formatTimestamp`。
- **GOT-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04**：`cluster.edgeNodes.*` 的 zh/en 两段曾经互换，中文界面显示 `Edge Nodes`。改文案时同时核对两种语言。

## 测试与可观测

用例：`tests/ui/specs/kube-frontend/cluster-management/TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-0{1..5}.yaml`
句柄：`edgenodes:surface`、`edgenodes:link:<name>`、`edgenodes:retry`、`edgenodes:stats`、`edgenodes:filter:status`、`edgenodes:add`、`edgenodes:add:name`、`edgenodes:add:ip`、`edgenodes:add:submit`、`edgenodes:add:command`。

## 后续改进

- 边缘节点接入的批量与自动发现；设备状态卡片。

## 验收用例

- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05
