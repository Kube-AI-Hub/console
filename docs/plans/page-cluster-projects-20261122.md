# 集群项目列表与项目详情：交付记录（2026-11-22）

> 日期：2026-11-22。页面：集群 → 项目列表（`/kube-frontend/clusters/<cluster>/namespaces`）与其直接子页
> 项目详情（`.../namespaces/<name>`）。
> 规格：[PRD](../../prd/kube-frontend/cluster-management/projects.md)（AC-…-PROJECTS-01 改写、03/04/05 新增）、
> [项目详情 PRD](../../prd/kube-frontend/cluster-management/namespace-detail.md)（AC-…-NAMESPACE_DETAIL-02 新增）；
> [design](../../design/kube-frontend/cluster-management/projects.md)、
> [详情 design](../../design/kube-frontend/cluster-management/namespace-detail.md)（DEC-…-NAMESPACE_DETAIL-04）。
> 旧页：`https://ka.watering.ai/clusters/host/projects`（用户项目 / 系统项目两页签）。

## 1. 范围与基线

| 项 | 本页记录 |
| --- | --- |
| 用户任务、作用域 | 集群管理员看「集群里有哪些项目、各自归谁、占多少资源」，并下钻一个项目。集群作用域，地址无 workspace / namespace 段 |
| 旧入口、源码 | `/clusters/:cluster/projects`；`pages/clusters/containers/Projects/index.jsx`（列表）+ `Projects/Detail/{Overview,Pods,Gateway,Quota}`（详情四页签） |
| 新入口、相关文件 | `pages/cluster/ClusterListPage.tsx`（`NamespaceListPage`）、`pages/cluster/queries.ts`、`pages/cluster/NamespaceDetailPage.tsx` |
| 环境 | mlu370 `host`：31 个项目（用户 16 / 系统 15），161 个容器组 |
| 视口、主题、语言 | 实机 1600×900，深色 + violet + 中文；浅色 / 绿 / 英文未走查 |
| 子页面与状态范围 | 列表（两个类型页签）、详情（资源用量 / 配额使用两页签）；正常 / 未上报 / 空 / 无匹配 / 失败 / 未就绪 / 无权限 |
| 明确排除 | 创建项目、编辑信息、分配企业空间、删除（PRD「明确不做」，旧页有但属写路径） |

## 2. 旧能力全集与归宿

| 旧能力 ID | 源码/部署证据 | 显示条件 | 字段、动作、默认项 | 归宿 | 新 AC/TC | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| LEG-projects-001 | `Projects/index.jsx` `getColumns` | 总是 | 名称（含图标、描述副行、别名作标题） | 保留（名称 + 描述副行） | AC-01 / TC-01 | 通过 |
| LEG-projects-002 | 同上 | 总是 | 别名列（`getDisplayNameNew`） | 保留（独立列） | AC-05 / TC-05 | 单元通过；**E2E skip**（本集群 31 个项目无别名注解） |
| LEG-projects-003 | 同上 | 总是 | 状态（`Active`/`Terminating`） | 保留 | AC-01 / TC-01 | 通过 |
| LEG-projects-004 | 同上 | 总是 | 企业空间（`kubesphere.io/workspace`） | 保留 | AC-01 / TC-01 | 通过 |
| LEG-projects-005 | 同上 | 有监控 | GPU 用量 | 新增列 | AC-03 / TC-03 | 通过 |
| LEG-projects-006 | 同上 | 有监控 | GPU 显存用量 | 新增列 | AC-03 / TC-03 | 通过 |
| LEG-projects-007 | 同上 | 有监控 | CPU 用量 | 保留（改毫核） | AC-02 / TC-02 | 通过 |
| LEG-projects-008 | 同上 | 有监控 | 内存用量 | 保留 | AC-02 / TC-02 | 通过 |
| LEG-projects-009 | 同上 | 有监控 | 容器组数 | 保留 | AC-02 / TC-02 | 通过 |
| LEG-projects-010 | `Projects/index.jsx` `get tabs` | 总是 | 用户项目 / 系统项目两页签 | 新增（服务端选择器） | AC-04 / TC-04 | 通过 |
| LEG-projects-011 | `Projects/index.jsx` `showCreate` | 非系统页签 | 创建项目 | **不做**（PRD 明确不做） | — | 未纳入 |
| LEG-projects-012 | `Projects/index.jsx` `itemActions` | 行操作 | 编辑信息 / 分配企业空间 / 删除 | **不做**（只读） | — | 未纳入 |
| LEG-projects-013 | `Projects/Detail/routes.js` | 详情 | 概览（应用资源 10 项 + 物理资源 4 项） | 保留为「资源用量」页签 | AC-…-DETAIL-02 / TC-…-DETAIL-02 | 通过 |
| LEG-projects-014 | 同上 | 详情 | 容器组页签（`PodsCard`） | 链接到项目控制台容器组页 | AC-…-DETAIL-02 | 通过（链接承接，见 DEC-04） |
| LEG-projects-015 | 同上 | 详情 | 网关页签 | 链接到项目控制台网关页 | AC-…-DETAIL-02 | 通过（链接承接） |
| LEG-projects-016 | 同上 | 详情 | 配额页签（默认资源 + 资源配额） | 保留为「配额使用」页签 | AC-…-DETAIL-01 | 通过 |
| LEG-projects-017 | `Projects/Detail/index.jsx` `getOperations` | 详情 | 编辑信息 / 编辑配额 / 默认资源 / 删除 | **不做**（只读） | — | 未纳入 |

**页面级状态分支**：正常（表格）/ 空（`ResourceList` empty）/ 无匹配（`noMatchTitle`）/
失败（`ResourceErrorPanel` + 重试）/ 未上报（用量列 `-`）/ 项目不存在（`namespace-detail:not-found`）。
无权限沿用 `ApiError.isPermission`（未用真实受限账号验证）。

## 3. 数据契约与全链路

| 能力 | 请求 | 返回类型 | 字段 | 缺值规则 |
| --- | --- | --- | --- | --- |
| 项目列表 | `GET /kapis/resources.kubesphere.io/v1alpha3/namespaces?page&limit&sortBy&labelSelector` | JSON | `items[].metadata.{name,annotations,labels,creationTimestamp}`、`status.phase` | 别名/企业空间空 → `-` |
| 项目用量 | `GET /apis/metrics.k8s.io/v1beta1/pods` | JSON | `items[].containers[].usage.{cpu,memory}` | 项目不在响应 → `-`（非 0） |
| 项目 GPU | `GET /kapis/monitoring.kubesphere.io/v1alpha3/namespaces?metrics_filter=namespace_gpu_usage$\|namespace_gpu_memory_usage$&last=true` | JSON（vector） | `results[].data.result[].{metric.namespace,value[1]}` | 无序列 → `-` |
| 详情用量 | `GET /kapis/monitoring.kubesphere.io/v1alpha3/namespaces/<name>?metrics_filter=<14 项>&last=true` | JSON（vector） | 同上 | 无序列 → `-` |
| 项目对象 + 配额 | `projectInfoApi.get` | JSON | namespace + ResourceQuota | 既有 |
| LimitRange | `limitRangesApi.list` | JSON | `spec.limits[]` | 既有 |

**注意**：`namespace_gpu_*` 在 `/cluster` 作用域返回 `{"results": null}`（实测），必须走 `/namespaces` 集合。

## 4. 交互、视觉与复用基线

| 项 | 约定 | 验证 |
| --- | --- | --- |
| 列序 | 名称 → 别名 → 状态 → GPU → GPU 显存 → CPU → 内存 → 容器组 → 企业空间 → 创建时间 | 单测断言 GPU 在 CPU 前 |
| 类型页签 | 两个按钮 + `aria-pressed`，不是 `Tabs`（同一张表的两种筛选，切页签不卸载表格） | E2E 断言 `aria-pressed` 与行集合 |
| 用量数值 | CPU <1 核按毫核；内存二进制单位；缺值 `-` | 单测 3 条 |
| 详情页签 | 资源用量（默认）/ 配额使用；基本信息常驻页签之上 | E2E 断言两个页签与 10+4 块 |
| 复用 | `ResourceList`、`MetricCard`、`Tabs`、`Badge`、`ResourceErrorPanel`；无新造同类控件 | — |

## 5. 改动文件

- `kube-frontend/apps/console-next/src/pages/cluster/ClusterListPage.tsx`：类型页签、别名列、GPU 两列、用量单元格句柄
- `kube-frontend/apps/console-next/src/pages/cluster/queries.ts`：`useProjectGpuUsage`、`withProjectGpu`、`useProjectOverview`、`clusterKey` 加 `labelSelector`、毫核格式化、未上报 → `-`
- `kube-frontend/apps/console-next/src/pages/cluster/NamespaceDetailPage.tsx`：两页签 + `ProjectUsagePanel`
- `kube-frontend/packages/locales/src/index.ts`：`cluster.projects.{type,userType,systemType,typeHint}`、`cluster.column.alias`、`project.overview.{usage,applicationResources,physicalResources,usageHint}`
- 测试：`test/cluster-projects-list.test.tsx`（新增 6 条）
- 规格与记录：两个 PRD、两个 design、四个 spec（PROJECTS-03/04/05、NAMESPACE_DETAIL-02）、四个 pytest

## 6. 验证结果

| 项 | 命令 | 结果 |
| --- | --- | --- |
| 规格门禁 | `check_docs.py --strict`（本页 4 份） | **errors=0 warnings=0** |
| 类型 | `pnpm --filter @kube-ai-hub/console-next typecheck` | 我的文件 0 error |
| 构建 | `pnpm --filter @kube-ai-hub/console-next build` | 通过（5.8s） |
| 组件单测 | `vitest run test/cluster-projects-list.test.tsx` | **6 passed** |
| 相邻回归 | `cluster-list-controls + cluster-projects-list + project-scope` | **19 passed** |
| 用例文档 | `python3 generate_case_docs.py` | 542 篇 |
| 串行 E2E | `pytest … -k "PROJECTS_03 or PROJECTS_04 or PROJECTS_05 or NAMESPACE_DETAIL_02"` | **3 passed / 1 skipped / 0 failed（22.39s）** |

**实机测量（mlu370 `host`）**：

- 列表：用户项目页签 16 个、系统项目 15 个，切换后行集合不同（系统侧出现 `argocd` / `kube-system`）
- 用量：`argo` = `3 m / 103.4Mi / 2`；`csghub` = `309 m / 6.8Gi / 29`；`a`（无容器组）= 三个 `-`
- GPU：31 个项目都上报序列，`spaces` 12.1 GB 显存，其余 `0 卡`
- 详情：`csghub` 应用资源 容器组 29 / 存储卷 9 / 服务 31 / 保密字典 21 / 配置字典 23；部署等 4 项无 recording rule → `-`；物理资源 CPU `325 m`、内存 `5.99 GiB`、GPU `0 卡`

**截图**（`console/tests/ui/artifacts/`，gitignored）：`PROJECTS_03/projects-gpu-columns.png`、
`PROJECTS_04/{projects-user-tab,projects-system-tab}.png`、`NAMESPACE_DETAIL_02/namespace-detail-usage.png`。

## 7. 未验收与已知限制

1. **别名正分支**：mlu370 31 个项目**没有一个**设置 `kubesphere.io/alias-name`，E2E 按环境 skip；正分支由单测覆盖。
2. **部署环境**：本批未部署。验证跑在本地 dev（页面）+ 后端（API）。
3. **浅色 / 绿 / 英文全页**、1024 断点、非 admin 403 未走查。
4. **容器组 / 网关页签**：以链接承接，未在本页重做列表（DEC-04 有理由与重启条件）。
5. **详情页 14 项中 4 项**（部署/有状态副本集/守护进程集/任务/定时任务中的部分）在本集群无 recording rule，只验证了 `-` 分支，未验证有值分支。
6. **E2E 运行方式**：Vite dev 代理对本套件 `urllib` 请求返回 502（后端同一请求 200），本次用临时目录级 conftest 把 fixture 的 API 指向后端；运行后已删除，仓库未留痕。

## 8. 结论（分开写）

- **本地该页**：通过。组件单测 6 条、相邻回归 19 条；实机截图逐列核对。
- **全仓静态**：通过。本页 typecheck 0 error、build 通过、规格门禁 0 error。
- **全站 E2E**：未跑。本批串行跑了 4 条（3 passed / 1 skipped）。
- **部署环境验收**：未做。
