# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08 集群级容器组 · 行内编辑 YAML 与删除

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `cluster-pods`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/pods`
- **需求**: `prd/kube-frontend/cluster-management/cluster-pods.md`

## 产品功能

集群级容器组列表的行操作提供编辑 YAML 与删除，两者都写入该行自己的命名空间。

### 关联需求

- `prd/kube-frontend/cluster-management/cluster-pods.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08** — 工具栏提供「全部项目」筛选：选中一个项目后列表与四项计数都只统计该项目（请求带 `namespaces/<ns>` 段），清空后恢复跨项目；该筛选是范围而不是收窄，单独使用时空列表显示「没有容器组」而不是「没有匹配」。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/cluster-pods.md`](../../../../design/kube-frontend/cluster-management/cluster-pods.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `story` 对应；改需求即改这里。

### US3 - 从列表直接处理一个容器组 (Priority: P2)

作为 **集群管理员**，我希望 **在行内编辑 YAML 或删除**，以便 **不必先跳到它所属的项目**。

**Independent Test**：对一行执行删除，回读该对象 404；请求路径含该行自己的 `namespaces/<ns>` 段。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 在测试命名空间里创建一个临时容器组（唯一命名，失败也清理）

## 测试步骤

1. 用 API 在 default 命名空间创建一个唯一的临时容器组
2. 打开集群级容器组页，按创建时间排序（默认）找到它
3. 打开行菜单，核对两项动作
4. 打开编辑 YAML，核对名称被锁定且内容是该对象的文档
5. 删除该行，输入对象名确认
6. 用 API 回读该对象

## 期望结果

- 行菜单只有「编辑 YAML」与「删除」两项
- 删除请求路径含该行的 namespaces/<ns> 段
- 回读返回 404，列表与统计带都重新读取
- 联邦化对象（kubefed.io/managed=true）不提供这两项

## 失败排查

- 删除 404/405：写请求用了页面的空 namespace，路径成了集合端点
- 删除后行仍在：kapis informer 缓存约 1 秒才翻转，需要延迟重取
- 删除按钮一直置灰：确认文本规则是单对象必须输入完整对象名

## 产品改版后如何更新自动化

- 选择器见 pages/cluster_management.py 与 ClusterPodsPage.tsx
