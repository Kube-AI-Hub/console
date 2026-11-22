# 项目列表（L3）

[子模块需求](./_index.md)

## 概述

集群内全部项目空间的列表：名称（`别名(名称)`，副行描述）、状态、租户(企业空间)、GPU/显存/CPU/内存/容器组与创建时间，带列头筛选、服务端排序与分页、创建项目与四个行操作。

## 用户故事

### US1 - 看到集群里有哪些项目 (Priority: P1)

作为 **集群管理员**，我希望 **一次看到所有项目及其所属租户(企业空间)与资源用量**，以便 **确认归属关系并判断哪个项目在占用资源**。

**Independent Test**：打开项目页，核对名称集合与 `kubectl get ns` 一致，GPU/CPU/内存/容器组列与该项目的实际用量一致。

### US2 - 在列表里直接管理项目 (Priority: P1)

作为 **集群管理员**，我希望 **在本页创建项目、改别名/描述、改配额、把未分配的项目挂到租户(企业空间)、删除项目**，以便 **不必为每个写操作另找入口**。

**Independent Test**：创建项目后它出现在「用户项目」页签；给未分配项目分配租户(企业空间)后它出现在该租户下，且被指定账号拥有 `RoleBinding <user>-admin`。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01** — 已知集群内至少有一个项目，当打开项目页，则显示名称、状态、租户(企业空间)、GPU 用量、GPU 显存、CPU 使用率、内存使用率、容器组数、创建时间共九列（名称与别名合并为一列，见 AC-05），另有页面级 `h1` 标题与描述行。列可显隐（名称列除外），并可在表头按名称/创建时间排序，第三次点击回到默认升序。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02** — 已知集群可访问 metrics.k8s.io，当打开项目列表，则显示「CPU 使用率」「内存使用率」「容器组数」三列，其中容器组数与该项目的 Pod 数一致，用量为该项目所有 Pod 容器用量之和（非全 0）。CPU 以核显示，**低于 1 核时按毫核**（如 `37 m`），不把几毫核四舍五入成 `0.00`；内存按 B/KiB/MiB/GiB 显示。某个项目不在 `metrics.k8s.io` 的返回里（该项目当前没有容器组）时，CPU、内存与容器组数都显示 `-`，不显示 `0` —— 「没有上报」与「用量为零」是两件事；旧 console 在这里也显示 `-`。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03** — 已知集群可访问监控接口，当打开项目列表，则显示「GPU 用量」与「GPU 显存用量」两列，位于 CPU 之前（与旧 console 的列序一致）。取值来自 `namespace_gpu_usage` / `namespace_gpu_memory_usage` 的**集合**路径 `/kapis/monitoring.kubesphere.io/v1alpha3/namespaces`（不是 `/cluster`，后者对这些指标返回 `results: null`）；GPU 用量以卡数、显存按 B/KiB/MiB/GiB 显示。某项目在该指标上没有序列时显示 `-`；有序列且值为 0 时显示 `0 卡`（真实零值，与未上报不同）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04** — 已知集群里有用户项目与系统项目，当打开项目列表，则顶部提供「用户项目 / 系统项目」两个互斥选项，默认「用户项目」，并以 ai-kit `Tabs` 呈现（选中态为 `data-state=active`，两侧显示项目数）。切换会以**服务端标签选择器**重新读取：用户项目 `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject`，系统项目 `kubesphere.io/workspace=system-workspace`；选择器是查询键的一部分，切换必须真的发出请求并换掉行，不能复用另一页的缓存。切换后回到第 1 页；切换集群时回到「用户项目」。切换不卸载表格（搜索词、页码、列显隐保留）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05** — 已知项目设置了别名（`kubesphere.io/alias-name` 注解），当浏览项目列表，则**名称列**显示 `别名(名称)`（别名缺失时只显示名称），副行为描述；列表**没有**独立的「别名」列。名称列不可隐藏；别名可被搜索框匹配（客户端对当前页做包含匹配，因为别名在注解里、服务端没有对应过滤键）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06** — 已知当前账号有创建项目的权限，当在「用户项目」页签点「创建项目」，则弹窗只要求**名称、别名、描述**三个字段（与旧 console 的 `Modals/ProjectCreate` 一致：集群由页面传入所以不渲染集群选择器，页面不传租户(企业空间)所以也不渲染租户(企业空间)）。名称必填、最长 63、必须匹配 `/^[a-z]([-a-z0-9]*[a-z0-9])?$/`、不能以 `kube-` 开头、重名时提示已存在；别名最长 63、必须匹配 `/^(?!-)([a-zA-Z0-9\u4e00-\u9fa5-]+)(?<!-)$/`；描述最长 256。提交走 `POST /api/v1/namespaces`（不是 kapis——该集合只注册 GET，POST 返回 405），别名与描述写入 `kubesphere.io/alias-name` / `kubesphere.io/description` 注解。创建成功后列表与两侧页签计数刷新，弹窗关闭；失败时弹窗保留已填内容并显示原因。**「系统项目」页签不显示创建入口**（旧页 `onCreate={this.type === 'system' ? null : this.showCreate}`）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07** — 已知项目列表有多行，当使用列头筛选，则提供三个筛选：**状态**（Active / Terminating，作为 kapis `status` 查询参数发送，不是 `fieldSelector`——后者对未知键静默返回空表）、**租户(企业空间)**（下拉多选、可搜索，选项来自 `workspaces` 集合并附「未分配」一项，服务端发送 `kubesphere.io/workspace in (a,b)`，选「未分配」时发送 `!kubesphere.io/workspace` 且与具名租户互斥）、**别名**（文本，客户端包含匹配）。**租户筛选与类型页签的条件同时发送**：标签选择器是合取，`kubesphere.io/workspace!=system-workspace` 与 `kubesphere.io/workspace in (llm-apps)` 可以并存（mlu370 实测两者拼接返回与仅租户条件相同的 7 行），因此不能丢弃任一条件。筛选条件进入查询键；改变筛选回到第 1 页；「清除全部条件」同时清空搜索与三个筛选。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08** — 已知项目列表有行，当打开行操作菜单，则按旧页规则提供：**编辑信息**（`!isFedManaged`；merge-patch 只写 `kubesphere.io/alias-name` 与 `kubesphere.io/description`，清空的字段以 `null` 发送以真正移除）、**编辑配额**（`!isFedManaged`；点击时才读取 `projectQuotaApi.list` 并把第一个配额交给 `QuotaEditDialog`，不做配额删除）、**分配租户(企业空间)**（仅当行**没有** `kubesphere.io/workspace` 标签且 `!isFedManaged`；**两步写入**：① merge-patch 写 `metadata.labels['kubesphere.io/workspace']`（合并已有标签，不能只发这一个键）与 `metadata.annotations['kubesphere.io/creator']`；② `POST /kapis/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`，body `[{ username, roleRef: 'admin' }]`。第二步失败时项目已归属但管理员未绑定，必须显示可见错误并说明可重试；**不静默回滚**，因为重试第二步是幂等的（同名绑定已存在时 409 视为成功），回滚反而引入两次写入的竞态。成员端点**带**集群段：`/kapis/clusters/<c>/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`——旧页代码里的 `klusters/<c>` 在请求发出前被 `getClusterUrl()` 重排成这个形状；不带集群段时 host 无法解析子集群命名空间里的 `admin` Role，返回 404）、**删除**（`workspace !== 'system-workspace'` 且 `!isFedManaged`；二次确认需输入项目名）。`isFedManaged` 读注解 `kubefed.io/managed === 'true'`。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09** — 已知项目列表有多行，当使用批量删除，则列表提供勾选列与「批量删除」按钮（按钮**常驻**，无选择时禁用，不隐藏）。可勾选范围与单条「删除」的显示条件**完全一致**：`workspace !== 'system-workspace'` 且 `!isFedManaged` 的行才有勾选框，且不被「全选」包含。确认弹窗要求输入**所选项目名称中的一个（或其一部分）**——确认内容必须是名称而不是数量，否则「选了 3 个」会连误选的第 4 行一起删掉，确认后按名称**串行**逐个删除（批量删除在上游没有事务），成功后清空选择并刷新列表与两侧页签计数。切换类型页签、改变任一列头筛选、翻页、搜索或排序都必须清空选择——否则读者会删掉自己已经看不见的行。

## 设计目标

让归属关系可见：项目名相同但租户(企业空间)不同是常见情况。写操作留在列表页，读者不必为改一个别名离开当前上下文。

## 约束与边界

- 读集群级 `namespaces` 集合。
- 租户(企业空间)取 `kubesphere.io/workspace` 标签。
- 写走 `/api/v1`（kapis resources 集合只注册 GET）。

## UI 交互设计

名称列两行：`别名(名称)` 链接 + 描述；状态徽章 Active 成功色；指标列用 `MetricCell` 统一形态。页签用 ai-kit `Tabs`（带两侧计数），面板 `forceMount` 使切换不卸载表格。行操作在行尾下拉菜单，创建在列表头部主操作位。

## 文案与校验

- 列：名称、状态、租户(企业空间)、GPU 用量、GPU 显存用量、CPU 使用率、内存使用率、容器组数、创建时间。
- 状态：Active / Terminating。
- 创建弹窗：名称 / 别名 / 描述，校验规则见 AC-06。

## 边界情况

- 没有租户(企业空间)标签时，租户列显示「未分配」；租户筛选里「未分配」与具名租户互斥（`!key` 与 `in (…)` 无法同时满足）。
- 系统项目页签下再按租户筛选，可能得到空列表——系统项目只属于 `system-workspace`，页面给出说明而不是假装没有数据。
- 项目不在 `metrics.k8s.io` 返回里时三列显示 `-`，不是 `0`。

## 明确不做

- **多集群（联邦）项目**：见 `design/kube-frontend/cluster-management/projects.md` 的 DEC-11。联邦项目在旧页是租户(企业空间)项目页的一个页签，新 console 把它保留为**独立入口**（`…/workspaces/<ws>/federatedprojects`），不并入项目列表；两者数据模型不同（`FederatedNamespace` 跨集群 vs `Namespace` 单集群）。
- 配额删除：旧页没有，且删配额会让项目变成无限制，是危险动作。
- 项目「移动」到另一个租户(企业空间)：旧页只支持从未分配状态分配一次，没有改挂。

## 假设

- KubeSphere 用命名空间承载项目。
- `POST /api/v1/namespaces` 可用（mlu370 实测 201），kapis 集合只读（实测 405）。

## 验收用例

- `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09`

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01** — 列表展示九列，租户(企业空间)取自标签，别名合并进名称列。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02** — 用户项目与系统项目由服务端标签选择器拆分，默认用户项目。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03** — 三个列头筛选（状态 / 租户 / 别名）与服务端排序、服务端分页并存。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04** — 创建项目与四个行操作（编辑信息、编辑配额、分配租户(企业空间)、删除），写入内容与旧页一致。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01** — 名称集合与 `kubectl get ns` 一致。
- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02** — 创建出的项目在「用户项目」页签可见；分配租户(企业空间)后项目出现在该租户下，且被指定账号拥有 `RoleBinding <user>-admin`。
