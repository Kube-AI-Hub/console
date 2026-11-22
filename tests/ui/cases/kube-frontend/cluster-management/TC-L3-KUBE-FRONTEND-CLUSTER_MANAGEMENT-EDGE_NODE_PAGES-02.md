# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02 边缘节点列表 · 搜索筛选分页与列显隐

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `edge-node-pages`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/edgenodes`
- **需求**: `prd/kube-frontend/cluster-management/edge-node-pages.md`

## 产品功能

搜索、状态筛选、排序、分页与列显隐都由服务端执行并回到第一页。

### 关联需求

- `prd/kube-frontend/cluster-management/edge-node-pages.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02** — 已知边缘节点列表有数据，当在搜索框输入名称或 IP 片段，则列表由服务端按 `name` 过滤并回到第一页；当在状态列头选择「运行中/告警/无法调度」，则列表由服务端按 `status` 过滤；排序按名称或创建时间切换升降序；分页档位为 10/20/50/100，翻页与跳页请求携带对应 `page`/`limit`；条件变化回到第一页；筛选有单独清除与「清除全部条件」；列显隐可隐藏并恢复，名称列与行操作列不可隐藏；1024/1280/1600 下横向滚动限于表格，不撑宽页面。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/edge-node-pages.md`](../../../../design/kube-frontend/cluster-management/edge-node-pages.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 找到可能间歇在线的边缘节点 (Priority: P1)

作为 **集群管理员**，我希望 **在一个列表里看到本集群的边缘节点**，以便 **不必先怀疑它们为什么不在常规节点列表里**。

**Independent Test**：打开边缘节点页，行数等于带 `node-role.kubernetes.io/edge` 标签且属于本集群的节点数；点击名称进入详情并看到运行状态。

## 前置与配置

- 已登录且集群至少有一个 edge 标签节点

## 测试步骤

1. 打开边缘节点列表，等待首屏就绪
2. 在搜索框输入现有节点名的一段，核对请求带 name 且页码回到 1
3. 清空搜索，在状态列头选择「运行中」，核对请求带 status=running
4. 点击名称列头两次，核对升序与降序各发一次请求
5. 切到每页 100，核对请求 limit=100
6. 打开显示列，隐藏创建时间列，确认列消失后重置恢复

## 期望结果

- 只读断言，不改动任何对象

## 失败排查

- 条件变化没有请求：查询键漏了该参数，或组件从缓存直接返回（核对行集合是否真的变了）
- 表格撑宽页面：容器缺 min-w-0

## 产品改版后如何更新自动化

- 选择器：edgenodes:search / edgenodes:filter:status / edgenodes:columns
