# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23 节点详情 · 物理显卡表与互联拓扑

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

不必数状态列就知道有没有卡掉线，也不必从四字母 token 反推哪条是高速连接。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23** — 已知节点详情「硬件」页签要回答「这台机器上是什么卡、怎么配的」，当浏览物理显卡表，则列与老 console 的显卡列表一致：序号、显卡 ID、状态、型号、NUMA 节点、厂商、模式、vGPU、核心（已分配/总量）、显存（已分配/总量）——共十列，不只显示前六列；显卡 ID 完整显示 36 字符，不截断成省略号（同一节点上两张卡只能靠它区分）。区块标题右侧显示健康汇总（如「8 / 8 正常」），与相邻的 RDMA 端口区块同一形态、同一右边缘对齐，读者不必数状态列就知道有没有卡掉线。显卡列表页（集群级）使用同一套列名，其中 NUMA 写「NUMA 节点」而不是「NUMA」，核心与显存带「已分配/总量」。节点内显卡互联拓扑按连接**速度等级**着色而非只印 token：NVLink（`NV*`）一种颜色、PCIe（`PIX`/`PXB`/`PHB` 及寒武纪 `H_B`/`SGL`/`MUL`、沐曦 `MLK*`）一种、跨 NUMA/插槽（`NODE`/`SYS`）一种、对角线自身一种，并配图例说明每种颜色代表什么。悬停任一行或列时十字高亮、其余淡出，点击设备名可锁定高亮；原始 token 保留在单元格里并作为 title，读者仍能与 `nvidia-smi topo -m` 对照。拓扑标题为「节点内显卡互联拓扑」，不写「GPU / NIC」——后者把矩阵里恰好出现的两类设备写进了标题，寒武纪或昇腾节点上会读着别扭。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点；节点上报了至少两张显卡

## 测试步骤

1. 打开该节点的详情，切到「硬件」页签
2. 读「物理显卡」区块的表头与首行
3. 读该区块标题右侧的汇总徽章
4. 量该徽章与相邻「RDMA 端口」区块徽章的右边缘
5. 滚到「节点内显卡互联拓扑」，读图例与任一单元格
6. 悬停任一行，读该行与其他行的透明度
7. 确认拓扑标题文本
8. finally 不做写入，用例只读

## 期望结果

- 表头为十列：序号、显卡 ID、状态、型号、NUMA 节点、厂商、模式、vGPU、核心（已分配/总量）、显存（已分配/总量）
- 显卡 ID 完整显示 36 字符，单元格内无省略号
- 标题右侧徽章为「健康数 / 总数 正常」形态
- 该徽章与 RDMA 区块徽章右边缘相差不超过 2px
- 图例列出 NVLink / PCIe / 跨桥 / 自身四种
- 单元格按连接类型着色，且显示原始 token
- 悬停行时该行透明度为 1、其他行为 0.4
- 拓扑标题为「节点内显卡互联拓扑」

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
