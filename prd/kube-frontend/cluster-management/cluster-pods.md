# 集群级容器组（L3）

[子模块需求](./_index.md)

## 概述

集群内全部容器组，一行一个 Pod，带**项目列**（并链到项目内的 Pod 详情）：状态、节点、Pod IP、资源上限、资源预留、创建时间。

老 console 把它放在集群导航的「工作负载 › 容器组」。项目页的容器组列表按定义只能看一个项目，回答不了「集群里现在跑着什么」。

## 用户故事

### US1 - 集群里此刻有哪些容器组 (Priority: P1)

作为 **集群管理员**，我希望 **跨项目查看容器组**，以便 **在不知道属于哪个项目时先找到它**。

**Independent Test**：打开集群级容器组页，核对行数等于接口首页条数，项目列等于对象所在命名空间，名称链接带正确 workspace 段。

### US2 - 一眼看出有没有卡住的容器组 (Priority: P1)

作为 **集群管理员**，我希望 **打开页面就看到每种状态各有多少**，以便 **不必逐页翻找异常**。

**Independent Test**：统计带四个数字之和等于容器组总数；点「已完成」后列表只剩该状态，且请求带 `status=Completed`。

### US3 - 从列表直接处理一个容器组 (Priority: P2)

作为 **集群管理员**，我希望 **在行内编辑 YAML 或删除**，以便 **不必先跳到它所属的项目**。

**Independent Test**：对一行执行删除，回读该对象 404；请求路径含该行自己的 `namespaces/<ns>` 段。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01** — 已知集群有容器组，当打开集群级容器组页，则列出名称、项目、状态、所在节点、容器组 IP、资源限制、资源请求与创建时间；每页行数等于 `min(20, total)`；名称链接指向该容器组所属项目内的 Pod 详情（URL 含 workspace 段）；按名称搜索时结果收窄。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02** — 在容器组列表或空态点击刷新时，重新读取当前搜索、排序和分页对应的容器组；请求期间显示刷新中，结束后展示最新结果，失败时显示错误与重试入口。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03** — 默认每页 20 条，可切换 10/20/50/100 条；从非首页切换档位时回到第一页，保留搜索和排序，请求携带新 limit；刷新保留该档位。翻页和搜索期间保留已有内容并标明忙碌，不以旧集群数据占位。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04** — 页面顶部给出等待中 / 运行中 / 已完成 / 错误四项计数，取值为服务端按同一状态筛选后的总数；计数失败时该格显示 `-` 而不是 0；点击某格把列表收窄到该状态（请求携带 `status=Waiting|Running|Completed|Error`），再次点击或选择「全部状态」恢复全集。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05** — 状态列显示的状态词与筛选发送的值同属一套四态（等待中 / 运行中 / 已完成 / 错误）：阶段为 Succeeded 的容器组显示「已完成」而不是「已终止」；状态徽标旁的原因只在它比阶段多说一件事时出现；等待中的行可通过信息图标查看该容器组的条件列表。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06** — 资源限制与资源请求两列按容器组内全部容器（含初始化容器）求和后逐资源显示；CPU 带「核」、加速卡带「卡」、内存用能整除的最大单位（`1Gi` 而不是 `1024Mi`）；加速卡按集群 `gpu.kinds` 解析成型号（`MLU370`）而不是原始键或截断后的尾段，厂商与完整显示名放在单元格的 `title` 里，卡的显存/算力子资源归属到该卡并按其声明的单位显示（`Mi` 为容量、`%` 为占比）；集群表里没有的厂商键保留完整键名；没有任何容器声明该类型资源时显示 `-`，不显示 0。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07** — 行操作提供「编辑 YAML」与「删除」，两者都写入该行自己的命名空间；删除需输入对象名确认，成功后列表与计数都重新读取；联邦化（`kubefed.io/managed=true`）的行不提供这两项。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08** — 工具栏提供「全部项目」筛选：选中一个项目后列表与四项计数都只统计该项目（请求带 `namespaces/<ns>` 段），清空后恢复跨项目；该筛选是范围而不是收窄，单独使用时空列表显示「没有容器组」而不是「没有匹配」。

## 设计目标

1. 一屏回答「集群里跑着什么、有没有卡住的」。
2. 行内能进到对象所在项目的详情页，也能直接处理它。
3. 与节点列表同一套视觉：页面标题 + 统计带 + 工具条 + 表格，统计带是筛选入口而不是装饰。

## 约束与边界

- 读集群级集合（`namespace=''`，即跨项目）；选中项目时改读该命名空间。
- 只读列表 + 两个写入口（编辑 YAML、删除）；不提供创建（容器组由控制器产生）。

## UI 交互设计

- 统计带四项（等待中 / 运行中 / 已完成 / 错误），顺序与状态筛选一致；每项是按钮，点击即筛选，再次点击取消。
- 列表八列；窄屏依次隐藏创建时间 / 资源列 / 容器组 IP / 节点 / 项目。
- 名称列是链接，指向 `/<workspace>/clusters/<cluster>/projects/<ns>/pods/<name>`；未就绪原因显示在名称下方。
- 状态列带列头筛选（与统计带同一套值）；工具栏保留项目范围、搜索、列显隐、刷新与批量删除。
- 分页档位沿用旧版选择，默认 20 条；搜索输入即时反馈，请求仍防抖。

## 文案与校验

- 空态：没有容器组 / 当前条件下没有对象。
- 空值显示 `-`；未调度的容器组节点与 IP 显示 `-`。
- 删除确认要求输入对象名（共享对话框的严格单对象规则）。

## 边界情况

- 未调度 Pod：节点与 IP 显示 `-`。
- workspace 解析失败：链接回落到 `public` 并仍指向正确项目。
- 计数读取失败：该格显示 `-`，列表本身不受影响。
- 成员集群读取慢（实测单状态 2.5–7.8 秒）：计数在后台读取，不阻塞表格。

## 明确不做

- 实时（watch）默认开启：保持为读者显式打开的开关，且成员集群走核心组路径（kapis 的 `?watch=true` 返回普通列表）。
- 容器组的创建与就地重启：容器组不可变，重建由控制器负责。
- 在工作负载其它 7 类上同时开集群页：本轮只交付容器组。

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01** - 跨项目列出容器组，带项目列与详情链接。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02** - 名称搜索走服务端关键字。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03** - 按当前条件手动刷新容器组列表。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04** - 支持每页档位，切换时回到第一页。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05** - 四态统计带，与状态筛选共用同一套值。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06** - 状态列与筛选同词表；原因与条件列表按需显示。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07** - 资源上限与资源预留按容器求和并带单位。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08** - 行内编辑 YAML 与删除，写入行自己的命名空间。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-09** - 项目范围筛选同时作用于列表与统计带。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01** - 行数 = min(20, total)；项目列与链接段正确。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02** - 四项计数之和 = 跨项目总数。

## 假设

- 项目归属由命名空间上的 `kubesphere.io/workspace` 标签给出。
- 服务端 `status=` 的四个值与 `getPodStatus` 的 `statusType` 一致（`Waiting|Running|Completed|Error`）。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-02`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-03`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08`
