# 节点详情「容器组」页签：交付记录（2026-11-22）

> 日期：2026-11-22。页面：集群 → 节点 → 节点详情 → 容器组页签（含容器列表弹窗）。
> 规格：[PRD](../../prd/kube-frontend/cluster-management/nodes.md)（AC-…-NODES-16 扩写、AC-…-NODES-25/26 新增、FR-…-NODES-02）、
> [design](../../design/kube-frontend/cluster-management/nodes.md)（DEC-…-NODES-62/63/64）。
> 旧页基线：`https://ka.watering.ai/clusters/host/nodes/njc-0f06-ai02-ds4/pods`（卡片形态，`components/Cards/Pods`）。

## 1. 范围与基线

| 项 | 本页记录 |
| --- | --- |
| 用户任务、作用域 | 集群管理员判断「这个节点上哪个容器组在吃资源、哪个容器在重启」，集群作用域，地址无 workspace / namespace 段 |
| 旧入口、源码 | `/clusters/:cluster/nodes/:node/pods`；`pages/clusters/containers/Nodes/Detail/Pods/index.jsx` → `components/Cards/Pods`（卡片）+ `Cards/Pods/Item.jsx`（展开区）+ `Cards/Containers/Item.jsx`（容器行） |
| 新入口、相关文件 | `/kube-frontend/clusters/:cluster/nodes/:name` 的页签；`NodeResourcesPanel.tsx`、`NodePodContainersDialog.tsx`、`PodSparkline.tsx`、`api-client/src/node-resources.ts`、ai-kit `TrendChart.tsx` |
| 环境 | mlu370 `host` / 节点 `njc-0f06-ai02-ds4`（寒武纪 MLU370-S4，185 个容器组）；本地预览构建 5178 + 后端 `ka.watering.ai` |
| 视口、主题、语言 | 1600×900 实机截图；1024/1280 用等宽内容列测量（见 §6）；深色 + violet + 中文；浅色/绿/英文未走查 |
| 子页面与状态范围 | 页签本身 + 容器弹窗；正常 / 未就绪 / 无权限 / 空 / 无匹配 / 监控失败 六个分支 |
| 明确排除 | 自动刷新与 pod watch（旧页 5 秒轮询 + WebSocket），本轮不做；行内展开形态（改弹窗，见 DEC-64） |

## 2. 旧能力全集与归宿

| 旧能力 ID | 源码/部署证据 | 显示条件 | 字段、动作、默认项 | 归宿 | 新 AC/TC | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| LEG-nodepods-001 | `Cards/Pods/Item.jsx` `renderContent` | 总是 | 名称（链到容器组详情） | 保留（表格名称列） | AC-16 / TC-16 | 通过 |
| LEG-nodepods-002 | 同上，`getUpdateStatus` | 总是 | 创建时间 `YYYY-MM-DD HH:mm:ss`（运行中）/ 原因（未运行） | 保留（**名称单元格第二行**，不再单独成列） | AC-16 / TC-16 | 通过 |
| LEG-nodepods-003 | 同上，`podIp` + `networksStatus` | 总是 | 主 IP + `+N` 徽标，浮层列其余地址 | 保留（IP 列 + 徽标浮层） | AC-16 / TC-16 | 通过（本机无多网卡容器组，徽标分支仅单测） |
| LEG-nodepods-004 | 同上，`getMonitoringCfgs` | 有监控 | GPU 用量、GPU 显存、CPU、内存四条读数 | 保留（四列） | AC-16 / TC-16 | 通过（CPU/内存有值；GPU 两列本节点仅 1 个容器组有序列） |
| LEG-nodepods-005 | 同上，`TinyArea` ×4 | 有监控 | 每读数下方一条 40px 面积趋势 | 保留（值下方行内趋势，固定 1 小时，无时间筛选） | AC-25 / TC-25 | 通过 |
| LEG-nodepods-006 | `Cards/Pods/index.jsx` `startAutoRefresh` | 总是 | 每 5 秒自动刷新 + Pod watch 就地更新 | **不做**（见「明确不做」） | — | 未纳入 |
| LEG-nodepods-007 | `Cards/Pods/Item.jsx` `getContainerStatus` | 总是 | 「就绪数/总数」 | 保留（**名称旁徽标**，不再单独成列） | AC-16 / TC-16 | 通过（含 init 容器按 `initContainerStatuses` 计就绪） |
| LEG-nodepods-016 | `Cards/Pods/Item.jsx` `renderStatusTip` | 总是 | 状态徽标 + kubectl 原因 | 保留（**并入名称单元格第二行**，不再单独成列） | AC-16 / TC-16 | 通过 |
| LEG-nodepods-008 | `Cards/Pods/Item.jsx` `renderExtraContent` → `Cards/Containers/Item` | 点击/悬停展开 | 容器行：镜像、状态、重启、端口、请求/上限 | 保留（**行内展开**，弹窗保留给无展开槽位的宿主） | AC-26/30 / TC-26/30 | 通过 |
| LEG-nodepods-009 | `Cards/Containers/Item.jsx` `renderProbe` / `renderLife` | 有探针/钩子 | 探针 Tag（浮层列处理器与延迟/超时）、生命周期 Tag | 保留（两个可悬停标签） | AC-26 / TC-26 | 通过（本机容器无探针，标签分支仅单测） |
| LEG-nodepods-010 | `Cards/Containers/Item.jsx` 日志/终端图标 | 运行中 | 日志弹窗、容器终端 | 保留（行操作） | AC-26 / TC-26 | 通过（日志实测打开；终端按状态出现） |
| LEG-nodepods-011 | `Cards/Containers/Item.jsx` 名称链接 | 总是 | 进容器详情页 | 保留（名称链） | AC-26 / TC-26 | 通过 |
| LEG-nodepods-012 | `Cards/Pods/index.jsx` `handleSearch` | 总是 | 按名称搜索 + 刷新 | 保留 | AC-20（既有） | 通过 |
| LEG-nodepods-013 | 父级 `Nodes/Detail/index.jsx` | 集群未就绪 | 整页/整块接管 | 页内整块（`NotReadyBody`） | 既有 | 通过（沿用） |
| LEG-nodepods-014 | 同上 | 无权限 | 错误面板，无重试 | 页内整块 | 既有 | 通过（沿用，403 分支未用真实受限账号验） |
| LEG-nodepods-015 | 同上 | 空 / 无匹配 | 空态 | 页内（`ResourceList` 两种空态） | 既有 | 通过（补 `noMatchTitle`） |

**页面级状态分支**：正常（表格）/ 未就绪（`NotReadyBody` 接管页签内容）/ 无权限（`ResourceErrorPanel`，不给重试）/
空（`ResourceList` empty）/ 无匹配（`noMatchTitle`）/ 监控失败（列表保留 + 顶部一句说明，四个指标列 `-`）。

## 3. 数据契约与全链路

| 能力 | 请求 | 返回类型 | 字段 | 单位/精度 | 缺值规则 |
| --- | --- | --- | --- | --- | --- |
| 容器组列表 | `GET /api/v1/pods?nodeName=<node>&limit=500`（成员集群走 `/kapis/clusters/<c>/resources.kubesphere.io/v1alpha3/pods`） | JSON | `items[]` | — | 跟随 `metadata.continue` |
| 当前指标 | `GET /kapis[/clusters/<c>]/monitoring.kubesphere.io/v1alpha3/nodes/<node>/pods?metrics_filter=pod_cpu_usage$\|pod_memory_usage_wo_cache$\|pod_gpu_usage$\|pod_gpu_memory_usage$&last=true` | JSON（**vector**） | `data.result[].value[1]` | CPU 核；内存/显存字节；GPU 卡数 | 无序列 → `-`，不补 0 |
| 趋势 | 同路径 + `resources_filter=<本页 pod 名>$` + `start/end/step` | JSON（**matrix**） | `data.result[].values[[ts,v]]` | 同上 | 无序列 → 该格不画曲线 |
| 容器 | 来自列表响应里的 Pod 对象 | JSON | `spec.containers/initContainers`、`status.containerStatuses/initContainerStatuses` | — | 未声明资源 → `-` |
| 事件 | `GET /apis[/clusters/<c>]/events.k8s.io/v1/events?fieldSelector=regarding.kind=Node,regarding.name=<node>` | JSON | `note`/`deprecatedCount`/… | — | 既有 |

**同次响应对账**：实测 `last=true` 返回 `resultType: vector` 且 174 条序列，`start/end/step` 返回 `resultType: matrix`；
修复前代码只读 `value`，因此在 matrix 上全部落空——这是本页「四列恒为 `-`」的根因。

## 4. 交互、视觉与复用基线

| 项 | 约定 | 验证 |
| --- | --- | --- |
| 信息层次 | 名称 → 项目 → 状态 → IP → GPU → 显存 → CPU → 内存 → 容器 → 创建时间；GPU 先于 CPU | 表头顺序断言（单测 + TC-16） |
| 指标格 | 数值在上（等宽数字），曲线在下（40px），同一格 | 行高 79px、曲线 133×40 实测 |
| 名称格 | 两行：名称 + 计数徽标 / 状态徽标 + 原因 + 创建时间 | 实机：`argo-server… 1/1` 上、`运行中 2025-12-03 18:02:34` 下 |
| 展开 | **仅点击**行展开，行首按钮供键盘；悬停不展开 | TC-30 覆盖点击/键盘/悬停不展开 |
| 容器行 | 容器图标（28px，垂直居中）+状态点 / 名称两行（名称后接**带文字的日志与终端按钮**）/ 状态 / 重启 / 端口 | 实机：行高 64px、按钮 24px、图标 18px |
| 时间范围 | **页签内没有时间筛选**：曲线固定覆盖最近 1 小时 | TC-25 断言 `node-pods:trend-window` 计数为 0（全页签，含行内） |
| 弹窗 | `xl`（853px），十列不横向溢出 | `scrollWidth == clientWidth == 853` |
| 主题 | 深色 + violet 实机截图 | 浅色/绿/英文未走查 |
| 复用 | `ResourceList`、`TrendChart`、`Tooltip`、`Modal`、`ContainerLogsDialog`、`ExecConsoleDialog`；ai-kit 只加 `TrendChart.height` | 无新造同类控件 |

**参考页与复制层次**：容器组列表的密度与列序参照集群级容器组列表（`ClusterPodsPage`）的表格形态；
趋势的「值 + 曲线」层次来自旧卡片本身，不复制其 SCSS。

## 5. 改动文件

- `kube-frontend/packages/api-client/src/node-resources.ts`：`podMetrics` 改即时读并兼容两种形状、四指标、容器端口/探针/生命周期/状态、init 就绪、多网卡 IP、新增 `podTrends`
- `kube-frontend/packages/api-client/src/index.ts`：导出新类型
- `packages/ai-kit/src/primitives/TrendChart.tsx`：`height` 契约；`stories/TrendChart.stories.tsx` 增 `Compact`
- `kube-frontend/apps/console-next/src/pages/cluster/NodeResourcesPanel.tsx`：十列、行内趋势、窗口控件、失败隔离、空态补 `noMatchTitle`
- `kube-frontend/apps/console-next/src/pages/cluster/PodSparkline.tsx`（新增）
- `kube-frontend/apps/console-next/src/pages/cluster/NodePodContainersDialog.tsx`：十列 + 端口/探针/生命周期/状态/日志/终端/详情链，`size="xl"`
- `kube-frontend/packages/locales/src/index.ts`：新增/修订中英文键
- 规格与记录：`prd/…/nodes.md`、`design/…/nodes.md`、`tests/ui/specs/…/TC-…-NODES-16.yaml`（扩写）、`TC-…-NODES-25.yaml`、`TC-…-NODES-26.yaml`（新增）、生成物 `cases/` 与 `_traceability.md`

## 6. 验证结果

| 项 | 命令 | 结果 |
| --- | --- | --- |
| 规格门禁 | `python3 prd/tools/check_docs.py --strict prd/…/nodes.md design/…/nodes.md` | **errors=0 warnings=0** |
| 类型 | `pnpm --filter @kube-ai-hub/console-next typecheck` | **通过**（0 error） |
| 构建 | `pnpm --filter @kube-ai-hub/console-next build` | **通过**（6s） |
| 用例文档 | `python3 generate_case_docs.py` | 530 篇，含 NODES-16/25/26 |
| 组件单测 | `vitest run test/node-pods-tab.test.tsx` | **11 passed** |
| API 单测 | `vitest run test/node-resources.test.ts` | **18 passed** |
| ai-kit 单测 | `vitest run test/trend-chart.test.tsx` | **10 passed** |
| 相邻回归 | `node-pods-tab + node-events-tab + node-controls + gpu-parity` | **33 passed** |
| 串行 E2E | `pytest tests/kube-frontend/cluster-management -k "NODES_16 or NODES_25 or NODES_26" -q -n 0` | **3 passed / 0 skipped / 0 failed（16.16s）** |
| 全量单测 | `vitest run`（console-next） | 501 passed / **8 failed**，全部在 `test/node-label-selector.test.ts`（并行任务未落 `nodeLabelSelector.ts`，与本页无关） |

**实机测量（1600×900，`host` / `njc-0f06-ai02-ds4`）**：

- 表头十列顺序正确；首行 `CPU 0.00 核 / 内存 34.83 MiB`（修复前全为 `-`）
- 行高 79px；曲线 133×40px，`data-ai-trend-height="40"`，1h 窗口 61 点、24h 窗口 145 点
- 指标列等宽：CPU 与内存均 157px
- 容器弹窗 853px，`scrollWidth == clientWidth`（无横向溢出）；端口 `2746/TCP`、状态 `运行中`、日志/终端/详情齐备
- 1280 等价内容列（1008px）下表格在容器内横向滚动（1354 → 1008），页面不溢出，行高不变

**截图**（`console/tests/ui/artifacts/`，gitignored）：

- `test_TC_…_NODES_16[chromium]/node-pods-tab.png`、`node-pods-containers-dialog.png`
- `test_TC_…_NODES_25[chromium]/node-pods-trends.png`
- `test_TC_…_NODES_26[chromium]/node-pods-containers-dialog-full.png`、`node-pods-container-logs.png`

## 7. 未验收与已知限制

1. **部署环境**：**已于 2026-11-22 06:30 部署到 mlu370**（`ks-console:develop-nodepods-20261122`
   @ `sha256:a0cb70b499013245ac8a55e4bd8489aab4e2f9719fbe768f876f9afdeff6c2fe`，amd64 digest
   `sha256:fb5786af553c938919769054b46b746aadfb7a35890c795bfa364a7d2d25194b`）。
   线上 bundle `assets/index-C_rZXMKI.js` 与容器内产物一致；`/kube-frontend/api/config` 200 JSON。
   部署后实测：七列（容器/创建时间并入名称格）、每格下方曲线 40 条、CPU `2 m`、内存 `35.09 MiB`。
2. **多网卡 IP 徽标**：本机 185 个容器组都没有 `k8s.v1.cni.cncf.io/networks-status`，`+N` 分支只有单测覆盖。
3. **探针/生命周期标签**：本机抽查的容器没有探针，标签与浮层只有单测覆盖。
4. **GPU / GPU 显存两列**：本节点只有 1 个容器组有序列，其余 `-` 是正确结果；未在整机 GPU 节点上核对多行数值。
5. **浅色 / 第二色调 / 英文全页**：未走查。
6. **1024 断点**：只做了内容列宽度模拟，未在 1024 实机截图。
7. **非 admin 403**：沿用既有错误面板，本批未用真实受限账号验证。
8. **自动刷新与 watch**（LEG-nodepods-006）：明确不做。旧页每 5 秒重取 + WebSocket 就地更新；本页当前值是显式读取，刷新由列表那一个按钮承担。若后续需要，应作为独立批次并同时补「自动刷新不得遮挡」的契约。
9. **E2E 的运行方式**：Vite 预览代理对本套件 `urllib` 请求返回 502（后端同一请求 200），本次用**临时目录级 conftest** 把 fixture 的 API 指向后端、浏览器仍加载本地预览构建；运行后已删除该文件，仓库里没有留下。这是环境问题，不是产品问题，但意味着 `KA_APP_URL=localhost:5178` 的默认跑法在本机暂不可用。

## 8. 结论（分开写）

- **本地该页**：通过。组件单测 11 条、API 单测 18 条、ai-kit 10 条；实机截图逐列核对。
- **全仓静态**：通过。`typecheck` 0 error、`build` 通过、本页规格门禁 0 error。
- **全站 E2E**：未跑。本批只串行跑了 NODES-16/25/26 三条（3 passed）。
- **部署环境验收**：通过（mlu370，见 §7 第 1 条）。

## 9. 部署记录（2026-11-22 06:30）

| 项 | 值 |
| --- | --- |
| 代码 | `develop` @ `af696da2b` |
| 镜像 | `watering-ai-registry.cn-shanghai.cr.aliyuncs.com/kube-ai-hub/ks-console:develop-nodepods-20261122` |
| 镜像 digest | 顶层 `sha256:a0cb70b4…`；amd64 `sha256:fb5786af…` |
| 部署方式 | `kubectl -n kubesphere-system set image deploy/ks-console ks-console=<tag>@<amd64 digest>` |
| 构建 | ai-kit `vite build` + `tsc -p tsconfig.build.json`，`pnpm --filter @kube-ai-hub/console-next build`（`node:22-bookworm-slim` 容器内；Alpine 的 musl 缺 `lightningcss` 需要的 glibc） |
| 产物校验 | 线上 `assets/index-C_rZXMKI.js` == 容器内 `dist/kube-frontend/index.html` 引用；`node-pods:pod-ip-more` 在 `NodeTopology-*.js` |
| 必查路径 | `/kube-frontend/api/config` 200 JSON；`/kube-frontend/` 200 HTML |
| 实测 | 表头 7 列 + 40 条行内曲线；`CPU 2 m`、内存 `35.09 MiB`；表格在容器内横向滚动（1133 > 751），页面不溢出 |

**与 §1 的差异说明**：本批最终形态是**七列 + 固定 1 小时窗口**，不是最初设计的十列 + 三档
窗口控件。收敛理由写在 `NodeResourcesPanel.tsx` 的 `TREND_WINDOW_MS` 注释与
`DEC-…-NODES-63`：页签是列表，窗口选择器读起来像「筛选行」而不是「重采样曲线」，
而且旧卡片本身也没有选择器；容器计数与创建时间并入名称格，省两列。PRD 的
`AC-…-NODES-25` 已同步为「固定覆盖最近 1 小时」，`AC-…-NODES-27` 承接七列形态。

## 9. 追加变更（2026-11-22，产品复核）

**去掉容器组页签的时间筛选。** 上一轮在表格上方放了「最近 1 小时 / 6 小时 / 24 小时」三个档位。产品复核后移除，理由：

1. 它出现在一个列表上方，读者会先把它读成「筛选这些行」；实际点击后表格一行不变，只有四张 40px 小图重画。这是全页签唯一不作用于列表的控件。
2. 旧 console 的卡片本来就只有一段固定窗口，没有选择器；本页的趋势是读数的补充，不是独立的监控视图。
3. 换周期看趋势属于「监控」页签——那里有覆盖整页的时间范围，而且图表是那个页签的主体。

现在四条曲线固定覆盖最近 1 小时，窗口只在切换节点时解析一次。随之删除的三个不再使用的文案键：`node.pods.trend.window` / `.empty` / `.noSeries`。

同步更新：`AC-…-NODES-25`（改为「页签内不提供时间范围控件」并写明理由）、`DEC-…-NODES-62` 第 4/5 条与「被否方案」、`DEC-…-NODES-63` 第 4 条、`TC-…-NODES-25`（断言改为「不存在该控件」+「停留 4 秒不重复请求」）。

**复验**：typecheck 0 error、build 通过、`node-pods-tab.test.tsx` 11 passed、串行 E2E 三条 **3 passed（51.72s）**；实机确认 `node-pods:trend-window` 节点数为 0、曲线仍为 40 条（每条 61 点、40px）。
截图：`artifacts/test_TC_…_NODES_25[chromium]/node-pods-trends.png`。

## 10. 追加变更（2026-11-22，第二次产品复核：更紧凑 + 行内展开）

**列数从十降到八。** 去掉「容器」与「创建时间」两列，把两者并入名称单元格：

- 「就绪数/总数」原本是一个只用来打开容器列表的计数器——现在容器列表就在行内展开，计数器变成名称旁的徽标（`1/1`），读者找它就看向容器组本身。
- 创建时间从独立列改为名称的第二行。运行中的容器组显示 `YYYY-MM-DD HH:mm:ss`，未运行的显示原因——这正是旧卡片 `getUpdateStatus` 的规则。少一列之后表格宽度明显下降，名称列也不必再被挤压。

**容器列表回到行内展开**（旧卡片 `Cards/Pods` 的形态）。上一轮做成弹窗的理由是「表格没有展开槽位」，产品复核后判定该取舍是错的：对比两个容器组的容器要开关两次遮罩。为此给共享层加了三项能力，全部默认关闭、现有列表行为不变：

- `ResourceList` 透出 `expandedRow`（`Table` 早已有），并新增 `rowClickable`、`expandOnHover`、`expandAiPrefix`。
- 点击行内任意位置展开（链接/按钮/输入框除外）；悬停即预览，指针离开收起；同一时刻至多一行。
- 行首展开按钮保留，供键盘与读屏使用，带 `aria-expanded` 与稳定句柄。
- `NodePodContainersList` 成为唯一的容器表：行内展开与弹窗都渲染它，两者不会说出不同的话。

**修掉两个交互缺陷**（都是在真实浏览器里试出来的，不是设计阶段发现的）：

1. 悬停打开的行被点击时，点击会把刚打开的行关掉——指针必然还在行上，读者会觉得点击坏了。现在点击「钉住」悬停预览，只有对已展开且非悬停的行才切换。
2. 聚焦行会触发 `onFocusCapture` 展开，随后 Enter 又把它关掉，键盘用户看到的是一按就消失。现在焦点不再自动展开——悬停是指针行为，键盘走按钮和行点击。

**复验**：typecheck 0 error、build 通过、`node-pods-tab.test.tsx` 11 passed、ai-kit 表格用例 33 passed（2 个 Dropdown 失败是既有的 React 双实例问题）；串行 E2E 四条 **4 passed（24.86s）**。
截图：`artifacts/test_TC_…_NODES_30[chromium]/node-pods-row-expanded.png`（行内展开）、`…NODES_16[chromium]/node-pods-tab.png`（八列与两行名称格）。

**未验收**：日志控制台在本次预览构建里打开失败（懒加载 chunk 404，属于部署/构建问题，不是本页逻辑）；探针浮层在无头悬停时不打开，两者都由组件单测覆盖。浅色/绿/英文、1024 实机、非 admin 403、全站 E2E 仍未验收。

## 11. 追加变更（2026-11-22，第三次产品复核：状态并入名称、去悬停、容器行照旧 console）

**主列表从八列降到七列。** 状态徽标与 kubectl 原因并入名称单元格第二行，与创建时间同行；「状态」列取消。现在表头是 名称 / 项目 / 容器组 IP / GPU 用量 / GPU 显存用量 / CPU / 内存，名称格第一行 `名称 + 就绪/总数`，第二行 `状态徽标 + 原因 + 时间`——旧卡片读法的完整还原。

**悬停展开移除。** 只有点击行才展开（行首按钮供键盘）。悬停被移除的两个实测原因：展开会把指针下方的行推走，预览在表格里向下跳；点击时指针必然还在行上，「悬停开、点击关」让点击看起来是坏的。`Table` 的 `expandOnHover` 作为可选能力保留，但**没有任何页面传入**。

**容器行按旧 console 的 `Cards/Containers/Item` 重排**：

| 位置 | 内容 |
| --- | --- |
| 行首 | 容器图标 + 状态指示点（运行/等待/终止成功/终止失败各有颜色） |
| 名称（两行） | 第一行：名称（链到容器详情）+ 初始化/探针/生命周期标签；第二行：等待或终止的原因，没有原因时显示 `镜像：<image>` |
| 状态 | 就绪徽标 + 该容器自身状态 |
| 重启次数 / 端口 | 单行；端口为 `containerPort/protocol`，多个用逗号 |
| 请求 / 上限 | 各一列，只列已声明的资源（`cpu 250m, memory 2Gi`），未声明显示 `-` |
| 行尾 | 日志与终端两个**图标**动作（终端仅运行中容器） |

上一版把镜像、CPU 请求/上限、内存请求/上限各拆成一列，共十列；现在按旧行合并为请求/上限两列，图片回到名称第二行。

**复验**：typecheck 0 error、build 通过、`node-pods-tab + node-events-tab` 15 passed、ai-kit 表格用例 32 passed（2 个 Dropdown 失败为既有 React 双实例问题）；串行 E2E 四条 **4 passed（25.85s）**。实机确认：表头七列、首行 `argo-server… 1/1 / 运行中 2025-12-03 18:02:34`、悬停不展开（`expandedRows: 0`）、点击后容器表头为 `容器·状态·重启次数·端口·CPU 请求·CPU 上限·操作`、状态点存在、请求列显示 `-`。
截图：`artifacts/test_TC_…_NODES_30[chromium]/node-pods-row-expanded.png`、`…NODES_16[chromium]/node-pods-tab.png`、`…NODES_26[chromium]/node-pods-container-row.png`。

## 12. 追加变更（2026-11-22，第四次产品复核：容器行瘦身）

展开区的容器行从七列减到**四列**（容器、状态、重启次数、端口）：

1. **去掉请求 / 上限两列。** 它们是排查时最少看的两项，且把这一行推到了横向滚动；容器自己的详情页已完整列出。
2. **去掉操作列。** 日志与终端是两枚图标，占一整列只为两个动作；移到容器列、紧接名称之后——它们作用于名称所指的容器，属于它的身份。两枚图标各带 `Tooltip`（图标说明不了「日志」），终端仍只对运行中容器出现。
3. **镜像值限宽截断。** `max-w-[22rem]` + `truncate`，悬停的 tooltip 给出完整地址与版本。实测一条 `watering-ai-registry.cn-shanghai.cr.aliyuncs.com/kube-ai-hub/argoproj/argocli:v3.5.12` 渲染宽 596px、显示宽 352px，确实被截断且 tag 仍可从 tooltip 取到。

**复验**：typecheck 0 error、build 通过、`node-pods-tab` 11 passed；串行 E2E 四条 **4 passed（31.71s）**。实机确认表头 `容器·状态·重启次数·端口`、无请求/上限、无操作列、日志与终端在名称后且 `aria-label` 为「日志」「终端」、镜像 `scrollWidth 596 > clientWidth 352`、tooltip 文本为完整镜像引用、日志图标 tooltip 为「日志」。
截图：`artifacts/test_TC_…_NODES_26[chromium]/node-pods-container-row.png`、`…NODES_30[chromium]/node-pods-row-expanded.png`。

## 13. 追加变更（2026-11-22，第五次产品复核：容器行细节）

1. **去掉「容器详情」说明。** 展开区末尾那行说明与名称链接重复，只增加高度；文案键 `node.pods.containers.detail` 一并删除（中英文各一条）。
2. **状态原因 i18n。** `reason` 是 Kubernetes token，原先直接打印，`terminated` 且退出码 0 的容器在「已完成」徽标下面又写一行 `Completed`。新增 `containerReasonText`（复用事件原因目录，未知原因回退 token），原始 token 留在单元格 `title`。实测 `copyutil` 容器：状态 `已完成`、`title` 为 `Completed`，页面上不再出现英文枚举。
3. **镜像只在超出容器列宽度时截断。** 去掉固定的 `max-w-[22rem]`，改用 `min-w-0` + `truncate`，以列的可用宽度为准。实测：`dex-server` 的镜像 556px 完整显示（不再被 352px 硬截断），超长引用仍会省略并可悬停看全文。
4. **日志/终端改为可见的图标按钮。** 由 `ghost` 换成 `size="icon"` + `secondary`（带边框、24px），读者一眼能看出可点击；保留 `aria-label` 与 `Tooltip`（「日志」「终端」）。

**复验**：typecheck 0 error、build 通过、`node-pods-tab` 12 passed（新增一条「已终止容器不出现 Completed」）；串行 E2E 四条 **4 passed（25.53s）**。
截图：`artifacts/test_TC_…_NODES_26[chromium]/node-pods-container-row.png`、`…NODES_30[chromium]/node-pods-row-expanded.png`。

## 14. 追加变更（2026-11-22，第六次产品复核：容器行视觉）

1. **容器图标换成 sprite 的 `docker`**（旧 console 用的就是它），图标框 28px、图形 18px，比单元格文字大一档。原先自绘的横线方块在 14px 下读不出是容器。
2. **图标相对整行内容垂直居中**（`items-center`，原为 `items-start` + `mt-0.5`）。28px 的图形对着 14px 的首行会显得下坠。
3. **日志/终端改为带文字的短按钮**：`secondary`、24px 高、内含图标 + 「日志」/「终端」，替代上一版的纯图标方块。读者不必点开或悬停才知道它打开什么。
4. **按钮高度需显式 `sm:min-h-0`**：`sm` 尺寸自带 `sm:min-h-9`，只写 `h-6` 会被撑回 36px——实测行高因此从 76 涨到 64 才落回预期。

**复验**：typecheck 0 error、build 通过、`node-pods-tab` 12 passed；串行 E2E 四条 **4 passed（25.78s）**。实机测量：图标框 28×28、图形 18×18、日志按钮 24px 高且文字为「日志」、行高 64px。
截图：`artifacts/test_TC_…_NODES_26[chromium]/node-pods-container-row.png`。

## 15. 追加变更（2026-11-22，第七次产品复核：项目与 IP 合并、项目/状态筛选）

**项目与容器组 IP 合成一列。** 两者都是「关于同一个容器组的一小段字符串」，各自独占一列时每列只有十来个字符宽。现在一列两行：项目在上、IP 在下，表头「项目 / 容器组 IP」，列表从七列降到六列。两行各有句柄（`node-pods:project` / `node-pods:pod-ip`），IP 文本仍只含主地址、`+N` 徽标是兄弟节点。实测：同一格内，项目 `argo` 在上、`10.233.64.105` 在下，左边缘均 972px，列宽 114px。

**新增「项目」与「状态」筛选。** 都在工具栏、搜索框左侧：
- 「项目」的选项来自**该节点当前容器组实际所属的项目**（实测 20 个，按名称排序，可输入缩小范围），不是集群全部项目；
- 「状态」的选项是容器组自身的三个状态（运行中 / 等待中 / 已终止），与状态列用词一致；
- 两者都在已读取的该节点列表上本地筛选，**不发起额外请求**；选中后回到第一页；切换节点或页签回到「全部」；筛选后无结果显示「没有匹配」的空态并可一键清空。

**顺带修一个既有缺陷**：`statusLabel` 没有 `terminated` 的映射，处于终止阶段的容器组会打印原始 `terminated`。加筛选时选项与列必须说同一个词，这个缺口才暴露出来。

**复验**：typecheck 0 error、build 通过、`node-pods-tab + node-events-tab` **16 passed**（新增三条筛选用例）；串行 E2E 五条 **5 passed（28.13s）**。实机确认：项目选项 20 个含「全部项目」，选中 `argo` 后 2 行且全属 `argo`；状态选项含三个中文词。
截图：`artifacts/test_TC_…_NODES_32[chromium]/node-pods-filters.png`、`node-pods-filtered-project.png`、`node-pods-filtered-status.png`。
