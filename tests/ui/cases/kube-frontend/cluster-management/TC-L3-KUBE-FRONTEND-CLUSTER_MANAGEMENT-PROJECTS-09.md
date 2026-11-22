# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09 项目列表 · 批量删除（勾选范围与确认方式）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

项目列表提供勾选列与「批量删除」按钮，与旧 console 的 withList 一致。可勾选范围与单条删除完全相同；确认要求输入所选名称中的一个（或其一部分），删除按名称串行执行。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09** — 已知项目列表有多行，当使用批量删除，则列表提供勾选列与「批量删除」按钮（按钮**常驻**，无选择时禁用，不隐藏）。可勾选范围与单条「删除」的显示条件**完全一致**：`workspace !== 'system-workspace'` 且 `!isFedManaged` 的行才有勾选框，且不被「全选」包含。确认弹窗要求输入**所选项目名称中的一个（或其一部分）**——确认内容必须是名称而不是数量，否则「选了 3 个」会连误选的第 4 行一起删掉，确认后按名称**串行**逐个删除（批量删除在上游没有事务），成功后清空选择并刷新列表与两侧页签计数。切换类型页签、改变任一列头筛选、翻页、搜索或排序都必须清空选择——否则读者会删掉自己已经看不见的行。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 在列表里直接管理项目 (Priority: P1)

作为 **集群管理员**，我希望 **在本页创建项目、改别名/描述、改配额、把未分配的项目挂到租户(企业空间)、删除项目**，以便 **不必为每个写操作另找入口**。

**Independent Test**：创建项目后它出现在「用户项目」页签；给未分配项目分配租户(企业空间)后它出现在该租户下，且被指定账号拥有 `RoleBinding <user>-admin`。

## 前置与配置

- 已登录，且有删除 namespaces 的权限
- 准备两个未分配的临时项目（带时间戳），以及至少一个 system-workspace 下的项目

## 测试步骤

1. 打开项目列表，读取「批量删除」按钮的可用状态
2. 勾选一个临时项目，再次读取按钮状态
3. 切到「系统项目」页签，检查 system-workspace 的项目行是否有勾选框
4. 切回「用户项目」，勾选两个临时项目，点「批量删除」
5. 读取确认弹窗的提示文案与输入框占位
6. 输入一个数量（如 2），再输入所选项目名称的一部分
7. 确认删除，等待完成后检查列表与两侧页签计数
8. 清理：确保临时项目已删除

## 期望结果

- 「批量删除」按钮常驻，无选择时为禁用，不是隐藏
- 勾选后按钮变为可用
- system-workspace 下的项目**没有**勾选框（与单条「删除」的显示条件一致），且不被「全选」包含
- 确认弹窗要求输入**所选项目名称中的一个或其一部分**，并列出待删除的全部名称
- 输入数量（如 2）时确认按钮保持禁用——数量不是名称，无法证明看的是哪几行；输入名称的一部分后可用
- 删除按名称串行发出（每个项目一次 DELETE），不是一次批量请求
- 成功后勾选清空，列表刷新，两侧页签计数减少

## 失败排查

- 能勾选但删不掉：勾选列与行操作的可见条件用了两个不同的谓词
- 勾选在切换页签后仍保留：resetOn 没有包含页签与筛选值，读者会删掉看不见的行
- 确认只要求数量：数量确认的是「选了三个」而不是「选了这三个」，误选的行照样被删；`isConfirmationValid` 必须拒绝纯数字

## 产品改版后如何更新自动化

- 句柄 projects:select / projects:select:<name> / projects:bulk-delete
