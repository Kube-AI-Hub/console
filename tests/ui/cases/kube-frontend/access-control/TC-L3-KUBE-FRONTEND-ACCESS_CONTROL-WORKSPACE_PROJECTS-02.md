# TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02 租户(企业空间)项目列表 · 行操作与创建（预置租户(企业空间)）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `access-control` `workspace-projects`
- **入口**: `{BASE_URL}/kube-frontend/workspaces/llm-apps/projects`
- **需求**: `prd/kube-frontend/access-control/workspace-projects.md`

## 产品功能

租户(企业空间)项目页提供编辑信息、编辑配额、删除与创建；不提供「分配租户(企业空间)」，也没有「多集群项目」页签。

### 关联需求

- `prd/kube-frontend/access-control/workspace-projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/access-control/workspace-projects.md`](../../../../prd/kube-frontend/access-control/workspace-projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02** — 已知当前账号有相应权限，当在本页使用行操作与创建入口，则提供**编辑信息**（merge-patch 写 `kubesphere.io/alias-name` / `kubesphere.io/description`，清空字段以 `null` 发送）、**编辑配额**（点击时才读取该项目配额并交给 `QuotaEditDialog`，不做配额删除）、**删除**（二次确认需输入项目名；`system-workspace` 的项目与联邦项目不提供），以及**创建项目**（弹窗只要求名称/别名/描述，提交时在 `metadata.labels['kubesphere.io/workspace']` 写入本租户(企业空间)，走 `POST /api/v1/namespaces`；成功后列表刷新）。本页**不**提供「分配租户(企业空间)」（能从这里打开的项目已经属于本租户(企业空间)）与「多集群项目」页签（联邦项目是独立入口，见 DEC-11）。

### 关联设计

- 技术方案 [`design/kube-frontend/access-control/workspace-projects.md`](../../../../design/kube-frontend/access-control/workspace-projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/access-control/workspace-projects.md`](../../../../prd/kube-frontend/access-control/workspace-projects.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 在这个租户(企业空间)里直接管理项目 (Priority: P1)

作为 **租户(企业空间)管理员**，我希望 **在本页创建项目、改别名/描述、改配额、删除项目**，以便 **不必切到集群管理页再找回同一个项目**。

**Independent Test**：从本页创建一个项目后它出现在列表中（带本租户(企业空间)标签）；改别名后名称列变为 `别名(名称)`；删除后行消失。

## 前置与配置

- 已登录，且有该租户(企业空间)的权限
- 准备一个带时间戳的测试项目名

## 测试步骤

1. 打开租户(企业空间)项目列表，读取行操作菜单
2. 读取页面上是否有「多集群项目」页签
3. 点「创建项目」，填写名称后提交，等待成功
4. 按名称搜索新项目，读取它的租户列
5. 在新项目上点「编辑信息」改别名，刷新后读取名称列
6. 在新项目上点「编辑配额」，保存后重开确认配额已写入
7. 在新项目上点「删除」，输入项目名确认
8. 清理：确认项目已消失

## 期望结果

- 行操作只有「编辑信息 / 编辑配额 / 删除」，没有「分配租户(企业空间)」
- 没有「多集群项目」页签（联邦项目是独立入口）
- 创建请求的 body 带 metadata.labels['kubesphere.io/workspace']=<ws>
- 新项目出现在本列表中，租户列为该租户(企业空间)
- 编辑信息后名称列显示「别名(名称)」
- 编辑配额保存后再打开，字段以新值为 placeholder
- 删除需输入项目名，删除后行消失

## 失败排查

- 创建后不在列表里：body 没带租户(企业空间)标签，项目落到了用户项目
- 出现「分配租户(企业空间)」：行操作集合与集群页混用了
- 配额保存后为空：写入的是第二个 ResourceQuota，或 apply 的 name 与现有对象不一致

## 产品改版后如何更新自动化

- 句柄 workspace-projects:create / workspace-projects:edit-info / workspace-projects:quota / workspace-projects:delete
