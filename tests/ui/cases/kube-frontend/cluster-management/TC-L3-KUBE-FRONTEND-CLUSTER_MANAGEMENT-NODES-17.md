# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17 节点详情 · 元数据页签的标签、污点与注解

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

从几十条标签里快速找到需要的那条，并看懂污点对调度的影响。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17** — 已知节点带有标签、污点与注解，当打开节点详情「元数据」页签，则按标签、污点、注解三个区块展示。标签与注解各自带计数、搜索框与空态：搜索同时匹配原始键、值与友好名（例如输入「控制平面」能找到 `node-role.kubernetes.io/control-plane`），无匹配时说明没有匹配「{查询}」的条目，而不是显示成空列表。Kubernetes 自己写入的常见键显示为「友好名称（原始键）」——友好名在前、原始键随后以等宽字体呈现并作为 title，未知键只显示原始键本身（不臆造名称）；标签、注解与污点三处用同一张映射表，同一个键不会在不同区块里叫法不同。布尔与空值显示为「是 / 否 / （空）」而不是 `=true` 或悬空等号。标签区提供「编辑标签」入口，注解区只读并说明原因。深色与浅色主题下三区块的键值都可读。**编辑标签对话框与编辑污点对话框同形**：按行编辑，每行的键与值各占一半、撑满编辑器宽度，右侧是删除按钮，列表下方是「添加标签」，重复的键在行下标红并指出是哪个键，且重复时提交被拒；键是组合框，可以自由输入，也可以从有可读名的常见键里搜索并选择，候选项以「可读名称 + 原始键」两行展示；有值时字段内右侧提供「清除键」按钮；删除的标签以 `null` 写入（merge patch 的「不出现」是保留）；提交前本地校验键与值的语法并指出违规的那一项。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点；节点带有标签与注解，且至少有一个污点

## 测试步骤

1. 打开一个节点的详情，切到「元数据」页签
2. 读取页签名，确认是「元数据」而不是「标签与污点」
3. 在标签搜索框输入一个已知键的片段，再输入一个只出现在值里的片段
4. 清空搜索，核对含 role 的标签显示为「友好名称（原始键）」形式
5. 输入一个不存在的串，读取无匹配文案
6. 读取污点表格的表头与三种 Effect 的中文
7. 读取常见污点（如 memory-pressure）行的键列，确认可读名与原始键都在
8. 读取注解区，确认有列表与搜索框、且没有编辑入口
9. finally 不做写入，用例只读

## 期望结果

- 三个区块都在：标签、污点、注解
- 搜索同时匹配键与值；无匹配时说明没有匹配「{查询}」的条目，不显示空列表
- 已知键显示友好名加原始键，未知键只显示原始键
- 布尔与空值显示为「是 / 否 /（空）」，不是 `=true` 或悬空等号
- 污点表格有键、值、Effect 三列，Effect 显示中文
- 污点行的键列与标签行同构：可读名在上、原始键在下（等宽小字）
- 注解区只读，没有编辑按钮

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 句柄：node-detail:tab:metadata、node-metadata:labels/taints/annotations、node-detail:edit-labels、node-metadata-edit:labels、node-labels:editor、node-labels:row:<i>、node-labels:key:<i>（含 :clear）、node-labels:add
- 标签编辑器与污点编辑器同形：键与值各占行宽一半（min-w-[10rem] flex-1），删除按钮在行尾，添加按钮在列表下方
- 断言宽度用 getBoundingClientRect：键与值宽度相等、两者加删除按钮等于行宽，不靠截图目测
