# 项目列表（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/projects.md)

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09

## 概述

集群内全部项目的列表。

## 设计目标与非目标

展示归属关系并承载项目自身的写操作（创建、编辑信息、编辑配额、分配租户(企业空间)、删除）。非目标：配额删除、改挂到另一个租户(企业空间)、联邦项目。

## 关键约束

- 集群级 `namespaces` 集合；租户(企业空间)来自标签。
- 写走 `/api/v1`（kapis resources 集合只注册 GET）。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01 — 租户(企业空间)列单独成列而不是拼进名称

**为什么**：项目名在不同租户(企业空间)下可以重复，把租户(企业空间)拼进名称会让「按名称搜索」失效（搜索是服务端按 namespace 名匹配的）。

**被否方案**：名称显示为 `workspace/project`。看上去更紧凑，但搜索与排序都会对不上。

**何时重新考虑**：服务端支持按标签过滤时，可做租户(企业空间)筛选器。

## 系统现状

老 console 的项目列表含名称、状态、租户(企业空间)、GPU 使用等；本模块先做与归属相关的前四列。

## 仓库落点

- `pages/cluster/ProjectsPage.tsx`（集群项目页；`ClusterListPage` 只做节点/项目分发）
- `components/projects/projectColumns.tsx`（两页共用的列定义与指标合并）
- `components/projects/CreateProjectDialog.tsx`（两页共用的创建弹窗）
- `components/projects/AssignWorkspaceDialog.tsx`（分配租户(企业空间)）
- `pages/workspace/WorkspaceProjectsPage.tsx`（租户(企业空间)项目页）
- `packages/api-client/src/storage.ts` 的 `toNamespaceSummary`（含 `labels`）
- `packages/api-client/src/access.ts` 的 `namespaceMembersApi`

## 对外契约

读集群级 `namespaces` 集合；写 `/api/v1/namespaces`（创建、merge-patch、删除）与 `/kapis/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`（绑定项目管理员）。

## 不变量

租户(企业空间)列等于 `kubesphere.io/workspace` 标签；名称列的显示名是 `别名(名称)`。

## 已知坑

- 31 个命名空间时首屏较慢，必须有加载态。
- GPU 指标与项目集合共用 `/namespaces` 路径后缀，写测试桩时按 host 区分，不要只看路径结尾。

## 测试与可观测

E2E 见 `tests/kube-frontend/cluster-management/`。

## 后续改进

- 若服务端为别名提供过滤键，别名筛选可移到服务端（目前只筛当前页）。
- 配额使用率若后端有聚合接口，可在列表直接显示。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-01`

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-PROJECTS-02 — 用量取自 **每个 Pod 的 `containers[].usage`**

**为什么**：Pod 指标与节点指标的**形状不同**——节点是 `{ metadata, usage }`，Pod 是 `{ metadata, containers: [{ usage }] }`。第一版按节点形状读取，结果每个项目的容器组数正确、但 CPU 与内存都是 0。这个组合（计数对、用量零）恰恰是这个错误的特征。

**被否方案**：逐命名空间请求 `/namespaces/<ns>/pods`。N 个项目 N 次请求，而全量一次调用已经包含全部数据（实测 245 个 Pod，140KB）。

**何时重新考虑**：集群 Pod 数增长到单次响应过大时，改为按命名空间分页拉取。

**附带一条**：聚合结果的字段名用 `cpuUsed`/`memoryUsed`，不复用 `NamespaceSummary.cpu`（那是配额，不是测量值）——展开行对象时同名字段会被静默覆盖。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-PROJECTS-03 — CPU 低于 1 核按毫核，未上报与零分开

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-02`。

**为什么**：列表用 `toFixed(2)` 打印核数，于是 `argo`（实测 3.7 毫核）与 `cert-manager`（6.2 毫核）都显示 `0.00`。这不是格式偏好：一个用量列把「几乎不用」写成「一点没用」，读者据此判断这个项目闲置，是这一列唯一不能犯的错。

**做法**：
1. 低于 1 核时按毫核显示（`37 m`），1 核以上保留一位小数并带单位（`1.2 核`）。这与节点详情「容器组」页签的 `formatCpuCores` 是同一条规则。
2. 项目**不在** `metrics.k8s.io` 的返回里时，CPU / 内存 / 容器组数都显示 `-`。该接口只列出当前存在的 Pod，没有 Pod 的项目根本不在响应里；把它渲染成 `0 核 / 0 容器组` 是替服务端下结论。旧 console 在这里同样显示 `-`（`getLastValue` 默认 `-`）。
3. 在响应里、值确实是 0 的项目仍显示 0 —— 真实零与未上报必须可区分。

**被否方案**：
- 保留两位小数并加 tooltip 显示精确值。读者看列表时不会为每个 0.00 悬停一次。
- 一律显示毫核。`1.2 核` 比 `1200 m` 好读，而项目用量跨越两个量级。

**何时重新考虑**：若后端提供「该项目当前 Pod 数为 0」的显式字段，未上报与空项目可以合并为同一个 `0`。

**验证**：`cluster-projects-list.test.tsx` 覆盖 `37m → 37 m`、未上报项目三个 `-`。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-PROJECTS-04 — GPU 两列走 `namespaces` 集合路径

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03`。

**为什么**：`namespace_gpu_usage` / `namespace_gpu_memory_usage` 在 `/cluster` 作用域下返回 `{"results": null}`，读起来像「这台机器上没有项目用 GPU」，而同一节点上实际有卡在用。实测（mlu370，2026-11-22）：`/kapis/monitoring.kubesphere.io/v1alpha3/cluster?metrics_filter=namespace_gpu_usage$` → `results: null`；把作用域换成 `/namespaces`（集合）→ 31 条序列，其中 `spaces` 为 12.1 GB 显存。

**做法**：
1. 一次集合读取回全部项目的 GPU 用量与显存，不按项目逐个请求。
2. 没有序列的项目显示 `-`；有序列且为 0 的显示 `0 卡`。
3. 列序照旧 console：GPU、GPU 显存、CPU、内存 —— 加速卡优先。

**被否方案**：
- 从 `metrics.k8s.io` 的 Pod 注解推导 GPU 占用。注解只在 HAMi 系设备插件下存在，且要按 `nvidia.com/gpu` 之类的 key 猜厂商。
- 只在有 GPU 的节点上显示这两列。列表是集群级的，列的有无不该随节点变化。

**验证**：`cluster-projects-list.test.tsx` 断言 `2 卡` / `4.0Gi` 与无序列项目的两个 `-`。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-PROJECTS-05 — 用户/系统项目是服务端选择器，且必须进查询键

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04`。

**为什么**：旧 console 的项目列表顶部有「用户项目 / 系统项目」两个页签（`stores/project.js` `withTypeSelectParams`）。少了它，找一个团队项目要先翻过 15 个基础设施命名空间。实测 mlu370：用户 17 个、系统 15 个、合计 32 个。

**做法**：
1. 两个选项用**服务端** `labelSelector`：用户 `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject`，系统 `kubesphere.io/workspace=system-workspace`。在浏览器里过滤只会筛当前页，总数仍是 32。
2. **选择器进查询键**：两个页签共用一条缓存会让切到系统项目时行不变、请求也不发。
3. 页签用 ai-kit `Tabs`（`count` + `aiId`），面板 `forceMount`：两个页签是同一张表的两种筛选，卸载会丢搜索词与页码。
4. 默认「用户项目」，切集群时复位。

**被否方案**：
- 用一个「显示系统项目」开关叠加在同一份数据上。仍需一次全量读，而两个集合的 total 不同，分页会错。
- 客户端 `filter()`。同上，且与分页冲突。

**验证**：`cluster-projects-list.test.tsx` 断言两次请求的选择器字面值、`data-state` 与行内容变化。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06 — 创建走 `/api/v1`，不走 kapis

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06`。

**为什么**：mlu370 实测（2026-11-22）`POST /api/v1/namespaces` → **201**；`POST /kapis/resources.kubesphere.io/v1alpha3/namespaces` → **405**。kapis 的 resources 代理只注册了 GET（迁移指南坑 #3），写请求必须走 kube-apiserver 的通用代理。`namespacesApi.create` 已经过 `coreWritePath`。

**做法**：
1. 弹窗字段与校验照旧页三条（`components/Modals/ProjectCreate/index.jsx`）。
2. 重名检查放在**提交时**（`GET /api/v1/namespaces/<name>`，404 视为可用）。`FormSchema.rules` 是同步的，而「这个名字是否被占用」只有服务端知道；放在提交时能给出可执行的句子，而不是把 `409 Conflict` 直接抛给读者。
3. 别名/描述写注解；不写 `kubesphere.io/workspace`（集群页），租户(企业空间)页由调用方传入 `workspace` 时写入该标签。

**被否方案**：
- 用 `POST /kapis/...` 并接受 405 后回退。多一次必然失败的请求。
- 用 YAML 编辑器创建。读者要写整个 Namespace 对象，而这里只有三个字段。

**验证**：`test/create-project-dialog.test.tsx` 覆盖正则、`kube-` 前缀、重名分支、失败保留输入、带/不带 workspace 的 body 差异。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07 — 租户筛选与类型页签是**合取**，不是冲突

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07`。

**为什么**：`kubesphere.io/workspace` 同时被类型页签（包含/排除）与租户筛选（取值）使用，看起来是同键冲突。实测（mlu370，2026-11-22）证明它不是：

| 选择器 | totalItems |
| --- | --- |
| `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject` | 17 |
| `kubesphere.io/workspace in (llm-apps,csghub)` | 7 |
| 两者逗号拼接 | 7 |

第三条与第二条相同，说明 kapis 把同键的多个 requirement 当作**合取**处理。因此两个条件都发送、都生效，不需要让页签「让位」。

**做法**：
1. `labelSelector` 由类型选择器与租户条件拼成，任一段为空则只用另一段。
2. 「未分配」用 `!kubesphere.io/workspace`，与 `in (a,b)` 互斥，因此做成「最后触碰者生效」（`reconcileTenants`）。
3. 系统页签下同时选了具体租户时，页面给出可见说明。
4. 状态筛选走 kapis 的 `status` 参数（`status=Bogus` 实测返回 0 行，说明被真正执行），不走 `fieldSelector`。

**被否方案**：
- **租户优先、页签让位**。实测不需要；让位会让读者以为页签还在生效，实际请求里已经没有类型条件。
- 两个条件分成两次请求再在客户端合并。服务端分页会因此失效。

**何时重新考虑**：若后端改为「同键 requirement 后写覆盖前写」，拼接会静默丢掉一个条件；届时按并集语义改写并补契约测试。

**验证**：`test/cluster-projects-list.test.tsx` 断言拼接后的选择器仍含类型条件、`status=Terminating` 进入查询串。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08 — 类型页签用 ai-kit `Tabs`，表格不卸载

承接 `AC-01`、`AC-04`。

**为什么**：页签原本是两个手写 `<Button aria-pressed>`。同一控件第二份实现必然漂移：没有计数位、没有 `data-state`、可访问角色也不是 `tab`。

**做法**：
1. 受控 `value`/`onValueChange`，`items` 带两侧计数（各一次 `limit=1` 读 `totalItems`；取不到时不传 `count`）。
2. `TabsContent` 只渲染一个面板并 `forceMount`。
3. 句柄名沿用 `namespaces:type:user` / `namespaces:type:system`。

**被否方案**：每个页签一个 `TabsContent`（两个面板）会把同一张表渲染两份，切换时另一份卸载，搜索词随之丢失。

**验证**：`test/cluster-projects-list.test.tsx` 断言 `data-state=active`、切换真的换掉行、系统页签下无创建入口。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09 — 分配租户(企业空间)是「标签 + RoleBinding」两步写入

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08`。

**为什么**：旧页 `src/actions/project.js` 的 `project.assignworkspace` 在 `PATCH` 之后还有一次写入：

```js
await store.patch(detail, data)                                   // workspace 标签 + creator 注解
await userStore.create([{ username, roleRef: 'admin' }], {...})   // → POST …/namespaces/<ns>/members
```

只写标签是**功能退化**：项目会显示在租户(企业空间)下，但被指定为管理员的账号在这个项目里没有任何权限。实测确认第二次写入会落 RoleBinding——`spaces` 的成员 `admin` 对应 `RoleBinding admin-admin`（`roleRef: Role/admin`，`subjects: User/admin`）。

**做法**：
1. 顺序：先 patch，再 bind。反过来会先给一个「还不属于该租户(企业空间)」的项目授权。
2. patch 的 `metadata.labels` 必须**合并已有标签**：merge patch 会整体替换它命名的 map。为此 `toNamespaceSummary` 增加了 `labels` 字段。
3. 成员端点**带**集群段，形式为 `/kapis/clusters/<c>/iam.kubesphere.io/v1alpha2/namespaces/<ns>/members`。

   旧页代码里写的是 `/klusters/<cluster>/namespaces/<ns>/members`，但它在请求发出前被 `src/utils/index.js` 的 `getClusterUrl()` **重排**成上面的形式（正则 `/\/(api|apis|kapis)\/(.*)\/?(klusters\/[^/]*)\/(.*)/` 把 `clusters/<c>` 提到组名之前）。

   所以旧页**实际发出**的就是带集群段的路径 —— 这正是它在子集群上不报错的原因。新 UI 早期版本没有这层重写、直接用无前缀路径，于是子集群上的绑定返回 `404 role.rbac.authorization.k8s.io "admin" not found`：项目已挂到企业空间，管理员却绑不上，界面显示「Resource not found」。实测（mlu370，2026-11-22，命名空间 `weave` 只存在于 `agent`）：

   | 路径 | 结果 |
   | --- | --- |
   | `/kapis/iam.kubesphere.io/v1alpha2/namespaces/weave/members` | **404** |
   | `/kapis/clusters/agent/iam.kubesphere.io/v1alpha2/namespaces/weave/members` | **200** |

   根因是 host 侧无法解析子集群命名空间里的 `admin` Role。`namespaceMembersApi` 因此要求 `cluster` 参数并统一走 `kapisIamFor(cluster)`；账号存在性检查仍留在平台路径（用户是平台对象，加集群段会 404）。

   另有一条**独立的环境问题**：子集群上**新建**的命名空间可能长时间没有默认 Role（实测 `weave` 有 26 个含 `admin`，新建 60 秒后仍是 0 个）。这不是前端能修的，但 `invite` 会在绑定前先探一次角色，缺失时给出「Role "admin" does not exist in project … yet」而不是裸 404。
4. 失败处理：第二步失败时重新读一次项目，若标签已写入则提示「租户(企业空间)已分配，管理员绑定失败，可重试」；**不回滚标签**。重试是幂等的（`namespaceMembersApi.invite` 把 409 当作已绑定）。
5. 绑定前先确认账号存在：绑定接口只校验角色，不校验用户名。

**被否方案**：
- 只写标签，靠租户(企业空间)的成员继承权限。实测不成立：项目的 RoleBinding 是独立的。
- 用 `PUT` 代替 `PATCH`。`PUT` 替换整个对象，需要先读全量再合并，且会覆盖并发写入。
- 失败即回滚标签。见第 4 点。

**验证**：`packages/api-client/test/access.test.ts` 断言成员端点路径与 body、账号不存在时抛错、409 视为成功；`test/project-row-actions.test.tsx` 断言操作只对未分配项目可见、弹窗两个选择器存在且管理员选择器在选租户前禁用。两步写入的完整链路在 E2E 用例里跑。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-10 — 两页共用列定义、指标 hook 与创建弹窗

承接租户(企业空间)项目页的 `AC-…-WORKSPACE_PROJECTS-01`/`02`。

**为什么**：旧 console 的两个项目页读同一个 `namespaces` 集合，却各写一份表格（列集不同、指标口径不同）。同一数据源两个消费面必须共用实现，否则每次改动都要改两处，而漏掉的那处不会有任何报错。

**做法**：
1. `components/projects/projectColumns.tsx` 导出 `useProjectColumns` 与 `useProjectRows`。两页只提供 `aiPrefix` 与名称链接的目标。
2. 指标是**集群级一次读**，两页共用同一 query key；不按 workspace 过滤。
3. `CreateProjectDialog` 两页共用，唯一差异是 `workspace` 可选参数。

**被否方案**：
- 抽一个「项目列表页」组件带 `scope` 参数。两页的筛选与行操作集合不同，一个组件会被 `scope === 'cluster' ? …` 填满。
- 租户(企业空间)页继续用 `workspaceDetailApi.projects`。它是 `limit=-1`，无法分页/排序。

**验证**：`test/workspace-projects.test.tsx` 断言列集与合并名称、服务端分页参数、`Link` 的 href、创建 body 带 workspace 标签。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-11 — 联邦项目保留为独立入口，不并入租户(企业空间)项目页

**为什么**：旧页把「项目」与「多集群项目」做成同一页的两个页签（`pages/workspaces/containers/Projects/index.jsx` 的 `federatedprojects` 选项）。新 console 的联邦项目是**另一个对象**：`FederatedNamespace`（`types.kubefed.io`），一个对象把命名空间下发到一组集群。

**事实核对（mlu370，2026-11-22）**：kubefed 控制面**仍在运行**（`kube-federation-system` 的 `kubefed-controller-manager` 1/1 Running），集群 `host` 与 `agent` 都是 `True`，并且存在 `FederatedNamespace`（`hello`、`kubesphere-monitoring-federated`）。所以「能力已不存在」不是理由。

**做法**：
1. 联邦项目保留在 `…/workspaces/<ws>/federatedprojects`（`areas/registry.ts` 的 `federated-projects`），已有列表、创建、编辑、placement、删除。
2. 租户(企业空间)项目页**不**加「多集群项目」页签：两者的行、列、操作与分页语义都不同（联邦列表在浏览器分页，因为联邦集合没有 `totalItems` 契约）。

**被否方案**：
- 照旧页做页签。需要在一个 schema 里塞两种行类型、两套分页语义。
- 删除联邦项目入口。它在用，删掉是功能退化。

**何时重新考虑**：若平台放弃 kubefed（控制面下线、CRD 删除），联邦项目页应整体移除。

**验证**：租户(企业空间)项目页的测试断言只有三项行操作、没有联邦页签。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-12 — 名称与别名合并为「别名(名称)」

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05`。

**为什么**：旧页 `getDisplayNameNew(item)` 返回 `item.aliasName ? `${aliasName}(${name})` : item.name`，列表里**没有**单独的别名列。新页曾把两者分成两列，既占宽度，又让读者在两个格子里核对同一个对象。

**做法**：
1. 名称列渲染 `别名(名称)`，别名缺失时只显示名称；副行仍是描述。
2. 别名在前，因为它是读者认得的显示名；名称在括号里，因为 `kubectl get ns` 与所有 API 都用它。
3. 删掉独立别名列；别名筛选改为对合并后的文本做客户端包含匹配（实测 `alias=Empty` 返回 0 行）。

**被否方案**：
- 两列并存。
- 别名放名称副行。副行已经被描述占用。
- 别名做成 tooltip。读者要悬停才能分辨两个项目。

**验证**：`test/cluster-projects-list.test.tsx` 与 `test/workspace-projects.test.tsx` 都断言 `Empty Team(empty)` 与无别名时只显示名称，并断言表头没有「别名」。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-13 — 编辑配额复用 `QuotaEditDialog`，按需读取，不做删除

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08`。

**为什么**：集群项目页旧版没有这一项，但租户(企业空间)项目页有，而新 console 已有完整实现（`pages/settings/QuotaEditDialog.tsx` + `projectQuotaApi.apply` 的 upsert）。另写一份表单会得到两套校验与两套资源键。

**做法**：
1. 行操作 `quota`，点击时才 `projectQuotaApi.list` 读当前配额，把第一个传给 `QuotaEditDialog`。
2. 读不到时以空表单打开，这是真实状态而不是错误。
3. 不做配额删除：旧页没有，且删掉 ResourceQuota 会让项目变成无限制。

**被否方案**：
- 在列表里直接内联编辑配额。配额有 15 个资源键，塞进一行会挤掉指标列。
- 预读所有配额并随列表下发。N 个项目 N 个请求。

**验证**：`test/project-row-actions.test.tsx` 断言点击前没有任何 `resourcequotas` 请求、点击后有、弹窗以现有配额为 placeholder；无配额时打开空表单。

### DEC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-14 — 批量删除：选择与删除共用同一个谓词

承接 `AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09`。

**为什么**：旧 console 的 `withList` 给每个列表页都挂了勾选列与「删除」批量操作（`src/components/HOCs/withList.js` 的 `defaultTableActions.selectActions`），本页迁移时漏了这一项。补的时候有一个容易做错的地方：**可勾选范围与可删除范围必须是同一件事**。

如果勾选列对 `system-workspace` 的项目也出现，读者会勾上它、点批量删除、然后在弹窗里发现删不掉（或更糟：真的删掉了集群的 ingress）。所以两者共用一个 `deletable` 谓词：

```ts
const deletable = React.useCallback(
  (row: NamespaceSummary) => row.workspace !== 'system-workspace' && !row.federated,
  [],
);
// 行操作：visible: deletable
// 勾选列：isRowSelectable: deletable
```

**做法**：
1. `selection: 'multiple'` + `selectAiId: 'projects:select'`，`isRowSelectable: deletable`。行操作的 `visible` 用同一个函数，两条路径不会分叉。
2. 批量按钮**常驻**、无选择时禁用——`ResourceList` 已经这么实现，理由写在组件里：缺失的控件与不存在的功能无法区分。
3. 确认弹窗用 `DeleteDialog` 的批量模式：多选时要求输入**所选名称中的一个（或其一部分）**，不是数量。
   数量确认的是「选了三个」，不是「选了这三个」——误选进来的第 4 行照样被删掉，而这正是核对名称要防的事。
   旧 console 要求把 `selectNames.join(', ')` 全部逐字输入（`confirm !== resource` 才禁用），意图对但实际做不到；
   取「名称的一部分」是同一意图下能真正完成的形式。

   **单条删除保持全等，是有意的不对称**（2026-11-22 与产品确认）：单条没有歧义要消解、也没有抄不完的长度，
   放宽成前缀只会削弱校验——`web` 能删掉 `web-config`，而读者根本没读那个名字。批量则不同：名称长到逐字输入
   不是可选项，输入名称的一部分仍能证明读者看过列表。两条分支不要「统一」：放宽单条会消掉它存在的摩擦，
   收紧批量会还原一个谁都点不到的确认按钮。
4. 删除**串行**：`namespacesApi.remove` 逐个调用。批量删除在上游没有事务，并行只会让部分失败更难报。
5. 选择在**视图变化时清空**：`useResourceListState` 的 `resetOn` 增加 `projectType` 与三个筛选值。分页 / 搜索 / 排序本来就会清（hook 内建），但切页签与改筛选只换行、不动那三项——不清空的话读者会删掉自己已经看不见的项目。

**被否方案**：
- 勾选列对全部行开放，删除时再过滤。读者会先建一个包含系统项目的选择，然后被弹窗拒绝；「能选但不能删」比「不能选」更糟。
- 批量删除走一次 `Promise.all`。旧 console 用 `Promise.all`，但它的失败处理只是让整个弹窗报错；串行至少能让错误指向具体的那个项目。
- 复用单条删除弹窗逐个弹。N 个项目 N 次确认，没人会这么做。
- 用「数量」确认（本页最初的实现）。数量不是名称，无法证明读者看的是哪几行；`isConfirmationValid` 因此明确拒绝纯数字。

**何时重新考虑**：若 apiserver 提供命名空间的批量删除端点（一次请求、部分失败可报告），改用该端点并保留数量确认。

**验证**：`test/cluster-projects-list.test.tsx` 的 `bulk delete` 三例：`system-workspace` 的行没有勾选框（与行操作一致）、按钮常驻且无选择时禁用、确认要求输入数量且按名称串行发出两次 DELETE。
