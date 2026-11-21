# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28 节点列表 · 标签筛选走服务端选择器

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/agent/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

按标签收窄列表，再对选中的机器做批量操作。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28** — 已知节点列表的「标签」列头有筛选控件（与「算力卡类型」「状态」「角色」列头同一形态、同一尺寸、同一激活色），当打开它，则选项来自该集群实际存在的分类标签键值对（与角色筛选一样按集群发现，不是固定清单），按有多少节点使用排序，可输入键名或值缩小范围，可多选。选择后的查询参数为 Kubernetes 标签选择器：**同一个键的多个值为 OR、不同键之间为 AND**，同一个键写成 `key in (v1,v2)` 而不是重复 `key=v1,key=v2`（后者是 AND，永远查不到）。例如同时选 `vgpu=off` 与 `vxpu=off` 得到 `…,vgpu in (off),vxpu in (off)`。筛选条件变化时回到第一页，并与「集群节点 / 控制平面节点 / 厂商」统计项互不覆盖：统计项点击按既有规则改写 role 与 vendor，标签条件保留。筛选后「全选」勾选的是**当前页**的行，选中的行数显示在批量操作旁；批量编辑污点等既有操作只作用于被选中的节点。清空标签筛选后列表恢复未过滤状态。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US6 - 查找节点并比较设备负载 (Priority: P1)

作为 **集群管理员**，我希望 **按状态、角色、厂商及型号查找节点并比较 GPU 与容器组负载**，以便 **在集群总览不变的情况下选择目标节点**。

**Independent Test**：搜索无匹配名称，统计仍与全局接口一致；组合筛选、分页与列显隐可恢复，指标与同次采样一致。

## 前置与配置

- 集群 `agent` 的节点带有业务标签，且至少一个标签只出现在部分节点上

## 测试步骤

1. 打开「标签」列头的筛选控件，读取选项
2. 选择只属于部分节点的标签，核对请求 URL 与列表行数
3. 再选另一个键的标签，核对选择器
4. 全选表头复选框，读取已选计数与批量操作可用性
5. 清除标签筛选

## 期望结果

- 控件位于「标签」列头，形态、尺寸与激活色与「算力卡类型」「状态」「角色」列头筛选一致
- 选项来自集群实际存在的业务标签，不含系统前缀，按使用节点数排序，可输入缩小范围
- 请求的 `labelSelector` 含 `key in (value)`；同一个键的多个值合并进同一个 `in (...)`（OR），不同键之间用逗号（AND）
- 列表行数与统计一致，改变条件回到第一页
- 全选后「已选 N 项」的 N 等于当前页行数，批量编辑污点可用
- 清除后列表恢复完整

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
