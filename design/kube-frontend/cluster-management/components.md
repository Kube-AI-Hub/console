# 系统组件（L3）

[子模块需求](../../../prd/kube-frontend/cluster-management/components.md)

## 关联需求

- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01
- AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02

## 概述

集群级只读的系统组件健康列表，以及从列表进入的组件详情。

## 设计目标与非目标

目标：异常优先可见，并能一步走到具体后端容器组。非目标：组件运维操作（启停、扩缩、YAML 编辑）。

## 关键约束

- 接口返回裸数组；一次性取回后在页面内排序与过滤。
- 组件携带其 Service 的 `spec.selector`（字段名 `label`），后端容器组按它读取。

## 方案决策

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-01 — 异常优先排序，而不是按名字

**为什么**：49 个组件按名字排列时，一个掉线的组件会淹没在中间。管理员打开这页的唯一问题通常是「有没有不正常」。

**被否方案**：沿用服务端顺序。顺序本身没有语义，等于把最重要的信息随机放置。

**何时重新考虑**：组件数量级增长到需要分组（按模块）时。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-02 — 走独立读取器，不用 resourceApi

**为什么**：`/kapis/.../components` 返回**裸数组**（实测响应以 `[` 开头），而 `resourceApi` 期待 `{items}` 包装。硬套会得到一个静默的空页。读取器同时接受两种形状，避免版本差异再次变成空白。

**被否方案**：在 `resourceApi` 里加特例。会让「标准信封」这个前提失效，影响所有资源。

**何时重新考虑**：接口统一为标准信封时。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-03 — 分类与异常优先共存

**为什么**：概览组件入口需要将用户带到目标模块；分类是查询结果的 namespace 筛选，不需要第二套列表，仍能保持异常优先。

**被否方案**：把所有模块配置开关当作组件入口或取消分类，会丢失旧页面的排障路径。

**何时重新考虑**：后端引入更可靠的组件类别标签时替换 namespace 映射。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-04 — 模块分组升回统计条，而不是工具栏下拉

**为什么**：旧页把模块按钮当**主导航**（一次只看一类，默认 Kube AI Hub）。新页第一版把它降级成工具栏的一个下拉，默认「全部」时 47 行混排，模块归属只剩名称下的小字。项目页（已完成迁移）用统计条表达同一类「按某个维度分组计数并过滤」，两页应一致。

**被否方案**：

1. **保留工具栏下拉**。功能等价，但分组从「首屏的六个入口」退化为「一个可选条件」。
2. **`Tabs` 页签**。七个页签（全部 + 六类）在 1024 宽下会挤成两行。
3. **异常数作为块的第二行（`description`）**。会让有异常的块 75px 高、其余 58px。

**何时重新考虑**：模块数超过 8 个，或某个模块的组件数超过一页时。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-05 — 「已停止」不算异常，且用中性色

**为什么**：组件允许被停止，停止本身不是故障：

- 旧 console 的 `exceptionCount`（`stores/component.js`）只在 `getComponentStatus(...) === 'Warning'` 时自增，
  `Stopped` 从不计入；
- 旧 console 的指示器（`components/Base/Indicator/index.scss`）把 `stopped` 与 `disabled` / `paused` /
  `inactive` 归入同一档，颜色是灰色 `#86929d`，而不是 `warning` 的黄色或 `error` 的红色。

实例：mlu370 的 `gpu-dcgm-exporter`（无 NVIDIA 卡）、`hami-scheduler` / `hami-device-plugin-monitor`
（首个加速卡容器组之前）都是 `0/0`。把它们标红、并计入模块异常数，等于在 5 个模块里报出 2 个不存在的故障，
读者会去排查一个按设计就该停着的组件。

**排序**：异常 → 已停止 → 健康。旧页的「异常优先」本意是「先看坏的」；把已停止排在异常之前会让故意停掉的
组件压在真正异常的组件上面，与本意相反。

**被否方案**：

1. **沿用「非健康即异常」**（本批第一版）。三态语义还在文案里，但颜色和计数把「已停止」当故障，读者看到的是
   「2 个模块异常」而实际一个都不异常。
2. **合并成两态（健康 / 非健康）**。丢失「从未起来」与「部分后端掉线」的区别，而两者的处置完全不同。
3. **已停止排最前**（第一版）。理由是「最不健康的最先看到」，但停止是允许状态，不是最不健康。

**何时重新考虑**：平台开始对「应当运行的组件」做期望状态声明时——那时停止才可能是违约，需要按期望值判断而不是按
`totalBackends === 0`。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-06 — 运行时间与启动时间并存

**为什么**：旧卡片最后一列是 `moment(startedAt).toNow(true)`，即**已运行多久**；新页第一版换成了启动时刻。
两者回答不同问题（「这台机器上的服务是不是刚重启过」vs「它是什么时候装的」），因此都保留。

**被否方案**：只留其一。只留启动时间丢失「多久」这一眼判断；只留运行时间丢失绝对时刻，无法与变更记录对账。

**何时重新考虑**：接口直接提供 `uptime` 秒数时。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-07 — 后端容器组按 Service 选择器读取

**为什么**：`kube-server` 的 `pkg/models/components` 用 `service.Spec.Selector` 填充每个组件的 `label`，
并用同一个选择器数出 `totalBackends`。详情页第一版按「容器组名以组件名为前缀」推导，实测 mlu370 host：

| 现象 | 数量 | 例子 |
| --- | --- | --- |
| 前缀查不到任何后端 | 20 / 47 | `ks-minio-svc` → `ks-minio-0`、`mc-agent` → `tower-…`、`kube-scheduler-svc` → `kube-scheduler-…` |
| 前缀误命中别的组件 | 1 / 47 | `devops-jenkins-agent` 把 `devops-jenkins-*` 算进来 |

按 `labelSelector` 逐个比对，47/47 与 `totalBackends` 完全一致。选择器还解释了「为什么这个 Pod 属于这个组件」，
所以它作为属性区的一行显示出来。

**被否方案**：

1. **保留前缀匹配，额外读 Service 对象取 selector**。多一次请求，且接口已经带了 selector。
2. **按 `ownerReferences` 反查**。Pod 的 owner 是 ReplicaSet，不是 Service，链路多两跳。

**何时重新考虑**：组件接口不再返回 `label` 时。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-08 — 容器组表与节点详情共用一份实现

**为什么**：旧 console 对节点详情和组件详情用的是**同一张卡片**（`components/Cards/Pods`）。新页节点详情
「容器组」页签已经按那张卡片补齐过两轮（列被削薄、指标读错形状），组件详情再写一份必然重复这两轮。
因此列定义、四条读数的格式、行内展开的容器列表都在 `PodsTable.tsx` 里各写一次。

**被否方案**：抽一个带 `scope` 参数的大组件。两个调用方的筛选与查询本来就不同，参数化只会把分叉藏进一个文件。

**何时重新考虑**：出现第三个消费者且它的查询形状与前两个都不同。

### DEC-L3-KUBE-FRONTEND-CLUSTER-MANAGEMENT-COMPONENTS-09 — 未安装模块不出现在统计条

**为什么**：旧页用 `globals.app.hasClusterModule(cluster, 'servicemesh')` 决定是否渲染模块按钮；mlu370 的
`status.configz.servicemesh` 为 `false`。本页读集群对象的 `status.configz`（与概览共用 query key），未启用的模块
不出块。`configz` 读失败时不判断「未安装」——未知不等于关闭。

**被否方案**：始终渲染六块，未安装的块显示 0。会让读者以为「服务网格装了但没有组件」。

## 系统现状

老 console 按模块分组展示组件卡片；本模块统计条 + 单表 + 异常优先，详情按 Service 选择器列出后端容器组。

## 仓库落点

- `apps/console-next/src/pages/cluster/ComponentsPage.tsx`
- `apps/console-next/src/pages/cluster/ComponentDetailPage.tsx`
- `apps/console-next/src/pages/cluster/PodsTable.tsx`（与节点详情共用）
- `apps/console-next/src/pages/cluster/componentGroups.ts` / `componentDescriptions.ts`
- `packages/api-client/src/storage.ts` 的 `componentsApi` / `toComponentSummary` / `componentStatus` / `labelSelectorOf`
- `packages/api-client/src/node-resources.ts` 的 `podsBySelector` / `namespacePodMetrics` / `namespacePodTrends`
- `src/routes/kube-frontend.clusters.$cluster/components/`

## 对外契约

- 读 `/kapis[/clusters/<c>]/resources.kubesphere.io/v1alpha3/components`（裸数组，无分页参数）。
- 读 `/kapis[/clusters/<c>]/resources.kubesphere.io/v1alpha3/namespaces/<ns>/pods?labelSelector=<selector>&limit=-1`。
- 读 `/kapis[/clusters/<c>]/monitoring.kubesphere.io/v1alpha3/namespaces/<ns>/pods`（四条读数的瞬时值与范围值）。

## 不变量

1. 无后端不视为健康，但也不视为异常——它是「已停止」，中性呈现且不计入异常数。
2. 两种响应形状都能读。
3. 空选择器不发请求：它在 Kubernetes 语义下匹配全部。
4. 读数缺值显示 `-`，不填 0。

## 已知坑

- 裸数组：把它当 `{items: undefined}` 会得到空列表且不报错。
- `healthyBackends` 缺省时按 0 处理。
- 监控读的 `resources_filter` 只接受**容器组名**；把 `namespace/pod` 整串传进去会匹配不到任何序列（表现为四列全是 `-`，而接口 200）。
- 命名空间级监控读按容器组名返回，节点级按 `namespace/pod` 返回；两种 key 形状都要能消费。

## 测试与可观测

- `packages/api-client/test/components.test.ts`：选择器透传、选择器字符串稳定性、三态。
- `apps/console-next/test/components-page.test.tsx`：三态列、双时间列、**异常数只统计异常**、已停止中性且排在异常之后、
  按选择器找到非同名后端、缺值 `-`、不存在提示。
- E2E：`tests/kube-frontend/cluster-management/` 的 COMPONENTS-01/02、COMPONENT_DETAIL-01。

## 后续改进

按模块分组时的二级折叠（模块数增长后）。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENT_DETAIL-01`

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01 — 集群与分类

host 保持 `/kapis/resources.kubesphere.io/v1alpha3/components`；member 读
`/kapis/clusters/<cluster>/resources.kubesphere.io/v1alpha3/components`，不用 host 代替。
列表 route 接受 `type`，组件/详情/关联 Pods queryKey 含 cluster；六类分类共用 `componentGroups.ts`，
匹配 namespace，清除分类回全量。

### CON-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02 — 容器组的读路径

组件详情按 `component.selector` 读 `podsBySelector`；成员集群的 `labelSelector` 在 kapis 代理上同样生效
（实测 `clusters/agent/…/namespaces/kube-system/pods?labelSelector=k8s-app=kube-dns` → 200，2 个 Pod）。
读数与曲线走 `namespacePodMetrics` / `namespacePodTrends`，`resources_filter` 只带容器组名。
