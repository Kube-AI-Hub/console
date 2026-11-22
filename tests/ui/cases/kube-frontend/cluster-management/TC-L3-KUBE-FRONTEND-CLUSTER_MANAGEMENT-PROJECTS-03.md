# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03 项目列表 · GPU 用量与显存（集合路径）

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `projects`
- **入口**: `{BASE_URL}/kube-frontend/clusters/host/namespaces`
- **需求**: `prd/kube-frontend/cluster-management/projects.md`

## 产品功能

项目列表显示 GPU 用量与 GPU 显存两列，位于 CPU 之前。取值来自 monitoring 的 namespaces 集合路径。

### 关联需求

- `prd/kube-frontend/cluster-management/projects.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03** — 已知集群可访问监控接口，当打开项目列表，则显示「GPU 用量」与「GPU 显存用量」两列，位于 CPU 之前（与旧 console 的列序一致）。取值来自 `namespace_gpu_usage` / `namespace_gpu_memory_usage` 的**集合**路径 `/kapis/monitoring.kubesphere.io/v1alpha3/namespaces`（不是 `/cluster`，后者对这些指标返回 `results: null`）；GPU 用量以卡数、显存按 B/KiB/MiB/GiB 显示。某项目在该指标上没有序列时显示 `-`；有序列且值为 0 时显示 `0 卡`（真实零值，与未上报不同）。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/projects.md`](../../../../design/kube-frontend/cluster-management/projects.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/projects.md`](../../../../prd/kube-frontend/cluster-management/projects.md)，与用例的 `story` 对应；改需求即改这里。

### US1 - 看到集群里有哪些项目 (Priority: P1)

作为 **集群管理员**，我希望 **一次看到所有项目及其所属租户(企业空间)与资源用量**，以便 **确认归属关系并判断哪个项目在占用资源**。

**Independent Test**：打开项目页，核对名称集合与 `kubectl get ns` 一致，GPU/CPU/内存/容器组列与该项目的实际用量一致。

## 前置与配置

- 已登录，且有集群权限
- 集群可访问 monitoring.kubesphere.io

## 测试步骤

1. 用 API 读 /kapis/monitoring.kubesphere.io/v1alpha3/namespaces?metrics_filter=namespace_gpu_usage$|namespace_gpu_memory_usage$&last=true
2. 打开项目列表，读取表头顺序
3. 对比有序列的项目行与 API 返回
4. 找一个没有 GPU 序列的项目，读取它的两列

## 期望结果

- 表头有 GPU 用量与 GPU 显存用量，且都在 CPU 使用率之前
- 有序列的项目显示卡数与显存（如 12.1Gi）
- 没有序列的项目显示 "-"，不是 "0 卡"
- 有序列且值为 0 的项目显示 "0 卡"（真实零值与未上报可区分）

## 失败排查

- 全为 "-"：读了 /cluster 作用域，该作用域对这些指标返回 results:null
- 显存单位不对：按二进制单位换算

## 产品改版后如何更新自动化

- 句柄 projects:gpu:<name> / projects:gpuMemory:<name>
