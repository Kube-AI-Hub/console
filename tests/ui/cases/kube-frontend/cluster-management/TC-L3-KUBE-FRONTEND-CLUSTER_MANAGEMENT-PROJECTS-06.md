# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06 项目列表 · 创建项目（三字段、/api/v1、系统页签无入口）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

在「用户项目」页签可以创建项目。弹窗只有名称、别名、描述三个字段，提交走 POST /api/v1/namespaces。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06** — 已知当前账号有创建项目的权限，当在「用户项目」页签点「创建项目」，则弹窗只要求**名称、别名、描述**三个字段（与旧 console 的 `Modals/ProjectCreate` 一致：集群由页面传入所以不渲染集群选择器，页面不传租户(企业空间)所以也不渲染租户(企业空间)）。名称必填、最长 63、必须匹配 `/^[a-z]([-a-z0-9]*[a-z0-9])?$/`、不能以 `kube-` 开头、重名时提示已存在；别名最长 63、必须匹配 `/^(?!-)([a-zA-Z0-9\u4e00-\u9fa5-]+)(?<!-)$/`；描述最长 256。提交走 `POST /api/v1/namespaces`（不是 kapis——该集合只注册 GET，POST 返回 405），别名与描述写入 `kubesphere.io/alias-name` / `kubesphere.io/description` 注解。创建成功后列表与两侧页签计数刷新，弹窗关闭；失败时弹窗保留已填内容并显示原因。**「系统项目」页签不显示创建入口**（旧页 `onCreate={this.type === 'system' ? null : this.showCreate}`）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 在列表里直接管理项目 (Priority: P1)

作为 **集群管理员**，我希望 **在本页创建项目、改别名/描述、改配额、把未分配的项目挂到租户(企业空间)、删除项目**，以便 **不必为每个写操作另找入口**。

**Independent Test**：创建项目后它出现在「用户项目」页签；给未分配项目分配租户(企业空间)后它出现在该租户下，且被指定账号拥有 `RoleBinding <user>-admin`。

## 前置与配置

- 已登录，且有创建 namespaces 的权限
- 准备一个带时间戳的测试项目名（如 zz-e2e-<ts>），并确保它不存在

## 测试步骤

1. 打开项目列表，确认当前在「用户项目」页签
2. 点「创建项目」，读取弹窗里的字段
3. 输入大写开头或带下划线的名称并提交
4. 输入以 kube- 开头的名称并提交
5. 输入合法名称、别名（中文）、描述并提交
6. 等待创建成功后刷新列表，按名称搜索该项目
7. 切到「系统项目」页签，检查是否还有创建入口
8. 清理：删除测试项目

## 期望结果

- 弹窗只有名称、别名、描述三个字段，没有集群与租户(企业空间)选择器
- 非法名称在本地被拒绝且不发出请求，提示指出规则（kube- 前缀有单独提示）
- 创建成功后弹窗关闭，列表出现该项目，名称为「别名(名称)」
- 该项目的 metadata.labels 不含 kubesphere.io/workspace（集群页创建的是未分配项目）
- 「系统项目」页签没有创建入口

## 失败排查

- 提交返回 405：走的是 kapis resources 的 POST，该集合只注册 GET
- 创建后不在列表里：项目带了 system-workspace 标签

## 产品改版后如何更新自动化

- 创建句柄 projects:create，弹窗字段 ai-field-name / ai-field-alias / ai-field-description
