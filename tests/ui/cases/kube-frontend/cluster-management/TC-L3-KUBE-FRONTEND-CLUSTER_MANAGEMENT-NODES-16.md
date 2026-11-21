# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16 节点详情 · 容器组页签的列集与容器列表

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

在节点上判断哪个容器组在吃资源、哪个容器在重启。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16** — 已知节点上运行着容器组，当打开节点详情「容器组」页签，则列表显示名称、项目、状态、容器组 IP、CPU、内存、容器七列。状态列为徽标加 kubectl 原因副行，原因与阶段不同时才显示（例如 `CrashLoopBackOff`）；容器组 IP 取 `status.podIP`，未上报显示 `-`。CPU 与内存取该节点容器组的当前监控值：CPU 低于 1 核按毫核显示，内存按 B/KiB/MiB/GiB 显示；某容器组没有该指标时显示 `-` 而不是 0（未采集与空闲是两件事），监控接口整体失败时列表照常可用，并在表格上方说明监控不可用。容器列显示「就绪数/总数」，点击打开容器列表弹窗，逐容器列出名称、镜像、就绪状态、重启次数以及 CPU 与内存的请求和上限；未声明资源显示 `-`，初始化容器排在最前并标注。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点与容器组，节点上至少有一个容器组

## 测试步骤

1. 打开一个运行中节点的详情，切到「容器组」页签
2. 读取表头，逐列核对名称/项目/状态/容器组 IP/CPU/内存/容器七列
3. 取第一行的容器组 IP，与该容器组对象的 status.podIP 比对
4. 打开「容器」列的计数弹窗，核对容器行数与容器组 spec 的容器数一致
5. finally 不做写入，用例只读

## 期望结果

- 七列全部存在，且项目与状态列保留
- 容器组 IP 与对象一致；未上报时为 "-"，不是空串
- CPU 与内存为监控值或 "-"；任一为 "-" 时不得显示 0
- 容器弹窗逐容器列出镜像、就绪、重启次数与请求/上限；初始化容器排在前面

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
