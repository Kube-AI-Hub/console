# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07 集群级容器组 · 项目范围筛选

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `cluster-pods`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/pods`
- **需求**: `prd/kube-frontend/cluster-management/cluster-pods.md`

## 产品功能

工具栏的「全部项目」筛选把列表与统计带一起收窄到一个项目。

### 关联需求

- `prd/kube-frontend/cluster-management/cluster-pods.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07** — 行操作提供「编辑 YAML」与「删除」，两者都写入该行自己的命名空间；删除需输入对象名确认，成功后列表与计数都重新读取；联邦化（`kubefed.io/managed=true`）的行不提供这两项。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/cluster-pods.md`](../../../../design/kube-frontend/cluster-management/cluster-pods.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群里此刻有哪些容器组 (Priority: P1)

作为 **集群管理员**，我希望 **跨项目查看容器组**，以便 **在不知道属于哪个项目时先找到它**。

**Independent Test**：打开集群级容器组页，核对行数等于接口首页条数，项目列等于对象所在命名空间，名称链接带正确 workspace 段。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群里至少有一个带容器组的项目

## 测试步骤

1. 用 API 读某个项目的容器组总数、四态计数与跨项目总数
2. 打开集群级容器组页
3. 在「全部项目」里选中该项目，捕获列表请求
4. 核对行数与统计带
5. 清空筛选

## 期望结果

- 选中后请求路径含 namespaces/<project> 段，行数等于 min(20, 该项目总数)
- 统计带四项随之收窄（四项之和等于该项目总数）
- 清空后恢复跨项目行数
- 单独使用项目筛选造成的空列表显示「没有容器组」，不是「没有匹配」

## 失败排查

- 统计带仍是集群总数：计数查询键没带项目
- 选中后行数不变：请求仍读跨项目集合（namespace 为空）
- 空项目显示「没有匹配」：把范围筛选当成了收窄

## 产品改版后如何更新自动化

- 选择器见 pages/cluster_management.py 与 ClusterPodsPage.tsx
