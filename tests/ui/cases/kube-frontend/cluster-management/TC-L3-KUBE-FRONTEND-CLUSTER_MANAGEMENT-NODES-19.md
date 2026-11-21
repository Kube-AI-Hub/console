# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19 节点元数据 · 两列对齐与结构化值的折叠

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

一眼看出这个节点报了几张卡，而不必读 2877 个字符的 JSON。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19** — 已知节点的标签与注解值形态不一（布尔标志、短文本、单行 JSON、上千字符的对象或数组、逗号分隔的设备清单），当浏览「元数据」页签，则每行按两列对齐：左列是可读名称在上、原始键在下（等宽小字），右列是值。布尔与空值显示为「是 / 否 /（空）」。超过 120 字符或结构化的值折叠成一行摘要——对象显示「N 个字段」、数组与设备清单显示「N 项」——并提供「展开 / 收起」；展开后 JSON 以两空格缩进、多行、等宽字体呈现，最高 72 屏内滚动，不撑高整个页面。短文本原样显示、按字符换行，不横向溢出。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点；节点的注解里含 JSON 对象（设备清单类）

## 测试步骤

1. 打开节点详情「元数据」页签
2. 取标签区与注解区任意两行的值元素，比较其左边缘
3. 找到值长度超过 120 字符的注解行，读取其折叠态文案
4. 点击该行的「展开」，读取展开后的元素
5. 读取布尔类标签的值
6. finally 不做写入，用例只读

## 期望结果

- 同一区内各行值的左边缘一致（两列网格，不是逐行 flex-wrap）
- 长值折叠态是摘要（「N 个字段」或「N 项」），不是被截断的原文前缀
- 展开后是多行缩进的 JSON，且容器有高度上限、内部滚动
- 布尔与空值显示为「是 / 否 /（空）」，不是 true / false / 悬空等号
- 展开按钮在展开后变为「收起」

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
