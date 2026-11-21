# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29 节点列表 · 筛选项由服务端聚合，节点选择器服务端搜索

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/agent/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

大集群下打开节点列表不因聚合筛选项而卡死。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29** — 已知集群可能有上万个节点，当打开节点列表，则角色与标签的筛选项**不通过拉取全量节点在浏览器里聚合**：服务端的 `GET /nodes/stats` 在同一响应里返回 `roles` 与 `labels` 聚合（含每个取值的节点数），前端只读这一个请求。响应中的扁平数值（`total`/`healthy`/各厂商计数）形状不变，既有调用方读到的数字不受影响。聚合结果排序稳定，同一集群连续两次加载的顺序一致。facets 计算失败时降级为空选项，统计数字仍然正确显示。显卡列表页的「节点」筛选是服务端分页搜索：**打开面板即请求第一页**（50 条，按名称升序），读者立刻看到有哪些节点可选；输入关键词后按 `name` 重新查询同一页大小，不出现 `limit=-1` 的全量请求。请求只在面板打开时发出，面板关闭时不预取。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US6 - 查找节点并比较设备负载 (Priority: P1)

作为 **集群管理员**，我希望 **按状态、角色、厂商及型号查找节点并比较 GPU 与容器组负载**，以便 **在集群总览不变的情况下选择目标节点**。

**Independent Test**：搜索无匹配名称，统计仍与全局接口一致；组合筛选、分页与列显隐可恢复，指标与同次采样一致。

## 前置与配置

- 集群至少有若干节点，其中部分带业务标签与自定义角色

## 测试步骤

1. 打开节点列表，记录所有发往 /nodes 的请求
2. 打开「角色」与「标签」列头筛选，读取选项
3. 连续刷新两次，比较选项顺序
4. 打开显卡列表页，打开「节点」筛选，不输入任何内容
5. 输入部分节点名，读取出现的选项

## 期望结果

- 不存在 limit=-1 的 /nodes 请求；筛选项来自 /nodes/stats 的 roles 与 labels 字段
- /nodes/stats 同时含 total、healthy、厂商计数与 roles、labels，前四项形状与旧版一致
- 两次加载的选项顺序一致
- 显卡页打开节点筛选时即请求第一页（limit=50，不带 name），并列出节点选项
- 输入后请求带 name 参数且 limit 不是 -1
- 面板关闭时不预取节点选项

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
