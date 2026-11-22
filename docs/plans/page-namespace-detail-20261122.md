# 集群项目详情（集群作用域）· 迁移交付记录

- 日期：2026-11-22
- 页面：`/kube-frontend/clusters/<cluster>/namespaces/<name>?tab=overview|pods|gateway|quota`
- 旧页：`/clusters/<cluster>/projects/<namespace>/{overview,pods,gateway,quota}`（`ka.watering.ai`）
- 环境：mlu370（`host`），admin；本地 `vite preview`（`127.0.0.1:5191`，`KA_BACKEND=https://ka.watering.ai`）
- 状态：**未提交**；本地该页交付完成，部署环境与成员集群未验收

## 1. 范围

| 项 | 内容 |
| --- | --- |
| 用户任务 | 集群管理员下钻一个项目：它是什么 / 在跑什么 / 流量从哪出去 / 额度还剩多少，并完成改名、调额度、删项目 |
| 旧入口 | `clusters/containers/Projects/Detail/index.jsx` + `routes.js` 四个页签 + `Base/Detail/BaseInfo` |
| 新入口 | `pages/cluster/NamespaceDetailPage.tsx`，路由 `routes/kube-frontend.clusters.$cluster/namespaces/$name.tsx` |
| 子页面与状态 | 四个页签 + 四个写弹窗 + 缺失项目；集群未就绪由路由层整页接管 |
| 视口/主题/语言 | 1024/1280/1600 × 深色；1280 浅色；1280 英文 |
| 明确排除 | 项目成员/角色/服务账号列表、网关写、命名空间 YAML 编辑、分配租户、应用资源迷你曲线（理由见 PRD/design 的「明确不做」与 DEC-05） |

## 2. 旧能力与归宿（原子）

| ID | 旧能力 | 归宿 | 状态 |
| --- | --- | --- | --- |
| P-01 | 侧栏 `别名(名称)` + 描述 | 信息栏标题 + 描述 | 通过 |
| P-02 | 属性：状态/集群/租户/创建时间/创建者 | 信息栏 `DefinitionRow` + 状态徽标 | 通过 |
| P-03 | 标签 chips | 信息栏，全量 | 通过 |
| P-04 | 编辑信息 | `EditInfoDialog` + merge-patch 两注解 | 通过（回读） |
| P-05 | 编辑项目配额 | `QuotaEditDialog`（PATCH/POST） | 通过（回读） |
| P-06 | 编辑默认容器配额 | **新** `LimitRangeEditDialog`（PUT，保留其它条目） | 通过（回读含 Pod 条目） |
| P-07 | 删除项目 | `DeleteDialog` 输入名称 | 通过（Terminating→404） |
| P-08 | 应用资源 9 计数 + 异常徽标 | 概览 › 应用资源，取 kapis 聚合 | 通过 |
| P-09 | 应用资源迷你曲线 | **不做**（本集群 7/9 无序列，DEC-05） | 批准不做 |
| P-10 | 物理资源 4 图 + 时间窗 | 概览 › 物理资源，共享 `MonitorControls` | 通过 |
| P-11 | 容器组列表 + 4 曲线 + 展开容器 | 容器组页签，复用 `PodsTable` | 通过 |
| P-12 | 集群网关卡 | 网关页签上半 | 通过 |
| P-13 | 项目网关卡 + 空态 | 网关页签下半 | 通过 |
| P-14 | 默认容器配额六读数 | 配额页签上半 | 通过 |
| P-15 | 项目配额用量条 | 配额页签下半 | 通过 |
| P-16 | 页签导航（概览/容器组/网关/配额） | 页内 Tab + `?tab=` | 通过 |
| P-17 | 未就绪整页接管 | 集群路由层既有 `cluster:not-ready` | 通过（路由层） |
| P-18 | 缺失项目回列表 | `:not-found`，无重试 | 通过 |
| P-19 | 权限门控 | IAM 自评，fail open | 通过（admin 视角；非 admin 未验） |

## 3. 数据链路

| 用途 | 路径 | 返回 | 缺值规则 |
| --- | --- | --- | --- |
| 命名空间 | `kapis/.../v1alpha3/namespaces/<ns>` | JSON | 500+not found → not-found |
| 配额对象 | `api/v1/namespaces/<ns>/resourcequotas`；member `api/clusters/<c>/v1/...` | JSON | 空 items = 没有 |
| 限额 | 同上 `limitranges` | JSON | 失败 ≠ 没有 |
| 计数聚合 | `kapis/resources.../v1alpha2/namespaces/<ns>/quotas` | JSON `{data:{used,hard,left}}` | 缺键 → `-` |
| 异常负载 | 同前缀 `/abnormalworkloads` | JSON | member 404 → 整块说明 |
| 命名空间指标 | `kapis/monitoring.../v1alpha3/namespaces/<ns>` | matrix | 无序列 → 不画 |
| 容器组读数/趋势 | 同前缀 `/namespaces/<ns>/pods` | vector / matrix | 未上报 → `-` |

同源消费面：项目作用域概览（`ProjectOverviewPage`）与项目设置基本信息（`ProjectInfoPage`）读同一个 `projectInfoApi` 与 `limitRangesApi`；本次修 `coreReadPath` 同时改善这三处。配额弹窗与项目设置页共用 `QuotaEditDialog`。

## 4. 本批修掉的共享层缺陷

1. `rangeMetricsApi.cluster({ scope: 'namespace' })` 拼出字面量 `/namespace`（404）。已改为 `namespaces/<name>`，无名字时回落集群读。单测锁定。
2. `corePath` 对 `resourcequotas` / `limitranges` 在成员集群走 kapis 代理（404）。新增 `coreReadPath`（`/api/clusters/<c>/v1/...`），只替换这两处读。
3. `accessReviewApi` 的 verb 联合类型缺 `patch`，页面无法按 PATCH 权限门控编辑信息。

## 5. 验证

| 维度 | 结果 | 证据 |
| --- | --- | --- |
| 单元测试（本页） | **7 passed** | `apps/console-next/test/namespace-detail.test.tsx` |
| console-next 全量 | 605 passed / 5 failed | 5 条失败均在 `node-events-tab` 与 `overview-completion`（并行改动），stash 掉并行改动后该 2 文件 10 passed |
| 架构契约 | **1724 passed** | `npx vitest run --config config/vitest.config.ts` |
| api-client | 545 passed / 3 failed | 3 条 `node-roles-aggregate` 为既有失败（去掉本批改动后同样 3 failed） |
| 严格文档门禁 | **errors=0** | PRD + design + 7 个 spec |
| 列审计 | 7 缺 / 6 已登记（与基线一致） | `prd/tools/column_audit.py` |
| UI 用例（串行） | **7 passed / 73.80s** | `pytest tests/kube-frontend/cluster-management -k NAMESPACE_DETAIL -q -n 0` |
| 写入回读 | 4/4 通过，测试对象已清理 | 别名/配额/LimitRange（含 Pod 条目保留）/删除 |
| 断点/主题/语言 | 16 张截图，横向溢出 0 | 1024/1600 深色、1280 浅色、1280 英文 × 4 页签 |
| 构建 | `pnpm --filter @kube-ai-hub/console-next build` 通过 | — |

未验收：部署环境（`ka.watering.ai/kube-frontend` 仍是旧构建）、成员集群正向数据（`agent` 上配额/限额读路径已 curl 验证 200，但页面未截图）、非 admin 身份、1600 浅色与第二色调、全站串行 E2E。

## 6. 截图

- 旧页四页签：`/tmp/project-shots/old-spaces-{overview,pods,gateway,quota}.png`
- 新页四页签：`/tmp/project-shots/new-spaces-{overview,pods,gateway,quota}.png`
- 物理资源：`/tmp/project-shots/fixed-physical.png`
- 1024 断点：`/tmp/project-shots/fixed-1024-overview.png`
- 巡检：`/tmp/project-shots/sweep-{dark-1024,dark-1600,light-1280,en-1280}-{overview,pods,gateway,quota}.png`

（`/tmp` 下的截图不入库；需要长期保留的证据应复制到 `console/docs/plans/assets/`。）
