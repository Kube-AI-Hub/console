# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27 节点列表 · 标签列只显示运维分类标签并折叠

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/agent/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

运维分类标签可见，平台与驱动标签不占位。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27** — 已知节点带有几十个标签（`agent` 集群每节点 44–47 个），其中绝大多数由 Kubernetes、Node Feature Discovery 或设备插件写入，当浏览节点列表的「标签」列，则**只显示运维分类用的标签**：`kubernetes.io/`、`beta.kubernetes.io/`、`k8s.io/`、`feature.node.kubernetes.io/`、`node.kubernetes.io/`、`node-role.kubernetes.io/`、`topology.kubernetes.io/`、`volume.kubernetes.io/` 以及各加速卡厂商前缀（`nvidia.com/`、`amd.com/`、`huawei.com/`、`cambricon.com/`、`mthreads.com/`、`metax-tech.com/`）一律不显示；`xpu` / `xpu-vendor` / `xpu-model` 也不显示，因为「算力卡类型」列已经给出同一事实。其余标签（如 `vgpu=off`、`lubricant-demo/node-purpose=flash-next-training`）按原始键值显示。最多显示三个，超出折叠为「+N」按钮，按钮的可访问名为「还有 {N} 个标签」；点击后浮层**逐行列出全部**分类标签（包括已显示的那三个），每行是原始键（等宽字体）加值，面板内容超过可视高度时可滚动。一个分类标签都没有的节点显示「-」而不是空白单元格。列默认可见但可隐藏；因为列头承载筛选控件，该列不在窄屏自动收起（隐藏列会连带隐藏筛选），由表格横向滚动承载。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US6 - 查找节点并比较设备负载 (Priority: P1)

作为 **集群管理员**，我希望 **按状态、角色、厂商及型号查找节点并比较 GPU 与容器组负载**，以便 **在集群总览不变的情况下选择目标节点**。

**Independent Test**：搜索无匹配名称，统计仍与全局接口一致；组合筛选、分页与列显隐可恢复，指标与同次采样一致。

## 前置与配置

- 集群 `agent` 的节点带有业务标签（如 `lubricant-demo/node-purpose`、`vgpu`）与大量系统标签

## 测试步骤

1. 打开节点列表，定位「标签」列
2. 读取每个单元格的文本与其中的徽标
3. 打开「显示列」，隐藏再恢复「标签」列
4. 在 1024px 与 1280px 两个宽度下检查该列

## 期望结果

- 单元格只出现业务标签，不出现 `kubernetes.io/`、`feature.node.kubernetes.io/`、`nvidia.com/` 等前缀
- `xpu`、`xpu-vendor`、`xpu-model` 不出现（算力卡类型列已展示）
- 业务标签超过三个时折叠为「+N」，按钮可访问名为「还有 {N} 个标签」；点击后浮层逐行列出全部标签
- 没有业务标签的节点显示「-」
- 隐藏后不再出现，恢复后重新出现；1024px 以下该列自动收起

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
