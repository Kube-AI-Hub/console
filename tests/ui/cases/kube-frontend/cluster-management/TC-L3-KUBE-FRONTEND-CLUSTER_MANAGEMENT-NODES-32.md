# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32 节点详情 · 容器组页签的项目与状态筛选

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

在这台机器上只看某个项目、或只看不正常的容器组。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32** — 已知节点详情「容器组」页签列出该节点的容器组，当观察列表工具栏，则「项目」与「状态」两个筛选控件在搜索框旁；「项目」的选项来自**该节点当前容器组实际所属的项目**（按名称排序，可输入缩小范围，不是集群全部项目），「状态」的选项为容器组自身的三个状态（运行中 / 等待中 / 已终止），选中后列表只保留匹配的行并回到第一页。筛选在已读取的该节点列表上生效，不发起额外请求；切换节点或页签时两个筛选回到「全部」。筛选后无结果时显示「没有匹配」的空态（可一键清空筛选与搜索），不是「没有数据」。标签为中文并随语言切换器变化；控件带稳定句柄供自动化选择。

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
2. 观察工具栏，确认搜索框旁有「项目」与「状态」两个筛选控件
3. 打开「项目」，读取选项集合，选择一个项目
4. 打开「状态」，选择「已终止」
5. 再输入一个不可能匹配的名称，观察空态
6. 点击清空，观察列表恢复
7. 切换节点后再回到该页签
8. finally 不做写入，用例只读

## 期望结果

- 「项目」的选项只包含本节点容器组实际所属的项目，按名称排序，可输入缩小范围
- 「状态」的选项为运行中 / 等待中 / 已终止三个，与列表状态列的用词一致
- 选中后列表只保留匹配的行，并回到第一页；不发起额外的列表请求
- 无匹配时显示「没有匹配」的空态而不是「没有数据」，并提供清空搜索与筛选的入口
- 切换节点或页签后两个筛选回到「全部」

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
