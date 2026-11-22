# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05 集群项目详情 · 网关页签（只读两卡）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/spaces?tab=gateway`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

网关页签：集群网关卡（名称/访问方式/地址 + 查看详情）在上，项目网关卡（名称/访问方式/地址/节点端口/副本/链路追踪/创建者/创建时间 + 就绪徽标）在下；项目无网关时显示「项目网关未启用」与前往项目设置的链接；两卡都只读。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07** — 已知项目有或没有网关，当打开「网关」页签，则上方显示**集群网关**卡（名称 / 访问方式 / 访问地址 + 「查看详情」链到集群网关详情），下方显示**项目网关**卡（名称 / 访问方式 / 地址 / 节点端口 / 副本 / 链路追踪 / 创建者 / 创建时间 + 就绪徽标）；项目没有网关时显示「项目网关未启用」与一句说明，并提供前往项目设置的链接；两张卡都只读（写留在项目设置页）；读取失败显示错误面板 + 重试。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群已安装集群网关（kubesphere-router-kubesphere-system）

## 测试步骤

1. 用 API 读 /kapis/gateway.kubesphere.io/v1alpha1/namespaces/kubesphere-controls-system/gateways，确认集群网关存在
2. 用 API 读项目网关（同 group 的 namespaces/<ns>/gateways）
3. 打开 ?tab=gateway
4. 核对两张卡与字段
5. 若项目无网关，核对空态与设置链接
6. 核对页签内没有创建/编辑/删除按钮

## 期望结果

- 集群网关卡 data-ai-id 为 namespace-detail:gateway:cluster，含 name/type/address 与「查看详情」链接
- 项目网关卡 data-ai-id 为 namespace-detail:gateway:project，含 name/type/address/node-ports/replicas/tracing/creator/created-at
- 项目无网关时显示 namespace-detail:gateway:empty 与 namespace-detail:gateway:settings-link
- 两卡都没有写按钮（写留在项目设置页）

## 失败排查

- 集群网关卡不出现：按 namespace 过滤而非固定名 kubesphere-router-kubesphere-system
- 项目网关卡把项目路由当成集群网关：没按安装器固定名挑选
- 出现创建按钮：把项目设置页的写路径复制了一份

## 产品改版后如何更新自动化

- 选择器：namespace-detail:gateway:{cluster,project,empty,settings-link,retry}、namespace-detail:tab:gateway
