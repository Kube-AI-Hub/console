# 集群级容器组：四态统计带、完整列集与行内写入（2026-11-22）

[需求](../../prd/kube-frontend/cluster-management/cluster-pods.md) · [技术方案](../../design/kube-frontend/cluster-management/cluster-pods.md)

## 1. 范围与基线

| 项 | 本页记录 |
| --- | --- |
| 用户任务、作用域 | 集群管理员跨项目查看容器组：集群里跑着什么、有没有卡住的、直接从列表处理它。作用域是集群（`/kube-frontend/clusters/<id>/pods`），无 workspace 与 namespace 段 |
| 旧入口、源码版本、部署 URL | `/clusters/<cluster>/pods`（`console/src/pages/clusters/containers/Workload/Pods/index.jsx`，`develop` `fbea3a7e1` 检出）；实机 `https://ka.watering.ai/clusters/host/pods`，185 个容器组 |
| 新入口、提交及工作树 | `/kube-frontend/clusters/<cluster>/pods`；`ClusterPodsPage.tsx` 重写，工作树未提交 |
| 环境、集群、角色 | mlu370 / `host`（主集群）+ `agent`（成员集群）/ `admin` |
| 视口、主题、语言 | 1600 / 1280 / 1024 × 1000，浅色 + 默认色调 + 中文；深色、第二色调、英文未截 |
| 子页面与状态范围 | 无独立子页；页内状态：加载 / 空 / 无匹配 / 失败 / 计数失败 / 未调度 / 联邦化 / 成员集群慢读。行内弹窗：编辑 YAML、删除确认 |
| 明确排除及批准 | 容器组创建与就地重启（不可变，控制器负责）；实时默认开启（保持显式开关）；其余 7 类工作负载集群页（后续批次） |
| 并行文件与安全边界 | 并行改动在 `PodsTable.tsx`、`NodeResourcesPanel.tsx`、`ComponentsPage.tsx` 等，未触碰本页；写入测试只创建 `tc-cluster-pods-*` 唯一命名的临时对象并在 finally 清理 |

## 2. 旧能力全集与归宿

旧页从 `Pods/index.jsx` 的 `getColumns()`、`itemActions`、`render()` 与 `ResourceTable`/`BaseTable` 逐层抄出。

| 旧能力 ID | 源码/部署证据 | 显示条件/角色 | 字段、动作、默认项与完整选项 | 动作链 | 归宿/新位置 | 新 AC/用例/断言 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LEG-pods-001 | `getColumns()` 名称列 | 恒显示 | 名称 + 状态图标；名称链到 `/clusters/<c>/projects/<ns>/pods/<name>` | — | 保留并升级：名称链到带 workspace 的项目详情 | AC-01 / TC-01 | 通过 |
| LEG-pods-002 | `getColumns()` 状态列 | 恒显示 | 四态词（等待中/运行中/已完成/错误） | — | 保留：改用服务端四态词表 | AC-05 / TC-05 | 通过 |
| LEG-pods-003 | `getItemDesc()` + `StatusReason` | 非 running/completed | 名称下的 kubectl 原因 + 条件 tooltip | — | 保留：原因在名称下，条件 tooltip 在状态徽标旁 | AC-05 / TC-05 | 通过 |
| LEG-pods-004 | `getColumns()` 节点列 | 恒显示 | 节点名（链接）+ 节点 IP 两行 | — | 保留 | AC-01 / TC-01 | 通过 |
| LEG-pods-005 | `getColumns()` IP 列 | 恒显示 | `podIp` 原文 | — | 保留 | AC-01 / TC-01 | 通过 |
| LEG-pods-006 | `getColumns()` 资源上限列 | 恒显示 | `formatResourceItems(...,'limits',{showGpuSubResources:false,simplifyGpuName:true})`，首容器，多行 | — | 保留并改进：全部容器求和（含 init），带单位 | AC-06 / TC-06 | 通过 |
| LEG-pods-007 | `getColumns()` 资源预留列 | 恒显示 | 同上，`requests` | — | 保留并改进 | AC-06 / TC-06 | 通过 |
| LEG-pods-008 | `getColumns()` 更新时间列 | 恒显示 | `getLocalTime(startTime).format('YYYY-MM-DD HH:mm:ss')` | — | 保留：`formatTimestamp`（同一格式） | AC-01 / TC-01 | 通过 |
| LEG-pods-009 | `hideColumn={['status']}` | 部署证据 | 旧页默认隐藏独立状态列（状态在名称下） | — | 改进：状态列可见且带列头筛选（读者要找的是状态，不是名字） | AC-05 / TC-05 | 通过 |
| LEG-pods-010 | `itemActions` | 恒显示 | 编辑 YAML | 单写 PUT，失败保留弹窗 | 保留，写行自身 namespace | AC-07 / TC-08 | 通过 |
| LEG-pods-011 | `itemActions` | 恒显示 | 删除（确认输入对象名） | 单写 DELETE | 保留，写行自身 namespace | AC-07 / TC-08 | 通过 |
| LEG-pods-012 | `ResourceTable` + `ProjectSelect` | 恒显示 | 「全部项目」下拉，选中即 `setProject` 并重取 | — | 保留：工具栏项目范围，同时作用于计数 | AC-08 / TC-07 | 通过 |
| LEG-pods-013 | `getPodsStatus()` | 恒显示 | 状态筛选四选项（Waiting/Running/Completed/Error） | — | 保留：列头筛选，与统计带同一套值 | AC-04 / TC-04 | 通过 |
| LEG-pods-014 | `withTableActions` 行更多菜单 | 有可执行动作时 | 行尾「更多」下拉 | — | 保留 | AC-07 / TC-08 | 通过 |
| LEG-pods-015 | `BaseTable` 刷新按钮 | 恒显示 | 按当前条件重取 | — | 保留（`useListRefresh`） | AC-02 / TC-02 | 通过 |
| LEG-pods-016 | `Pagination` | 恒显示 | 10/20/50/100，默认 10 | — | 保留档位，默认改 20（新 UI 统一） | AC-03 / TC-03 | 通过 |
| LEG-pods-017 | `CustomColumns` | 恒显示 | 列显隐，存 `hide-columns` localStorage | — | 保留（`useColumnVisibility`） | AC-01 | 通过 |
| LEG-pods-018 | `ListPage.initWebsocket` | 恒开 | watch 集合，变更后静默重取 | — | 改进：显式开关，默认关（保持连接是读者的选择） | — | 通过 |
| LEG-pods-019 | 页面整体（`showEmpty`） | `total===0` 且无筛选 | 空态整块替换表格 | — | 保留：`ResourceList` 空态，区分「没有」与「没有匹配」 | AC-01 | 通过 |
| LEG-pods-020 | 无（旧页没有） | — | 四态计数统计带 | — | 新增，向节点页对齐 | AC-04 / TC-04 | 通过 |

页面级状态分支（模板 §2 要求逐行）：

| 状态 | 旧页表现 | 新页归宿 |
| --- | --- | --- |
| 正常 | 表格 | 表格 + 统计带 |
| 未就绪集群 | 无特殊处理（读失败即报错） | 保持：读失败进错误面板，计数失败只降级该格 |
| 无权限 | 403 时表格空且无提示 | 错误面板；403 不显示重试（既有规则） |
| 空 | `showEmpty` 整块替换成空态插图 | `ResourceList` 空态，标题/说明/清空入口 |

## 3. 数据契约与全链路

| 能力 ID | 请求路径/参数 | 返回类型 | 字段 | 单位/精度 | 映射→页面 | 缺值规则 |
| --- | --- | --- | --- | --- | --- | --- |
| LEG-pods-001..008 | `GET /kapis/resources.kubesphere.io/v1alpha3/pods?page&limit&sortBy&ascending&name&status` | JSON | `metadata.name/namespace/creationTimestamp`, `spec.nodeName`, `status.*` | — | `toWorkloadSummary` → 行 | 缺值 `-` |
| LEG-pods-006/007 | 同上 | JSON | `spec.containers[].resources`、`spec.initContainers[].resources` | cpu→核、memory→最大整除单位、其他→个数 | `podResourceLines` → `requests`/`limits` | 无声明 → `[]` → `-` |
| 新增 计数 | 同上，`limit=1&status=<Waiting\|Running\|Completed\|Error>` | JSON | `totalItems` | 次 | `statusCounts` → 统计带 | 读失败 → `undefined` → `-` |
| LEG-pods-010 | `PUT /api/v1/namespaces/<ns>/pods/<name>` | JSON | 整对象 | — | `workloadsApi().update` | — |
| LEG-pods-011 | `DELETE /api/v1/namespaces/<ns>/pods/<name>` | 空 | — | — | `workloadsApi().remove` | — |
| LEG-pods-018 | `GET /api/v1/pods?watch=true`（成员集群 `/api/clusters/<c>/v1/pods`） | 流（NDJSON） | 事件 | — | `useCollectionWatch` | — |

**同源消费面**：

| 消费面 | 入口 | 与本页差异 | 处置 |
| --- | --- | --- | --- |
| 项目级容器组列表 | `WorkloadListPage`（`pods` 描述符） | 单项目、多「编辑信息」与创建入口、无项目列、状态列为三态词 | 共用 `toWorkloadSummary` 与 `podResourceLines`；列与动作各自声明（见 DEC-05 的被否方案 A） |
| 节点详情 容器组页签 | `NodeResourcesPanel` | 单节点、客户端筛选、带四条行内趋势与容器展开 | 共用 `podStatusType` 词表来源与 `statusLabel`；趋势与展开不在本页（本页无节点上下文） |
| 显卡详情 容器组面板 | `GpuPodsPanel` | 单卡关联容器组 | 共用 mapper，未改 |

## 4. 交互、视觉与复用基线

参考页：`/kube-frontend/clusters/host/nodes`（节点列表）。截图对照见 §6。

| 项 | 编码前约定（抄节点页的哪一层） | 验证断言/截图 |
| --- | --- | --- |
| 信息层次 | 页面 `h1` + 一行说明；其下统计带；再下工具条与表格。列表自带标题撤掉（`title: undefined`），避免两个近同权重的标题 | 1600 截图：`h1` y=88，统计带 y=152，表头 y≈250 |
| 统计带 | 复用节点页的 `StatisticsGroup`：四项同组、每项一个图标、可点击筛选、选中态高亮。顺序与筛选下拉一致 | 点击「已完成」→ 请求带 `status=Completed`，11 行全部「已完成」 |
| 字号层级 | 沿用共享组件：统计带标签 `text-xs` 次色、数值 `text-lg` 半粗；表格正文 `text-sm`，原因/单位 `text-[11px]` 次色 | 截图与 `MetricCard` 既有实现一致，未新增字号 |
| 密度与铺满 | 统计带通栏（1360px 与列表同宽）；表格 8 列，横向滚动而不是压缩列宽（与节点页 1801px 溢出同一模式） | `scrollWidth 1585 / clientWidth 1358`，节点页 `1801 / 1358` |
| 主题 | 只用 ai-kit token；状态色走 `Badge tone` | 契约 `theme-contrast-contract` 1724 条全通过 |
| 通用控件 | `ResourceList` / `StatisticsGroup` / `DeleteDialog` / `YamlDialog` / `useProjectFilter`，未新增业务专用公共组件 | 无新增 Storybook 需求（仅组合现有能力） |
| 空态四要素 | 标题/说明/清空/刷新由 `ResourceList` 提供；`narrowed` 由搜索与状态筛选驱动，项目范围不算收窄 | 单测 `says nothing matches…` 覆盖同类分支 |

## 5. 编码与回归

- [x] PRD 的 AC 同时承接功能、数据语义、状态、交互与视觉；design 写决策与被否方案。
- [x] YAML 与 Python 一一镜像（01–08），句柄稳定。
- [x] API/mapper 单测：`packages/api-client/test/pods.test.ts` 20 条（新增 `podStatusType` 6 条）。
- [x] 应用单测：`test/cluster-pods-page.test.tsx` 5 条（统计带、状态词、资源列、写入口）。
- [x] 显式类型检查：`npx tsc --noEmit -p apps/console-next/tsconfig.json` 通过（本页 0 错）。
- [x] 构建：`pnpm --filter @kube-ai-hub/console-next build` 通过（6.0s）。
- [x] 严格规格门禁：`check_docs.py --strict` 本批范围 errors=0 warnings=0。
- [x] 契约：`config/vitest.config.ts` 全量 1724 条通过。
- [x] 串行 E2E：本页 8 条 `-n 0` **8 passed / 44.05s**（preview 5178）；邻近 `SORT_01` + `LIVE_WATCH_01` 2 passed。

**跑 E2E 的前置条件（本机实测）**：Playwright 的浏览器包在这台机器上装不下来 ——
`python3 -m playwright install chromium` 跑满 16 分钟后退出码 0，但
`~/Library/Caches/ms-playwright/` 里只有 `.links`，`chromium-1243` 根本没落地（CDN 不可达）。
改用系统 Chrome 即可，引擎相同、截图与几何断言都不受影响：

```bash
cd console/tests/ui
KA_BROWSER_CHANNEL=chrome KA_APP_URL=http://localhost:5178 \
  python3 -m pytest tests/kube-frontend/cluster-management/test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_0*.py -q -n 0
```

`KA_APP_URL` 必须指向**本地** 5178（preview 打的是本次构建）；指向 `ka.watering.ai` 会跑在旧构建上，
04–08 五条必然失败（统计带与资源列在那边还不存在）。

### 本批修掉的真实缺陷

1. **`Ready` 条件写成 `PodReady`**：`corev1.PodReady` 的字符串值是 `Ready`，按 `PodReady` 匹配永远拿不到条件，Succeeded 的容器组会被判成「等待中」。由 mapper 单测抓出，已改并补 6 条分支用例。
2. **删除后行不消失**：kapis 列表由 informer 缓存提供，删除后缓存约 1 秒才翻转（实测 +0 s、+0.5 s 仍在，+1 s 消失）。只失效一次会重新读到旧行，读者以为删除失败。已改为删除后 1.2 s 与 3 s 各补一次重取。
3. **内存单位固定 Mi**：`1024Mi` 而旧页与 `kubectl` 都是 `1Gi`。改为提升到能整除的最大二进制单位。

### 共享层改动（需回归）

- `tests/ui/conftest.py`：登录与 API 辅助从 `urllib` 改为 `http.client`。**根因**：urllib 在带 body 的 POST 上加 `Accept-Encoding: identity` 与 `Connection: close`，Vite dev/preview 代理对这一个组合回裸 502（5174/5178 实测，同一请求走 `http.client` 或 curl 恒 200）。这是代理侧行为，不是页面缺陷；改在共享层后本页与邻近套件均通过。
- `packages/api-client/src/pods.ts`：新增 `podStatusType`、`POD_STATUS_ORDER`、`POD_STATUS_FILTER_VALUES`；`formatQuantity` 内存单位提升。
- `packages/api-client/src/workloads.ts`：`WorkloadSummary` 增加 `statusType`/`podConditions`/`requests`/`limits`；`workloadsApi().statusCounts()`。
- `packages/locales/src/index.ts`：新增 `cluster.pods.*` 五条（zh/en）。

## 6. 完成判定与证据

| 维度 | 状态 | 证据 | 未通过或未验收 |
| --- | --- | --- | --- |
| 旧能力覆盖 | 通过 | 20 项原子能力：19 保留/改进 + 1 新增；无待补、无阻塞 | — |
| 数据语义 | 通过 | 统计带四项与 `totalItems` 同次对账（13/161/11/0，合计 185）；资源列求和含 init 容器；内存 `1Gi` | — |
| 交互与权限 | 部分通过 | 删除写入行自身 namespace（`DELETE …/namespaces/default/pods/<name>`），回读 404；编辑 YAML 名称锁定 | 非 admin 403、联邦化行不渲染入口仅单测覆盖 |
| 视觉与主题 | 部分通过 | 1600/1280/1024 截图；统计带与表格同宽；状态色走 token | 深色、第二色调、英文全页未截 |
| 静态/类型/构建/测试 | 通过 | 见 §5 命令与结果 | — |
| 本地全栈/B200 读取 | 部分通过 | preview 5178 + mlu370 `host` 全流程 | 成员集群 `agent` 只测了接口延迟（2.5–7.8 s），页面未在 `agent` 上截图 |
| 新版部署/member/全站 | 未验收 | — | ka 上仍是旧构建；全站串行 E2E 未跑 |

### 截图

| 文件 | 内容 |
| --- | --- |
| `/tmp/cluster-pods-shots/cluster-pods-1600.png` | 1600 首屏：标题 + 四态统计带 + 八列表格 |
| `/tmp/cluster-pods-shots/cluster-pods-1280.png` | 1280：隐藏创建时间/资源列/IP |
| `/tmp/cluster-pods-shots/cluster-pods-1024.png` | 1024：只余名称/项目/状态/节点 |
| `/tmp/cluster-pods-shots/cluster-pods-status-tile.png` | 点击「已完成」后的列表（11 行全部已完成） |
| `/tmp/cluster-pods-shots/cluster-pods-project-filter.png` | 项目范围收窄到 `csghub` |
| `/tmp/cluster-pods-shots/cluster-pods-row-menu.png` | 行菜单只有「编辑 YAML」「删除」 |

### 结论分层

- **本地该页通过**：8 条串行 E2E + 5 条应用单测 + 20 条 mapper 单测。
- **全仓静态通过**：类型检查、构建、1724 条契约、本批 `check_docs --strict`。
- **全站 E2E 未运行**。
- **部署环境未验收**：ka 上是旧构建，统计带与资源列在那里不存在。以 `KA_APP_URL=https://ka.watering.ai` 跑本页套件的结果是 **3 passed / 5 failed**，5 条失败全部落在「统计带不存在」「资源列不存在」上，与部署构建版本一致，不是回归。

## 7. 下一步

1. 部署到 mlu370 后在 `https://ka.watering.ai/kube-frontend/clusters/host/pods` 复验并补截图（1600/1280/1024 + 深色 + 英文）。
2. 成员集群 `agent` 上验证统计带的后台加载（单状态 2.5–7.8 s 不应阻塞表格）。
3. 其余 7 类工作负载的集群页按同一模式补。
