# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05 集群级容器组 · 状态词表与原因

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `cluster-pods`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/pods`
- **需求**: `prd/kube-frontend/cluster-management/cluster-pods.md`

## 产品功能

状态列与筛选同词表；原因按需出现；等待中的行可查看条件列表。

### 关联需求

- `prd/kube-frontend/cluster-management/cluster-pods.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05** — 状态列显示的状态词与筛选发送的值同属一套四态（等待中 / 运行中 / 已完成 / 错误）：阶段为 Succeeded 的容器组显示「已完成」而不是「已终止」；状态徽标旁的原因只在它比阶段多说一件事时出现；等待中的行可通过信息图标查看该容器组的条件列表。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/cluster-pods.md`](../../../../design/kube-frontend/cluster-management/cluster-pods.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群里此刻有哪些容器组 (Priority: P1)

作为 **集群管理员**，我希望 **跨项目查看容器组**，以便 **在不知道属于哪个项目时先找到它**。

**Independent Test**：打开集群级容器组页，核对行数等于接口首页条数，项目列等于对象所在命名空间，名称链接带正确 workspace 段。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群里至少有一个已完成的容器组

## 测试步骤

1. 用 API 读 status=Completed 的首页，取其中一个容器组
2. 打开集群级容器组页，把列表收窄到「已完成」
3. 读该行状态列文本
4. 若有等待中的容器组，读其状态列与条件入口

## 期望结果

- 阶段为 Succeeded 的容器组状态列显示「已完成」，不显示「已终止」或 Succeeded
- 状态词只可能是 等待中 / 运行中 / 已完成 / 错误 四者之一
- 原因只在比阶段多说一件事时出现在名称下方（如 CrashLoopBackOff）
- 等待中的行有信息图标，可查看该容器组的条件列表

## 失败排查

- 状态列显示英文：单元格直接输出 API 枚举，没走共享 statusLabel
- 已完成的行被「已完成」筛选选中但徽标写「已终止」：状态列用了客户端三态
- 条件列表为空：按 PodReady 匹配条件，而类型实际是 Ready

## 产品改版后如何更新自动化

- 选择器见 pages/cluster_management.py 与 ClusterPodsPage.tsx
