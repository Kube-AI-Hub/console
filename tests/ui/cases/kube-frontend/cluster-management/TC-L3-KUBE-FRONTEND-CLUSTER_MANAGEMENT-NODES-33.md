# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33 节点列表 · 健康比例格把比值放在值列、百分比放在环内

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

节点上万时健康格仍然可读。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33** — 已知节点列表与边缘节点列表的统计带各有一个健康指标，当浏览该格，则名称显示「健康比例」，名称下方的值显示比值 `healthy / total`（如 `1 / 1`），环图中心显示百分比（如 `100%`）。环内文字不超过四个字符，节点规模从个位数到上万个时都不溢出、不需要缩小字号。指标保持只读，悬停时浮层用一句话说明「N / M 健康」与百分比。两个页面的该格形态一致，也与显卡列表的健康比例格一致。集群没有该口径的节点（`total` 为 0）时显示图标而不是画一个空环，值为 `-`。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US6 - 查找节点并比较设备负载 (Priority: P1)

作为 **集群管理员**，我希望 **按状态、角色、厂商及型号查找节点并比较 GPU 与容器组负载**，以便 **在集群总览不变的情况下选择目标节点**。

**Independent Test**：搜索无匹配名称，统计仍与全局接口一致；组合筛选、分页与列显隐可恢复，指标与同次采样一致。

## 前置与配置

- 集群至少有一个节点

## 测试步骤

1. 打开节点列表，读取健康格的标签、值列与环内文字
2. 打开边缘节点列表，读取同一格
3. 用模拟的大数量（如 healthy=9999, total=10000）核对环内文字长度

## 期望结果

- 标签为「健康比例」，与显卡列表同名
- 值列是比值 `healthy / total`，不是百分比
- 环内是百分比，不超过四个字符
- 环内文字不溢出 40px 环，也不需要缩小字号
- 两个页面形态一致
- total 为 0 时显示图标而不是空环

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
