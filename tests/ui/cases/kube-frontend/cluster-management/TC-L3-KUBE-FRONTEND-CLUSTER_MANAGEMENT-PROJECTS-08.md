# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08 项目列表 · 行操作（编辑信息/编辑配额/分配租户(企业空间)/删除）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

行操作菜单按旧 console 的规则提供四项。其中「分配租户(企业空间)」是两步写入：先写 workspace 标签与 creator 注解，再绑定项目管理员（RoleBinding）。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08** — 已知项目列表有行，当打开行操作菜单，则按旧页规则提供：**编辑信息**（`!isFedManaged`；merge-patch 只写 `kubesphere.io/alias-name` 与 `kubesphere.io/description`，清空的字段以 `null` 发送以真正移除）、**编辑配额**（`!isFedManaged`；点击时才读取 `projectQuotaApi.list` 并把第一个配额交给 `QuotaEditDialog`，不做配额删除）、**分配租户(企业空间)**（仅当行**没有** `kubesphere.io/workspace` 标签且 `!isFedManaged`；**两步写入**：① merge-patch 写 `metadata.labels['kubesphere.io/workspace']`（合并已有标签，不能只发这一个键）与 `metadata.annotations['kubesphere.io/creator']`；② `POST /kapis/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`，body `[{ username, roleRef: 'admin' }]`。第二步失败时项目已归属但管理员未绑定，必须显示可见错误并说明可重试；**不静默回滚**，因为重试第二步是幂等的（同名绑定已存在时 409 视为成功），回滚反而引入两次写入的竞态。成员端点**带**集群段：`/kapis/clusters/<c>/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`——旧页代码里的 `klusters/<c>` 在请求发出前被 `getClusterUrl()` 重排成这个形状；不带集群段时 host 无法解析子集群命名空间里的 `admin` Role，返回 404）、**删除**（`workspace !== 'system-workspace'` 且 `!isFedManaged`；二次确认需输入项目名）。`isFedManaged` 读注解 `kubefed.io/managed === 'true'`。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 在列表里直接管理项目 (Priority: P1)

作为 **集群管理员**，我希望 **在本页创建项目、改别名/描述、改配额、把未分配的项目挂到租户(企业空间)、删除项目**，以便 **不必为每个写操作另找入口**。

**Independent Test**：创建项目后它出现在「用户项目」页签；给未分配项目分配租户(企业空间)后它出现在该租户下，且被指定账号拥有 `RoleBinding <user>-admin`。

## 前置与配置

- 已登录，且有集群权限
- 准备一个未分配租户(企业空间)的测试项目（无 kubesphere.io/workspace 标签）
- 准备一个已分配租户(企业空间)的项目
- 准备一个已存在的普通账号（不是 admin），用于验证绑定

## 测试步骤

1. 打开已分配项目的行操作菜单，读取菜单项
2. 打开未分配项目的行操作菜单，读取菜单项
3. 在已分配项目上点「编辑信息」，改别名并保存，然后刷新列表
4. 在已分配项目上点「编辑配额」，观察点击前与点击后的请求
5. 在未分配项目上点「分配租户(企业空间)」，选择一个租户(企业空间)与普通账号并确认
6. 用 kubectl 读取该项目的标签与该账号的 RoleBinding
7. 在已分配项目上点「删除」，确认按钮在输入项目名之前不可用
8. 清理：删除测试项目

## 期望结果

- 已分配项目的菜单有「编辑信息 / 编辑配额 / 删除」，没有「分配租户(企业空间)」
- 未分配项目的菜单四项都有
- 编辑信息保存后名称列变为「别名(名称)」；清空别名后恢复为名称
- 编辑配额只在点击后才发出 resourcequotas 读请求，弹窗以现有配额为 placeholder
- {'分配租户(企业空间)发出两次写入：PATCH 带 workspace 标签（保留原有标签）与 creator 注解，随后 POST /kapis/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members，body 为 [{username, roleRef': 'admin}]（路径不带 klusters 段）'}
- 项目标签为所选租户(企业空间)，且该账号在项目内存在 RoleBinding（roleRef Role/admin）
- 删除确认需输入项目名；system-workspace 的项目与联邦项目不提供删除

## 失败排查

- 分配后账号没有权限：只写了标签，漏了 members 绑定
- members 请求 404：路径带了 klusters/<cluster> 段
- 标签被抹掉：PATCH 只发了 workspace 一个键，没有合并项目原有标签

## 产品改版后如何更新自动化

- 句柄 projects:edit-info / projects:quota / projects:assign-workspace / projects:delete
