# TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01 租户(企业空间)项目列表 · 九列、服务端分页/排序/搜索

- **用例 ID**: `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `access-control` `workspace-projects`
- **入口**: `{BASE_URL}/kube-frontend/workspaces/llm-apps/projects`
- **需求**: `prd/kube-frontend/access-control/workspace-projects.md`

## 产品功能

租户(企业空间)下的项目列表，与集群项目页同一张表：九列、服务端分页/排序/名称搜索，作用域由 labelSelector 表达。

### 关联需求

- `prd/kube-frontend/access-control/workspace-projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/access-control/workspace-projects.md`](../../../../prd/kube-frontend/access-control/workspace-projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01** — 已知企业空间下有项目，当打开本页，则显示九列：名称（`别名(名称)`，无别名时只显示名称；副行为描述）、状态、租户(企业空间)、GPU 用量、GPU 显存用量、CPU 使用率、内存使用率、容器组数、创建时间；**没有**独立的别名列。列表按**服务端**分页（`page`/`limit`，每页 10/20/50/100）与排序（名称、创建时间；第三次点击表头回到默认升序），搜索框按名称走服务端 `name` 参数；请求必须带 `labelSelector=kubesphere.io/workspace=<ws>`，不能取全集群再在浏览器过滤（那会让分页总数错误）。指标口径与集群项目页一致：CPU 低于 1 核按毫核（`37 m`），未上报显示 `-` 而不是 `0`；GPU 无序列显示 `-`。名称链接用前端路由（不整页刷新），目标为 `<ws>/clusters/<cluster>/projects/<ns>/overview`，集群取企业空间 `spec.placement.clusters` 的第一个，为空时用 `host`。

### 关联设计

- 技术方案 [`design/kube-frontend/access-control/workspace-projects.md`](../../../../design/kube-frontend/access-control/workspace-projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/access-control/workspace-projects.md`](../../../../prd/kube-frontend/access-control/workspace-projects.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看清一个租户(企业空间)里有哪些项目、各用多少资源 (Priority: P1)

作为 **租户(企业空间)管理员**，我希望 **一次看到本租户(企业空间)所有项目的状态与资源用量**，以便 **判断哪个项目在占用 GPU/CPU，而不必逐个进项目控制台**。

**Independent Test**：打开 `…/workspaces/<ws>/projects`，核对行数等于带 `kubesphere.io/workspace=<ws>` 标签的命名空间数，GPU/CPU/内存/容器组列与该项目的实际用量一致。

## 前置与配置

- 已登录，且有该租户(企业空间)的权限
- 该租户(企业空间)下至少有两个项目

## 测试步骤

1. 打开租户(企业空间)项目列表，读取表头与请求的查询串
2. 读取一个带别名的项目的名称列
3. 点名称列链接，观察是否整页刷新
4. 切到第 2 页，再改每页条数为 20
5. 点「创建时间」表头两次，再点第三次
6. 在搜索框输入一个项目名片段

## 期望结果

- 表头九列：名称/状态/租户/GPU 用量/GPU 显存用量/CPU 使用率/内存使用率/容器组数/创建时间，没有独立别名列
- 请求带 labelSelector=kubesphere.io/workspace=<ws>、page、limit、sortBy、ascending
- 名称列显示「别名(名称)」；无别名时只显示名称
- 名称链接用前端路由（地址变化但无整页刷新），目标为 <ws>/clusters/<cluster>/projects/<ns>/overview
- 翻页与改每页条数都改变请求参数并回到第 1 页；排序第三次点击回到默认升序
- 搜索发出 name=<keyword>（服务端），不是浏览器过滤
- 指标口径与集群项目页一致：CPU 低于 1 核按毫核，未上报显示 "-"

## 失败排查

- 请求带 limit=-1：仍在用 workspaceDetailApi.projects，该方法不分页
- 行数包含其它租户(企业空间)的项目：labelSelector 拼错或未发送
- 名称链接整页刷新：用了 <a href> 而不是前端路由 Link

## 产品改版后如何更新自动化

- 句柄 workspace-projects:search / workspace-projects:columns / workspace-projects:link:<name>
