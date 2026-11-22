# 集群项目列表对齐节点页（2026-11-22）

## 做了什么

把集群项目页与企业空间项目页一起对齐节点页的交互密度，并补回旧 console 的写操作。两页读同一个 `namespaces` 集合，共用列定义、指标口径与创建弹窗。

| 维度 | 改前 | 改后 |
| --- | --- | --- |
| 类型页签 | 两个手写 `<Button aria-pressed>` | ai-kit `Tabs`，带两侧计数（17 / 15）与 `aiId`，面板 `forceMount` |
| 列头筛选 | 无 | 状态（kapis `status=`）、租户（下拉多选 + 可搜索 + 未分配）、别名（客户端） |
| 排序 | 无 `sortFallback`，三击空转 | `sortFallback` + `sortableKeys` + `sortAiPrefix` |
| 行操作 | 无 | 编辑信息、编辑配额、分配企业空间（两步写入）、删除 |
| 创建 | 无 | 三字段弹窗，走 `POST /api/v1/namespaces` |
| 页面头 | 无 `h1` | `h1` + 描述行 |
| 名称/别名 | 两列 | 合并为「别名(名称)」单列，删掉独立别名列 |
| 企业空间页 | 五列只读、`limit=-1`、无搜索/排序/分页/操作 | 九列 + 服务端分页/排序/搜索 + 三个行操作 + 创建（预置 workspace） |

## 关键实测（mlu370，2026-11-22）

| 结论 | 证据 |
| --- | --- |
| 创建走 `/api/v1`，不走 kapis | `POST /api/v1/namespaces` → 201；`POST /kapis/resources.kubesphere.io/v1alpha3/namespaces` → 405 |
| 租户筛选与类型页签是**合取**，不是冲突 | 仅 `workspace in (llm-apps,csghub)` → 7；与 `workspace!=system-workspace,!devopsproject` 逗号拼接 → 仍 7 |
| `status` 是真正生效的 kapis 过滤参数 | `status=Bogus` → 0 行（未知值被当条件执行，不是被忽略） |
| 别名没有服务端过滤键 | `alias=Empty` → 0 行（集群里确实有该别名） |
| 成员端点不带 `klusters` 段 | `/klusters/host/namespaces/<ns>/members` → 404；`/namespaces/<ns>/members` → 200 |
| 分配企业空间必须写 RoleBinding | `spaces` 的成员 `admin` 对应 `RoleBinding admin-admin`（`roleRef: Role/admin`） |
| kubefed 仍在运行 | `kubefed-controller-manager` 1/1 Running；`host`/`agent` 均 Ready；存在 `FederatedNamespace`（`hello`） |
| 企业空间页服务端分页可用 | `labelSelector=workspace=llm-apps&page=1&limit=10&sortBy=name&ascending=true` → `totalItems: 7` |

## 真实页面核对（localhost:5174 + ka.watering.ai）

**集群项目页**

- 页签：`用户项目 17` / `系统项目 15`，选中态 `data-state=active`。
- 表头九列：名称、状态、租户(企业空间)、GPU 用量、GPU 显存用量、CPU 使用率、内存使用率、容器组数、创建时间。
- 指标语义：`argo` → `4 m` / `102.5Mi` / 2 个容器组；`a`（无 Pod）→ `-` / `-` / `-`；GPU 有序列且为 0 → `0 卡`。
- 状态筛选「删除中」→ 1 行，筛选按钮 `data-active=true`。
- 租户筛选选「未分配」→ 10 行全部租户列为「未分配」；再加选 `llm-apps` → 「未分配」自动取消，只剩 `llm-apps`（互斥生效）。
- 行操作：已分配的 `argo` 只有「编辑信息 / 编辑配额 / 删除」；未分配的 `a` 多一项「分配企业空间」。
- 分配弹窗：选租户前「项目管理员」为 `disabled`；选中 `llm-apps` 后弹窗**仍然打开**（`dialogOpen: true`）、管理员选择器启用、选项为 `admin`。这一条同时证伪了 jsdom 里「选选项会关弹窗」的假阳性。
- 切到「系统项目」→ 10 行全部属于 `system-workspace`，`创建项目` 按钮消失。

**企业空间项目页**（`llm-apps`）

- 7 行，与 `totalItems: 7` 一致；九列表头齐全。
- 名称链接为 `/kube-frontend/llm-apps/clusters/host/projects/<ns>/overview`（前端路由）。
- 创建弹窗只有名称 / 别名 / 描述三个字段（672×479 居中）。

截图受后台标签页限制返回空白，因此以上结论以 DOM 与 `getBoundingClientRect()` 为准：`h1` y=88、页签 y=152、工具栏 y=209、首行 y=295，无重叠；筛选面板 224×110 位于表头下方。

## 规格与用例

- PRD：`prd/kube-frontend/cluster-management/projects.md` 新增 AC-06/07/08，改写 AC-01/05 与「明确不做」；新增 `prd/kube-frontend/access-control/workspace-projects.md`（AC-WORKSPACE_PROJECTS-01/02）。
- 设计：`design/…/cluster-management/projects.md` 新增 DEC-03..13；新增 `design/…/access-control/workspace-projects.md`（DEC-01..03）。
- 用例：`TC-…-PROJECTS-03..08`、`TC-…-WORKSPACE_PROJECTS-01/02`，各配一个 pytest 文件；`python3 prd/tools/check_docs.py` → `errors=0 warnings=0`。
- 单测：`test/cluster-projects-list.test.tsx`（11）、`test/workspace-projects.test.tsx`（6）、`test/create-project-dialog.test.tsx`（7）、`test/project-row-actions.test.tsx`（4）、`packages/api-client/test/access.test.ts`（+4）——共 28 + 29 通过。

## 明确不做

- **多集群（联邦）项目并入企业空间项目页**：旧页是同一页的两个页签，新 console 保留为独立入口。理由：`FederatedNamespace` 与 `Namespace` 是不同对象，且联邦集合没有 `totalItems` 契约（列表在浏览器分页）。见 DEC-11。
- 配额删除（旧页没有，且会让项目变成无限制）。
- 项目改挂到另一个企业空间（旧页只支持从未分配状态分配一次）。
- 集群选择器（新 console 的项目 URL 已带集群段）。

## 未完成 / 风险

- **E2E 未在真实浏览器跑**：8 个 pytest 用例已写好并通过 `py_compile` 与收集，但本轮未执行。它们会真实创建/删除命名空间，其中 PROJECTS-08 会真实写 RoleBinding（用非 admin 账号区分「绑定成功」与「本来就是集群管理员」）。
- **别名合并的 E2E 分支会 skip**：mlu370 没有带别名的项目（0 / 32），`TC-…-PROJECTS-05` 在该环境会跳过正例；正例由 jsdom 用例覆盖。
- **工作区曾在本轮被外部 `git reset` 清空**：改动已重写并分 6 次提交，避免再次丢失。
- `test/node-taints-bulk.test.tsx` 有两条与本次无关的既有类型错误（`TS2349`），改动前即存在。
