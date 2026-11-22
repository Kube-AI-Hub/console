# 边缘节点页面（L3）

[子模块需求](./_index.md)

## 概述

边缘节点列表与详情。新 UI 的常规节点列表刻意排除边缘节点（`labelSelector=!node-role.kubernetes.io/edge`），因此边缘节点需要自己的列表与入口，详情复用节点详情（运行状态/硬件/容器组/监控/事件/元数据/终端）。列表在列集、筛选、分页、统计、行操作与批量操作上与节点页同构，差异只在「边缘」本身带来的两件事：空态指向接入流程，接入命令是边缘专有的。

## 用户故事

### US1 - 找到可能间歇在线的边缘节点 (Priority: P1)

作为 **集群管理员**，我希望 **在一个列表里看到本集群的边缘节点**，以便 **不必先怀疑它们为什么不在常规节点列表里**。

**Independent Test**：打开边缘节点页，行数等于带 `node-role.kubernetes.io/edge` 标签且属于本集群的节点数；点击名称进入详情并看到运行状态。

### US2 - 判断边缘节点是否健康、还能放多少负载 (Priority: P1)

作为 **集群管理员**，我希望 **在列表里直接读到每台边缘节点的 CPU、内存与容器组用量，以及调度器已经分配出去的量**，以便 **不必逐台进详情才能发现某台快满了**。

**Independent Test**：列表显示 CPU/内存/容器组三列的百分比与「已用/总量」；CPU 与内存两列另有「已分配」一行；这些数值与同次监控响应一致。

### US3 - 排障与调度控制 (Priority: P1)

作为 **集群管理员**，我希望 **在列表行上停止/启动调度、编辑污点、打开节点终端**，并 **对多台节点批量编辑污点**，以便 **不必先进详情才能处理一台出问题的边缘节点**。

**Independent Test**：行操作菜单有三项；停止调度后 `spec.unschedulable` 为 true 且行操作变为启动调度；选中多行后可批量编辑污点；非 Running 节点的终端入口禁用。

### US4 - 把一台新机器接入为边缘节点 (Priority: P2)

作为 **集群管理员**，我希望 **在边缘节点页填名称与内网 IP 就取得在边缘机器上执行的接入命令**，以便 **不必去别的页面找接入入口**。

**Independent Test**：点「添加边缘节点」→ 填名称与 IP → 校验 → 弹窗显示 keadm 命令与复制按钮；重名或重 IP 时错误落在对应字段上且已输入的值保留；未执行命令前节点集合不变。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01** — 已知集群至少有一个边缘节点，当打开边缘节点列表，则只显示带 `node-role.kubernetes.io/edge` 标签的节点（行数等于该选择器返回数），每行显示名称（含内网 IP 第二行）、状态（含污点计数）、角色徽标、CPU、内存、容器组与创建时间；创建时间按本地时区格式化而不是原始 RFC 3339 串；点击名称进入节点详情（运行状态页签），返回链接的文案与目标都是边缘节点列表而不是常规节点列表；集群没有边缘节点时显示空态，空态说明指向「添加边缘节点」。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02** — 已知边缘节点列表有数据，当在搜索框输入名称或 IP 片段，则列表由服务端按 `name` 过滤并回到第一页；当在状态列头选择「运行中/告警/无法调度」，则列表由服务端按 `status` 过滤；排序按名称或创建时间切换升降序；分页档位为 10/20/50/100，翻页与跳页请求携带对应 `page`/`limit`；条件变化回到第一页；筛选有单独清除与「清除全部条件」；列显隐可隐藏并恢复，名称列与行操作列不可隐藏；1024/1280/1600 下横向滚动限于表格，不撑宽页面。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03** — 已知边缘节点列表中有可调度节点，当对它执行「停止调度」，则该节点 `spec.unschedulable` 变为 true，状态徽标变为「无法调度」且行操作变为「启动调度」；再执行「启动调度」后 `spec.unschedulable` 不再为 true；行操作「编辑污点」打开与节点页相同的污点编辑器；「打开终端」在非 Running 行禁用，在 Running 行打开节点终端弹窗且连接目标是该节点的 `nodes/exec`；选中多行后「编辑污点」批量作用于所选节点；写操作失败时错误可见且不静默部分成功。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04** — 已知当前账号对节点有 create 权限，当点「添加边缘节点」，则弹窗要求名称（小写字母/数字/内部连字符，≤63）与内网 IP（合法 IPv4），并可选择添加默认污点 `node-role.kubernetes.io/edge="":NoSchedule`；点「校验并取得命令」调用 `GET /kapis/edgeruntime.kubesphere.io/v1alpha1/nodes/join`，成功判据是响应体的 `status` 为 `Succeeded` 而不是 HTTP 码；成功后显示 keadm 命令与复制按钮，并说明命令执行后节点才会出现；重名或重 IP 时服务端的说明落在对应字段下且已输入的值保留；其他失败在弹窗内可重试；SSAR 明确拒绝 create nodes 时隐藏「添加边缘节点」入口，检查失败时保留入口。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05** — 已知边缘节点列表顶部有统计带，则显示边缘节点总数与健康率（`healthy/total` 居中于环形，百分比在数值列只出现一次），有厂商时按厂商分组显示数量；统计口径是本集群的边缘节点集合，不随搜索/筛选变化，也不借用常规节点的统计；点击总数清除全部条件，点击厂商在厂商多选里切换；统计读取失败时显示错误与重试，未知值不显示为 0。

## 设计目标

1. 边缘节点与常规节点分开列，与老 console 一致。
2. 详情复用而不是复制：同一份运行状态/硬件/容器组/监控/事件/元数据/终端。
3. 列表与节点页同构：同一套列、筛选、分页、统计与操作，减少「这个页面少了一半」的错觉。

## 约束与边界

- 读 `/kapis/resources.kubesphere.io/v1alpha3/nodes`，用正向 `labelSelector=node-role.kubernetes.io/edge` 取边缘节点，取反选择器取常规节点；不新增后端接口。
- 统计读同一集合的 `/nodes/stats`，选择器随列表范围切换；不借用常规节点的统计。
- 指标按节点名读 `/kapis/monitoring.kubesphere.io/v1alpha3/nodes`（`resources_filter`），与选择器无关。
- 接入命令读 `kapis/edgeruntime.kubesphere.io/v1alpha1/nodes/join`；该接口不创建节点，命令在边缘机器上执行后才创建。
- 边缘节点的接入/移除不做批量与自动发现；设备/设备模板不做。

## UI 交互设计

- 列表：名称（链到详情，第二行为内网 IP）、状态徽标 + 污点计数浮层、角色徽标栈、CPU/内存/容器组指标格（含「已分配」行）、创建时间。
- 统计带：总数、健康率环形、厂商分块；与节点页同形。
- 工具栏：名称/IP 搜索、状态列头筛选、刷新、显示列；分页 10/20/50/100。
- 行操作：停止调度/启动调度（互斥出现）、编辑污点、打开终端（非 Running 禁用）。
- 批量：编辑污点（选中后启用）。
- 主操作：添加边缘节点（SSAR 拒绝时隐藏）。
- 详情：与常规节点详情同一页面；返回链接的文案与目标随来源切换。

## 文案与校验

- 无边缘节点时说明「接入边缘节点后，这里会列出它们。用『添加边缘节点』取得在边缘机器上执行的接入命令。」
- 搜索为空与筛选无匹配是两种文案：前者是真空态（含接入说明），后者是「没有匹配项」。
- 接入弹窗：名称为空/格式错误、IP 为空/格式错误各有字段级文案；服务端返回的重名/重 IP 原文作为该字段的错误；其他失败为弹窗级错误。

## 边界情况

- 边缘节点 NotReady：状态徽标为异常，仍可进入详情查看条件；终端入口禁用。
- 读取失败：错误面板 + 重试，不渲染空表。
- 指标失败：提示「指标不可用」并可重试，不阻断列表与行操作。
- 统计失败：统计带显示错误与重试，列表不受影响。
- 接入时名称/IP 已被占用：错误落在对应字段，已输入的值保留，读者只需改一个值。
- 无 create 权限：不显示「添加边缘节点」；权限检查本身失败时保留入口（fail-open）。

## 明确不做

- 边缘节点接入的批量操作与自动发现。
- 导入失败节点的「查看日志 / 删除」：条件依赖 `kubekey.kubesphere.io/import-status` 标签，而本部署无 kubekeyclusters（404），没有节点带该标签。
- 设备/设备模板（老 console 的边缘节点详情未包含，属边缘运行时模块）。

## 假设

- 边缘节点与常规节点由同一节点对象表示，仅标签区分（实测：B200 的 `sg` 节点带 `edge` 与 `agent` 标签且 Ready）。
- 边缘节点的 `role` 通常同时含 `agent` 与 `edge`，列表以徽标栈逐个显示。
- 接入接口在 ks-apiserver 上以 `edgeruntime.kubesphere.io` 分组代理；实测成功返回 `{code:200,status:"Succeeded",data:"<keadm 命令>"}`，拒绝返回 `{code:400,status:"Failure",message:"Node name … in use"}`。

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01** — 边缘节点列表（列集含指标与角色）+ 复用节点详情 + 返回链接按来源切换。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02** — 服务端搜索/状态筛选/排序/分页/列显隐。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03** — 行操作（停止/启动调度、编辑污点、终端）与批量编辑污点。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04** — 添加边缘节点弹窗与接入命令。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05** — 边缘范围的统计带。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01** — 边缘节点列表行数等于标签选择结果；六类列均有代表性内容；详情可达且返回链接文案与目标正确。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02** — 搜索/筛选/排序/分页进入请求参数并回到第一页；列显隐可恢复。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03** — 停止/启动调度写入后回读一致；批量污点作用于所选集合。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04** — 校验成功后显示命令；重名/重 IP 的错误落在对应字段且值保留；调用前后节点数不变。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05** — 统计口径为边缘集合，不随列表条件变化。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05`
