# 智算平台 · 架构宪法

> **跨功能都不得违反的架构铁律。** 唯一正文在本文件。
>
> - `prd/`、`design/` **引用本文件，不复制条款。** 改实现不用改这里。
> - 改本文件等于改法律，需要评审。不要为了让某次实现过关而放宽条款。

| 条款 | 铁律 |
|------|------|
| **C1** | 前端只经 `src/utils/request.js` 访问 `/kapis`；后端接口只在 `kube-server/pkg/kapis/<group>` 注册，不在页面里直连 Prometheus 或 kube-apiserver |
| **C2** | 生成物不手改：`prd/catalog.yaml`、`tests/ui/cases/**`、`tests/ui/cases/_traceability.md` |
| **C3** | 页面颜色只取 `src/scss/variables.scss` 的语义 token；页面 SCSS 不写十六进制色值 |
| **C4** | 指标只经 `monitoring.kubesphere.io/v1alpha3`；新指标名必须登记在 `kube-server/pkg/models/monitoring/named_metrics.go`，并在 `prometheus/promql.go` 有对应模板 |
| **C5** | 前后端契约按 kapis group 版本化（如 `juicefs.kubesphere.io/v1alpha1`）；改字段要同时改 design 的 `CON-*` 与用例 |
| **C6** | 成员集群的读写必须落到**该集群**：`clusters/<id>` 紧跟 `/kapis`、`/apis`（在 group 之前）；core 组没有成员形态时**拒绝并说明**，绝不回退主集群 |
| **UI** | 页面突出重点、精简、不冗余；分页 / 搜索 / 加载组件复用统一；点击即反馈、等待可见（见文末「UI 与交互设计原则」） |

---

## C1. 分层与数据来源

前端页面不直接调用 `fetch`，统一走 `src/utils/request.js`（自动带 token、统一错误）。后端沿用 `kube-server` 的 `handler → component → builder` 方向，新能力以 `pkg/kapis/<group>/v1alpha1` 的形式注册，并在 `pkg/apiserver/apiserver.go` 的注册区加一行。

页面需要的新数据，要么来自已有的 kapis（k8s 资源、monitoring），要么新增一个 group；不要在页面里拼 kube-apiserver 的原始路径。

### 新前端没有独立服务端

新前端（`kube-frontend`）的构建产物由 **ks-console 托管**，接口由 ks-console 直连 ks-apiserver：

| 路径 | 归属 |
| --- | --- |
| `/kube-frontend/{kapis,apis,api/v1}/*` | ks-apiserver（ks-console 转发，HTTP + WebSocket） |
| `/kube-frontend/api/config`、`/kube-frontend/api/ai/manifest` | ks-console（部署期配置） |
| `/kube-frontend/*` 其余 | 构建产物 + SPA 回落 |

原先的 Node "BFF" 进程已删除。它存在的唯一硬理由是把 OAuth client secret 挡在浏览器之外，
而这件事现在由 ks-apiserver 的 first-party 登录端点完成（`POST /kapis/oauth.kubesphere.io/v1alpha1/login`，
进程内执行 password grant）。**不要重新引入一个只为转发而存在的进程**：转发是 ks-console 的职责，
重复一份就会出现两套路由规则，而错的那一套总是被部署的那一套。

## C2. 生成物

下列文件由工具生成，**不手改**：

- `prd/catalog.yaml`（`prd/tools/build_prd.py`）
- `tests/ui/cases/**/*.md`、`tests/ui/cases/_traceability.md`（`tests/ui/generate_case_docs.py`）

## C3. 主题色

控制台是深色主题：页面底 `#14215a`、卡片 `#4a5aa2`。**任何页面都不写十六进制色值**，一律用 `src/scss/variables.scss` 的语义 token：

| 用途 | token |
|------|-------|
| 主要文字 | `$dark`（`#deebf6`） |
| 次要文字 | `$second-text-color` / `$dark-grey` |
| 第三级文字 | `$third-text-color` |
| 卡片 / 面板底 | `$lightest` / `$light` |
| 分隔线 | `$border-color` / `$second-border-color` |
| 进度条底色 | `$light-color04` |
| 强调 | `$primary` / `$sub` / `$warning` / `$danger` |

理由：写死浅色主题的 `#242e42` 在卡片底上只有 **2.12:1**，`#79879c` 只有 **1.76:1**，正文不可读。用 token 后分别是 **5.29:1** 与 **3.97:1**。门禁与 UI 用例都会检查对比度 ≥ 4.5:1。

浅底提示条（如 info alert）可以保留浅底深字，但底色与文字也必须成对取自 token，不能只改一半。

## C4. 指标

- 只经 `kapis/monitoring.kubesphere.io/v1alpha3`（或其 cluster 前缀形式）查询，页面不直连 Prometheus。
- 新指标要三步齐全：`named_metrics.go` 登记名字、`promql.go` 加模板、design 里写单位与语义。
- **单位必须与数据一致**：字节速率为 `throughput`（B/s），延迟为 `second`（s/ms），比率为 `%`。`bandwidth` 是按 bit 换算的，只用于网络链路。

## C5. 契约版本化

一个 kapis group 就是一个对外契约。改字段、改语义、改默认值，都要在 design 的 `CON-*` 里写清新旧行为与兼容方式，并在用例里覆盖旧字段不再被使用。不要在页面里对同一字段做两套解释。

## C6. 成员集群的读写归属

多集群部署里，**路径里没有集群段就等于在读写主集群**，而页面看起来完全正常。2026-11-17 在 A100（`host` + `xc`）实测的三条结论：

| 事实 | 结论 |
| --- | --- |
| `clusters/<id>` 必须紧跟 `/kapis`、`/apis`，在 group/version 之前 | 拼在版本之后一律 404 |
| core 组（`/api/v1`）**没有**成员形态 | 读走 kapis 代理（`corePath`）；`resourcequotas`/`limitranges` 连代理都不提供，成员集群上**读不到** |
| 分组资源（`/apis/<group>`）有成员形态 | 读、写、删都可用 |

因此：**能读的按集群读；读不到或写不了的，明确拒绝并说明原因**。把操作打到主集群会得到「有数据、但是别人的」——比报错危险得多。
统一实现见 `packages/api-client/src/paths.ts` 的 `clusterScoped` / `corePath` / `coreWritePath`，不要自己拼路径。

**`cluster` 查询参数不是集群段。** 部分 kapis 组（monitoring 是实测的一例）只从 `req.PathParameter` 读集群，
`?cluster=<member>` 被静默忽略后由主集群作答：2026-11-17 实测 `?cluster=4paradigm` 返回 200 且是 host 的 128 核，
路径形态才返回成员自己的 384 核。响应正常、面板有值、数字属于另一个集群——比 404 难发现得多。
判断某组是否认查询参数只能实测：拿同一指标分别请求查询形态与路径形态，数值不同就说明查询形态无效。

**WebSocket 的 token 有两种载体，两种都要认。** 浏览器不能给 `WebSocket` 设 header，所以 token 走
`Sec-WebSocket-Protocol`：本产品前端发 `bearer.<token>`（明文），kube-apiserver 的约定是
`base64url.bearer.authorization.k8s.io.<base64url(token)>`。`requestinfo.go` 两者都接受，
否则 exec 会 401 而列表页一切正常——最难定位的那种半坏状态。

---

## UI 与交互设计原则

适用于本产品的两个前端（`console` 与模型平台 `csghub/frontend`）。这些条款查不了脚本，证据是真实页面截图（1024 / 1280 / 1600 三档）；评审按 BLOCKER 对待，不是审美偏好。

- **一个区域一个主任务**：主操作唯一且显眼，次要操作收进图标按钮或更多菜单；首屏先回答「这是什么、能做什么」。
- **一个动作一个入口，一个事实只出现一次**：上传、导入、搜索在同一屏各只有一个入口；数量、状态和配置只在一处展示，不同时做 chip 与统计卡。
- **复用既有组件，一处改动覆盖全部**：分页、搜索框、加载态、空态、确认框只用共享实现。跨页面的行为问题（滚动、关闭、焦点、错误可见）修在共享层——`Modal`、`Select`、`FormField`——而不是逐个页面补一遍；逐个改必然改漏，改漏的那一页就成了下一次 bug。
- **点击即反馈**：按钮在同一帧内禁用、展开或显示进行中，不能出现「点了没反应」。
- **等待必须可见**：首次加载给加载态或骨架；翻页、搜索、刷新保留当前内容，并在受影响区域标出加载中；提交时按钮禁用并显示进行中。空白区域永远不算加载态。首屏与刷新的画面由共享层提供（`ChartSkeleton` / `RefreshVeil`），见 [SDD §2](SDD.md#加载态与刷新态只有一个实现)。
- **状态可分且可恢复**：加载中、空、无匹配、失败、无权限是五种画面，不能互相顶替；失败保留用户输入并给出重试，破坏性操作先确认一次。
- **校验错误必须可见**：表单放在滚动容器里时（弹窗正文几乎都是），第一个出错字段要滚入视野并获得焦点。错误渲染在可视区之外等于没报错——读者只会得出「按钮没反应」。
- **页签/子页是使用场景，不是排版细节**：旧页以页签或子页划分的场景必须逐项保留，或经产品批准后合并；不得把多页签内容平铺成一屏长滚动，也不得因为内容「别处已有」就跳过该页签的迁移与验收。
- **图表不是数字的装饰**：构成、占比、趋势、排行等首屏结论用图表（环/饼/柱/多序列折线）表达，数值是补充；缺共享图表控件先扩展 ai-kit，不降级成「数字 + 进度条」。图表多时按场景分组并给出层级（页签或主图 + 明细），不平铺同权重卡片。
- **指标区块先排序、再上标记、最后给解释**：多个指标同屏时，加速卡（GPU/NPU）排在 CPU/内存之前——这是智算平台，卡才是主角；每块指标配一个 `Icon` 让眼睛能跳着找，而不是六个数字连成一片；悬停给出「测的是什么、相对什么」（`GPU 显存用量：0.0 GiB / 182.5 GiB（0%）`），只给百分比不给分母等于没解释。排序写死在代码里，不随接口字段顺序变。只读指标有悬停反馈但没有 `cursor-pointer`——看起来能点却点不动比不加更糟。详见 [SDD §2](SDD.md#指标区块优先有标记可解释)。

