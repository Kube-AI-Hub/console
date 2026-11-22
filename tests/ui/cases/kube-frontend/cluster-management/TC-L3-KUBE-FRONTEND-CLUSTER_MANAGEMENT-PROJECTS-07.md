# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07 项目列表 · 状态/租户/别名列头筛选与类型页签合取

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

项目列表的三个列头筛选——状态（服务端 status 参数）、租户（下拉多选，服务端 labelSelector in (...)）、别名（客户端包含匹配）。租户条件与类型页签的选择器同时发送。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07** — 已知项目列表有多行，当使用列头筛选，则提供三个筛选：**状态**（Active / Terminating，作为 kapis `status` 查询参数发送，不是 `fieldSelector`——后者对未知键静默返回空表）、**租户(企业空间)**（下拉多选、可搜索，选项来自 `workspaces` 集合并附「未分配」一项，服务端发送 `kubesphere.io/workspace in (a,b)`，选「未分配」时发送 `!kubesphere.io/workspace` 且与具名租户互斥）、**别名**（文本，客户端包含匹配）。**租户筛选与类型页签的条件同时发送**：标签选择器是合取，`kubesphere.io/workspace!=system-workspace` 与 `kubesphere.io/workspace in (llm-apps)` 可以并存（mlu370 实测两者拼接返回与仅租户条件相同的 7 行），因此不能丢弃任一条件。筛选条件进入查询键；改变筛选回到第 1 页；「清除全部条件」同时清空搜索与三个筛选。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看到集群里有哪些项目 (Priority: P1)

作为 **集群管理员**，我希望 **一次看到所有项目及其所属租户(企业空间)与资源用量**，以便 **确认归属关系并判断哪个项目在占用资源**。

**Independent Test**：打开项目页，核对名称集合与 `kubectl get ns` 一致，GPU/CPU/内存/容器组列与该项目的实际用量一致。

## 前置与配置

- 已登录，且有集群权限
- 集群里至少有一个租户(企业空间)下有两个以上项目

## 测试步骤

1. 打开项目列表，展开「状态」列头筛选，选择「删除中」
2. 观察请求的查询串与列表结果
3. 清除状态筛选；展开「租户(企业空间)」列头筛选，勾选一个企业空间
4. 观察请求的 labelSelector
5. 清除筛选；在「别名」筛选里输入一个别名片段
6. 点「清除全部条件」

## 期望结果

- 状态筛选发出 status=Terminating（不是 fieldSelector），列表按该状态过滤
- 租户筛选发出 kubesphere.io/workspace in (<ws>)，且仍带类型页签的条件 kubesphere.io/workspace!=system-workspace
- 租户筛选的选项里有「未分配」，选择它时发出 !kubesphere.io/workspace，且与具名租户互斥
- 别名筛选只对当前页做包含匹配，清除后恢复
- 「清除全部条件」同时清空搜索与三个筛选，并回到第 1 页

## 失败排查

- 状态筛选无效：用了 fieldSelector，未知键会被静默忽略并返回全量
- 选中租户后系统项目仍出现：租户条件覆盖了类型页签的条件
- 租户筛选为空：workspace in (...) 拼写错误

## 产品改版后如何更新自动化

- 句柄 projects:filter:status / projects:filter:workspace / projects:filter:alias
