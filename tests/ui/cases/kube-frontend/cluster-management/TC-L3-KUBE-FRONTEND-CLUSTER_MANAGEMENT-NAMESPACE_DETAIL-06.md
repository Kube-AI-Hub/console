# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06 集群项目详情 · 配额页签（默认容器配额与项目配额）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/testaaa?tab=quota`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

配额页签：默认容器配额（LimitRange 的 Container 条目：CPU/内存的预留与上限，集群有加速卡时加 GPU 类型/上限）+ 项目配额（逐资源「已使用 / 上限」与用量条；无上限时不画条）。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-08** — 已知项目有或没有配额，当打开「配额」页签，则上方「默认容器配额」显示 LimitRange 的 `Container` 条目：CPU 预留 / CPU 上限 / 内存预留 / 内存上限，以及（集群有加速卡时）GPU 类型与 GPU 上限；留空的项显示「无预留」/「无上限」，不是 `0`；没有 LimitRange 时显示「该项目没有设置默认容器配额」。下方「项目配额」逐资源显示已使用 / 上限与用量条；**上限缺失时显示「无上限」且不画用量条**（没有分母就没有百分比）；资源名为中文标签，未知资源键显示原始键名而不是空单元格。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 选一个设置了 ResourceQuota 的项目（例如 testaaa，hard 含 requests.cambricon.com/mlu370）

## 测试步骤

1. 用 API 读 /api/v1/namespaces/<ns>/{resourcequotas,limitranges}
2. 用 API 读 /kapis/resources.kubesphere.io/v1alpha2/namespaces/<ns>/quotas
3. 打开 ?tab=quota
4. 核对默认容器配额六个读数
5. 核对项目配额的资源行、数值与用量条
6. 打开一个没有 ResourceQuota 的项目，核对空态

## 期望结果

- 默认容器配额区块 data-ai-id 为 namespace-detail:quota:default，六个读数为 :quota:{cpu-request,cpu-limit,memory-request,memory-limit,gpu-type,gpu-limit}
- 留空项显示「无预留」/「无上限」，不是 0
- 项目配额行数 = 聚合 used 与 hard 的键并集
- 有 hard 的资源显示用量条 :quota:bar:<key>；无 hard 的资源显示「无上限」且没有条
- 资源名为中文标签（quota.resource.*），未知键显示原始键名
- 没有 ResourceQuota 的项目显示 namespace-detail:quota:project-empty

## 失败排查

- 项目配额为空：读了 ResourceQuota 对象而非 kapis 聚合
- 无上限的资源画了 0% 条：没有分母时仍画了条
- 全部资源名是英文键：没有走 quota.resource.* 映射
- GPU 行出现在 CPU-only 集群：没有按 gpu.kinds 是否为空决定渲染

## 产品改版后如何更新自动化

- 选择器：namespace-detail:quota、:quota:default、:quota:default-grid、:quota:project、:quota:list、:quota:resource:<key>、:quota:value:<key>、:quota:bar:<key>、:quota:project-empty
