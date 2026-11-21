# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14 节点详情 · 监控页签六组十九图与空态

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes/{node}`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

监控页签按 GPU / CPU 与负载 / 内存 / 磁盘 / 网络 / RDMA 六组展示十九张趋势图，多序列同图、单位正确、缺指标说明「未上报」。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14** — 已知节点详情有监控数据，当打开「监控」页签，则按 GPU / CPU 与负载 / 内存 / 磁盘 / 网络 / RDMA 六组展示十九张图表：GPU 组为 GPU 用量、GPU 显存用量、GPU 已分配、GPU 分配率、GPU 功耗、GPU 温度；CPU 与负载组为 CPU 使用率、平均负载、容器组；内存组为内存使用率；磁盘组为磁盘使用率、inode 使用率、磁盘 IOPS、磁盘吞吐；网络组为网络流量；RDMA 组为 RDMA 吞吐、RDMA 端口状态、RDMA 错误、RDMA 拥塞。同一量纲的多条曲线画在同一张图（平均负载为 1/5/15 分钟三条线，磁盘 IOPS 与吞吐各为读/写两条线，网络与 RDMA 吞吐为发送/接收两条线），GPU 功耗与温度按卡各一条曲线且图例能认出是第几张卡。比率类显示为百分比，字节速率按 B/KiB/MiB/GiB 每秒显示，功耗与温度带 W/°C，IOPS 与卡数为计数。某指标在本节点没有序列时该图显示「本节点未上报该指标」，不画零值直线、不留空白；整页读取失败时只出现一个带重试的错误说明，不铺十九个错误。RDMA 的端口、错误与拥塞图注明是按节点汇总的 recording rule，不是每端口一条。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 已登录 admin，目标节点在基础范围且已上报监控；GPU 节点还需 gpu-agent 的卡级指标
- 记录节点名，用例只读，不产生任何写入

## 测试步骤

1. 打开节点详情，切到「监控」页签，断言出现六个组标题
2. 逐组核对图表标题，断言共十九张图
3. 读取平均负载图的图例，断言三条曲线且标签为 1 / 5 / 15 分钟
4. 在 GPU 节点上读取功耗与温度图的图例，断言条数等于该节点上报的卡数
5. 读取磁盘 IOPS、磁盘吞吐、网络流量、RDMA 吞吐的图例，断言各为两条（读/写、发送/接收）
6. 选一张有数据的图，断言其 SVG path 的 d 含 L 且点数大于 0
7. 找一个本节点未上报的指标（无 RDMA 节点取 RDMA 组任一张），断言该图显示「本节点未上报该指标」且不画零线
8. 三档视口 1024 / 1280 / 1600 核对网格收拢与页面无横向溢出

## 期望结果

- 六个组标题与十九张图全部渲染，顺序为 GPU、CPU 与负载、内存、磁盘、网络、RDMA
- 多序列图的图例条数等于该指标上报的序列数，同图共用一条时间轴
- 有数据的图画出曲线（path 含 L），不是空白也不是 0 直线
- 未上报的指标显示「本节点未上报该指标」，不出现 0 值直线
- 整页读取失败时只出现一个错误说明与一个重试入口
- 1024 / 1280 下网格收成一列，页面不横向溢出

## 失败排查

- 某组整组空白：先确认该指标在 Prometheus 有序列（用 nodes/<node> range query 直接请求），不要先怀疑前端
- 功耗/温度只有一条线：确认 gpu-agent 是否带 device_index 标签；缺该标签时按 uuid 分线
- RDMA 组全为未上报：确认集群已部署 cluster-ib-k8s-rules 且节点有 InfiniBand 端口

## 产品改版后如何更新自动化

- 句柄：node-detail:monitor、node-detail:monitor:group:<group>、node-detail:chart:<key>、node-detail:chart:<key>:empty
