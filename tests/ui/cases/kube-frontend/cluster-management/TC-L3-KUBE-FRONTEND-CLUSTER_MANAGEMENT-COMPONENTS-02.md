# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02 系统组件 · 后端按 Service 选择器读取

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `components`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/components`
- **需求**: `prd/kube-frontend/cluster-management/components.md`

## 产品功能

名称与后端容器组名不同的组件（如 ks-minio-svc → ks-minio-0）也能在详情里列出其全部后端。

### 关联需求

- `prd/kube-frontend/cluster-management/components.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/components.md`](../../../../prd/kube-frontend/cluster-management/components.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02** — 组件的后端容器组按**其 Service 的选择器**读取，不按容器组名称前缀猜：

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/components.md`](../../../../design/kube-frontend/cluster-management/components.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/components.md`](../../../../prd/kube-frontend/cluster-management/components.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 从异常走到具体后端容器组 (Priority: P1)

作为 **集群管理员**，我希望 **点进一个组件看到它真正在跑的容器组**，以便 **在组件不健康时定位到具体 Pod**。

**Independent Test**：打开 `ks-minio-svc` 详情，后端容器组列出 `ks-minio-0`（名称与组件名不同）。

## 前置与配置

- 已登录且可读取集群组件与容器组
- 组件列表里存在一个 label 与名称不一致的组件

## 测试步骤

1. 用 API 读取组件列表，挑出 label 与 name 不一致的组件
2. 对每个组件按其 label 读取 pods，记录数量
3. 打开其中一个组件的详情，读取容器组行数

## 期望结果

- 每个组件按 label 读到的 Pod 数与 totalBackends 一致
- 详情页列出的容器组名称不必以组件名开头（如 ks-minio-svc 列出 ks-minio-0）
- 属性区显示该组件的选择器

## 失败排查

- 容器组为空说明仍按名称前缀匹配，或 label 没有透传到 summary
- 选择器为空时页面显示「没有后端容器组」而不是列出整个命名空间

## 产品改版后如何更新自动化

- 选择器：component-detail:selector / component-pods
