# 集群作用域项目详情（L3）

[子模块需求](./_index.md)

## 概述

集群控制台的「项目」列表（`/kube-frontend/clusters/<cluster>/namespaces`）每行可下钻到一个项目的详情。本页对齐旧 console 的 `/clusters/<cluster>/projects/<ns>/` 页面族：左侧信息栏 + **四个页签**（概览 / 容器组 / 网关 / 配额），以及旧页的四个写入口。

URL：`/kube-frontend/clusters/<cluster>/namespaces/<name>`，页签在查询串里（`?tab=overview|pods|gateway|quota`）。列表行名称链接进入本页（`projects:link:<name>`）。

## 用户故事

### US1 - 集群管理员从项目列表下钻一个项目 (Priority: P1)

作为 **集群管理员**，我希望 **在集群的项目列表里点开一个项目，一次看清它是什么、在跑什么、用量多少、流量从哪出去、额度还剩多少**，以便 **不切换控制台就能判断这个项目是否正常**。

**Independent Test**：从集群项目列表点击一个项目名进入详情，四个页签各打开一次，核对名称/状态/租户/创建时间/标签与命名空间对象一致，概览的应用资源计数与 `kubectl get deploy,sts,ds,job,cronjob,pod,svc,ingress,pvc -n <ns>` 的条数一致，配额页签的用量条与 `kubectl get resourcequota -o yaml` 的 `status.used/hard` 一致。

### US2 - 在项目详情里完成管理动作 (Priority: P1)

作为 **集群管理员**，我希望 **在这个页面上改别名/描述、改项目配额、改默认容器配额、删除项目**，以便 **不必为了一个额度调整切到别的控制台**。

**Independent Test**：改别名后标题与列表都变；给项目加 `requests.cpu=2` 后配额页签出现该行与用量条；给没有 LimitRange 的项目设置默认 request/limit 后 `kubectl get limitrange` 能看到 `Container` 条目；删除一个临时项目后回到列表且对象消失。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01** — 已知集群存在项目 `<name>`（命名空间对象可读），当从集群项目列表点击该项目名，则打开项目详情页；左侧信息栏显示 `别名(名称)`（别名缺失时只显示名称）、描述、状态徽标、集群、租户(企业空间)、创建者、创建时间与**全部**标签；读取命名空间失败时显示错误面板 + 重试；**项目不存在时显示 `namespace-detail:not-found` 说明且不提供重试**（resources 代理对缺失命名空间返回 500 且消息为 `namespace "<name>" not found`）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02** — 已知项目详情页有四个页签（概览 / 容器组 / 网关 / 配额），当打开页面，则默认显示「概览」；页签以 ai-kit `Tabs` 呈现（选中态为 `data-state=active`）；切换页签把选择写进 URL 的 `?tab=`，`replace` 不新增历史记录；`?tab=` 的非法值被忽略并回落到概览；深链 `?tab=pods` 直接打开容器组页签。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03** — 已知项目在运行负载，当打开「概览」的应用资源，则显示九张计数卡（容器组 / 部署 / 有状态副本集 / 守护进程集 / 任务 / 定时任务 / 存储卷 / 服务 / 应用路由），数值来自 kapis 聚合 `/kapis/resources.kubesphere.io/v1alpha2/namespaces/<ns>/quotas` 的 `data.used`（**不是** ResourceQuota 对象——后者只含被 `spec.hard` 限制的资源，没有配额的项目的对象里一个键都没有）；某资源被配额限制时卡片副行显示 `/ <上限>`；某键在聚合里缺失时显示 `-`，不显示 `0`；卡片可点击进入项目控制台对应的列表页。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04** — 已知集群上报异常负载，当打开「概览」的应用资源，则在不健康负载数 > 0 的卡片上显示异常徽标与 tooltip；集群**不**上报异常负载（成员集群 `abnormalworkloads` 返回 404）时，整块顶部显示一句说明，且卡片不显示绿色的 0。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05** — 已知项目有监控序列，当打开「概览」的物理资源，则显示四张趋势图（GPU 用量 / GPU 显存 / CPU / 内存），共用一套「自动刷新 / 刷新 / 时间范围」控件（顺序固定，默认最近 1 小时）；切换时间范围后重新取数；某个指标没有序列时该图显示「本集群没有上报该指标」，有序列但窗口内无采样时显示「没有采样」——两者文案不同；纵轴与数值使用同一单位（CPU 为核、内存/显存为 GiB、GPU 为卡），不出现裸字节数。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06** — 已知项目里有容器组，当打开「容器组」页签，则列出该项目的容器组，每行显示名称（链到容器组详情）、状态徽标与 kubectl 原因、创建时间、容器就绪计数、项目/容器组 IP，以及 GPU / GPU 显存 / CPU / 内存四列当前值与最近一小时的行内趋势；未上报的读数显示 `-`，不画 0 线；行可展开容器列表（日志/终端入口）；分页 10/20/50/100、搜索与列显隐可用；项目没有容器组时显示空态「暂无容器组」，与「搜索无匹配」文案不同。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07** — 已知项目有或没有网关，当打开「网关」页签，则上方显示**集群网关**卡（名称 / 访问方式 / 访问地址 + 「查看详情」链到集群网关详情），下方显示**项目网关**卡（名称 / 访问方式 / 地址 / 节点端口 / 副本 / 链路追踪 / 创建者 / 创建时间 + 就绪徽标）；项目没有网关时显示「项目网关未启用」与一句说明，并提供前往项目设置的链接；两张卡都只读（写留在项目设置页）；读取失败显示错误面板 + 重试。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-08** — 已知项目有或没有配额，当打开「配额」页签，则上方「默认容器配额」显示 LimitRange 的 `Container` 条目：CPU 预留 / CPU 上限 / 内存预留 / 内存上限，以及（集群有加速卡时）GPU 类型与 GPU 上限；留空的项显示「无预留」/「无上限」，不是 `0`；没有 LimitRange 时显示「该项目没有设置默认容器配额」。下方「项目配额」逐资源显示已使用 / 上限与用量条；**上限缺失时显示「无上限」且不画用量条**（没有分母就没有百分比）；资源名为中文标签，未知资源键显示原始键名而不是空单元格。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-09** — 已知当前账号有写权限，当点击「编辑信息」，则弹窗只改别名与描述，提交为 merge-patch 且只写 `kubesphere.io/alias-name` 与 `kubesphere.io/description`（清空的字段以 `null` 发送以真正移除），不触碰标签与其它注解；保存后标题与列表同步更新，失败时弹窗保留输入并显示原因。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-10** — 已知项目有或没有 ResourceQuota，当点击「编辑项目配额」，则弹窗编辑 `spec.hard`：已存在配额时 PATCH 该对象（不新建第二个，否则 Kubernetes 取交集会静默收紧所有上限），不存在时创建；留空表示**移除**该上限而不是设为 0；保存后配额页签重新读取。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-11** — 已知项目有或没有 LimitRange，当点击「编辑默认容器配额」，则弹窗编辑 `Container` 条目的默认预留与默认上限；保存时**保留 `spec.limits` 里的其它条目**（如 `Pod` 或厂商资源），只合并这四个（加 GPU）键；已存在时以 PUT 带 `resourceVersion` 写入（列表字段用 merge-patch 会被整体替换），不存在时创建；留空表示移除该键。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-12** — 已知项目不属于 `system-workspace`，当点击「删除」，则二次确认要求输入项目名，确认后删除命名空间并回到项目列表；`system-workspace` 下的项目不渲染删除入口（删掉会带走集群的 ingress 或 cert-manager）。写入口按 IAM `selfsubjectaccessreviews` 门控：只有明确的 `false` 隐藏入口，检查失败（旧后端 404/405）**fail open**，不因一次网络抖动拿走已授权的动作；没有写权限时信息栏给出一句原因。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-13** — 已知项目在成员集群上，当打开配额与限额，则从 `/api/clusters/<c>/v1/namespaces/<ns>/{resourcequotas,limitranges}` 读取（kapis resources 代理对这两个资源返回 404 `resource is not supported`），读到真实对象；读取确实失败时该区块显示「不可用」，与「没有配额」分开。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-14** — 已知集群未就绪，当访问本页，则由集群作用域路由层**整页接管**（显示「等待集群加入」），页面本身不挂载、不在页内再实现一套等待视图。

## 设计目标

1. 一个下钻页回答「这个项目现在什么样、在跑什么、流量从哪出去、额度还剩多少」，四个问题各占一个页签，不平铺成一屏。
2. 每个读数独立：计数聚合、异常负载、监控序列、配额对象、限额对象各自成败，一块失败不拖垮整页。
3. 「没有」与「读不到」分开：无配额 / 无 LimitRange / 无网关是事实；读取失败是另一句话。
4. 写入口与读入口一一对应，不做同一动作的第二个入口。

## 约束与边界

- 命名空间对象：`projectInfoApi.get({cluster, namespace})`（resources 代理 `/kapis/resources.kubesphere.io/v1alpha3/namespaces/<name>`）。
- 配额对象与限额：`/api/v1/namespaces/<name>/{resourcequotas,limitranges}`；成员集群用 `/api/clusters/<c>/v1/...`。
- 计数聚合与异常负载：`/kapis/resources.kubesphere.io/v1alpha2/namespaces/<name>/{quotas,abnormalworkloads}`（**v1alpha2**，v1alpha3 对这两个资源 404）。
- 命名空间监控：`/kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<name>`；容器组读数与趋势走 `/namespaces/<name>/pods`。
- 跨集群：URL 带 cluster；所有读走 `clusterScoped` / `coreReadPath`。

## UI 交互设计

- 页头：返回「项目」链接 + `别名(名称)` 标题 + 描述行。
- 两栏：左侧 240–270px 信息栏（身份、状态徽标、进入项目控制台、属性、标签、写入口），右侧页签内容。1024 断点下信息栏收窄到 240px，计数卡降为单列。
- 概览：应用资源九卡（`MetricCard`，可点击、带异常徽标）与物理资源四图（`ChartPanel` + 一套窗口控件）互为页内 Tab。
- 容器组：`PodsTable`，列序为名称 → 项目/IP → GPU → GPU 显存 → CPU → 内存，行内展开容器。
- 网关：集群网关卡在上、项目网关卡在下，空态带前往设置的链接。
- 配额：默认容器配额六个读数（图标 + 标签 + 值），项目配额逐资源一行「已使用 / 上限 + 条」。
- `data-ai-id`：`namespace-detail:surface`、`:heading`、`:title`、`:status`、`:description`、`:cluster`、`:workspace`、`:creator`、`:created-at`、`:labels`、`:back`、`:retry`、`:not-found`、`:edit-info`、`:delete`、`:no-write`、`:enter-project`、`:tab:{overview,pods,gateway,quota}`、`:resources:{application,physical,card:<key>,abnormal:<key>,abnormal-unavailable}`、`:quota`、`:quota:default`、`:quota:default-grid`、`:quota:default-empty`、`:quota:default-unavailable`、`:quota:project`、`:quota:list`、`:quota:project-empty`、`:quota:resource:<key>`、`:quota:value:<key>`、`:quota:bar:<key>`、`:quota:edit-project`、`:quota:edit-default`、`:gateway:{cluster,project,empty,settings-link,retry}`。

## 文案与校验

- 标题/描述：`namespaceDetail.description`、`namespaceDetail.backToProjects`、`namespaceDetail.enterProject`。
- 属性：`namespaceDetail.{cluster,workspace,creator,createdAt,labels,status}`。
- 概览：`namespaceDetail.resources.{title,application,physical,used,abnormal,abnormalHint,abnormalUnavailable,unavailable,noMetric,notReported,noLimit}`。
- 容器组：`namespaceDetail.pods.{title,emptyTitle,emptyDescription}`。
- 网关：`namespaceDetail.gateway.*`、`settings.gateway.*`。
- 配额：`namespaceDetail.quota.*`、`quota.resource.*`、`quota.invalidQuantity`。
- 缺失项目：`namespaceDetail.notFound.*`。

## 边界情况

- 项目不存在：resources 代理返回 **500** + `namespace "<name>" not found`，按消息识别为 not-found，不提供重试。
- 没有 ResourceQuota：项目配额区块显示「该项目没有设置资源配额。」；聚合的 `hard` 为空但 `used` 有值，计数卡照常显示。
- 没有 LimitRange：默认容器配额显示空态；编辑后创建 `<ns>-limits`。
- 计数聚合缺键：显示 `-`，不是 `0`。
- 异常负载不可读（成员集群 404）：整块说明，卡片无徽标。
- 监控无序列 / 窗口无采样：两句不同文案。
- 标签很多/值很长：chips 换行，`title` 携带完整键值。
- 租户标签缺失：不渲染「进入项目控制台」（构建项目 URL 需要 workspace 段）。
- 无写权限：写入口不渲染，信息栏说明原因。

## 明确不做

- 项目成员 / 角色 / 服务账号列表：项目设置页已有，不在详情页重复。
- 网关的创建 / 编辑 / 删除：项目设置页的网关页拥有该写路径，本页只读并链接过去。
- 编辑 YAML（命名空间对象）：集群级 YAML 编辑走通用的资源编辑入口，本页不重复。
- 分配租户(企业空间)：属于项目列表的行操作，详情页不做（移动已归属的项目是破坏性动作，旧页也没有）。
- 概览的应用资源迷你曲线：本集群九个计数指标里七个没有序列（`namespace_deployment_count` 等），画出来是一排空框；曲线归物理资源页签。

## 假设

- 集群级「项目」即命名空间；`kubesphere.io/workspace` 标签标识所属租户(企业空间)。
- 计数聚合接口在 host 与成员集群上都可用（实测 host 200；成员集群 `quotas` 200、`abnormalworkloads` 404）。
- 写路径可用（实测 2026-11-22：命名空间 / ResourceQuota / LimitRange 的创建与删除均 2xx）。

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01** — 列表行链接到项目详情，页面由信息栏与四个页签组成，页签可深链。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02** — 概览按应用资源计数与物理资源趋势两半呈现，计数取自 kapis 聚合，异常负载不可读时明确说明。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03** — 容器组页签复用共享容器组表，含四列读数与行内趋势。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04** — 网关页签只读呈现集群网关与项目网关，未启用时给出启用入口。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05** — 配额页签呈现默认容器配额与项目配额用量，无上限与未上报分开。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06** — 四个写入口（编辑信息 / 编辑项目配额 / 编辑默认容器配额 / 删除）按权限门控，写入内容与旧页一致。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07** — 成员集群的配额与限额从核心组的成员形态读取。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01** — 基本信息与命名空间对象一致；九个计数与 `kubectl` 的对象数一致。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02** — 四个页签各有独立用例；配额行数 = 聚合 `used` 与 `hard` 的键并集；限额行数 = `Container` 条目展开数。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03** — 四个写动作回读一致，且 LimitRange 的其它条目在保存后仍在。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01` — 信息栏、四页签与 not-found
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02` — 概览：应用资源计数与异常负载
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03` — 概览：物理资源四图与时间窗
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04` — 容器组页签
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05` — 网关页签
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06` — 配额页签
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07` — 四个写入口
