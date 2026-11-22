# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07 集群项目详情 · 四个写入口（编辑信息/项目配额/默认配额/删除）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `namespace-detail`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces/tc-e2e-nsdetail`
- **需求**: `prd/kube-frontend/cluster-management/namespace-detail.md`

## 产品功能

写入口：编辑信息（merge-patch 两个注解）、编辑项目配额（PATCH/POST spec.hard）、编辑默认容器配额（PUT 保留其它 limits 条目）、删除（输入名称确认，system-workspace 不渲染）；写入口按 IAM 自评门控并 fail open。

### 关联需求

- `prd/kube-frontend/cluster-management/namespace-detail.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-09** — 已知当前账号有写权限，当点击「编辑信息」，则弹窗只改别名与描述，提交为 merge-patch 且只写 `kubesphere.io/alias-name` 与 `kubesphere.io/description`（清空的字段以 `null` 发送以真正移除），不触碰标签与其它注解；保存后标题与列表同步更新，失败时弹窗保留输入并显示原因。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-10** — 已知项目有或没有 ResourceQuota，当点击「编辑项目配额」，则弹窗编辑 `spec.hard`：已存在配额时 PATCH 该对象（不新建第二个，否则 Kubernetes 取交集会静默收紧所有上限），不存在时创建；留空表示**移除**该上限而不是设为 0；保存后配额页签重新读取。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-11** — 已知项目有或没有 LimitRange，当点击「编辑默认容器配额」，则弹窗编辑 `Container` 条目的默认预留与默认上限；保存时**保留 `spec.limits` 里的其它条目**（如 `Pod` 或厂商资源），只合并这四个（加 GPU）键；已存在时以 PUT 带 `resourceVersion` 写入（列表字段用 merge-patch 会被整体替换），不存在时创建；留空表示移除该键。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-12** — 已知项目不属于 `system-workspace`，当点击「删除」，则二次确认要求输入项目名，确认后删除命名空间并回到项目列表；`system-workspace` 下的项目不渲染删除入口（删掉会带走集群的 ingress 或 cert-manager）。写入口按 IAM `selfsubjectaccessreviews` 门控：只有明确的 `false` 隐藏入口，检查失败（旧后端 404/405）**fail open**，不因一次网络抖动拿走已授权的动作；没有写权限时信息栏给出一句原因。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-13** — 已知项目在成员集群上，当打开配额与限额，则从 `/api/clusters/<c>/v1/namespaces/<ns>/{resourcequotas,limitranges}` 读取（kapis resources 代理对这两个资源返回 404 `resource is not supported`），读到真实对象；读取确实失败时该区块显示「不可用」，与「没有配额」分开。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-14** — 已知集群未就绪，当访问本页，则由集群作用域路由层**整页接管**（显示「等待集群加入」），页面本身不挂载、不在页内再实现一套等待视图。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/namespace-detail.md`](../../../../design/kube-frontend/cluster-management/namespace-detail.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/namespace-detail.md`](../../../../prd/kube-frontend/cluster-management/namespace-detail.md)，与用例的 `story` 对应；改需求即改这里。

### US2 - 在项目详情里完成管理动作 (Priority: P1)

作为 **集群管理员**，我希望 **在这个页面上改别名/描述、改项目配额、改默认容器配额、删除项目**，以便 **不必为了一个额度调整切到别的控制台**。

**Independent Test**：改别名后标题与列表都变；给项目加 `requests.cpu=2` 后配额页签出现该行与用量条；给没有 LimitRange 的项目设置默认 request/limit 后 `kubectl get limitrange` 能看到 `Container` 条目；删除一个临时项目后回到列表且对象消失。

## 前置与配置

- 已登录为可创建命名空间的账号
- 用例自建唯一临时命名空间 tc-e2e-nsdetail-<随机>，并预置一个含 Pod 条目的 LimitRange

## 测试步骤

1. 用 API 创建临时命名空间（带 alias/description 注解）与一个含 Pod 条目的 LimitRange
2. 打开详情，点「编辑信息」，改别名后提交，回读注解
3. 点「编辑项目配额」，填 requests.cpu=2 后提交，回读 ResourceQuota 的 spec.hard
4. 点「编辑默认容器配额」，填 CPU 上限与内存上限后提交，回读 LimitRange
5. 点「删除」，输入项目名确认，回读命名空间 404
6. 打开一个 system-workspace 下的项目，核对没有删除入口

## 期望结果

- 改别名后命名空间注解 kubesphere.io/alias-name 等于新值，description 未变
- 项目配额保存后 spec.hard 含 requests.cpu=2；再次编辑时预填该值
- 默认容器配额保存后 Container 条目的 default 含新值，且原 Pod 条目仍在
- 删除后 GET 命名空间返回 404，页面回到项目列表
- system-workspace 的项目不渲染 namespace-detail:delete

## 失败排查

- 别名保存后描述被清空：发了整对象 PUT 而不是只发两个注解的 merge-patch
- 项目配额出现两个对象：没有复用已存在的 ResourceQuota 名
- 保存默认配额后 Pod 条目消失：用了 merge-patch（列表被整体替换）而不是 PUT
- 删除入口对 system-workspace 也出现：只按权限判断，漏了租户判断
- 写入口在网络抖动时消失：权限检查失败时没 fail open

## 产品改版后如何更新自动化

- 选择器：namespace-detail:edit-info、:delete、:no-write、:quota:edit-project、:quota:edit-default
- 表单提交按钮为 form 内 button[type=submit]；字段句柄为 form [data-field-key=<key>] input
