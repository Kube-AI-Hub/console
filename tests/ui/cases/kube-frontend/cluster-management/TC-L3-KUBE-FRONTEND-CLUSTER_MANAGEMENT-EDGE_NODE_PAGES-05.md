# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05 边缘节点列表 · 统计带口径

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `edge-node-pages`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/edgenodes`
- **需求**: `prd/kube-frontend/cluster-management/edge-node-pages.md`

## 产品功能

统计带按边缘选择器统计总数与健康率，不随列表筛选变化，也不借用常规节点的统计。

### 关联需求

- `prd/kube-frontend/cluster-management/edge-node-pages.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05** — 已知边缘节点列表顶部有统计带，则显示边缘节点总数与健康率（`healthy/total` 居中于环形，百分比在数值列只出现一次），有厂商时按厂商分组显示数量；统计口径是本集群的边缘节点集合，不随搜索/筛选变化，也不借用常规节点的统计；点击总数清除全部条件，点击厂商在厂商多选里切换；统计读取失败时显示错误与重试，未知值不显示为 0。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/edge-node-pages.md`](../../../../design/kube-frontend/cluster-management/edge-node-pages.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 判断边缘节点是否健康、还能放多少负载 (Priority: P1)

作为 **集群管理员**，我希望 **在列表里直接读到每台边缘节点的 CPU、内存与容器组用量，以及调度器已经分配出去的量**，以便 **不必逐台进详情才能发现某台快满了**。

**Independent Test**：列表显示 CPU/内存/容器组三列的百分比与「已用/总量」；CPU 与内存两列另有「已分配」一行；这些数值与同次监控响应一致。

## 前置与配置

- 已登录且集群至少有一个 edge 标签节点

## 测试步骤

1. 读取边缘节点集合，得到标签选择器返回的总数与健康数
2. 打开边缘节点列表，读取统计带的总数与健康率
3. 在搜索框输入一个不匹配任何节点的字符串
4. 再读统计带的总数与健康率
5. 点统计带的总数磁贴，确认搜索被清空

## 期望结果

- 只读断言

## 失败排查

- 统计显示全集群数字：stats 请求漏了 edge 选择器
- 统计随筛选变化：请求把 keyword/status 带进了 stats

## 产品改版后如何更新自动化

- 选择器：edgenodes:stats / data-stat-key=total / data-stat-key=health / edgenodes:health-ratio
