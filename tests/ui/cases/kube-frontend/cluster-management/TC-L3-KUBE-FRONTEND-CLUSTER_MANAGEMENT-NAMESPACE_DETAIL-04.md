# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04 集群项目详情 · 容器组页签

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/spaces?tab=pods`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

容器组页签：该项目的容器组，每行含名称（链到容器组详情）、状态与原因、创建时间、就绪计数、项目/IP、GPU/显存/CPU/内存四列当前值与行内趋势；行可展开容器列表。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06** — 已知项目里有容器组，当打开「容器组」页签，则列出该项目的容器组，每行显示名称（链到容器组详情）、状态徽标与 kubectl 原因、创建时间、容器就绪计数、项目/容器组 IP，以及 GPU / GPU 显存 / CPU / 内存四列当前值与最近一小时的行内趋势；未上报的读数显示 `-`，不画 0 线；行可展开容器列表（日志/终端入口）；分页 10/20/50/100、搜索与列显隐可用；项目没有容器组时显示空态「暂无容器组」，与「搜索无匹配」文案不同。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

## 前置与配置

- 已登录，且对 host 集群有读取权限
- 项目里至少有一个容器组（例如 spaces）

## 测试步骤

1. 用 API 读 /kapis/resources.kubesphere.io/v1alpha3/namespaces/<ns>/pods?limit=-1，记下容器组名集合
2. 用 API 读 /kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<ns>/pods?last=true，记下 pod_cpu_usage 的读数
3. 打开 ?tab=pods
4. 核对行数、名称集合与四列读数
5. 点一行展开容器列表，核对容器行
6. 搜索一个不存在的名字，核对「无匹配」文案

## 期望结果

- 表行数等于 API 返回的容器组数（一页内）
- 名称链接包含 workspace/clusters/<c>/projects/<ns>/pods/<name> 段
- CPU 列显示与 pod_cpu_usage 一致的值（核或毫核），未上报的显示 `-`
- 每行四个读数下有 40px 趋势，无序列的行不画空框
- 展开后出现容器行，含日志与终端入口
- 搜索无结果显示「无匹配」而不是「暂无容器组」

## 失败排查

- 四列全是 `-`：namespacePodMetrics 按 pod 名 keyed，而表按 namespace/pod 查找，未在调用点重映射
- 行数为 0：读了节点级 /nodes/<n>/pods 或用了 fieldSelector（kapis 代理忽略它）
- 展开无内容：容器数来自 status.containerStatuses，未含 init 容器

## 产品改版后如何更新自动化

- 选择器：namespace-detail:tab:pods、namespace-detail:pods 前缀下的 :link:/:status:/:gpu:/:cpu:/:memory:/:trend:*
