# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04 集群级容器组 · 四态统计带

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `cluster-pods`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/pods`
- **需求**: `prd/kube-frontend/cluster-management/cluster-pods.md`

## 产品功能

统计带给出等待中 / 运行中 / 已完成 / 错误四项计数，点击某一项把列表收窄到该状态。

### 关联需求

- `prd/kube-frontend/cluster-management/cluster-pods.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04** — 页面顶部给出等待中 / 运行中 / 已完成 / 错误四项计数，取值为服务端按同一状态筛选后的总数；计数失败时该格显示 `-` 而不是 0；点击某格把列表收窄到该状态（请求携带 `status=Waiting|Running|Completed|Error`），再次点击或选择「全部状态」恢复全集。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/cluster-pods.md`](../../../../design/kube-frontend/cluster-management/cluster-pods.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/cluster-pods.md`](../../../../prd/kube-frontend/cluster-management/cluster-pods.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 一眼看出有没有卡住的容器组 (Priority: P1)

作为 **集群管理员**，我希望 **打开页面就看到每种状态各有多少**，以便 **不必逐页翻找异常**。

**Independent Test**：统计带四个数字之和等于容器组总数；点「已完成」后列表只剩该状态，且请求带 `status=Completed`。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 集群里至少有一个容器组

## 测试步骤

1. 用 API 分别读 status=Waiting/Running/Completed/Error 的 totalItems
2. 打开集群级容器组页，等待统计带出现数字
3. 核对四项计数与接口总数一致
4. 点击「已完成」，核对请求携带 status=Completed，且每行状态都是已完成
5. 再点一次同一格，核对恢复全集

## 期望结果

- 四项计数等于对应 status 的服务端总数
- 点击后请求带 status=Completed（大写开头的服务端词表），列表只剩该状态
- 再次点击取消筛选，行数回到 min(20, total)
- 某个状态读失败时该格显示 -，不是 0

## 失败排查

- 计数恒为 0：读的是列表响应而不是独立计数请求（服务端只回当前页）
- 筛选后空列表：发送了小写 completed 而不是服务端的 Completed
- 成员集群上整页等十秒：统计带被串在列表前面

## 产品改版后如何更新自动化

- 选择器见 pages/cluster_management.py 与 ClusterPodsPage.tsx
