# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01 集群项目详情 · 信息栏、四个页签与缺失项目

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/default`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

集群项目详情：左侧信息栏（别名(名称)、描述、状态、集群、租户、创建者、创建时间、全部标签）+ 四个页签（概览/容器组/网关/配额），页签写进 ?tab=；缺失项目显示 not-found 且无重试。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01** — 已知集群存在项目 `<name>`（命名空间对象可读），当从集群项目列表点击该项目名，则打开项目详情页；左侧信息栏显示 `别名(名称)`（别名缺失时只显示名称）、描述、状态徽标、集群、租户(企业空间)、创建者、创建时间与**全部**标签；读取命名空间失败时显示错误面板 + 重试；**项目不存在时显示 `namespace-detail:not-found` 说明且不提供重试**（resources 代理对缺失命名空间返回 500 且消息为 `namespace "<name>" not found`）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02** — 已知项目详情页有四个页签（概览 / 容器组 / 网关 / 配额），当打开页面，则默认显示「概览」；页签以 ai-kit `Tabs` 呈现（选中态为 `data-state=active`）；切换页签把选择写进 URL 的 `?tab=`，`replace` 不新增历史记录；`?tab=` 的非法值被忽略并回落到概览；深链 `?tab=pods` 直接打开容器组页签。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群里至少有一个可读项目（带 kubesphere.io/workspace 标签的命名空间）

## 测试步骤

1. 用 API 读集群命名空间列表，选一个项目（优先带别名者）
2. 打开 /kube-frontend/clusters/<cluster>/namespaces 列表，点击项目名链接
3. 核对信息栏：标题为「别名(名称)」或名称、状态徽标、集群、租户、创建者、创建时间、标签 chips
4. 依次点击四个页签，核对 URL 的 ?tab= 与选中态
5. 直接打开 ?tab=pods 深链，核对落在容器组页签
6. 打开 ?tab=bogus，核对回落到概览
7. 打开一个不存在的项目名，核对 not-found 句柄且无重试按钮

## 期望结果

- 详情 surface 可见且 data-ai-state 为 ready
- 标题等于「别名(名称)」（别名缺失时等于名称）
- 四个页签的 data-ai-id 为 namespace-detail:tab:{overview,pods,gateway,quota}，默认概览为 active
- 切换页签后 URL 含对应的 ?tab=，且浏览器历史不因页签切换增长
- ?tab=pods 直接显示容器组页签；?tab=bogus 回落到概览
- 不存在的项目显示 namespace-detail:not-found，且 namespace-detail:retry 数量为 0

## 失败排查

- 详情整页错误：命名空间路径写错（应为 /kube-frontend/clusters/<c>/namespaces/<name>）
- 缺失项目显示错误面板而非 not-found：只判断了 ApiError.isNotFound，未匹配 500 + not found 消息
- 页签切换后刷新回到概览：页签没写进 URL（只在组件 state 里）
- 列表点击无跳转：ClusterListPage namespaces 名称列没有 Link 到 namespace-detail 路由

## 产品改版后如何更新自动化

- 选择器：projects:link:<name>、namespace-detail:surface/heading/title/status/labels/cluster/workspace/creator/created-at/tab:*/not-found/back
