# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03 集群项目详情 · 概览的物理资源四图与时间窗

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/spaces?tab=overview`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

概览 › 物理资源：GPU 用量 / GPU 显存 / CPU / 内存四张趋势图，共用一套「自动刷新 / 刷新 / 时间范围」控件，纵轴与数值使用同一单位。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05** — 已知项目有监控序列，当打开「概览」的物理资源，则显示四张趋势图（GPU 用量 / GPU 显存 / CPU / 内存），共用一套「自动刷新 / 刷新 / 时间范围」控件（顺序固定，默认最近 1 小时）；切换时间范围后重新取数；某个指标没有序列时该图显示「本集群没有上报该指标」，有序列但窗口内无采样时显示「没有采样」——两者文案不同；纵轴与数值使用同一单位（CPU 为核、内存/显存为 GiB、GPU 为卡），不出现裸字节数。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 项目的命名空间监控可读（namespace_cpu_usage 有序列）

## 测试步骤

1. 用 API 读 /kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<ns>?metrics_filter=namespace_cpu_usage$，确认有 matrix
2. 打开 ?tab=overview，切到「物理资源」
3. 核对四张图与工具栏
4. 把时间范围改成「最近 6 小时」，核对请求的 start/end/step 变化
5. 读 CPU 图的纵轴刻度文本

## 期望结果

- 四张图的 data-ai-id 为 namespace-detail:resources:{gpu,gpuMemory,cpu,memory}，data-ai-state 为 ready
- 工具栏为 namespace-detail:resources:toolbar，含自动刷新、刷新与时间范围三个控件，默认「最近 1 小时」
- 请求路径为 /namespaces/<ns>（不是字面量 /namespace），返回 200
- 改时间窗后发出新请求，step 随窗口变化（1h→60s，6h→2m）
- CPU 图纵轴带「核」或 GiB 等单位，不出现裸的十位数

## 失败排查

- 面板显示「资源不存在」：rangeMetricsApi 的 namespace 作用域没有拼出 namespaces/<name>
- 纵轴出现 8000000000：只设了 formatValue，没设 formatAxis
- 四张图各有一个时间选择器：没有用共享的 MonitorControls，showRangePicker 未关
- 切换时间窗后曲线不变：queryKey 里没有 start/end/step

## 产品改版后如何更新自动化

- 选择器：namespace-detail:resources:physical、namespace-detail:resources:toolbar、namespace-detail:resources:{gpu,gpuMemory,cpu,memory}
