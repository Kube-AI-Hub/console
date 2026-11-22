# 集群作用域项目详情 · 技术方案（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/namespace-detail.md)

## 概述

`/kube-frontend/clusters/<cluster>/namespaces/<name>`：集群项目列表行下钻的项目详情。左侧信息栏 + 四个页签（概览 / 容器组 / 网关 / 配额），以及旧 console 的四个写入口。

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01 — 信息栏与四个页签、not-found
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02 — 页签与 `?tab=` 深链（DEC-03）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03 — 应用资源九卡取聚合（DEC-04）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04 — 异常负载不可读的说明（DEC-04）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05 — 物理资源四图与单位（DEC-06）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06 — 容器组页签复用共享表
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07 — 网关只读两卡
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-08 — 配额两半与「无上限」（DEC-04）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-09 — 编辑信息 merge-patch
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-10 — 编辑项目配额 PATCH/POST
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-11 — 编辑默认容器配额 PUT 且保留其它条目（DEC-07）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-12 — 删除与写权限门控（DEC-08）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-13 — 成员集群的配额/限额读（DEC-01）
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-14 — 未就绪由路由层接管

## 设计目标与非目标

目标：集群管理员不离开集群控制台即可看清一个项目的身份、负载、用量、入口与额度，并完成改名 / 调额度 / 删项目。
非目标：项目成员与角色管理、网关的写操作、命名空间的 YAML 编辑。

## 关键约束

- 命名空间对象：`projectInfoApi(api).get({cluster, namespace})`。
- 配额 / 限额对象：`coreReadPath(cluster, 'namespaces/<ns>/resourcequotas' | 'limitranges')`。
- 计数聚合：`/kapis/resources.kubesphere.io/v1alpha2/namespaces/<ns>/quotas`（**v1alpha2**）。
- 异常负载：同前缀 `/abnormalworkloads`。
- 监控：`rangeMetricsApi.cluster({ scope: 'namespace', namespace })` 与 `nodeResourcesApi.namespacePod{ s, Metrics, Trends }`。
- 缺失命名空间：resources 代理返回 **500**，正文 `namespace "<name>" not found`。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01 — 复用 projectInfoApi 的命名空间 + 配额读，但配额改走 `coreReadPath`

**为什么**：`projectInfoApi` 已经把命名空间对象与 ResourceQuota 合成一次读取，配额口径与项目设置页一致。它原先用 `corePath`，在成员集群上被路由到 kapis 代理，而该代理对 `resourcequotas` 返回 404 `resource is not supported`，于是成员集群的配额永远显示「没有」。新增 `coreReadPath` 用核心组的成员形态 `/api/clusters/<c>/v1/...`（实测 200），只替换这两处读，host 路径不变。
**被否方案**：在页面里自己拼两条请求。会让集群详情与项目设置页出现两套配额映射。
**何时重新考虑**：kapis 代理开始服务 `resourcequotas` / `limitranges` 时，可退回单一 `corePath`。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02 — 缺失项目按消息识别，而不是按状态码

**为什么**：实测 `GET /kapis/resources.kubesphere.io/v1alpha3/namespaces/<missing>` 返回 **500** 且正文是 `namespace "<name>" not found`。只按 `ApiError.isNotFound` 判断会把删除的项目显示成「服务端错误 + 重试」，而重试永远不会成功。
**被否方案**：把 500 一律当 not-found。会掩盖真实 500。
**何时重新考虑**：resources 代理修正为 404 后，可退化为状态码判断（保留消息兜底）。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03 — 页签而不是平铺，页签写进 URL

**为什么**：旧页的四个页签是四类任务（判断健康 / 看负载 / 看入口 / 看额度）。平铺成一屏长滚动后每块内容都在，用户仍会说「丢了页签」（指南 §46）。页签放在 `?tab=` 里，才能给出「这个项目的容器组」这样的链接，也让浏览器后退按页签走。
**被否方案**：四个独立子路由（`/namespaces/<ns>/pods` 等）。那会与项目控制台的同名路径形成两套 URL 表达同一批对象，且列表页的返回目标要记四个。
**何时重新考虑**：某个页签增长到需要自己的子页签时，提升为子路由。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04 — 应用资源计数取 kapis 聚合，不取 ResourceQuota 对象

**为什么**：`spec.hard` 只含被管理员限制的资源。一个跑着 9 个部署、没有配额的项目，其 ResourceQuota 对象是 `{}`（或根本不存在），而聚合的 `data.used` 报告 `count/deployments.apps: 9`。读对象会让页面在跑着 38 个服务的项目上写「该项目没有设置资源配额」。旧 console 读的也是这个聚合。
**被否方案**：从 `metrics.k8s.io` 或各资源列表的 `totalItems` 逐个计数。九个列表 = 九个请求，且 `totalItems` 受 `limit` 影响。
**何时重新考虑**：聚合接口下线时。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05 — 应用资源不画迷你曲线

**为什么**：旧页在每张计数卡下画 44px 面积图，数据来自 `namespace_deployment_count` 等。本集群实测九个指标里只有 pod / pvc / service / secret / configmap 有序列，其余七个为空——画出来是一排空框。计数本身是事实，没有序列不是「图表坏了」；曲线归物理资源页签。
**被否方案**：用计数聚合同样的数字画一条平线。那是在编造趋势。
**何时重新考虑**：集群的 recording rules 补齐这七个 `namespace_*_count` 指标后。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06 — 物理资源的 `scope: 'namespace'` 修在共享层

**为什么**：`rangeMetricsApi.cluster({ scope: 'namespace' })` 原先直接把这个字符串当路径段，拼出 `/kapis/.../namespace`——不是资源，404，面板显示「资源不存在」。namespace 作用域由「段 + 名字」两半组成，必须在同一处拼起来；否则每个调用方都要自己拼，而 `node` 已经这么做了。
**被否方案**：在页面里直接调 `apiClient.request`。会让同一族指标出现两种请求写法。
**何时重新考虑**：不。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07 — 编辑默认容器配额用 PUT，且保留其它 `limits[]` 条目

**为什么**：`spec.limits` 是列表，merge-patch 对列表是整体替换；而一个 LimitRange 可能同时约束 `Pod` 或厂商资源。用 PUT 带 `resourceVersion` 既保留未展示的条目，也让并发编辑变成 409 而不是静默覆盖。
**被否方案**：merge-patch 只发 `Container` 条目。会静默删掉 `Pod` 上限，Kubernetes 不再执行它。
**何时重新考虑**：LimitRange 的 `limits` 变成 map 结构（不会）。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-08 — 写入口按 IAM 自评门控，且 fail open

**为什么**：权限判断必须用 ks-apiserver 的 IAM 检查（以请求用户求值），kube SSAR 经代理时会以 service account 求值而全部 allowed。检查失败（旧后端 404/405）时**不**隐藏入口：一次网络抖动不该拿走已授权的动作。
**被否方案**：读 `globals` 式的静态模块开关。它不反映当前身份。
**何时重新考虑**：不。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-09 — 收敛「快捷入口」为单一「进入项目控制台」

**为什么**：上一版页面底部有三颗胶囊（项目概览 / 容器组 / 配置字典）。这三项就是项目控制台的侧栏本身，列在这里等于把目的地菜单复制一份，且只复制了三项、与真实侧栏不一致。一个以目的地命名的入口给的是同一能力，不需要同步维护。
**被否方案**：保留三颗胶囊。用户已明确选择去掉。
**何时重新考虑**：若项目控制台需要从集群侧带参数进入（例如预置筛选），入口才需要按目的地拆分。

## 系统现状

旧 console 的 `/clusters/<cluster>/projects/<namespace>/{overview,pods,gateway,quota}` 是集群视角的项目详情：左侧 `BaseInfo` 卡 + 四个页签。新 console 的第一版只有一张只读的「基本信息 / 配额 / 限额 / 快捷入口」单列页，没有页签、没有资源用量、没有容器组、没有网关、没有写入口。

## 仓库落点

- 页面：`apps/console-next/src/pages/cluster/NamespaceDetailPage.tsx`
- 页签组件：`NamespaceInfoSidebar.tsx`、`NamespaceResourceStatus.tsx`、`NamespaceQuotaTab.tsx`、`NamespaceGatewayTab.tsx`
- 容器组表：`apps/console-next/src/pages/cluster/PodsTable.tsx`（与组件详情共用）
- 配额弹窗：`apps/console-next/src/pages/settings/{QuotaEditDialog,LimitRangeEditDialog}.tsx`
- 路由：`apps/console-next/src/routes/kube-frontend.clusters.$cluster/namespaces/$name.tsx`（`validateSearch` 解析 `?tab=`）
- API：`packages/api-client/src/{iam,cluster,node-resources,paths,permissions}.ts`

## 对外契约

| 用途 | 路径 | 字段 |
| --- | --- | --- |
| 命名空间 | `/kapis/resources.kubesphere.io/v1alpha3/namespaces/<name>` | `metadata.labels/annotations/creationTimestamp`、`status.phase` |
| 配额对象 | `/api/v1/namespaces/<name>/resourcequotas`（member `/api/clusters/<c>/v1/...`） | `spec.hard`、`status.used` |
| 限额 | 同上 `limitranges` | `spec.limits[]`、`metadata.resourceVersion` |
| 计数聚合 | `/kapis/resources.kubesphere.io/v1alpha2/namespaces/<name>/quotas` | `data.{used,hard,left}` |
| 异常负载 | 同前缀 `/abnormalworkloads` | `data.{deployments,statefulsets,daemonsets,jobs,pods,persistentvolumeclaims}` |
| 命名空间指标 | `/kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<name>` | matrix |
| 容器组读数 | `/kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<name>/pods` | vector（`last=true`）/ matrix（range） |
| 项目容器组 | `/kapis/resources.kubesphere.io/v1alpha3/namespaces/<name>/pods?limit=-1` | 完整 Pod 对象 |

## 不变量

1. 计数卡的数值来自聚合 `used`；缺失键显示 `-`，不是 `0`。
2. 项目配额行 = `used` 与 `hard` 的键并集；无 `hard` 时不画用量条。
3. 限额行 = `Container` 条目按资源展开数；保存后其它 `limits[]` 条目仍在。
4. 监控「无序列」与「窗口内无采样」文案不同。
5. 缺失命名空间显示 `:not-found`，不显示重试。
6. 页面不在集群未就绪时挂载（由集群路由层接管）。
7. 一个动作只有一个入口。

## 已知坑

- **缺失命名空间是 500**：见 DEC-02。
- **v1alpha3 没有 quotas / abnormalworkloads**：必须用 `v1alpha2`，否则 404 `resource is not supported`。
- **`abnormalworkloads` 在成员集群 404**（返回 HTML）：按「不可读」处理，不显示 0。
- **成员集群的配额 / 限额读路径**：`corePath` 走 kapis 代理 404；必须 `coreReadPath`（DEC-01）。
- **`scope: 'namespace'` 曾拼出非法路径**（DEC-06）。
- **列表字段的 merge-patch 会整体替换**：LimitRange 必须 PUT（DEC-07）。
- **`ResourceForm` 的字段键不能带点**：`requests.cpu` 会被写成嵌套对象，故表单键扁平化为 `requests_cpu` 再映射回来。
- **标签是数组渲染**：全部展示，不做白名单。
- **workspace 标签有两种键**：`kubesphere.io/workspace`（归属）与 `kubesphere.io/namespace`（项目名），跳转只用前者。
- **计数卡在 1024 会被挤成三行**：三列网格的断点是 `xl`，`md` 两列、以下单列。

## 测试与可观测

用例：`tests/ui/specs/kube-frontend/cluster-management/TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-0{1..7}.yaml`
可观测点：见 PRD 的 `data-ai-id` 清单。
单测：`apps/console-next/test/namespace-detail.test.tsx`（页签白名单、`containerDefaultsOf`、namespace 监控路径）。

## 后续改进

- 应用资源计数曲线：等集群补齐 `namespace_*_count` recording rules 后，按旧页形态在卡片下加 44px 曲线。
- 概览的「资源使用排行（Top 5）」：旧页项目概览有，本页尚未接入（`workloadRankingApi` 已存在）。
- 删除项目的 `system-workspace` 判断目前只看租户标签；若集群改为按注解标记基础设施命名空间，需要同步。

## 验收用例

- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06
- TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07
