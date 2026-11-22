# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05 项目列表 · 名称与别名合并为「别名(名称)」

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

名称列显示「别名(名称)」，别名缺失时只显示名称；列表没有独立的别名列。这是旧 console 的 getDisplayNameNew。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05** — 已知项目设置了别名（`kubesphere.io/alias-name` 注解），当浏览项目列表，则**名称列**显示 `别名(名称)`（别名缺失时只显示名称），副行为描述；列表**没有**独立的「别名」列。名称列不可隐藏；别名可被搜索框匹配（客户端对当前页做包含匹配，因为别名在注解里、服务端没有对应过滤键）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看到集群里有哪些项目 (Priority: P1)

作为 **集群管理员**，我希望 **一次看到所有项目及其所属租户(企业空间)与资源用量**，以便 **确认归属关系并判断哪个项目在占用资源**。

**Independent Test**：打开项目页，核对名称集合与 `kubectl get ns` 一致，GPU/CPU/内存/容器组列与该项目的实际用量一致。

## 前置与配置

- 已登录，且有集群权限
- 至少有一个项目设置了 kubesphere.io/alias-name 注解

## 测试步骤

1. 用 API 找一个带别名注解的项目，记下注解值与名称
2. 打开项目列表，读取该项目的名称列
3. 找一个没有别名注解的项目，读取它的名称列
4. 读取表头，确认没有「别名」列
5. 在搜索框输入别名的一部分
6. 打开「显示列」，确认名称列不可隐藏

## 期望结果

- 有注解的项目名称列显示「别名(名称)」，两者在同一格
- 无注解的项目只显示名称
- 表头没有「别名」列
- 搜索别名片段能匹配到当前页的该项目（客户端包含匹配）
- 名称列在列选择器里不可隐藏

## 失败排查

- 只显示别名：丢了括号里的命名空间名，读者无法对应 kubectl get ns
- 仍有别名列：读的是旧实现
- 别名搜索无结果：搜索走了服务端 name 参数，而别名在注解里

## 产品改版后如何更新自动化

- 名称链接句柄 projects:link:<name>
