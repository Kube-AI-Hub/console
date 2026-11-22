# 系统组件页迁移（2026-11-22，mlu370）交付记录

> 方法：`docs/plans/continue-migration-prompt.md`、`docs/legacy-ui-migration-guide.md`。
> 方案与差异对照见本文件 §1–§2；本文件同时是交付记录。

## 1. 范围与基线

| 项 | 本页记录 |
| --- | --- |
| 用户任务、作用域 | 集群管理员判断「平台自带的哪个模块/组件不正常」，并从异常一步走到具体后端容器组。集群作用域（`clusters/<cluster>/…`），无租户/项目段 |
| 旧入口 | `https://ka.watering.ai/clusters/host/components` → `/clusters/host/components/<namespace>/<name>/service-details` |
| 旧源码 | `src/pages/clusters/containers/ServiceComponents/`、`src/stores/component.js`、`src/components/Cards/Pods/` |
| 新入口 | `http://localhost:5174/kube-frontend/clusters/host/components` → `/clusters/host/components/<name>` |
| 环境、集群、角色 | mlu370（`KA_BACKEND=https://ka.watering.ai`），`admin`，`host`；`agent`（成员集群）用于跨集群核对 |
| 视口、主题、语言 | 1024 / 1280 / 1600；浅色与深色；中文 |
| 验证构建 | `apps/console-next/dist`（2026-11-22 23:47 构建），preview `http://127.0.0.1:5199` |
| 参考页 | `…/clusters/host/namespaces`（项目列表）与 `…/nodes`（统计条 + 表格 + 列显隐） |

## 2. 新老差异与归宿

| 旧能力 ID | 源码/部署证据 | 显示条件/角色 | 字段、动作、默认项与完整选项 | 动作链 | 归宿/新位置 | 新 AC/用例 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C-01 模块分组 | `ServiceComponents/index.jsx` `getConfigs` + `renderBar`；实测按钮 `AI管理平台 12 / Kubernetes 6 / 监控 10 / 日志 9 / DevOps 6` | 模块未启用（`hasClusterModule`）时该按钮不渲染；`?type=` 决定默认组，缺省 `kubeaihub` | 六个模块 + 每个的组件数（有异常时显示异常数） | — | 统计条 `StatisticsGroup`（六块 + 全部组件），点块过滤，`?type=` 深链保留 | AC-01 / TC-01 | 通过 |
| C-02 模块未安装不出现 | 同上 `disabled` 分支；`status.configz.servicemesh=false` | configz 报告未启用 | — | — | `componentGroups.ts` 的 `module` + `groupInstalled`，读 `cluster-detail` 的 `modules` | AC-01 / TC-01 | 通过（mlu370 无服务网格块） |
| C-03 每行字段 | `Card/index.jsx`：名称（链接）+ `<NAME>_DESC`、状态、`健康/总数`、运行时间 | 描述仅在字典有条目时显示 | 四个字段 | — | 名称（+命名空间）、状态、健康后端、运行时间、启动时间；描述进详情页 | AC-01 / TC-01 | 通过 |
| C-04 三态状态 | `utils/status.js` `getComponentStatus`：`healthy!==total` → Warning；`total===0` → Stopped；否则 Healthy | 始终 | 健康 / 异常 / 已停止 | — | `componentStatus()` + 状态列（成功/警告/危险三色） | AC-01 / TC-01 | 通过 |
| C-05 运行时间 | `Card/index.jsx` `moment(startedAt).toNow(true)`（`6 天`） | 始终 | 相对时长 | — | 运行时间列（`formatDuration`），可排序 | AC-01 / TC-01 | 通过 |
| C-06 启动时间 | 详情页 `getAttrs` 的创建时间 | 详情 | 绝对时刻 | — | 列表可隐藏的启动时间列 + 详情属性 | AC-01 / TC-01 | 通过 |
| C-07 异常优先 | 旧页无排序，异常靠按钮徽标提示 | 始终 | — | — | 默认按 已停止→异常→健康 排序；名称/状态/运行时间可排序 | AC-01 / TC-01 | 通过 |
| C-08 详情属性区 | `ServiceComponents/Detail/index.jsx` `getAttrs`：状态、集群、项目、副本数量、创建时间 | 详情 | 五个字段 | — | 状态、集群（别名+名称）、项目、后端、启动时间、选择器 | AC-DETAIL-01 / TC-DETAIL-01 | 通过 |
| C-09 后端容器组按选择器 | 旧 `PodsCard` 用 `detail.selector`（Service `spec.selector`）；实测 47/47 与 `totalBackends` 一致 | 详情 | 选择器为空的组件没有后端 | — | `podsBySelector`（`labelSelector`），属性区显示选择器 | AC-02 / TC-02 | 通过（`ks-minio-svc` → `ks-minio-0`） |
| C-10 容器组字段 | `Cards/Pods/Item.jsx`：状态点、名称、就绪 `n/m`、原因、节点+IP、Pod IP（多网卡 `+N`）、GPU/GPU 显存/CPU/内存四曲线、展开容器列表 | 详情 | 四读数缺值显示 `-` | — | 与节点详情共用 `podTableColumns` / `PodsTable`（名称+计数、项目/IP、四读数+曲线、展开容器列表含日志/终端） | AC-DETAIL-01 / TC-DETAIL-01 | 通过 |
| C-11 空态/错误态 | 旧页模块无组件时整块空白；store 抛错整页报错 | — | — | — | 列表空态「暂无系统组件」；错误面板 + 重试；详情「不存在」提示 | AC-01 / TC-01 | 通过 |
| C-12 只读 | 旧页无写操作 | — | — | — | 无行操作、无主操作 | — | 通过（明确不做启停/扩缩/YAML） |

**页面级状态分支**：正常 / 未就绪（集群未就绪由路由层接管，本页不重复）/ 无权限（`ResourceErrorPanel` 区分 403 不给重试）/ 空 —— 四种均在页内或父层有归宿。

## 3. 数据契约

| 能力 | 请求 | 返回 | 字段 | 单位/精度 | 缺值规则 |
| --- | --- | --- | --- | --- | --- |
| 组件列表 | `GET /kapis[/clusters/<c>]/resources.kubesphere.io/v1alpha3/components` | JSON **裸数组** | `name` / `namespace` / `label` / `startedAt` / `healthyBackends` / `totalBackends` | 计数为整数 | `healthyBackends` 缺省按 0 |
| 后端容器组 | `GET /kapis[/clusters/<c>]/resources.kubesphere.io/v1alpha3/namespaces/<ns>/pods?labelSelector=<k=v,…>&limit=-1` | JSON `{items}` | `metadata` / `spec.containers` / `status` | — | 空选择器不发请求 |
| 四读数（瞬时） | `GET …/monitoring.kubesphere.io/v1alpha3/namespaces/<ns>/pods?metrics_filter=…&resources_filter=<pods>$&last=true` | JSON `{results}` | `pod_cpu_usage` / `pod_memory_usage_wo_cache` / `pod_gpu_usage` / `pod_gpu_memory_usage` | CPU 核、内存字节、GPU 卡数 | 无序列显示 `-` |
| 四读数（范围） | 同上，`start` / `end` / `step` | JSON `{results[].data.result[].values}` | 同上 | 同上 | 无点不画曲线 |

**同源消费面**：`componentsApi` 还被 `OverviewComponents.tsx`（概览六类入口）使用；后者只用 `items` 与 `namespace`，不受本批新增的 `selector` 影响。节点详情的「容器组」页签与本页共用 `PodsTable.tsx` 的列与展开区，差异是它另有「事件」页签、项目/状态筛选与未就绪提示，因此保留自己的查询。

## 4. 验证结果

| 项 | 命令 | 结果 |
| --- | --- | --- |
| api-client 单测（本批） | `npx vitest run test/components.test.ts` | 9 通过 |
| app 单测（本批） | `npx vitest run test/components-page.test.tsx` | 6 通过 |
| app 单测（全量） | `npx vitest run` | **610 通过 / 82 文件** |
| 架构契约 | `npx vitest run --config config/vitest.config.ts` | **1724 通过 / 25 文件** |
| api-client 全量 | `npx vitest run` | 545 通过；3 失败为并行工作的 `nodesApi.roles` 缺失（无我的改动时同样失败） |
| 类型检查 | `pnpm --filter @kube-ai-hub/console-next typecheck` | 本批文件无错误；其余错误来自并行工作的 `ClusterPodsPage` / `LimitRange*` / `Namespace*` |
| 构建 | `pnpm --filter @kube-ai-hub/console-next build` | 通过（6.06s） |
| 规格门禁 | `check_docs.py --strict <本页 7 个文件>` | 本页 0 错误；剩余 2 条为并行工作的 `CLUSTER_PODS-04/05` 缺测试文件 |
| E2E（本批） | `pytest -k COMPONENT -n 0` | **3 通过**（47s） |
| E2E（共享影响） | 节点详情容器组相关 5 条 | 3 通过；2 失败为既有问题（taint chip 的 `whitespace-nowrap`，无我的改动时同样失败） |
| 截图 | 列表 1600 / 1280 / 1024、深色；详情 1600 / 1024；容器展开 | 见 §5 |

## 5. 截图

- 列表（1600，E2E 产物）：`console/tests/ui/artifacts/test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENTS_01[chromium]/cluster-components.png`
- 详情（1600，E2E 产物）：`console/tests/ui/artifacts/test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENT_DETAIL_01[chromium]/component-detail.png`
- 按选择器找到非同名后端：`console/tests/ui/artifacts/test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENTS_02[chromium]/component-pods-by-selector.png`

人工核对结论：

- 统计条六块高度一致（均 58px；异常数用文字而非 pill，避免块高度不一致）；
- 列顺序 名称 → 状态 → 健康后端 → 运行时间 → 启动时间，与旧卡片阅读顺序一致；
- 1024 下表格在自身容器内横向滚动（810 > 782），页面无横向溢出，名称列保持固定；
- 深色主题下徽标、选择器等宽文本与统计条对比度正常；
- 详情属性区标签与值列对齐（`dt.x=216` / `dd.x=352`），长选择器在单元格内换行不溢出。

## 6. 未验收 / 剩余项

| 项 | 原因 |
| --- | --- |
| 成员集群（`agent`）页面实测 | 只做了接口级核对（组件 60 条、`labelSelector` 200）；页面未在 `agent` 上截图 |
| 英文界面 | 只核对了 `zh`/`en` 键集合一致；未截图 |
| 第二色调（accent palette） | 未验收 |
| 全站串行 E2E | 未运行（只跑本批与共享影响用例） |
| 部署环境（ka.watering.ai 新前端） | 未部署；本批只在本地产物验证 |
| 旧详情 URL 重定向 | 明确不做（组件名全局唯一） |

## 7. 并行工作边界

本批改动文件：`ComponentsPage.tsx`、`ComponentDetailPage.tsx`、`PodsTable.tsx`（新）、`componentGroups.ts`、`componentDescriptions.ts`（新）、`NodeResourcesPanel.tsx`（改为复用共享列）、`packages/api-client/src/{storage,node-resources,index}.ts`、`packages/locales/src/index.ts`、本页 PRD/design/specs/tests、`config/column-visibility-contract.test.ts`（登记共享列来源）。

未触碰并行工作的 `ClusterPodsPage.tsx`、`iam.ts`、`LimitRangeEditDialog.tsx`、`NamespaceQuotaTab.tsx`、`NamespaceResourceStatus.tsx`、`node-taints*`。
