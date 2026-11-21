# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20 节点详情 · 容器组与事件页签的搜索框可一键清空

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

在页签里按名称筛容器组或事件后，不必逐字退格就能回到完整列表。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20** — 已知节点详情的「容器组」与「事件」页签都带搜索框，当在任一搜索框输入关键字，则出现带无障碍名称的清除按钮（中文「清除按名称搜索」/英文 Clear search by name），点击后输入框清空、按钮消失、列表恢复未过滤状态；清除按钮的可访问名随语言切换器变化，不固定为组件内置文案。两个页签的搜索框与页面级搜索框（如节点列表）使用同一个搜索组件，视觉与交互一致；其余列表页同样不出现「有搜索框但无法一键清空」的情况。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点、容器组与事件，节点上至少有一个容器组

## 测试步骤

1. 打开一个节点的详情，切到「容器组」页签
2. 在搜索框输入该节点某个容器组名称的一部分
3. 读取清除按钮的可访问名，点击它
4. 切到「事件」页签，重复输入与清除
5. 打开节点列表页，对页面级搜索框做同样的输入与清除
6. finally 不做写入，用例只读

## 期望结果

- 输入后搜索框右侧出现清除按钮，未输入时不出现
- 两个页签的清除按钮可访问名都是「清除按名称搜索」，随语言切换器变为 "Clear search by name"
- 点击后输入框为空、清除按钮消失、列表恢复未过滤状态
- 两个页签与节点列表页的搜索框为同一组件，外观与清除行为一致，不存在只能退格清空的搜索框

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
