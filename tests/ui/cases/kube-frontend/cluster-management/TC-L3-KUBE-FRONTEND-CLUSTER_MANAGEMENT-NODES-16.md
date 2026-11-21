# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16 节点详情 · 容器组页签的列集与名称单元格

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

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16** — 已知节点上运行着容器组，当打开节点详情「容器组」页签，则列表按旧卡片的阅读顺序显示**六列**：名称、项目 / 容器组 IP、GPU 用量、GPU 显存用量、CPU、内存。名称单元格为两行：第一行是容器组名称（链到该容器组详情）与「就绪数/总数」徽标；第二行是**状态徽标 + kubectl 原因（原因与阶段不同时才显示）+ 创建时间**（运行中/已完成显示 `YYYY-MM-DD HH:mm:ss`，未运行显示其原因）——与旧卡片一致，名称之后紧跟它的状态与年龄，状态不再单独成列。状态阶段取客户端的 `running` / `waiting` / `terminated` 词表并翻译，不输出英文枚举。「项目 / 容器组 IP」为**同一单元格的两行**：第一行项目（可省略号截断），第二行容器组 IP（等宽字体），与名称单元格的两行结构对齐；IP 取 `status.podIP`，未上报显示 `-`；`k8s.v1.cni.cncf.io/networks-status` 里的其余地址不新增列，而是以「+N」徽标承载在 IP 之后，悬停逐条列出，IP 本身的文本只含主地址（不含徽标）。两行各自带稳定句柄（项目与 IP 可分别读取），不是把两者拼成一个字符串。GPU 用量以卡数显示（可带小数）、GPU 显存按 B/KiB/MiB/GiB 显示；CPU 低于 1 核按毫核、内存按 B/KiB/MiB/GiB；某个容器组没有该指标时显示 `-` 而不是 0（未采集与空闲是两件事），监控接口整体失败时列表照常可用，并在表格上方说明四个指标都不可用。初始化容器按其 `initContainerStatuses` 的 `terminated.exitCode === 0` 计为就绪（不再永远显示未就绪）。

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
2. 读取表头，逐列核对名称/项目 · 容器组 IP/GPU 用量/GPU 显存用量/CPU/内存六列
3. 确认没有「容器」「创建时间」「状态」三列，也没有独立的「项目」与「容器组 IP」两列
4. 读取「项目 / 容器组 IP」单元格：确认项目在上、IP 在下，且两者同属一个单元格
5. 取该单元格里的容器组 IP，与该容器组对象的 status.podIP 比对；若该容器组有多个地址，确认主地址文本不含徽标、徽标数字等于其余地址数
6. 读取名称单元格的第二行：状态徽标、kubectl 原因（有则显示）与创建时间（未运行的显示原因）
7. 核对名称旁的「就绪数/总数」徽标与容器组状态一致
8. 逐列核对 GPU 用量、GPU 显存、CPU、内存：有值的与监控接口的当前值比对，无序列的必须为 "-"
9. finally 不做写入，用例只读

## 期望结果

- 六列全部存在，顺序为 名称/项目 · 容器组 IP/GPU 用量/GPU 显存用量/CPU/内存
- 表头没有「容器」「创建时间」「状态」：三者都在名称单元格
- 「项目 / 容器组 IP」单元格为两行：项目在上、IP 在下，二者在同一个单元格内且各有稳定句柄
- 名称第二行是中文状态徽标，未就绪的容器组附带 kubectl 原因（如 CrashLoopBackOff），不出现英文阶段枚举
- 容器组 IP 与 status.podIP 一致；未上报时为 "-"，不是空串；多地址时主地址单元格文本只含主 IP
- GPU 用量以卡数、GPU 显存/内存按 B/KiB/MiB/GiB、CPU 低于 1 核按毫核显示；未上报为 "-"，不得显示 0
- 名称旁的计数为「就绪数/总数」，初始化容器按 initContainerStatuses 的退出码 0 计为就绪

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
