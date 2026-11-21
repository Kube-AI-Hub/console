# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24 成员集群的节点污点可以从控制台写入

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

在成员集群的节点上清空污点，和 host 集群一样能保存，而不是得到一条「平台不支持」的提示。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24** — 已知节点属于成员集群（例如 `agent`），当在节点详情或列表里增删污点并提交，则请求发往该成员集群的 core 组成员形态 `/api/clusters/<cluster>/v1/nodes/<name>`（host 集群仍为 `/api/v1/nodes/<name>`），携带该节点自己的 `resourceVersion` 做 merge patch，成功后节点 `spec.taints` 与提交内容一致、提示更新数量并刷新。控制台服务端把 `/kube-frontend/api/clusters/...` 与 `/kube-frontend/api/v1/...` 一样转发给 ks-apiserver，不落到前端静态资源或 SPA 外壳——否则浏览器会把 `index.html` 当 JSON 解析并报「Not Found」，而服务端其实能完成这次写入。写入失败时按节点名列出真实原因，不再出现「成员集群的节点无法从控制台写入」这类平台限制提示，因为该限制不存在。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

### US9 - 一次给多个节点加同样的污点 (Priority: P2)

作为 **集群管理员**，我希望 **勾选多个节点后一次编辑它们的污点**，以便 **在维护一批机器时不必逐台打开详情页重复操作**。

**Independent Test**：勾选两个节点打开「编辑污点」，在公共污点里加一条并提交，两个节点的 `spec.taints` 都出现该污点；只改其中一个节点的独有污点，另一个节点不被写入。

## 前置与配置

- 环境至少有一个成员集群（非 host），其上有节点；当前账号可写该节点
- 该节点当前至少有一条污点

## 测试步骤

1. 记录该节点当前的 spec.taints 与 resourceVersion
2. 打开该成员集群的节点详情「元数据」页签，点「编辑污点」
3. 删除全部污点行并提交
4. 读取结果提示，再直接读取该节点的 spec.taints
5. 打开 DevTools 网络面板或核对请求路径，确认写入落在成员集群
6. finally 恢复步骤 1 记录的污点

## 期望结果

- 写入请求发往 /api/clusters/<cluster>/v1/nodes/<name>（host 集群为 /api/v1/nodes/<name>），带该节点自己的 resourceVersion
- 请求返回 200，提示「已更新 1 个节点」
- 节点的 spec.taints 变为空（或与提交内容一致）
- 不出现「成员集群的节点无法从控制台写入」这类提示
- 控制台把 /kube-frontend/api/clusters/... 转发给 ks-apiserver，不返回 index.html

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 步骤文案改 `specs/`；选择器改 `pages/`
