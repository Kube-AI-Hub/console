# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04 项目列表 · 用户项目/系统项目页签（服务端选择器）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

项目列表顶部有「用户项目 / 系统项目」两个页签，默认用户项目；切换以服务端标签选择器重新读取，表格不卸载。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04** — 已知集群里有用户项目与系统项目，当打开项目列表，则顶部提供「用户项目 / 系统项目」两个互斥选项，默认「用户项目」，并以 ai-kit `Tabs` 呈现（选中态为 `data-state=active`，两侧显示项目数）。切换会以**服务端标签选择器**重新读取：用户项目 `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject`，系统项目 `kubesphere.io/workspace=system-workspace`；选择器是查询键的一部分，切换必须真的发出请求并换掉行，不能复用另一页的缓存。切换后回到第 1 页；切换集群时回到「用户项目」。切换不卸载表格（搜索词、页码、列显隐保留）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看到集群里有哪些项目 (Priority: P1)

作为 **集群管理员**，我希望 **一次看到所有项目及其所属租户(企业空间)与资源用量**，以便 **确认归属关系并判断哪个项目在占用资源**。

**Independent Test**：打开项目页，核对名称集合与 `kubectl get ns` 一致，GPU/CPU/内存/容器组列与该项目的实际用量一致。

## 前置与配置

- 已登录，且有集群权限
- 集群里同时存在带 system-workspace 标签与不带该标签的项目

## 测试步骤

1. 打开项目列表，读取页签与第一个列表请求的 labelSelector
2. 切到「系统项目」，读取新的请求与行内容
3. 切回「用户项目」
4. 在搜索框输入一个词，再切换页签，检查搜索词是否保留

## 期望结果

- 默认「用户项目」，选中页签的 data-state 为 active，两侧显示项目数
- 用户项目请求的 labelSelector 为 kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject
- 系统项目请求的 labelSelector 为 kubesphere.io/workspace=system-workspace，且行内容真的换了
- 切换后回到第 1 页
- 切换不卸载表格：搜索词与列显隐保留

## 失败排查

- 切换后行不变：选择器没进查询键，两个页签共用一条缓存
- 页签没有计数：计数请求失败，或读了当前页的 total 而不是服务端 totalItems

## 产品改版后如何更新自动化

- 句柄 namespaces:type:user / namespaces:type:system
