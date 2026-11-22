# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02 集群项目详情 · 概览的应用资源计数与异常负载

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/spaces?tab=overview`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

概览 › 应用资源：九张计数卡（容器组/部署/有状态副本集/守护进程集/任务/定时任务/存储卷/服务/应用路由），数值取自 kapis 聚合 data.used；被配额限制的资源显示 / 上限；异常负载数 > 0 时显示徽标，集群不上报时整块说明。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03** — 已知项目在运行负载，当打开「概览」的应用资源，则显示九张计数卡（容器组 / 部署 / 有状态副本集 / 守护进程集 / 任务 / 定时任务 / 存储卷 / 服务 / 应用路由），数值来自 kapis 聚合 `/kapis/resources.kubesphere.io/v1alpha2/namespaces/<ns>/quotas` 的 `data.used`（**不是** ResourceQuota 对象——后者只含被 `spec.hard` 限制的资源，没有配额的项目的对象里一个键都没有）；某资源被配额限制时卡片副行显示 `/ <上限>`；某键在聚合里缺失时显示 `-`，不显示 `0`；卡片可点击进入项目控制台对应的列表页。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04** — 已知集群上报异常负载，当打开「概览」的应用资源，则在不健康负载数 > 0 的卡片上显示异常徽标与 tooltip；集群**不**上报异常负载（成员集群 `abnormalworkloads` 返回 404）时，整块顶部显示一句说明，且卡片不显示绿色的 0。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 选一个正在运行负载的项目（容器组数 > 0），例如 spaces

## 测试步骤

1. 用 API 读 /kapis/resources.kubesphere.io/v1alpha2/namespaces/<ns>/quotas，记下 data.used 与 data.hard
2. 用 API 读同前缀 /abnormalworkloads，记下各键
3. 打开 ?tab=overview，切到「应用资源」
4. 逐张核对九个计数卡的数值与副行
5. 若 abnormalworkloads 有非零值，核对该卡的异常徽标与 tooltip

## 期望结果

- 九张卡的 data-ai-id 为 namespace-detail:resources:card:{pods,deployments,statefulsets,daemonsets,jobs,cronjobs,volumes,services,routes}
- 每张卡的数值等于 API 的 data.used 对应键；聚合里缺失的键显示 `-`，不是 `0`
- 有 data.hard 的资源，卡片副行为「/ <上限>」
- 异常负载非零的卡片显示 namespace-detail:resources:abnormal:<key>，tooltip 含数量
- 集群不上报异常负载时（成员集群 404）显示 namespace-detail:resources:abnormal-unavailable，且没有任何 abnormal 徽标

## 失败排查

- 全部显示 `-`：读了 v1alpha3（该版本对 quotas/abnormalworkloads 返回 404），应为 v1alpha2
- 全部显示 0：读了 ResourceQuota 对象的 spec.hard（没配额的项目对象为空）
- 有配额的资源没显示上限：只读了 used，没读 hard
- 成员集群显示绿色 0：把 404 当成了「没有异常」

## 产品改版后如何更新自动化

- 选择器：namespace-detail:resources:{application,physical}、namespace-detail:resources:card:<key>、namespace-detail:resources:abnormal:<key>、namespace-detail:resources:abnormal-unavailable
