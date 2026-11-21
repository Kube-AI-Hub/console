# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22 节点事件 · 状态与时间列

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

一眼看出事件是刚发生的还是反复了很久，不必在两列之间换算。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22** — 已知节点详情「事件」页签的每一行都来自 Kubernetes 事件对象，当浏览列表，则状态列把事件的 `type` 显示为读者语言（`Normal` → 正常、`Warning` → 一般告警），不是原始枚举；`Warning` 用警示色、`Normal` 用常规色，两者不共用文案——事件的「一般告警」与节点条件的「告警」是不同概念，不能合并成一张表。已发生时间列同时回答「最近一次何时」与「持续多久、多频繁」：只发生一次时显示相对时间（如「3 分钟前」），重复发生时在同一格内追加一段（如「42 秒前（近 3 天发生 9 次）」），括号里的跨度按该事件首次发生到现在计算；次数不再单列，因为孤立的「× 9」说明不了这九次是发生在一天内还是一个月内。绝对时间放在单元格的 title 里，读者需要精确时刻时仍能取到。整张表不出现英文枚举（原因列的原始 token 除外，那是刻意保留的可检索值）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点与事件；节点上至少有一条事件

## 测试步骤

1. 打开该节点的详情，切到「事件」页签
2. 读取「状态」列任一单元格的文本
3. 读取「已发生时间」列同一行的文本，以及该单元格的 title
4. 找到一条重复发生的事件，读它的「已发生时间」
5. 确认列表里没有独立的「次数」列
6. 切换语言到英文，再读「状态」与「已发生时间」
7. finally 不做写入，用例只读

## 期望结果

- 状态列显示读者语言（正常 / 一般告警），不是 Normal / Warning 原始枚举
- Warning 用警示色、Normal 用常规色
- 只发生一次的事件显示相对时间（如「3 分钟前」）
- 重复发生的事件在同一格内追加「（近 N 天发生 M 次）」，M 与事件的 count 一致
- 单元格的 title 是绝对时间，格式为 YYYY-MM-DD HH:mm:ss
- 表头没有「次数」列
- 切到英文后状态与时间文案都变化，原始数据不变

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
