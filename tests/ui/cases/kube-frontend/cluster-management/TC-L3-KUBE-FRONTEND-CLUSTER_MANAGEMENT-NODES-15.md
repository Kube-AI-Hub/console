# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15 节点详情 · 监控页签共享时间范围与自动刷新

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes/{node}`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

十九张图共用页签顶部一套时间范围 / 自动刷新 / 刷新；自动刷新每 30 秒滚动窗口且不显示遮罩，手动刷新保留旧曲线并显示遮罩。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15** — 已知节点详情「监控」页签有十九张图表，当观察页签顶部，则只有一套时间范围、自动刷新与刷新控件，十九张图共用它，图内不再各自出现第二套。自动刷新默认开启、每 30 秒把滚动时间窗向前移动并重新读取；这一过程只让曲线平滑过渡，不出现刷新遮罩、不闪回骨架。点击「刷新」是一次读者发起的刷新，保留旧曲线并在其上显示遮罩，读取结束后遮罩消失。选择自定义时间范围时自动刷新不可用并就地说明原因；切回预设范围后可再次开启。浏览器标签页不可见时停止定时读取，回到前台立即更新一次。切换到其他页签再返回时，已选时间范围与自动刷新开关保持。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 已登录 admin，目标节点已上报监控
- 用例只读，不产生任何写入

## 测试步骤

1. 打开节点详情，切到「监控」页签
2. 断言顶部只有一个时间范围选择器、一个自动刷新按钮与一个刷新按钮，且没有任何图内再出现第二个时间范围选择器
3. 断言自动刷新按钮初始为按下状态（aria-pressed=true）
4. 读取当前图的时间轴右端与最新采样时间，等待超过 30 秒后再次读取，断言窗口右移且曲线出现新点
5. 在自动刷新期间观察图表容器，断言没有出现 :refreshing 遮罩节点
6. 点击「刷新」，断言旧曲线仍在且出现 :refreshing 遮罩，随后遮罩消失
7. 打开时间范围选择器选「自定义」，断言自动刷新按钮变为禁用且就地出现说明
8. 切回「最近 1 小时」，断言自动刷新可再次开启
9. 切到「运行状态」页签再切回「监控」，断言时间范围与自动刷新开关保持

## 期望结果

- 页签内只有一套控件；十九张图内不再各自出现时间范围选择器
- 自动刷新默认开启，每 30 秒推进滚动窗口并新增采样点，全程无遮罩
- 手动刷新保留旧曲线并显示遮罩，读取结束后遮罩消失
- 自定义区间下自动刷新禁用并说明原因，切回预设后可再开启
- 页签切换后时间范围与自动刷新开关不被重置
- 标签页不可见时停止定时读取，回到前台立即更新一次

## 失败排查

- 30 秒后窗口未移动：确认页面未被隐藏（Playwright 默认前台），且上一次读取已结束
- 自动刷新一直显示遮罩：检查是否把 isFetching 接到了 manualRefresh，自动 tick 不得置真
- 自定义区间后仍自动刷新：确认 range.kind 为 absolute 时 setAuto(false) 已执行

## 产品改版后如何更新自动化

- 句柄：node-detail:monitor:toolbar、node-detail:monitor:range、node-detail:monitor:auto-refresh、node-detail:monitor:refresh、node-detail:monitor:auto-fixed-hint、node-detail:chart:<key>:refreshing
