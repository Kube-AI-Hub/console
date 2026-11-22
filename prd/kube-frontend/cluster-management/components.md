# 系统组件（L3）

[子模块需求](./_index.md)

## 概述

平台各组件的健康状态，按模块分组给出异常入口：名称（副行为命名空间）、三态状态（健康/异常/已停止）、
健康后端 `n/m`、运行时间、启动时间；异常与已停止排在健康之前，异常又排在已停止之前。

## 用户故事

### US1 - 一眼看出哪个模块里有不正常的组件 (Priority: P1)

作为 **集群管理员**，我希望 **打开页面就看到每个模块有几个组件、其中几个真的异常**，以便 **不必先猜该看哪一类**。

**Independent Test**：打开系统组件页，六个模块块（加「全部组件」）各显示组件数；只有含**异常**组件的模块才显示异常数，
只含「已停止」组件的模块不显示。

### US2 - 从异常走到具体后端容器组 (Priority: P1)

作为 **集群管理员**，我希望 **点进一个组件看到它真正在跑的容器组**，以便 **在组件不健康时定位到具体 Pod**。

**Independent Test**：打开 `ks-minio-svc` 详情，后端容器组列出 `ks-minio-0`（名称与组件名不同）。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01** — 已知平台有多个组件，当打开系统组件页，则：
  - 顶部按模块给出计数（全部组件 + 每个已安装模块），**只有「异常」计入异常数**；「已停止」是允许的状态，不计入异常数，也不把该模块标成有问题；
  - `status.configz` 报告未安装的模块不出现（旧页同样隐藏该模块按钮）；
  - 列表显示名称（副行为命名空间）、状态、健康后端、运行时间、启动时间五列；状态取 **三态**：全部后端健康为健康、部分健康为异常、无后端为已停止；
  - **已停止用中性灰呈现，不用危险色**：组件允许被停止（无 GPU 的集群上 GPU exporter、首个加速卡容器组之前的调度器），标红等于报告一个不存在的故障；
  - 默认排序为 **异常 → 已停止 → 健康**：读者第一问是「有没有坏的」，故意停掉的组件不该压在真正异常的组件之上；
  - 运行时间是已运行的时长（相对），启动时间是绝对时刻，两者不是同一个字段；
  - 概览 type 分类链接按六类 namespace 过滤，分类可清除；读取和详情缓存含当前 cluster，成员集群不回退 host。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02** — 组件的后端容器组按**其 Service 的选择器**读取，不按容器组名称前缀猜：
  - 请求为 `…/namespaces/<ns>/pods?labelSelector=<组件 label>&limit=-1`，`label` 为空时不发请求并显示明确空态（空选择器在 Kubernetes 语义下匹配全部，不能当成「该组件的后端」）；
  - 名称与容器组名不同的组件（如 `ks-minio-svc` → `ks-minio-0`、`mc-agent` → `tower-…`、`kube-scheduler-svc` → `kube-scheduler-…`）必须能找到后端；
  - 名称是另一个组件前缀的组件（`devops-jenkins-agent` 与 `devops-jenkins`）不得把对方的容器组算进来；
  - 成员集群走 `/kapis/clusters/<cluster>/…`，`labelSelector` 在 kapis 代理上同样生效。

## 设计目标

1. 把「哪个模块真的有异常」放在读者第一眼看得到的位置。
2. 从「不健康」一步走到具体 Pod，并给出该 Pod 的读数与容器。

## 约束与边界

- 列表数据来自 `kapis/resources.kubesphere.io/v1alpha3/components`，返回**裸数组**而非 `{items}` 包装。
- 每个组件的 `label` 等于其 Service 的 `spec.selector`（`kube-server` 的 `pkg/models/components` 用 `service.Spec.Selector` 填充）。
- 只读。

## UI 交互设计

- 统计条：`StatisticsGroup`，六块 + 「全部组件」，异常数在块标题旁以危险色文字呈现（不额外加行，避免块高度不一致）。
- 状态徽标：健康=成功色、异常=警告色、**已停止=中性灰**。
- 健康后端：`健康/总数`；无后端显示「无后端」，同样用中性色（`0/0` 会被读成一个坏掉的比值）。

## 文案与校验

- 列：名称、状态、健康后端、运行时间、启动时间。
- 状态：健康 / 异常 / 已停止。
- 无后端：无后端。

## 边界情况

- 组件无 `totalBackends` 时按 0 处理，状态为已停止，健康后端显示「无后端」而不是 `0/0`。
- 组件 `label` 为空：详情页不发容器组请求，显示「该组件当前没有后端容器组」。
- 组件描述来自本地化字典（`<NAME>_DESC` 风格），API 无该字段；没有条目的组件不显示描述，不显示裸 key。

## 明确不做

- 组件重启、日志聚合视图（属运维操作）。
- 不做分组折叠的第二套列表；分类是同一列表的筛选。

## 假设

- 接口在版本升级后仍返回数组；若改为包装结构，读取端两种形状都接受。
- `label` 始终等于 Service 的 `spec.selector`；实测 mlu370 host 47/47、agent 60/60 成立。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02`

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01** — 模块计数只统计异常；三态状态与双时间列。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02** — 兼容数组与 `{items}` 两种响应；`label` 透传到 summary。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-03** — 后端容器组按 Service 选择器读取。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01** — 组件数与接口返回一致；每个组件都能从其选择器找到与 `totalBackends` 数量一致的后端；
  「已停止」既不进入异常数，也不进入异常排序档位。
