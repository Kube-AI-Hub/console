# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04 边缘节点列表 · 添加边缘节点与接入命令

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `edge-node-pages`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/edgenodes`
- **需求**: `prd/kube-frontend/cluster-management/edge-node-pages.md`

## 产品功能

添加边缘节点弹窗校验名称与内网 IP，成功后给出 keadm 命令与复制按钮；重名/重 IP 的错误落在对应字段。

### 关联需求

- `prd/kube-frontend/cluster-management/edge-node-pages.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04** — 已知当前账号对节点有 create 权限，当点「添加边缘节点」，则弹窗要求名称（小写字母/数字/内部连字符，≤63）与内网 IP（合法 IPv4），并可选择添加默认污点 `node-role.kubernetes.io/edge="":NoSchedule`；点「校验并取得命令」调用 `GET /kapis/edgeruntime.kubesphere.io/v1alpha1/nodes/join`，成功判据是响应体的 `status` 为 `Succeeded` 而不是 HTTP 码；成功后显示 keadm 命令与复制按钮，并说明命令执行后节点才会出现；重名或重 IP 时服务端的说明落在对应字段下且已输入的值保留；其他失败在弹窗内可重试；SSAR 明确拒绝 create nodes 时隐藏「添加边缘节点」入口，检查失败时保留入口。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/edge-node-pages.md`](../../../../design/kube-frontend/cluster-management/edge-node-pages.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/edge-node-pages.md`](../../../../prd/kube-frontend/cluster-management/edge-node-pages.md)，与用例的 `story` 对应；改需求即改这里。

### US4 - 把一台新机器接入为边缘节点 (Priority: P2)

作为 **集群管理员**，我希望 **在边缘节点页填名称与内网 IP 就取得在边缘机器上执行的接入命令**，以便 **不必去别的页面找接入入口**。

**Independent Test**：点「添加边缘节点」→ 填名称与 IP → 校验 → 弹窗显示 keadm 命令与复制按钮；重名或重 IP 时错误落在对应字段上且已输入的值保留；未执行命令前节点集合不变。

## 前置与配置

- 当前账号对节点有 create 权限
- 集群里已有一个边缘节点（用于制造重名与重 IP）

## 测试步骤

1. 打开边缘节点列表，点「添加边缘节点」
2. 不填名称提交，核对名称字段出现必填错误
3. 填入非法名称（大写或下划线），核对名称字段出现格式错误
4. 填入已存在的边缘节点名与它的内网 IP，提交
5. 核对名称字段显示服务端的「Node name … in use」，且两个输入值都保留
6. 把名称改为一个未被占用的值，提交
7. 核对出现命令文本域、复制按钮与「命令执行后才会出现」的说明
8. 关闭弹窗，回读节点集合确认数量未变

## 期望结果

- 不真正执行接入命令，也不在集群里留下节点

## 失败排查

- 提交后没有反应：join 端点 404/405（ks-apiserver 版本），或权限检查失败
- 错误显示为弹窗级而不是字段级：服务端 message 措辞变了，joinErrorField 没匹配上

## 产品改版后如何更新自动化

- 选择器：edgenodes:add / edgenodes:add:name / edgenodes:add:ip / edgenodes:add:submit / edgenodes:add:command
