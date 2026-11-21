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

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18** — 已知节点详情与节点列表都能编辑污点，则两处打开的是同一个对话框：按行编辑键、值、Effect，可增删行，重复的键与 Effect 组合在提交前标红并说明，提交后按每个节点自己的 `resourceVersion` 写入，失败按节点名列出。键字段是组合框而非下拉选择：可以自由输入任意键（如 `dedicated`），也可以从候选里搜索并选择 Kubernetes 内置的污点键；候选项以「可读名称 + 原始键」两行展示，选中后写入的是原始键，搜索同时匹配可读名称与原始键（输入「云厂商」能找到 `node.cloudprovider.kubernetes.io/uninitialized`）；候选只含运维可以手动添加的键（`node-role.*` 与 `uninitialized`），由控制器或 kubelet 按节点状态写入的键（`unschedulable`、`not-ready`、`unreachable`、`memory-pressure`、`disk-pressure`、`pid-pressure`、`network-unavailable`）不再作为候选；字段已有值时打开候选仍列出全部选项，不被自身内容过滤掉。字段有值时右侧出现带无障碍名称的「清除键」按钮（与搜索框同一个控件形态），点击后键清空、按钮消失、候选列表保持展开以便直接选下一个，不需要逐字退格 40 个字符。候选列表内容超过可视高度时可滚动——包括对话框打开、页面滚动被锁定的情况：鼠标滚轮与触摸滚动都作用在列表本身，到列表末尾不会滚动背后的页面。Effect 下拉在 176px 宽的字段里也单行显示，长文案改为省略而不是折成两行。三种 Effect 显示为：`NoSchedule` → 拒绝调度（仅限新 Pod）、`PreferNoSchedule` → 尽量不调度（软性限制）、`NoExecute` → 禁止运行并驱逐；每种在列表与编辑器中都带一句说明，讲清「已经在这个节点上运行的容器组会怎样」。值字段在下方给一行帮助：键是内置键且其值不是自由文本时，空值提示「应填 {value}」并说明缺了会怎样（`node.cloudprovider.kubernetes.io/uninitialized` 应填 `true`，缺了云控制器不会匹配），已填对则改为确认；值是 `true` / `false` 时说明其可读含义（是 / 否）并保留原始字符串；键与值都没有约定时不给提示，避免每行多一句废话。帮助行通过 `aria-describedby` 关联到值输入框。键是受控键时，帮助行改为警示语气（警示色 + `role="alert"`），`unschedulable` 指向「停止调度」操作，其余说明由节点控制器或 kubelet 按实际状态写入、手动添加会在几秒内被清除；提交时若任一节点仍含受控键则整批拒绝并说明是哪条、属于哪个节点，而不是先写入再被控制器回滚。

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
6. 在键字段输入任意字符串（如 dedicated），确认可以输入
7. 点开键字段的候选列表，读取某一项的可读名与原始键，再输入「内存」过滤
8. 选择一项候选，读取写入的键
9. 在键字段有值时点击「清除键」按钮，读取键值与候选列表状态
10. 把鼠标移到候选列表上滚动滚轮，读取列表的 scrollTop
11. 关闭对话框，不做写入

## 期望结果

- 详情页与列表页打开同一个对话框，句柄为 node-taints-bulk:surface
- {'Effect 触发器为 white-space': 'nowrap，长文案不折成两行'}
- 三个 Effect 为：拒绝调度（仅限新 Pod）、尽量不调度（软性限制）、禁止运行并驱逐
- 每种 Effect 有一句说明，讲清已经在运行的容器组会怎样
- 键字段是组合框（role=combobox），既能自由输入也能从候选里选
- 候选项以「可读名称 + 原始键」两行展示；按可读名过滤能找到对应项
- 选中候选后键字段写入的是原始键（如 node.kubernetes.io/memory-pressure）
- 有值时出现带无障碍名称的「清除键」按钮；点击后键为空、按钮消失、候选列表保持展开
- 候选列表内容超出可视高度时，滚轮能把 scrollTop 从 0 滚到大于 0（对话框已锁定页面滚动的前提下）
- 选 `node.cloudprovider.kubernetes.io/uninitialized` 且值留空时，值字段下方提示应填 true 并说明缺了会怎样；填入 true 后提示改为确认
- 候选列表不含受控键（unschedulable、not-ready、unreachable、memory-pressure、disk-pressure、pid-pressure、network-unavailable）
- 手动输入 node.kubernetes.io/memory-pressure 时，值字段下方出现警示说明会在几秒内被清除
- 手动输入 node.kubernetes.io/unschedulable 时，提示指向「停止调度」操作
- 以受控键点「确认」时整批拒绝，并说明是哪条键、哪个节点
- 键为 dedicated、值为 true 时，值下方说明「是」并保留 true；值为 gpu 时值下方没有提示

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
