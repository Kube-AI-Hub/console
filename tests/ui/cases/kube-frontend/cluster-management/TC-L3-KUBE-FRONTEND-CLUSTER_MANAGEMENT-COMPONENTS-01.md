# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01 系统组件 · 模块计数、三态状态与双时间列

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `components`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/components`
- **需求**: `prd/kube-frontend/cluster-management/components.md`

## 产品功能

系统组件列表按模块给出计数与异常数；状态分健康/异常/已停止三态，已停止不算异常且用中性色；运行时间与启动时间并存；异常优先。

### 关联需求

- `prd/kube-frontend/cluster-management/components.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/components.md`](../../../../prd/kube-frontend/cluster-management/components.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01** — 已知平台有多个组件，当打开系统组件页，则：

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/components.md`](../../../../design/kube-frontend/cluster-management/components.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/components.md`](../../../../prd/kube-frontend/cluster-management/components.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 一眼看出哪个模块里有不正常的组件 (Priority: P1)

作为 **集群管理员**，我希望 **打开页面就看到每个模块有几个组件、其中几个真的异常**，以便 **不必先猜该看哪一类**。
只含「已停止」组件的模块不显示。

**Independent Test**：打开系统组件页，六个模块块（加「全部组件」）各显示组件数；只有含**异常**组件的模块才显示异常数，

## 前置与配置

- 已登录，且有集群权限
- 平台有组件数据

## 测试步骤

1. 用 API 读取组件数量与各 namespace 的组件数，并按 healthyBackends/totalBackends 算出每类里 warning 的数量
2. 打开系统组件页，核对表头、模块块与行数
3. 逐个读取状态列，核对与 API 数字的对应关系
4. 读取运行时间与启动时间两列
5. 点击「监控」块，核对只显示该模块组件；点击「全部组件」恢复

## 期望结果

- 表头依次为 名称、状态、健康后端、运行时间、启动时间
- 每个已安装模块一块，块上数字等于该 namespace 的组件数
- 异常数只统计「异常」：totalBackends>0 且 healthyBackends<totalBackends 的组件；totalBackends==0 的「已停止」组件不计入异常数，该模块块不因它显示异常徽标
- 状态取值只有 健康 / 异常 / 已停止 三种；已停止的徽标为中性色（不含 danger/warning 类名）
- 默认排序为 异常 → 已停止 → 健康：存在异常组件时，第一行是异常而非已停止
- 运行时间显示为时长（天/小时/分钟），启动时间显示为绝对时刻
- 分类不改变集群范围，清除恢复全量

## 失败排查

- 列表为空说明裸数组响应没有被正确解析
- 模块块显示异常数但该模块没有 warning 组件：异常数把 stopped 也算进去了
- 已停止显示为红色：状态徽标的 tone 分支仍把 stopped 当 danger
- 顺序不对时看排序 rank 是否为 异常→已停止→健康
- 模块块缺失先看 status.configz 是否报告该模块未安装

## 产品改版后如何更新自动化

- 列变化时改 pages/cluster_management.py
