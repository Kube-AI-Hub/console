# 租户(企业空间)项目列表（L3）

[子模块需求](../../../prd/kube-frontend/access-control/workspace-projects.md)

## 关联需求

- AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01
- AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02

## 概述

一个租户(企业空间)下的项目列表，与集群项目页共用列定义、指标口径与创建弹窗。

## 设计目标与非目标

目标：与集群项目页是同一张表的一个作用域；作用域是服务端条件。非目标：联邦项目页签、集群选择器、配额删除。

## 关键约束

- `namespacesApi.list` + `labelSelector=kubesphere.io/workspace=<ws>`。
- 指标集群级一次读，与集群页共用 query key。

## 方案决策

### DEC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01 — 改用 `namespacesApi.list`，保留 `workspaceDetailApi.projects`

承接 `AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`。

**为什么**：`workspaceDetailApi.projects` 是 `limit=-1`，一次取全量，所以本页无法分页、排序或按名称搜索——这就是它此前只有五列、没有搜索、没有行操作的原因之一。实测（mlu370，2026-11-22）：`labelSelector=kubesphere.io/workspace=llm-apps&page=1&limit=10&sortBy=name&ascending=true` 返回 `totalItems: 7` 与排序后的 7 行，服务端分页可用。

**做法**：
1. 本页改用 `namespacesApi.list`，参数含 `page`/`limit`/`sortBy`/`ascending`/`name`/`labelSelector`。
2. `workspaceDetailApi.projects` **不删**：租户(企业空间)详情的「成员 → 可访问项目」用它，那里确实需要全量。
3. 集群段取 `workspaceDetailApi.get().clusters[0]`，为空用 `host`。

**被否方案**：
- 在 `workspaceDetailApi.projects` 上加分页参数。两个调用方的需求相反，同一个方法迟早会被其中一方误用。
- 客户端分页。总数与页码都会错，且搜索只覆盖当前页。

**验证**：`test/workspace-projects.test.tsx` 断言 `page=1&limit=10&sortBy=name&ascending=true` 与 `labelSelector` 同时出现，搜索时出现 `name=`。

### DEC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02 — 与集群项目页共用列定义与指标 hook

承接 `AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`。

**为什么**：两个页面读同一个集合、显示同一批字段。旧 console 各写一份，列集与指标口径已经分叉；新 console 此前也重演了同样的分叉。

**做法**：`components/projects/projectColumns.tsx` 的 `useProjectColumns` / `useProjectRows` 被两页共用，页面只提供 `aiPrefix` 与名称链接目标。

**被否方案**：抽一个带 `scope` 参数的「项目列表页」。两页的筛选与行操作集合不同（本页没有租户筛选与分配租户(企业空间)），一个组件会被 `scope === 'cluster' ? …` 填满。

**验证**：`test/workspace-projects.test.tsx` 的列集断言与集群页测试完全对应。

### DEC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-03 — 名称链接用 `Link`，创建预置本租户(企业空间)

承接 `AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`、`AC-02`。

**为什么**：
1. 原实现用裸 `<a href>`，点击会整页刷新，丢失 SPA 会话状态与列表状态。
2. 从本页创建的项目如果不带 `kubesphere.io/workspace` 标签，就不会出现在本列表里——读者会认为「创建失败」。

**做法**：
1. `<Link to="/kube-frontend/$workspace/clusters/$cluster/projects/$namespace/overview">`。
2. `CreateProjectDialog` 接受可选 `workspace`；传入时写 `metadata.labels['kubesphere.io/workspace']`。

**被否方案**：创建后再 PATCH 一次标签。两次写入，中途失败会留下一个「创建了但不在本页」的项目。

**验证**：`test/workspace-projects.test.tsx` 断言 `href` 的完整路径与 POST body 的 `labels`。

## 系统现状

本页此前是五列只读列表（`limit=-1`，无搜索/排序/分页/行操作/创建）；现已与集群项目页对齐。

## 仓库落点

- `pages/workspace/WorkspaceProjectsPage.tsx`
- 共用：`components/projects/projectColumns.tsx`、`components/projects/CreateProjectDialog.tsx`

## 对外契约

读 `namespaces` 集合；写 `/api/v1/namespaces`（创建、merge-patch、删除）。

## 不变量

列表里每一行都带 `kubesphere.io/workspace=<ws>` 标签。

## 已知坑

- 指标是集群级集合读，不要为「只显示本租户(企业空间)」去加过滤：指标接口不接受 workspace 条件。
- `QuotaEditDialog` 的 `onSuccess` 只 invalidate `['project-info']`；从列表打开时页面另外 invalidate 了项目列表。

## 测试与可观测

`test/workspace-projects.test.tsx`；E2E 见 `tests/ui/specs/kube-frontend/access-control/`。

## 后续改进

若后端提供项目配额的集合读，可在列表增加「配额使用率」列。

## 验收用例

- `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`
- `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02`
