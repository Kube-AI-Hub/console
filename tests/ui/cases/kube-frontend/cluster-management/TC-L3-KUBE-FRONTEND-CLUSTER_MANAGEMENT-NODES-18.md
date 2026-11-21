# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18 节点详情与列表共用一个污点编辑器，Effect 单行且文案按影响写

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

在详情页加一条污点时，看到的是与列表页同一个编辑器，并且知道它会驱逐存量容器组。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18** — 已知节点详情与节点列表都能编辑污点，则两处打开的是同一个对话框：按行编辑键、值、Effect，可增删行，重复的键与 Effect 组合在提交前标红并说明，提交后按每个节点自己的 `resourceVersion` 写入，失败按节点名列出。Effect 下拉在 176px 宽的字段里也单行显示，长文案改为省略而不是折成两行。三种 Effect 显示为：`NoSchedule` → 拒绝调度（仅限新 Pod）、`PreferNoSchedule` → 尽量不调度（软性限制）、`NoExecute` → 禁止运行并驱逐；每种在列表与编辑器中都带一句说明，讲清「已经在这个节点上运行的容器组会怎样」。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

### US9 - 一次给多个节点加同样的污点 (Priority: P2)

作为 **集群管理员**，我希望 **勾选多个节点后一次编辑它们的污点**，以便 **在维护一批机器时不必逐台打开详情页重复操作**。

**Independent Test**：勾选两个节点打开「编辑污点」，在公共污点里加一条并提交，两个节点的 `spec.taints` 都出现该污点；只改其中一个节点的独有污点，另一个节点不被写入。

## 前置与配置

- 当前账号可写节点；节点存在

## 测试步骤

1. 打开节点详情「元数据」页签，点「编辑污点」
2. 核对对话框与列表页批量编辑污点打开的是同一个表面
3. 读取 Effect 下拉当前值的 computed white-space
4. 展开下拉，读取三个选项的中文
5. 读取任一 Effect 的说明文案
6. 关闭对话框，不做写入

## 期望结果

- 详情页与列表页打开同一个对话框，句柄为 node-taints-bulk:surface
- {'Effect 触发器为 white-space': 'nowrap，长文案不折成两行'}
- 三个 Effect 为：拒绝调度（仅限新 Pod）、尽量不调度（软性限制）、禁止运行并驱逐
- 每种 Effect 有一句说明，讲清已经在运行的容器组会怎样

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
