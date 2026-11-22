# 新 UI 迁移任务差距评估（2026-11-18 复验）

> **任务**：把旧 AGPL console 的**功能与交互**独立迁移、优化到 Apache 2.0 的新 UI。
> **本文评估「这个任务还差多少」**，不是页面清单，也不是实时待办。
> 当前复核任务只在[能力矩阵](capability-matrix.md) §0 维护；页面段级归宿看 `prd/tools/gap_check.py`。
>
> **基线**：2026-11-18 23:00，HEAD `b230ac3f3`，工作树干净。
> 旧实现 `console/src`（AGPL-3.0，未变）；新实现 `console/kube-frontend/apps/console-next`（Apache-2.0）+ 公共组件 `console/packages/ai-kit`。
> 上一版（2026-11-17）的结论是「页面级 2 条真缺口、能力级 51 条」——**已被本轮复验推翻**，见 §2。

---

## 0. 结论先行

迁移任务由**四条腿**构成，缺任何一条都不算完成。四条腿的现状差别很大：

| 腿 | 现状 | 差距 |
| --- | --- | --- |
| **① 功能覆盖**（旧页面/能力有没有落点） | `gap_check.py`：**已迁移 93 / 明确不做 0 / 别处承接 3 / 已登记缺口 0 / 未归类 0** | **已清零** |
| **② 独立实现**（不是复制 AGPL 代码） | 新 UI 全部 Apache-2.0；**零 AGPL 文件头、零 `kube-design` 依赖、零对 `console/src` 的引用** | **无残留** |
| **③ 内容对等**（落点里的字段、页签、交互是否与旧版等价） | **两类系统性退化**：子页面内嵌列表的字段被简化（节点详情「容器组」Tab 只剩 3 列，缺 IP/监控/容器列表）；页签被拆成独立页后旧页签未退役（集群监控「排行」Tab 与 `node-usage` 页渲染同一组件） | **新发现，见 §2.5** |
| **④ 验收**（功能/数据/权限/视觉/部署） | 能力矩阵 40+ 行「已交付」里，**绝大多数只完成到「本地 + B200 读取」**；部署环境、member 集群、非 admin、全站回归**普遍未验收** | **仍然未做完** |

**一句话**：**页面都有落点，但落点里的内容退化了；验收也还没做完。**
> 2026-11-21 复核追加：覆盖与独立实现两条腿成立，但「有落点」不等于「内容对等」——
> **列表字段被简化（子页面内嵌列表最重）**与**页签被拆成独立页**这两类退化，是当前最实的差距，见 §2.5。
2026-11-17 认定的 14 项「重纳」已在 11-17 当天全部交付（见 §2.2），页面级与能力级缺口都归零；
现在卡住的是**验收环境**——mlu370 需要账号密码才能做登录后的界面验收，A100/B200 跑的是重构前的旧构建，
A100 的权限预检还是 fail-open（读得到 403，却被告知可以删节点）。

### 0.1 与上一版的关键差异

| 项 | 2026-11-17 | 2026-11-18 |
| --- | --- | --- |
| 页面级真缺口 | 2（快照类型详情、项目网关详情） | **0**（均已交付） |
| 能力级缺口 | 51 条（去重后约 46） | **0 条登记缺口**；剩余是验收项，不是未实现项 |
| 明确不做 | 2 | **0**（14 项重纳已全部落地） |
| 新 UI 路由目录 | 100 | **104**；页面组件 **203** 个 |
| 部署形态 | 静态站 + Node BFF | **ks-console 直接托管**，BFF 已退役（`4ff017afa`） |
| 文档门禁耗时 | 5 分 6 秒 | **5.8 秒**（`74f5a64fd`） |

---

## 1. 判据：什么叫「迁移完成」

按[迁移指南](../legacy-ui-migration-guide.md) §1 与[单页模板](page-migration-template.md) §6，**完成是多维判定**，不是「有路由」：

| 维度 | 判据 | 谁证明 |
| --- | --- | --- |
| 旧能力覆盖 | 未映射能力数 = 0，未证明的承接数 = 0 | 单页交付记录里的原子能力表 |
| 数据语义 | 请求 → 映射 → 展示三段对账，单位/标签/精度 | 同次响应对账断言 |
| 交互与权限 | 动作实际走通、写入回读、作用域隔离 | E2E + 非 admin 实测 |
| 视觉与主题 | 逐页签新旧对照、三档截图、计算色 | 人工复核 + 令牌契约 |
| 验证与部署 | 本批串行 E2E、全站回归、部署环境 | 各自独立结论，不得合并 |

**三层判据各管一段**，不能互相顶替：

| 层 | 工具 | 能证明 | **不能**证明 |
| --- | --- | --- | --- |
| 页面段 | `gap_check.py` | 每个老 URL 段有归宿 | 页内能力、页签、字段 |
| 原子能力 | 能力矩阵 §0 台账 | 某个能力做到哪一步、证据在哪 | 部署上的真实表现 |
| 验收证据 | 各页交付记录 | 何时/在哪/什么构建上验过 | 换环境后仍然成立 |

> 迁移指南 §6 的原话：**不要把「新实现、新 PRD、新测试互相一致」误写成「与旧版完整一致」。**
> 本轮复验严格遵守这一条：下面的「已交付」一律指**有实现代码**，不等于已验收。

---

## 2. 腿一：功能覆盖差距 → 已清零

### 2.1 页面段（可执行判据）

```text
$ python3 prd/tools/gap_check.py --strict
已迁移 93 / 明确不做 0 / 别处承接 3 / 已登记缺口 0 / 未归类 0

$ python3 prd/tools/parity_check.py
缺口 0 / 多余路由 0 / 未登记区域 0 / 无用例规格 0 / 既未迁移也未登记 0
```

**别处承接 3 条**（均为同一对象换落点，不是缺口）：

| 老入口 | 新落点 |
| --- | --- |
| 租户(企业空间) DevOps | 集群作用域 `/clusters/&lt;c&gt;/devops` + 空间侧入口（N-07 已交付） |
| 集群角色 | 平台「访问控制 › 集群角色」（N-06 已交付集群作用域页，两者并存） |
| 通知渠道配置 | `settings/notifications` 重定向到每渠道一页 |

> **口径提醒**：`gap_check.py` 的 `SCOPE_DIRS` 只覆盖 6 个作用域，**不含 `console` 与 `terminal`**。
> 这 10 条全局路由（工作台/日志/事件/审计/账单/支持/404/终端三模式）不在这 93 里，
> 它们的归宿由 [`_gap/10-platform.md`](_gap/10-platform.md) 人工核对。**看到「0 缺口」不能推出全站闭环。**

### 2.2 14 项重纳：全部交付

2026-11-17 产品复核把 14 条「批准不做」重新纳入（见[决策记录](reinclusion-decisions-20261117.md)）。**当天全部落地**：

| 项 | 交付内容 | 记录 |
| --- | --- | --- |
| N-01 自制 CRD 应用 | 新树节点 `crd-apps`；`/applications/composing` 列表 + 详情四视图（组件/事件、流量、链路、灰度）+ 多组件创建/删除/编辑/添加路由；API 单测 20 + B200 十条 E2E | [crd-apps](crd-apps-20261117.md) |
| N-02 第三方登录 | 平台设置 › 第三方登录**只读状态页**（老页面 Configure 弹窗只关闭不提交，**无写能力可迁**） | [third-login](third-login-20261117.md) |
| N-03 资源消费 + 浮动工具箱 | 全站右下角可拖拽悬浮球（6 入口、位置持久）+ 按项目/时间窗资源消费页 | [bill-toolbox](bill-toolbox-20261117.md) |
| N-05 集群 kubeconfig | 已实现（集群概览「常用运维入口」弹窗），只改登记 | — |
| N-06 集群作用域角色 | 列表 + 详情两页签（规则/已授权用户）；平台角色页加集群选择器；mlu370 多集群 E2E | [cluster-roles](cluster-roles-20261117.md) |
| N-07 租户(企业空间) DevOps | 空间侧栏入口 + 按集群聚合的工程列表 | [workspace-devops](workspace-devops-entry-20261117.md) |
| N-09 租户(企业空间)集群信息页签 | 概览两页签 + 可见集群卡片（四项使用率）+ 成员集群指标路径修复 | [workspace-overview-clusters](workspace-overview-clusters-20261117.md) |
| N-10 节点添加 | **后端签发 kubeadm join**：kube-server 新增 `POST …/nodes/join-command`，控制台弹窗双分支 | [node-add](node-add-backend-20261117.md) |
| N-11 持久卷写 | 编辑信息/YAML、单条与批量删除（Bound/Released 跳过并汇总） | [persistent-volumes](persistent-volumes-write-20261117.md) |
| N-12 存储类型写 | 创建/编辑/设为默认/卷功能/删除（实时 PVC 守卫） | [storage-class](storage-class-writes-20261117.md) |
| N-21 租户(企业空间)角色写 | 创建（19 模板）/编辑信息/编辑权限/删除；预置角色只读 | [workspace-roles](workspace-roles-write-20261117.md) |
| N-27 用户组 watch | 接入 `useCollectionWatch`；**B200/mlu370 实测 watch 不投递事件**，已验证手动刷新回退 | [user-groups-watch](workspace-user-groups-watch-20261117.md) |
| N-28 帮助入口 | 顶栏帮助菜单（用户指南/API 文档），运行时配置 + 相对路径兜底 | [help-entry](help-entry-20261117.md) |
| N-29 集群网关 | 编辑 + 详情四视图（元数据/资源状态/日志/监控）；创建/删除按职责边界不做 | [cluster-gateway](cluster-gateway-edit-20261117.md) |

### 2.3 能力级剩余：不是「没做」，是「没验」

能力矩阵 §0 的「待核对与发布收口」（CHECK-01…11）**没有一条是「代码缺失」**，全部是验收范围：

| 台账 | 范围 | 真实状态 |
| --- | --- | --- |
| CHECK-01 | 概览生产/member、主题语言 | 本地 B200 16 条回归通过；**主题 × 语言已走查**（zh/en × 4 色调，6 组全 ready）；生产/member 未验收 |
| CHECK-02 | 全仓类型/构建/共享回归/全站 E2E | 类型与契约绿；**全站串行 18 条 TC-FULL 一次跑完 18 passed / 64.08s**；长跑退化形态已记录，不作判定 |
| CHECK-03 | 节点/GPU 的 member、硬件、终端、高级图表 | 待复核；**禁止生产 GPU 模式切换** |
| CHECK-04 | 日常资源完整表单与写闭环 | 存储卷、工作负载编辑设置已闭环；其余待逐项核实 |
| CHECK-05 | 成员/角色/用户全任务 | 平台用户、租户(企业空间)成员/配额/用户组、项目成员、集群成员**均已本地验收**；**跨作用域授权仍缺** |
| CHECK-06 | 新开启区域深度 | 应用商店/DevOps/镜像构建器/灰度/联邦已按页族闭环；**各有环境阻塞**（s2ioperator RBAC、servicemesh 控制器、单集群限制） |
| CHECK-07 | 监控/图表/组件/日志/通知 | **复核完毕**；**环境受限**：通知渠道写入（集群缺 webhook server） |
| CHECK-08 | 通用列表、详情结构、公共组件 | 刷新/空态/档位/排序/列显隐已铺开；**剩余约 27 个列表仍固定档位** |
| CHECK-09 | 壳、帮助/关于、独立登录与应用任务 | 帮助入口已重纳交付；**第三方登录/账单待重纳实现**（实为已交付，台账未更新） |
| CHECK-11 | 11-17 重纳批次 14 项 | **登记完成，实现已回归**；见 §2.2 |

> **一处台账漂移**：CHECK-09 仍写「第三方登录/账单仍待重纳实现」，但两者在 11-17 已交付（§2.2 的 N-02/N-03）。
> 读台账时以交付记录为准。

### 2.4 明确不做：0 条

`gap_check.py` 的 `UNMIGRATED` 已清空。所有曾经的「不做」要么重纳交付，要么被证明是登记错误
（例：集群网关「控制器缺 chart」被错登记成**产品不做**，实为**环境阻塞**）。

### 2.5 覆盖了但退化了：两类系统性缺口（2026-11-21 产品复核）

> 上一版把「页面段有落点」等同于「内容对等」，这是错的。迁移指南 §3.3 早就写着
> 「页面级 ✅ 只说明路由存在」，本节是这条规则在真实反馈里的一次兑现。
> 两类问题**都不是个别笔误**，而是两套实现习惯造成的系统结果，所以要按类修、按类审。

#### A. 列表字段被简化——子页面内嵌列表最严重

**已验证案例：节点详情 ›「容器组」Tab**（`/clusters/host/nodes/<node>`）— **2026-11-21 已修复，见本节末「修复记录」**

| 维度 | 旧 console | 新 UI | 结论 |
| --- | --- | --- | --- |
| 呈现 | `components/Cards/Pods`（卡片，`limit={6}`） | `NodeResourcesPanel` 的 `ResourceList` 表格 | 形态改了 |
| 列 | 名称、状态、**容器组 IP**、节点/IP、状态原因 tip | **只有 3 列**：名称 / 项目 / 状态 | **缺 IP 与状态原因** |
| 监控 | 每卡 4 条曲线（`pod_gpu_usage` / `pod_gpu_memory_usage` / `pod_cpu_usage` / `pod_memory_usage_wo_cache`） | **无** | **整块缺失** |
| 容器列表 | 卡内展开容器（复用 `Cards/Containers/Item`） | **无** | **整块缺失** |

**关键一点：数据是有的，是没画。** `WorkloadSummary` 早已带 `podIP` 与 `node`
（`packages/api-client/src/workloads.ts:226-227`、`podPlacement` `:259-270`），
而**同一个类型**在集群级容器组页 `ClusterPodsPage` 里就画了 `node` + `podIP`（6 列）。
所以这不是「接口没给」，是**两个消费面各写了一份列定义，其中一份写少了**。

**为什么会系统性发生**：列表 schema 化（列是数据）降低了新增页面的门槛，
副作用是**默认只写 3~4 个通用列就能跑起来**——`name` / `namespace` / `status` 三件套够用、够绿、够过门禁，
而旧页的 IP、监控、容器展开这些「本页特有」的内容不会被任何门禁发现。
**门禁查的是 AC 有没有被用例覆盖，不查旧列集有没有被逐列对齐。**

**已确认的同类高风险面**（同一数据源、不同消费面，列集不一致）：

| 消费面 | 列数 | 是否含 node / podIP |
| --- | ---: | --- |
| 集群级容器组列表 `ClusterPodsPage` | 6 | ✅ 都有 |
| 项目级容器组列表 `WorkloadListPage` | 8 | ✅ 都有（11-17 补） |
| **节点详情「容器组」Tab** `NodeResourcesPanel` | **3** | ❌ 都没有 |

#### 修复记录（2026-11-21，**第一轮不完整，见下**）

节点详情「容器组」页签已按旧卡片补齐，**保留 项目 / 状态 两列**，新增四列：

| 列 | 来源 | 说明 |
| --- | --- | --- |
| 容器组 IP | `WorkloadSummary.podIP` | 未上报显示 `-` |
| CPU / 内存 | `nodes/<node>/pods` 监控读 | 未采集显示 `-`，**不显示 0**；监控整体失败时列表照常可用并给出「监控不可用」 |
| 容器 | pod 的 `spec.containers` + `status.containerStatuses` | 显示「就绪数/总数」，点开容器列表弹窗（镜像/就绪/重启次数/请求与上限），初始化容器置顶 |

实现落点：`packages/api-client/src/node-resources.ts`（`pods()` 补容器、新增 `podMetrics()`）、
`pages/cluster/NodeResourcesPanel.tsx`、新增 `NodePodContainersDialog.tsx`；
数值格式化抽到 `lib/metrics.ts`，与「应用资源监控」共用一份（原先各写一份）。
证据：`AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16`、`DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-41`、
`TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16`、组件测试 `test/node-pods-tab.test.tsx`（5 条）、
API 测试 `packages/api-client/test/node-resources.test.ts`（5 条）。

> **仍未在真实环境验证**：`nodes/<node>/pods` 的请求形状取自旧 console 源码；本轮无可用集群
> （mlu370 缺凭据、A100/B200 跑重构前构建），监控两列的正分支待部署环境复核。失败路径已由测试覆盖。

#### 反思：为什么「补齐 7 列」之后仍然差得多

产品复核后指出这一页与旧 console 仍有较多差异。逐项回读旧组件（`Cards/Pods/Item.jsx`、
`Cards/Containers/Item.jsx`）后确认，**第一轮漏的不止两列**：

| 旧卡片上的内容 | 第一轮 | 现状 |
| --- | --- | --- |
| GPU 用量、GPU 显存两条读数 | ❌ 只补了 CPU / 内存 | 仍缺 |
| 运行中容器组显示**创建时间**（未运行才显示原因） | ❌ 只有原因 | 仍缺 |
| **多网卡 IP** 的 tooltip（`networksStatus` 汇总） | ❌ 只有单 IP | 仍缺 |
| 容器行：日志入口、终端入口、探针 Tag、生命周期 Tag、端口、进容器详情链接 | ❌ 只有镜像/就绪/重启/请求上限 | 仍缺 |
| 列表**自动刷新 + watch**（Pod MODIFIED 就地更新） | ❌ | 仍缺 |

**根因不是补错了，是补的依据错了**：我据以补列的清单来自**自己上一轮的缺口分析**，
而不是旧组件的 render 树。上一轮的分析已经漏了这些，按它补齐自然补不齐。
这正是指南 §1「清单先于实现」的反面：**清单也必须独立于自己上一轮的结论**。

已把这条写进[迁移指南 §3.3.1](../../legacy-ui-migration-guide.md)与[单页模板](page-migration-template.md)的检查表。

#### 逐列审计：22 个可静态配对的页，18 列缺失（8 处已登记基线）

新增 `prd/tools/column_audit.py`（已接入 `verify.py`）：从旧页 `getColumns()` 取列标题、
从新页 `columns: [...]` 取 schema 标题，配对后断言**老列集 ⊆ 新列集**。

| 结论 | 页 |
| --- | --- |
| 已对齐 | 14 页（含 GpusPage 11/11、StorageClassesPage、SecretsPage、ServiceAccountsPage 等） |
| **真缺口（棘轮基线）** | `EdgeNodesPage`（缺 6 列）、`WorkspaceProjectsPage`（缺 5 列用量）、`ClusterServiceAccountsPage` / `ClusterMembersPage`（缺角色列）、`ClusterVolumeSnapshotClassesPage`（缺卷快照计数）、`ClusterPersistentVolumeClaimsPage`（缺挂载状态）、`ClusterRolesPage` / `WorkspaceRolesPage`（缺描述列） |
| 尚不能静态配对 | 71 个老页 / 32 个新页：共享 schema（`WorkloadListPage` 服务 8 种 kind、`PlatformListPage` 服务 3 类）与动态标题（`NodesPage` 的指标列）会给出假缺口，需按 kind 拆分后再审 |

**门禁只能防「少画列」，防不了「画了但画错」**：字段格式、条件渲染、展开区内容仍靠人工按 render 树核对。

**待逐列审计的清单**（按「子页面内嵌列表」优先级，机械扫出的候选，**不是结论**）：

| 面 | 文件 | 现状列 | 要对照的旧页 |
| --- | --- | --- | --- |
| ~~节点详情 › 容器组 Tab~~ | `pages/cluster/NodeResourcesPanel.tsx` | **已修**：7 列 + 容器弹窗 | `Cards/Pods`（IP + 指标 + 容器） |
| 节点详情 › 事件 Tab | 同上 | type / reason / message / count / lastSeen | `Cards/Events` |
| 节点详情 › 运行状态 › 显卡卡列表 | `NodeRunningStatus` 相关 | 待核 | `Nodes/Detail/RunningStatus/GpuCardList`（10 列） |
| 节点详情 › 运行状态 › RDMA 端口列表 | 同上 | 待核 | `RdmaPortList`（8 列） |
| 显卡列表 | `GpusPage.tsx` | 11 列 | `Nodes/Gpus`（11 列，**列集已对齐**；单元格内容与状态文案需逐格对照，i18n 已于 11-21 修） |
| 其余 55 个 `ResourceList` 页 | `pages/**` | 3–9 列不等 | 对应旧 `getColumns()` |

> **显卡列表的结论**：列集 11/11 已对齐（NODE/INDEX/ID/STATUS/MODEL/NUMA/VENDOR/MODE/VGPU/COMPUTE/MEMORY
> 一一对应），状态字段的 i18n 已由 `b1a038c2e` 补齐。它剩下的是**单元格内容**层面的差异，
> 需要逐格对照而不是数列数——**列数相同不代表内容相同**。

#### B. 页签被拆成独立页面，拆分后旧页签没有退役

**已验证案例：集群监控 ›「资源用量排行」**

| 时点 | 状态 |
| --- | --- |
| 旧 console | `/clusters/:c/monitor-cluster/ranking`，是「集群状态」的**第 6 个页签**（`Monitor/Cluster/routes.js`） |
| 迁移初期 | 拆成独立页 `/clusters/:c/node-usage`，从侧栏进入；监控页只剩 4 个页签 |
| 2026-11-18 | 监控页恢复 5 页签（`?tab=ranking`），`ClusterRankingTab` 复用 `NodeRankingPanel` |
| **现在** | **页签与独立页同时存在，渲染的是同一个 `NodeRankingPanel`** → 一个能力两个入口 |

`ClusterRankingTab.tsx` 的注释自己写着「It is the node-usage list, given its own tab」——
它复用了同一个面板，只换了 `aiIdPrefix`。所以用户从侧栏「节点用量」和从监控页「资源用量排行」
到达的是**同一张表**，这违反宪法「一个动作一个入口，一个事实只出现一次」。

**同类判断方法**（可机械检查）：对每个渲染「独立页 + 页签」的共享面板组件，列出它的消费者；
出现两次以上且都是**完整视图**（非 preview）即为重复入口：

```bash
grep -rn 'NodeRankingPanel' --include=*.tsx apps/console-next/src/pages/
# 三处：ClusterOverviewPage(preview，合法) / NodeUsagePage(完整) / ClusterRankingTab(完整) → 后两者重复
```

**为什么这类问题会反复出现**：拆分是**加法**（新增一个路由 + 一个侧栏项），退役是**减法**（删一个入口），
而迁移的验收清单天然只检查「新的是否存在」，不检查「旧的入口是否还应该存在」。
结果每拆一次就多一个入口，页签再恢复一次就再多一个。

**要改的方向**（二选一，需产品定）：
- **保留页签、退役独立页**（贴近旧 IA）：`node-usage` 从侧栏移除，改为重定向到 `monitor?tab=ranking`；
- **保留独立页、不恢复页签**：接受「排行是一个独立任务」，但要在监控页把它记为「别处承接」并写等价证据。

> 无论选哪个，都必须在 design 里写清被否方案——现在两份都存在，等于**两个都没被决策过**。

---

## 3. 腿二：独立实现（AGPL → Apache）→ 无残留

这是本次任务措辞里最容易被忽略、但法律上最硬的一条：**新 UI 必须是独立实现，不能是 AGPL 代码的搬运。**

### 3.1 结论

**新 UI 侧没有任何 AGPL 残留**，且有一处**主动替换 AGPL 依赖**的证据。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 新 UI 许可证 | **Apache-2.0** | `kube-frontend/LICENSE`、`apps/console-next/package.json`、`packages/*/package.json`、`packages/ai-kit/package.json` 全部 `"license": "Apache-2.0"` |
| 旧 console 许可证 | AGPL-3.0 | `console/LICENSE` 为 GNU Affero GPL v3；`console/package.json` 为 `AGPL-3.0` |
| 新 UI 源码里的 AGPL 文件头 | **0 处**（仅 2 处**注释**提到 AGPL） | `grep -rln 'GNU Affero\|AGPL' apps packages server` |
| 对旧 AGPL 组件库的依赖 | **0 处** | 无 `kube-design` / `@kube-design/` 出现在 `apps/console-next/package.json` 与 `packages/*/package.json` |
| 对旧 `console/src` 的引用 | **0 处** | `grep -rn "from 'console/src" --include=*.ts --include=*.tsx` 无命中 |

### 3.2 两处「提到 AGPL」的注释是**独立性证据**，不是污染

| 文件 | 内容 | 说明 |
| --- | --- | --- |
| `apps/console-next/src/lib/base64.ts:1-12` | 说明老 console 用 `js-base64`（**AGPL-3.0**）规避 `btoa` 的 U+00FF 限制，因此**在 `TextEncoder`/`TextDecoder` 上重写**同等行为 | 主动绕开 AGPL 依赖的典型做法 |
| `apps/console-next/test/resource-lib.test.ts` | 同一段说明的测试侧引用 | — |

### 3.3 技术栈差异本身就是独立实现的证据

| 层 | 旧 console（AGPL） | 新 UI（Apache-2.0） |
| --- | --- | --- |
| 框架 | React 18 + mobx + 类组件 | **React 19 + TanStack Router/Query + 函数组件** |
| 样式 | SCSS + `kube-design` 组件 | **Tailwind 4 + 自研 ai-kit** |
| 列表 | `withList` HOC + `Table` | **schema 化 `ResourceList`（列是数据）** |
| 状态 | mobx store | React Query |
| 服务端 | Node 中间层 | **无独立服务端**（ks-console 托管 + ks-apiserver 直连） |

两套栈没有可复用代码，新实现只能照着**行为**重写——这正是迁移指南 §11 的要求
（「旧组件源码只作清点与行为契约参考，仍需独立实现 Apache 代码」）。

### 3.4 边界：这一节能证明什么、不能证明什么

- **能证明**：新 UI 仓库里没有 AGPL 文件、没有 AGPL 依赖、没有跨仓库 import。
- **不能证明**：逐行「独立创作」的合规结论。执行路线已写明：**「目标仓库的许可证兼容性、依赖及历史代码的许可结论须由项目方审核，不能仅凭重新实现认定合规。」**
  本节是**技术侧证据**，法律结论需项目方出具。

---

## 4. 腿四：验收差距 → 普遍未验收

### 4.1 环境阻塞矩阵（决定「能不能验」）

| 环境 | 状态 | 能证明什么 | 不能证明什么 |
| --- | --- | --- | --- |
| **mlu370**（`https://ka.watering.ai`） | **新架构**：`/kube-frontend/` 200、登录路由存在 | 免登录面（登录页 a11y、i18n、错误文案）已验 | **登录后的界面全部未验**——缺账号密码 |
| **A100 / B200** | **跑重构前的旧构建**，后端也无新登录路由 | 旧构建的历史结论 | **不能做界面或权限验收，结论不成立** |
| 本地 dev/preview | 需要 `KA_BACKEND` 指向可用集群 | 组件与交互 | 部署端 ingress/TLS/分包行为 |
| Storybook | 不需要集群 | 共享组件六项规则已验完 | 真实数据与权限 |

**关键阻塞**：登录后的界面验收只需要一件事——**mlu370 的账号密码**。
其余环境的情况见[BFF 退役记录](bff-retirement-state-20261118.md)与[执行路线](migration-execution-roadmap.md)的「接手须知」。

### 4.2 未验收范围的四个共同缺口

几乎所有「已交付」行都在这四件事上留白，这是当前差距的**真实形状**：

| # | 缺口 | 影响范围 | 备注 |
| --- | --- | --- | --- |
| V-1 | **部署环境（新版生产）** | 全部页面 | 只有 mlu370 是新架构，且未登录验证 |
| V-2 | **成员集群（member）** | 所有集群/项目作用域页 | A100 的 `xc` 已于 11-18 被移除，**多集群结论暂不可复验** |
| V-3 | **非 admin 身份** | 所有写入口与权限分支 | A100 的 **SSAR fail-open**：非管理员读 `clusterrolebindings` 得 403，却被告知可以 `delete nodes` |
| V-4 | **全站串行 E2E** | 发布判定 | 18 条 TC-FULL 已通过（64.08s），但**不是全量**；全量长跑呈退化形态，不作判定 |

另有 3 项**环境能力**阻塞（不是产品缺口，已登记复查条件）：
s2ioperator 缺 cluster-scope RBAC、servicemesh 无策略控制器、集群缺 notification webhook server。

---

## 5. 「优化」这一半：做成了什么，还差什么

任务要求的是「独立迁移、**优化**」，不是照搬。已落地的优化：

| 优化 | 旧 | 新 | 证据 |
| --- | --- | --- | --- |
| 列表 schema 化 | JSX 列定义 + `withList` HOC | 列是数据（`columns: [...]`），新增资源 = 列定义 + 一个查询 | `ai-kit/src/schema/ResourceList.tsx` |
| 稳定 AI 句柄 | 无 | `data-ai-id` / `data-ai-row` / `data-ai-state`，**125 个页面前缀、116 个页面用 `AiSurface`** | 契约 `ai-surface-contract.test.ts` |
| 架构契约 | 无 | **20 个契约测试**（颜色令牌、空态、键盘、分页档位、列显隐、变更失败可见、导航路由、主题对比度…） | `kube-frontend/config/*.test.ts` |
| 空态语义 | 空表 | 加载/空/无匹配/失败/无权限**五态分开**，58 个列表全合规 | `empty-state-contract` |
| 主题 | 单一深色 | 深浅 × 两套色调，**96 组对比度全部 ≥ AA**，含焦点环 3:1 | `theme-contrast-contract` |
| 部署形态 | 静态站 + Node BFF | **ks-console 直接托管**，少一个只为转发而存在的进程 | `4ff017afa` |
| 文档门禁 | 5 分 6 秒 | **5.8 秒**（一次建表 + 解析缓存） | `74f5a64fd` |

**还没承接的优化**（属「待补」，不是缺口）：
- 剩余约 27 个列表仍是固定 10 条/页（同一套状态已就绪，按页族推进）。
- 集群状态页的「每页签独立时间窗」本轮共用页头；旧概览 RDMA 四子图改为「摘要 + 跳转」。
- E2E 里 55 处「固定 sleep 后紧接断言」待替换（环境恢复后先取基线再分批改）。

---

## 6. 结论与建议的下一步

1. **覆盖与独立实现两条腿已经站住**：`gap_check` 未归类 0，Apache-2.0 无 AGPL 残留。这两条不需要再论证，只需要防止回退——现有的 20 个架构契约就是防回退的那一层。
2. **内容对等是新暴露的腿，必须先修，因为它比验收更便宜也更容易漏**：
   - 先修已验证的两处：节点详情「容器组」Tab 补 IP/监控/容器列表；`node-usage` 与监控「排行」页签二选一（推荐保留页签、把独立页重定向）。
   - 再做**逐列审计**：55 个 `ResourceList` 页 × 对应旧 `getColumns()`，重点先查**子页面内嵌列表**。
   - **给这类退化加一道门禁**：契约测试读旧页列定义与新页 schema，断言列集是旧集的**超集**（允许新增，不允许静默删减）。这是唯一能防「下次又少画两列」的机制——现在的门禁只查 AC 有无用例，查不到列集。
3. **验收仍然卡在一件小事上**：mlu370 的账号密码。拿到之后按[执行路线](migration-execution-roadmap.md)的顺序跑：
   `--keyboard-local` → `--locale-scan` → 整轮基线，作为**新架构的第一次验收**。
4. **验收前不要宣称「全部完成」**。指南 §10 要求四种结论分开报告：本地该页通过 / 全仓静态通过 / 全站 E2E 通过 / 新版生产·member 验收。当前只有前两种普遍成立。
5. **台账要顺手修两处漂移**：CHECK-09 仍把第三方登录/账单写成「待重纳实现」（实为已交付）；`gap_check.py` 的 `SCOPE_DIRS` 仍缺 `console` 与 `terminal`（10 条全局路由不在 93 里）。

---

## 7. 附录：证据文件索引

| 文件 | 内容 | 基线 |
| --- | --- | --- |
| [`_gap/00-inventory.md`](_gap/00-inventory.md) | 两侧页面清单（脚本枚举） | 2026-11-18 更新 |
| [`_gap/10-platform.md`](_gap/10-platform.md) | 平台/全局/租户(企业空间)/DevOps/联邦/应用商店 | 2026-11-17 复验 |
| [`_gap/20-cluster.md`](_gap/20-cluster.md) | 集群作用域 | 2026-11-17 复验 |
| [`_gap/30-project.md`](_gap/30-project.md) | 项目作用域 | 2026-11-17 复验 |
| [`_gap/40-cross-cutting.md`](_gap/40-cross-cutting.md) | 跨页面能力（终端/日志/图表/编辑/授权/创建/壳层/列表） | 2026-11-17 复验 |
| [`_gap/50-appendix-mapping.md`](_gap/50-appendix-mapping.md) | 200 条老路由逐条映射 | 2026-11-18 更新 |

### 相关文档

- [能力矩阵](capability-matrix.md) —— **当前复核任务唯一入口**（§0 台账）
- [执行路线](migration-execution-roadmap.md) —— 批次顺序、验收节奏、**接手须知**
- [BFF 退役记录](bff-retirement-state-20261118.md) —— 起栈/登录/巡检/部署方式的现行说明
- [重纳决策](reinclusion-decisions-20261117.md) —— 14 项重纳的决策与交付状态
- [迁移指南](../legacy-ui-migration-guide.md) / [单页模板](page-migration-template.md) / [架构宪法](../constitution.md) —— 方法与铁律