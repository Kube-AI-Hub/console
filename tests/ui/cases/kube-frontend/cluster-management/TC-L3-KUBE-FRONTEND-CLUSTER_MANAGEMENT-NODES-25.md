# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25 节点详情 · 容器组页签的每行趋势

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

从一个读数看出这个容器组是刚开始吃资源，还是长期如此。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25** — 已知节点详情「容器组」页签有监控数据，当浏览列表，则 GPU 用量、GPU 显存用量、CPU、内存四个指标单元格各自在数值下方带一条该容器组的迷你趋势，四条曲线固定覆盖最近 1 小时。**页签内不提供时间范围控件**——上方没有一套档位按钮，行内也没有第二个选择器；曲线是读数的补充说明，不随读者选择的周期变化，换周期看趋势属于「监控」页签（那里有覆盖整页的时间范围）。理由是一个列表上方的周期选择器会被读成「筛选这些行」，而它只影响四张 40px 的小图，是全页签唯一不作用于列表的控件；旧 console 的卡片同样只有一段固定窗口。趋势只读取当前页可见的容器组（`resources_filter` 限定到本页），不按整节点拉取；某容器组在某指标上没有序列时该格不画曲线、也不画零值直线（未上报不是 0）。窗口起止在切换节点时解析一次，不随渲染次数变化，因此同一页面停留期间不会重复请求。趋势读取失败与当前值读取失败合并为同一句「监控不可用」，列表与已加载的当前值仍然保留。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点与容器组，节点上有容器组，且该集群监控接口可用

## 测试步骤

1. 打开一个运行中节点的详情，切到「容器组」页签
2. 确认表格上方与行内都没有时间范围控件
3. 逐行核对 GPU 用量/GPU 显存/CPU/内存四格：有数值的格下方应有曲线，无序列的格不应出现曲线
4. 量一条曲线的高度，确认行内趋势是紧凑尺寸而不是整块图表
5. 多次刷新列表，确认曲线不会每次渲染都重新请求
6. 拦截或断开监控接口后刷新，观察列表与提示
7. finally 不做写入，用例只读

## 期望结果

- 页签内没有时间范围控件：曲线固定覆盖最近 1 小时，换周期看趋势属于「监控」页签
- 有序列的指标格下方有曲线；无序列的格没有曲线，也没有零值直线
- 行内曲线高度明显小于监控页的图表（约 40px 量级），不撑高整行
- 同一节点、同一页数据只发起一次趋势读取；窗口起止不随渲染次数变化
- 监控接口失败时列表仍显示，四列显示 "-"，顶部出现「监控不可用」说明

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
