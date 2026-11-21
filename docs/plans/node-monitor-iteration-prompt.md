# 节点详情 · 资源监控迭代 Prompt

以下正文可直接作为其他 AI agent 的任务输入。它只覆盖**节点详情页「监控」页签**这一块；
全流程规则以[单页迁移 Prompt](single-page-migration-prompt.md) 与[迁移指南](../legacy-ui-migration-guide.md) 为准，不在此重复。

---

你负责把旧 AGPL console 节点详情页的**资源监控**能力补齐到新 UI，并改进现有实现。
请实际完成编码、规格同步、测试与截图验收，不只输出分析。

## 一、要读哪些源码

工作区 `/Users/yuan/code/kube-ai-hub`。这个任务横跨**四个仓库**，每处有明确用途：

### 前端（你主要改的地方）

| 位置 | 是什么 | 读它做什么 |
| --- | --- | --- |
| `console/src/pages/clusters/containers/Nodes/Detail/Monitoring/index.jsx` | **旧** AGPL 实现（18 个图表） | 行为契约的唯一来源：哪些指标、怎么分组、每条曲线的单位、RDMA 何时出现 |
| `console/src/utils/monitoring.js` | 旧页的 `getAreaChartOps`（第 265 行）、单位换算 | 每个指标的 label、单位、精度从哪来 |
| `console/kube-frontend/apps/console-next/src/pages/cluster/NodeTrendPanel.tsx` | **新**实现（7 个指标），你要改的地方 | 现有结构、`all` 与单选两种形态 |
| `console/kube-frontend/apps/console-next/src/pages/cluster/ClusterChartCard.tsx`、`OverviewResourcePanel.tsx` | 同一应用里其他图表宿主 | 分组网格怎么写、`chartPanelLabels` 怎么复用 |
| `console/packages/ai-kit/src/charts/` | **公共图表组件**（注意不在 `kube-frontend/packages/`） | `ChartPanel`、`TimeSeriesChart`、`TimeRangePicker` 的能力边界 |
| `console/kube-frontend/packages/api-client/src/cluster.ts` | `rangeMetricsApi()` | `scope: 'node'` 怎么拼路径与参数 |

### 后端（需要核对，通常不用改）

指标名的解析发生在服务端，前端只是按名字请求。这条链路是四层，**任何一层没有该指标，图就是空的**：

```
ks-installer 定义 recording rule  →  Prometheus 产出 node:xxx  →  kube-server 把名字映射成 PromQL  →  前端按名字请求
```

| 位置 | 是什么 | 读它做什么 |
| --- | --- | --- |
| `kube-server/pkg/simple/client/monitoring/prometheus/promql.go` | 指标名 → PromQL 的映射表（`node_gpu_utilisation` 在第 141 行附近） | **确认每个要用的指标名在这里有对应表达式**。没有就要加，否则请求返回空 |
| `kube-server/pkg/kapis/monitoring/v1alpha3/handler.go` | `nodes/<name>` 这个路由的入口 | 确认 `node` 参数怎么传到 PromQL 的 `$1` |
| `kube-server/pkg/models/monitoring/named_metrics.go` | 指标的展示名与单位 | 如果前端要显示服务端给的 label，从这里取 |
| `ks-installer/roles/ks-monitor/files/prometheus/gpu/cluster-gpu-rules.yaml` | GPU 的 `PrometheusRule`（`pod:gpu_usage:count` 等） | 确认 GPU 指标的上游 series 存在 |
| `ks-installer/roles/ks-monitor/files/prometheus/ib/ib-rules.yaml` | RDMA 的 `PrometheusRule`（`node:ib_rx_bytes:sum` 等） | 确认 RDMA 指标的聚合口径——是每端口一条还是每节点一条 |

**先查再动手**：本次要用的 17 个指标名我逐个核对过 `promql.go` 的映射表（共 300 条），**全部已存在**：

```
node_load1/5/15 · gpu_card_power · gpu_card_temperature
node_disk_read_iops · node_disk_write_iops · node_disk_read_throughput · node_disk_write_throughput
node_net_bytes_transmitted · node_net_bytes_received
node_ib_rx_bytes · node_ib_tx_bytes · node_ib_link_downed · node_ib_rx_errors
node_disk_inode_utilisation · node_disk_inode_usage
```

所以本任务**预期不需要改 kube-server**。但你必须自己再确认两件事：

1. **`promql.go` 有表达式 ≠ 图里有数据。** 表达式要在 Prometheus 上求值成功，需要 `ks-installer`
   的 recording rule 真的部署到集群、且上游 exporter 在产出原始 series。验证方式是直接请求一次
   （见第三节的 curl）。
2. **`ks-installer` 的规则是否需要重新 apply。** 若某指标的 rule 存在但集群里没生效
   （`kubectl -n kubesphere-monitoring-system get prometheusrule | grep -E 'gpu|ib'`），
   那要先按 `环境/mlu370环境.md` 的「更新」一节处理，再谈前端。

**如果确实要改后端**：`promql.go` 加表达式 → 补 `go test`（`promql_test.go` 里有同类用例）→
按 `环境/mlu370环境.md` 的「更新」一节构建镜像并滚动 `ks-apiserver`。这一步比前端慢得多，
所以**先确认前端能否只靠现有指标完成**。

### 方法文档（按需查，不整本通读）

- `console/docs/SDD.md` — 规格怎么组织、门禁怎么跑、验证节奏
- `console/docs/constitution.md` — 架构铁律与 UI 原则（**动指标口径前必读**）
- `console/docs/legacy-ui-migration-guide.md` §1/§2.4/§8 — 清点方法、图表页的验收维度、高频坑

**不要读的**：`docs/plans/` 下的历史批次记录、`new-ui-gap-analysis.md`。它们提供线索，不是实时待办。

## 二、新旧对比：这一块现在缺什么

新页面 `console/kube-frontend/apps/console-next/src/pages/cluster/NodeTrendPanel.tsx` 目前有 **7 个指标**：

```
GPU 用量 / GPU 显存用量 / GPU 分配量 / CPU 使用率 / 内存使用率 / 容器组 / 磁盘使用率
```

旧页面 `console/src/pages/clusters/containers/Nodes/Detail/Monitoring/index.jsx` 有 **18 个图表区块**
（下表按组列出，「新页面」一列标明哪些已有、哪些缺）：

| 组 | 旧区块（18 个） | 指标 | 新页面 |
| --- | --- | --- | --- |
| GPU | `GPU_USAGE`、`GPU_MEMORY_USAGE`、`GPU_ALLOCATION_RATE`、`GPU_ALLOCATION_COUNT` | `node_gpu_utilisation`、`node_gpu_memory_utilisation`、`node_gpu_allocation_rate`、`node_gpu_allocated` | 前两项已有；后两项合成了一张「GPU 分配量」，**这是差异，需要你判断保留哪种** |
| GPU | `GPU_POWER`、`GPU_TEMPERATURE` | `gpu_card_power`、`gpu_card_temperature` | **缺** |
| CPU | `CPU_USAGE`、`AVERAGE_CPU_LOAD` | `node_cpu_utilisation`；`node_load1`/`load5`/`load15`（三条曲线一张图） | 用量已有，**负载缺** |
| 内存 | `MEMORY_USAGE` | `node_memory_utilisation` | 已有 |
| 磁盘 | `DISK_USAGE_DETAILS`、`INODE_USAGE`、`IOPS`、`DISK_THROUGHPUT` | `node_disk_size_utilisation`、`node_disk_inode_utilisation`、`node_disk_read_iops`/`write_iops`、`node_disk_read_throughput`/`write_throughput` | 仅使用率已有，**其余三项缺** |
| 网络 | `NETWORK_TRAFFIC` | `node_net_bytes_transmitted`、`node_net_bytes_received` | **缺** |
| RDMA | `RDMA_THROUGHPUT`、`RDMA_PORT_STATUS`、`RDMA_ERRORS`、`RDMA_CONGESTION` | `node_ib_rx_bytes`/`tx_bytes`、`node_ib_link_downed`、`node_ib_rx_errors`/`discards`/`vl15_dropped` 等 | **缺**（四项全缺） |

新页面另有一个旧页面没有的 `node_pod_utilisation`（容器组），保留它。

按上表数：旧页 18 个区块中**已覆盖 6 个、缺 12 个**（`GPU_ALLOCATION_RATE` 与 `GPU_ALLOCATION_COUNT`
在新页面合成了一张，所以覆盖数比新页面的指标数多一个）。这个数字是判断工作量的基线，不是验收标准——
验收按每个区块的实际质量算。

**先自己核对这张表再动手**：旧文件在 `Monitoring/index.jsx` 的 `charts` 数组里，逐项读，不要信本文的转述。

## 三、动手前必须确认的四件事

1. **RDMA 指标在本环境有数据，可以正常实现。** 实测 `sagesuite-demo`（前缀 `http://localhost:5178/kube-frontend`，
   带 `Authorization: Bearer <kah_token>`）：

   ```
   GET /kapis/clusters/agent/rdma.kubesphere.io/v1alpha1/ports?nodeName=sagesuite-demo
     → mlx5_0, MT4119, Ethernet, firmware 16.30.1004
   GET /kapis/clusters/agent/monitoring.kubesphere.io/v1alpha3/nodes/sagesuite-demo?metrics_filter=node_ib_rx_bytes$
     → 1 series, 11 points（node:ib_rx_bytes:sum，标签 node=sagesuite-demo）
   ```

   所以 RDMA 那四个区块要**真的实现**，不是「本环境不可验证」。注意 `node_ib_*` 是 Prometheus
   **recording rule** 的产物（`node:ib_rx_bytes:sum`），每节点一条汇总序列，不是每端口一条——
   因此「RDMA 端口状态」不能画成每端口一张图，要在图例或副标题里说明聚合口径。
2. **`gpu_card_power` / `gpu_card_temperature` 也有数据。** 实测各 7 条序列（对应 7 张卡）77 个点，
   来自 DCGM exporter。功耗与温度按卡区分，图例要能认出是哪张卡（用 `device_index` 标签）。
3. **确认 `scope: 'node'` 的查询路径。** 读
   `console/kube-frontend/packages/api-client/src/cluster.ts` 里 `rangeMetricsApi().cluster()` 的实现，
   确认它把 `node` 传给 Prometheus 的方式（实测走的是 `node=<name>` 标签，见上面的 `metric` 字段），
   以及新增指标名是否需要加进 `NODE_LIST_METRICS` 之类的白名单。
4. **后端链路在集群里是通的。** 指标名在 `promql.go` 里有表达式只是第一层，还要确认 recording rule
   已部署且 Prometheus 在产出：

   ```bash
   ssh cam
   # 规则是否存在（gpu 与 ib 两组）
   sudo -n kubectl -n kubesphere-monitoring-system get prometheusrule | grep -E 'gpu|ib'
   # host 集群上规则是否真的产出了 series
   sudo -n kubectl -n kubesphere-monitoring-system exec prometheus-k8s-0 -c prometheus -- \
     promtool query instant http://localhost:9090 'node:ib_rx_bytes:sum'
   ```

   **注意：`promtool` 只能查到 host 集群自己的节点。** 实测 `sagesuite-demo`（`agent` 集群）不在这台
   Prometheus 里——成员集群有自己的 Prometheus，前端是通过 `ks-apiserver` 转发到那边取的。
   所以验证 agent 节点的指标要用**前端 API**（第三节第 1 条那两个 curl），不要用 `promtool`；
   否则会看到「空结果」而误判成指标没产出。

   如果规则在但 series 空，先查 exporter（GPU 是 DCGM/hami，RDMA 是 node-exporter 的 infiniband collector），
   不要直接在前端找 bug。

## 四、实现要求

- **分组，不是平铺。** 18 个图表平铺成 18 格会让页面失去结构。按「GPU / CPU / 内存 / 磁盘 / 网络 / RDMA」
  分组，每组内 2 列网格。分组方式参考 `docs/legacy-ui-migration-guide.md` §2.4 与
  `design/kube-frontend/cluster-management/nodes.md` 的 `DEC-...-NODES-13`（统计块用图形表达异构算力）
  里对「主图 + 明细」的取舍。
- **RDMA 四张图先各自成图，再考虑合并。** 吞吐（收发两线）、端口状态、错误（三类）、拥塞是四个不同问题，
  旧页面就是分开的。若实测发现四张图信息量太低（每张只有一条线），可以合并成两张并在 design 里记原因，
  但不要一开始就合并。
- **多曲线图用同一张图。** `node_load1/5/15` 是一条时间轴上的三条线，不是三张图——旧页面就是这样。
  `ChartPanel` 的 `series` 接受数组，用它。
- **单位与精度来自指标语义，不要猜。** 字节类要格式化（复用 `gpuFormat.ts` 的 `formatGpuMemory`
  或 `lib/quantity.ts`），比率类乘 100 加 `%`，IOPS 与吞吐是不同量纲不能混用同一个 formatter。
- **空与缺失要分开。** 没有该指标的 series 时显示「本节点未上报该指标」，不是 0，也不是空白图。
  这条在 `docs/constitution.md` 与指南 §8 都有，属于硬要求。
- **复用 `ChartPanel`。** 它已经处理了「首屏骨架与图同高」「刷新时蒙层保留旧曲线」「时间窗选择器」
  「失败重试」。不要自己写 `<TimeSeriesChart>` 加一堆状态判断。
- **`all` 与单选两种形态都要保留。** 现在 `NodeTrendPanel` 的 `all` 为真时渲染全部（详情页监控页签），
  为假时是单图带下拉（概览页用）。新增指标后两种形态都要正常。

## 五、按 SDD 走规格闭环

这个仓库的规矩是**规格先行**：AC 是承诺，代码实现它，用例证明它。顺序不能倒。

```
tree.py → build_prd.py → prd(AC) → design(承接 AC) → tests/ui/specs(TC, covers AC) → 测试文件 → check_docs → generate_case_docs
```

1. **改功能树**（只有结构变化才做）：`console/prd/tools/tree.py`。加图表通常不改结构，跳过这步。
2. **写需求** `console/prd/kube-frontend/cluster-management/<功能>.md`：补 `AC-*`，每条描述
   **用户可见行为**（「监控页签显示 18 个图表，分六组」），不写实现细节。
3. **写技术方案** `console/design/kube-frontend/cluster-management/<功能>.md`：
   `## 关联需求` 列出全部 `AC-*`；决策写「为什么 + 被否方案 + 何时重新考虑」。
   本次至少要记两条：**为什么这样分组**、**RDMA 四张图为什么分开而不是合并**。
4. **写用例** `console/tests/ui/specs/kube-frontend/cluster-management/TC-*.yaml`：
   `covers` 指回 `AC-*`，`story` 指回 `US<n>`。
5. **写测试** `console/tests/ui/tests/kube-frontend/cluster-management/test_<TC>.py`：
   一个文件一个测试函数，docstring 首行是 `TC-*` 字面 ID。**不写测试 = 门禁失败**。
6. **收敛门禁**：

```bash
cd console
python3 prd/tools/check_docs.py --strict prd/kube-frontend/cluster-management design/kube-frontend/cluster-management
cd tests/ui && python3 generate_case_docs.py    # 改过 AC 文案就必须重跑，不手改生成物
```

**AC 里不要写像素。** 视觉决策写成**关系**（「CPU 负载图的三条线共用一条时间轴，图例在右上」），
不写「间距 16px」。像素是实现细节，写进 AC 会让「方向对不对」无法判断。

**断言要覆盖用户实际要看的东西。** 对图表断言它画出了曲线（点数 > 0、值域合理），
不要只断言标题存在——否则整块消失时用例照样通过。

## 六、验证环境：mlu370

**所有实测都在 mlu370，不要用 B200 或 A100。** 原因：本任务的 RDMA 与 GPU 功耗温度指标在 mlu370 的
`sagesuite-demo` 上有真实数据，换环境可能一条 series 都没有，会把「环境没数据」误判成「实现有 bug」。

### 访问

```text
ssh cam                                        # 主机 njc-0f06-ai02-ds4，本机即控制面，可直接 kubectl
```

| 项 | 值 |
| --- | --- |
| 控制台（部署版） | http://10.1.37.18:30880/ |
| 登录 | `admin` / `Kah@2025` |
| 新前端（本地验收） | `http://localhost:5178/kube-frontend`（`pnpm preview`） |
| 后端 | `KA_BACKEND`，默认 `https://ka.watering.ai` |
| 验证节点 | `agent` 集群的 `sagesuite-demo`（7 张 A100 + 1 个 RDMA 端口 `mlx5_0`） |

细节见 `/Users/yuan/code/kube-ai-hub/环境/mlu370环境.md` 的「本地开发环境接 mlu370」。

### 起本地验收环境

```bash
cd console/kube-frontend
pnpm dev                      # 5174，源码 + HMR，写代码时用
pnpm build && pnpm preview    # 5178，dist 产物，验收用这一层
```

- **必须用 `localhost`，不要用 `127.0.0.1`**：Vite 只监听回环 IPv6（`[::1]`），`127.0.0.1` 连不上。
- **preview 服务的是 `dist`**：改了共享包（`ai-kit`、`api-client`）也要重新 build，否则跑的是旧产物。
- **preview 不能替代部署端验收**：它对不存在的 `.js` 回退到 `index.html`，部署端返回 404。

### 浏览器实测清单

打开 `http://localhost:5178/kube-frontend/clusters/agent/nodes/sagesuite-demo`，切到「监控」页签：

- 每个新增图表都有曲线（不是空白、不是 0 直线），且数值与「运行状态」页签的当前值量级一致
- CPU 负载图有三条线，图例可区分
- GPU 功耗/温度图有 7 条线（每张卡一条），图例能认出是哪张卡
- 切换时间窗（最近 10 分钟 / 1 小时 / 自定义）后曲线跟着变
- 刷新时旧曲线仍在，蒙层出现后消失（不是闪成骨架）
- 窄屏 1024 / 1280 下网格按断点收拢，不横向溢出

截图存到 `console/tests/ui/artifacts/` 下，回复里附路径。

### 耗时参考（同机实测）

| 动作 | 耗时 |
| --- | --- |
| `check_docs.py` 单模块 | 秒级 |
| typecheck | ~30s |
| build | ~6s |
| vitest 单文件 | ~2s |
| vitest 全量 | ~15s |
| 串行 E2E 单页 | 分钟级 |

**快反馈用并发，判定用串行**（`-n 0`）。不要一边 build 一边跑 E2E。

## 七、交付

- 更新 `prd/`、`design/`、`tests/ui/specs/` 三处；AC 要覆盖「每个图表读哪个指标、空态文案、分组结构」。
- design 里记一条决策：为什么是这些分组、RDMA/功耗温度是否实现及其依据。
- **若改动了 `kube-server`**（本任务预期不需要，见第一节）：`promql.go` 的改动要有 `go test`，
  并在 design 的「仓库落点」写明具体路径。改了 `ks-installer` 的 recording rule 则要说明如何验证规则已生效。
- **不要自行提交或推送**。用户要求提交后，只提交本批已核对的文件。

最后用中文简洁报告：新增了哪些图表、哪些因环境无数据而未做（附证据）、每项验证的实际结果、截图路径。
