# 租户(企业空间)项目列表（L3）

[子模块需求](./_index.md)

## 概述

一个租户(企业空间)下的项目列表：名称（`别名(名称)`，副行描述）、状态、租户、GPU/显存/CPU/内存/容器组与创建时间，服务端分页、排序与名称搜索，行操作有编辑信息、编辑配额、删除，并可从本页创建项目（预置本租户(企业空间)）。

旧 console 的 `pages/workspaces/containers/Projects/index.jsx` 与集群项目页是同一张表的两个作用域；本页与集群项目页共用列定义、指标口径与创建弹窗（见 `design/…/cluster-management/projects.md` 的 DEC-10）。

## 用户故事

### US1 - 看清一个租户(企业空间)里有哪些项目、各用多少资源 (Priority: P1)

作为 **租户(企业空间)管理员**，我希望 **一次看到本租户(企业空间)所有项目的状态与资源用量**，以便 **判断哪个项目在占用 GPU/CPU，而不必逐个进项目控制台**。

**Independent Test**：打开 `…/workspaces/<ws>/projects`，核对行数等于带 `kubesphere.io/workspace=<ws>` 标签的命名空间数，GPU/CPU/内存/容器组列与该项目的实际用量一致。

### US2 - 在这个租户(企业空间)里直接管理项目 (Priority: P1)

作为 **租户(企业空间)管理员**，我希望 **在本页创建项目、改别名/描述、改配额、删除项目**，以便 **不必切到集群管理页再找回同一个项目**。

**Independent Test**：从本页创建一个项目后它出现在列表中（带本租户(企业空间)标签）；改别名后名称列变为 `别名(名称)`；删除后行消失。

## 验收场景

- **AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01** — 已知企业空间下有项目，当打开本页，则显示九列：名称（`别名(名称)`，无别名时只显示名称；副行为描述）、状态、租户(企业空间)、GPU 用量、GPU 显存用量、CPU 使用率、内存使用率、容器组数、创建时间；**没有**独立的别名列。列表按**服务端**分页（`page`/`limit`，每页 10/20/50/100）与排序（名称、创建时间；第三次点击表头回到默认升序），搜索框按名称走服务端 `name` 参数；请求必须带 `labelSelector=kubesphere.io/workspace=<ws>`，不能取全集群再在浏览器过滤（那会让分页总数错误）。指标口径与集群项目页一致：CPU 低于 1 核按毫核（`37 m`），未上报显示 `-` 而不是 `0`；GPU 无序列显示 `-`。名称链接用前端路由（不整页刷新），目标为 `<ws>/clusters/<cluster>/projects/<ns>/overview`，集群取企业空间 `spec.placement.clusters` 的第一个，为空时用 `host`。
- **AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02** — 已知当前账号有相应权限，当在本页使用行操作与创建入口，则提供**编辑信息**（merge-patch 写 `kubesphere.io/alias-name` / `kubesphere.io/description`，清空字段以 `null` 发送）、**编辑配额**（点击时才读取该项目配额并交给 `QuotaEditDialog`，不做配额删除）、**删除**（二次确认需输入项目名；`system-workspace` 的项目与联邦项目不提供），以及**创建项目**（弹窗只要求名称/别名/描述，提交时在 `metadata.labels['kubesphere.io/workspace']` 写入本租户(企业空间)，走 `POST /api/v1/namespaces`；成功后列表刷新）。本页**不**提供「分配租户(企业空间)」（能从这里打开的项目已经属于本租户(企业空间)）与「多集群项目」页签（联邦项目是独立入口，见 DEC-11）。

## 设计目标

1. 与集群项目页同一张表：列、指标、格式化规则完全一致，读者在两页之间不需要重新理解。
2. 作用域是服务端条件，不是客户端过滤。
3. 写操作留在本页：项目属于这个租户(企业空间)，管理它不该要求先切换作用域。

## 约束与边界

- 数据源：`namespacesApi.list`，`labelSelector=kubesphere.io/workspace=<ws>`。`workspaceDetailApi.projects` 保留给「成员详情」的可访问项目列表（那里需要全量），本页不再使用。
- 指标是集群级一次读（`metrics.k8s.io/pods` + monitoring `namespaces` 集合），与集群项目页共用 query key，不按租户(企业空间)过滤。
- 集群段：租户(企业空间) `spec.placement.clusters[0]`，为空时 `host`。

## 明确不做

- **多集群（联邦）项目页签**：旧页把它作为本页的第二个页签；新 console 保留为独立入口 `…/workspaces/<ws>/federatedprojects`。理由见 `design/…/cluster-management/projects.md` 的 DEC-11。
- **集群选择器**：旧页在多集群部署时提供；新 console 的项目 URL 已带集群段，单集群部署下该选择器没有可选值。
- 配额删除、项目改挂到另一个租户(企业空间)。

## UI 交互设计

- 页头：`h1`（项目）+ 描述行。
- 工具栏：搜索框、状态/别名列头筛选、列显隐、刷新；空态提供「清空搜索与筛选」与「刷新」。
- 名称列固定在最左（`pin: 'start'`，宽 260），指标列用 `MetricCell` 统一形态。

## 文案与校验

- 列与创建弹窗的文案与集群项目页共用 `project.*` 键。
- 空态：该租户(企业空间)下还没有项目 / 当前条件没有匹配的项目。

## 验收用例

- `AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`
- `AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02`
- `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`
- `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02`

## 功能需求

- **FR-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01** — 九列 + 服务端分页/排序/名称搜索，作用域由 `labelSelector` 表达。
- **FR-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02** — 三个行操作与创建入口，创建时写入本租户(企业空间)标签。

## 成功标准

- **SC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01** — 行数与带该租户(企业空间)标签的命名空间数一致；从本页创建的项目立刻出现在列表中。
