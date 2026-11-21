# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26 节点详情 · 容器弹窗的端口、探针、生命周期与日志/终端入口

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

不离开节点详情就能回答「这个容器暴露什么、健康检查怎么配、为什么在重启」。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26** — 已知节点详情「容器组」页签，当展开某个容器组的容器列表（见 AC-…-NODES-30；同一份列表也作为弹窗内容供无展开槽位的宿主使用），则逐容器列出名称、镜像、状态、重启次数、端口、CPU 请求/上限、内存请求/上限与行操作。名称链到该容器自己的详情页（项目控制台的 `/pods/<pod>/containers/<container>`）；状态列在就绪徽标下补该容器自身的状态（运行中 / 等待中 / 已终止，或等待/终止的原始原因如 `CrashLoopBackOff`；`terminated` 且退出码 0 显示「已完成」），因为徽标只说「就绪/未就绪」，回答不了「为什么在重启」。端口按 `containerPort/protocol` 逗号连接，未声明显示 `-`。探针与生命周期各以一个可悬停的标签承载，浮层逐条列出处理器（`GET /health on port 8080 (HTTP)`、`Open socket on port 9000 (TCP)`、exec 命令）以及探针的初始延迟与超时。行操作提供「日志」（打开该容器的日志控制台）与「终端」（仅对 `running` 容器出现，其他状态不提供会必然失败的入口）。未声明资源显示 `-`，初始化容器排在最前并标注。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可读节点、容器组与容器日志，节点上至少有一个带端口与探针的容器

## 测试步骤

1. 打开一个运行中节点的详情，切到「容器组」页签，点开某个容器组的「容器」计数
2. 核对每行的名称、镜像、状态、重启次数、端口、CPU/内存请求与上限
3. 悬停探针标签，读取浮层里的处理器与初始延迟/超时
4. 悬停生命周期标签，读取 postStart / preStop 的处理器
5. 找一个处于等待或已终止状态的容器，确认它没有终端入口
6. 点击一个运行中容器的「日志」，确认日志控制台打开；关闭
7. 点击容器名称，确认跳转到该容器的详情页
8. finally 不做写入，用例只读

## 期望结果

- 端口按 containerPort/protocol 显示，多个用逗号连接，未声明显示 "-"
- 状态列在就绪徽标下显示该容器自身状态或原因；退出码 0 的已终止容器显示「已完成」
- 探针浮层逐条列出处理器（如 GET /health on port 8080 (HTTP)）与初始延迟、超时
- 生命周期浮层列出 postStart / preStop 与其处理器
- 日志按钮对每个容器存在；终端按钮只对运行中的容器存在
- 容器名称链到 /projects/<ns>/pods/<pod>/containers/<container>
- 初始化容器排在最前并标注，已完成的不再显示未就绪

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
