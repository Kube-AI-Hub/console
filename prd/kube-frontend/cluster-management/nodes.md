# 节点列表（L3）

[子模块需求](./_index.md)

## 概述

集群节点列表与详情：查看状态、用量、节点资源，编辑标签与污点，并在近全屏弹窗连接节点终端。

## 用户故事

### US1 - 确认节点是否就绪、还剩多少资源 (Priority: P1)

作为 **集群管理员**，我希望 **一眼看到每个节点的就绪状态与可分配资源**，以便 **判断能否继续调度**。

**Independent Test**：打开节点页，核对状态徽章与 `kubectl get nodes` 的 STATUS 列一致。

### US2 - 弄清某个节点为什么不健康 (Priority: P1)

作为 **集群管理员**，我希望 **点开一个节点看到它的状态条件、可分配量与污点**，以便 **判断它为什么不可用、还能不能再调度上去**。

**Independent Test**：从列表点进节点详情，核对条件数、可分配量与节点对象一致。

### US3 - 让节点停止接收新容器组 (Priority: P1)

作为 **集群管理员**，我希望 **一键停止/恢复节点的调度**，以便 **在维护节点前不让新容器组落上去，而不必动 kubectl**。

**Independent Test**：对节点停止调度 → 回读 `spec.unschedulable` 为 true；启动调度 → 该字段不再为 true。

### US4 - 在目标节点直接排障 (Priority: P1)

作为 **有节点终端权限的管理员**，我希望 **从列表或详情打开节点 shell**，以便 **使用原生交互命令定位主机问题**。

**Independent Test**：连接后执行 hostname 与唯一 printf 标记，验证输出来自目标节点，调整视口后核对 stty size，关闭会话。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

### US6 - 查找节点并比较设备负载 (Priority: P1)

作为 **集群管理员**，我希望 **按状态、角色、厂商及型号查找节点并比较 GPU 与容器组负载**，以便 **在集群总览不变的情况下选择目标节点**。

**Independent Test**：搜索无匹配名称，统计仍与全局接口一致；组合筛选、分页与列显隐可恢复，指标与同次采样一致。

### US7 - 配置 vGPU 模式并确认处理结果 (Priority: P1)

作为 **集群管理员**，我希望 **查看和配置节点 vGPU 模式及参数**，以便 **经过风险确认后提交配置，并区分信号提交和实际完成**。

**Independent Test**：真实环境打开并取消；拦截写入验证参数、成功、失败、竞争请求、旧结果和超时，不切换生产节点模式。

### US8 - 不离开控制台获取新节点的加入方式 (Priority: P2)

作为 **集群管理员**，我希望 **在节点列表直接生成一条带有效期的加入命令**，以便 **新主机能加入集群，而不用自己拼 token 和 CA hash**。

**Independent Test**：有后端接口时打开弹窗看到 `kubeadm join` 命令与到期时间；后端 404 时看到明确的版本不支持说明；无权限时看到 403 原因。

### US9 - 一次给多个节点加同样的污点 (Priority: P2)

作为 **集群管理员**，我希望 **勾选多个节点后一次编辑它们的污点**，以便 **在维护一批机器时不必逐台打开详情页重复操作**。

**Independent Test**：勾选两个节点打开「编辑污点」，在公共污点里加一条并提交，两个节点的 `spec.taints` 都出现该污点；只改其中一个节点的独有污点，另一个节点不被写入。

## 验收场景

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-02** — 已知集群可访问节点监控接口，当打开节点列表，则显示「CPU 使用率」与「内存使用率」，取监控比率乘 100 并四舍五入；指标不可用时显示 `-`，真实零值显示 0%。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01** — 已知集群至少有一个节点，当打开节点页，则显示名称、状态、角色、CPU、内存五列，且状态为 Ready 或 NotReady。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-03** — 已知节点列表中有节点，当点击节点名称，则进入节点详情：显示状态、角色、kubelet 版本、内网 IP、操作系统镜像、内核、容器运行时与创建时间；「可分配 / 总量」按人类可读单位显示（CPU 为核、内存与存储为 GiB/TiB）；并列出全部状态条件、标签与污点；这些值与该节点对象一致。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-04** — 已知节点列表中有可调度节点，当对它执行「停止调度」，则该节点 `spec.unschedulable` 变为 `true`，状态列出现「已停止调度」，行操作变为「启动调度」；再执行「启动调度」，`spec.unschedulable` 不再为 `true`，徽标消失。详情提供相同操作，失败可见，写入针对当前集群。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05** — Ready 节点在列表行操作和详情提供「打开终端」，点击立即显示近全屏弹窗；真正收到远端输出后才启用输入。支持原始 ANSI、光标、Tab、历史和控制键，Esc 不关闭弹窗；1024/1280/1600 视口同步远端 PTY 行列，关闭或离开页面释放连接；无权限、启动失败、等待超时明确报错且可重连。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06** — 节点详情补充系统架构、操作系统类型、kube-proxy 与已上报的 GPU 信息，并展示全部扩展容量（GPU/RDMA 为数量，不换算为字节）。标签与污点编辑使用局部带版本写入；无效污点保留输入，取消不写入，NoExecute 风险明确。容器组按 spec.nodeName 过滤，事件按 Node 名称与类型过滤，监控展示该节点 CPU/内存/容器组趋势。列表支持刷新与每页条数。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-07** — 顶部显示非 edge 节点总数、控制面数量、健康率及厂商数量，统计始终为整个集群，不随列表条件变化；健康口径取 stats.healthy，不冒充 Ready 数量。失败有重试，未知不显示零。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-08** — 名称/IP 搜索、状态、角色、厂商多选 OR、型号包含筛选由服务端执行。条件变化回第一页，可单独清除和清除全部；工作节点包括无 worker 标签节点。复用 ai-kit ResourceList 与 Pagination，每页 10/20/50/100、翻页和跳页对齐其他列表。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-09** — 列表批量读取 GPU/显存、CPU/内存和容器组的比率及绝对量，GPU/CPU/内存分配量独立显示；显存 bytes 换算 GiB。显示厂商、型号、当前模式及相对整个基础范围时间中位数的 NTP 偏移；30 秒警告、120 秒危险。缺失或零分母显示 `-`，指标失败不阻断操作。名称和行操作不可隐藏，其余列可隐藏并恢复；1024/1280/1600 下横向滚动限于表格。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-12** — 已知节点列表，当点击「添加节点」，则调用 `POST /kapis/resources.kubesphere.io/v1alpha3/nodes/join-command`（默认 24h，可选 ttlHours）并在弹窗展示 `kubeadm join <server> --token <token> --discovery-token-ca-cert-hash sha256:<hash>`、到期时间与复制按钮；后端 404/405 显示「当前 ks-apiserver 版本不支持节点加入，需升级后端」，403 显示无权限，其他错误保留可重试；权限检查明确拒绝 create nodes 时隐藏「添加节点」入口（检查失败 fail-open）；命令不在 URL/日志中出现，弹窗关闭即丢弃。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10** — host GPU 节点提供设置 vGPU 模式及参数，NVIDIA 支持独占/MIG/HAMi-core、寒武纪支持独占/dynamic-smlu/env-share。数量为正整数，比例为有限正数，仅提交当前模式参数；未变化不重复提交。风险确认后提交，提交时禁用关闭；success=true 仅表示信号提交。三秒轮询最多五分钟，以新 desired/status 时间戳和参数判断结果，区分等待、处理中、完成、失败、外部请求和超时。403 或业务失败保留输入；member 禁用并由 API 拒绝写入。B200 仅只读与取消，所有模式写测试拦截模拟。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11** — 节点详情为紧凑身份侧栏与资源主栏；首屏展示节点 GPU/显存、CPU、内存、容器组与磁盘当前负载及可切换趋势，监控页展示全部趋势。Ready True 和压力类 False 为正常，Unknown 不误判健康；NTP 使用全局时间中位数。容量表展示全部资源的 Capacity、Allocatable、Requests、Limits，优先 status.allocated/allocatedLimits，仅 CPU/内存缺失时回退对应注解，分配率以 Allocatable 为分母并保留超过 100% 的事实。硬件页精确过滤当前节点的显卡与 RDMA 端口，展示传输类型、链路速率、后端健康和资源可用性；速率 bytes/s 转 Gb/s。拓扑分离 GPU/NIC 连接与 CPU/NUMA 亲和信息，用唯一 X 对角项识别设备，保留未知连接代码，点击高亮行列，无拓扑明确空态。详情复用已有 vGPU 配置弹窗，取消不写入；终端、调度、YAML、元数据及关联资源保留。1024/1280/1600 视口表格内部滚动，不撑宽页面。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-13** — 已知节点列表有可写权限，当勾选一个或多个节点并点击「编辑污点」，或从行操作菜单选择「编辑污点」，则打开批量污点弹窗：多选时上方为「公共污点」（所有选中节点共有的污点，修改写入全部节点）、下方为按节点折叠的「各节点独有污点」；单选时只有一份列表。每行由「键 / 值 / 效果（阻止调度 / 尽可能阻止调度 / 阻止调度并驱逐现有容器组）」组成，可增删行。提交前校验键非空、键与效果不重复；未变化的节点不写入；每个节点带自己的 `resourceVersion` 独立写入，冲突（409）或无权限（403）逐节点报告且不回滚已成功的节点；成功后提示更新数量并刷新列表。成员集群的节点写入被明确拒绝并说明原因（ks-apiserver core 组无成员集群形态），不静默写到主集群。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14** — 已知节点详情有监控数据，当打开「监控」页签，则按 GPU / CPU 与负载 / 内存 / 磁盘 / 网络 / RDMA 六组展示十九张图表：GPU 组为 GPU 用量、GPU 显存用量、GPU 已分配、GPU 分配率、GPU 功耗、GPU 温度；CPU 与负载组为 CPU 使用率、平均负载、容器组；内存组为内存使用率；磁盘组为磁盘使用率、inode 使用率、磁盘 IOPS、磁盘吞吐；网络组为网络流量；RDMA 组为 RDMA 吞吐、RDMA 端口状态、RDMA 错误、RDMA 拥塞。同一量纲的多条曲线画在同一张图（平均负载为 1/5/15 分钟三条线，磁盘 IOPS 与吞吐各为读/写两条线，网络与 RDMA 吞吐为发送/接收两条线），GPU 功耗与温度按卡各一条曲线且图例能认出是第几张卡。比率类显示为百分比，字节速率按 B/KiB/MiB/GiB 每秒显示，功耗与温度带 W/°C，IOPS 与卡数为计数。某指标在本节点没有序列时该图显示「本节点未上报该指标」，不画零值直线、不留空白；整页读取失败时只出现一个带重试的错误说明，不铺十九个错误。RDMA 的端口、错误与拥塞图注明是按节点汇总的 recording rule，不是每端口一条。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15** — 已知节点详情「监控」页签有十九张图表，当观察页签顶部，则只有一套时间范围、自动刷新与刷新控件，十九张图共用它，图内不再各自出现第二套。自动刷新默认开启、每 30 秒把滚动时间窗向前移动并重新读取；这一过程只让曲线平滑过渡，不出现刷新遮罩、不闪回骨架。点击「刷新」是一次读者发起的刷新，保留旧曲线并在其上显示遮罩，读取结束后遮罩消失。选择自定义时间范围时自动刷新不可用并就地说明原因；切回预设范围后可再次开启。浏览器标签页不可见时停止定时读取，回到前台立即更新一次。切换到其他页签再返回时，已选时间范围与自动刷新开关保持。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19** — 已知节点的标签与注解值形态不一（布尔标志、短文本、单行 JSON、上千字符的对象或数组、逗号分隔的设备清单），当浏览「元数据」页签，则每行按两列对齐：左列是可读名称在上、原始键在下（等宽小字），右列是值。布尔与空值显示为「是 / 否 /（空）」。超过 120 字符或结构化的值折叠成一行摘要——对象显示「N 个字段」、数组与设备清单显示「N 项」——并提供「展开 / 收起」；展开后 JSON 以两空格缩进、多行、等宽字体呈现，最高 72 屏内滚动，不撑高整个页面。短文本原样显示、按字符换行，不横向溢出。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17** — 已知节点带有标签、污点与注解，当打开节点详情「元数据」页签，则按标签、污点、注解三个区块展示。标签与注解各自带计数、搜索框与空态：搜索同时匹配原始键、值与友好名（例如输入「控制平面」能找到 `node-role.kubernetes.io/control-plane`），无匹配时说明没有匹配「{查询}」的条目，而不是显示成空列表。Kubernetes 自己写入的常见键显示为「友好名称（原始键）」——友好名在前、原始键随后以等宽字体呈现并作为 title，未知键只显示原始键本身（不臆造名称）；标签、注解与污点三处用同一张映射表，同一个键不会在不同区块里叫法不同。布尔与空值显示为「是 / 否 / （空）」而不是 `=true` 或悬空等号。标签区提供「编辑标签」入口，注解区只读并说明原因。深色与浅色主题下三区块的键值都可读。**编辑标签对话框与编辑污点对话框同形**：按行编辑，每行的键与值各占一半、撑满编辑器宽度，右侧是删除按钮，列表下方是「添加标签」，重复的键在行下标红并指出是哪个键，且重复时提交被拒；键是组合框，可以自由输入，也可以从有可读名的常见键里搜索并选择，候选项以「可读名称 + 原始键」两行展示；有值时字段内右侧提供「清除键」按钮；删除的标签以 `null` 写入（merge patch 的「不出现」是保留）；提交前本地校验键的语法并指出违规的键。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18** — 已知节点详情与节点列表都能编辑污点，则两处打开的是同一个对话框：按行编辑键、值、Effect，可增删行，重复的键与 Effect 组合在提交前标红并说明，提交后按每个节点自己的 `resourceVersion` 写入，失败按节点名列出。键字段是组合框而非下拉选择：可以自由输入任意键（如 `dedicated`），也可以从候选里搜索并选择 Kubernetes 内置的污点键；候选项以「可读名称 + 原始键」两行展示，选中后写入的是原始键，搜索同时匹配可读名称与原始键（输入「云厂商」能找到 `node.cloudprovider.kubernetes.io/uninitialized`）；候选只含运维可以手动添加的键（`node-role.*` 与 `uninitialized`），由控制器或 kubelet 按节点状态写入的键（`unschedulable`、`not-ready`、`unreachable`、`memory-pressure`、`disk-pressure`、`pid-pressure`、`network-unavailable`）不再作为候选；字段已有值时打开候选仍列出全部选项，不被自身内容过滤掉。字段有值时右侧出现带无障碍名称的「清除键」按钮（与搜索框同一个控件形态），点击后键清空、按钮消失、候选列表保持展开以便直接选下一个，不需要逐字退格 40 个字符。候选列表内容超过可视高度时可滚动——包括对话框打开、页面滚动被锁定的情况：鼠标滚轮与触摸滚动都作用在列表本身，到列表末尾不会滚动背后的页面。Effect 下拉在 176px 宽的字段里也单行显示，长文案改为省略而不是折成两行。三种 Effect 显示为：`NoSchedule` → 拒绝调度（仅限新 Pod）、`PreferNoSchedule` → 尽量不调度（软性限制）、`NoExecute` → 禁止运行并驱逐；每种在列表与编辑器中都带一句说明，讲清「已经在这个节点上运行的容器组会怎样」。值字段在下方给一行帮助：键是内置键且其值不是自由文本时，空值提示「应填 {value}」并说明缺了会怎样（`node.cloudprovider.kubernetes.io/uninitialized` 应填 `true`，缺了云控制器不会匹配），已填对则改为确认；值是 `true` / `false` 时说明其可读含义（是 / 否）并保留原始字符串；键与值都没有约定时不给提示，避免每行多一句废话。帮助行通过 `aria-describedby` 关联到值输入框。键是受控键时，帮助行改为警示语气（警示色 + `role="alert"`），`unschedulable` 指向「停止调度」操作，其余说明由节点控制器或 kubelet 按实际状态写入、手动添加会在几秒内被清除；提交时若任一节点仍含受控键则整批拒绝并说明是哪条、属于哪个节点，而不是先写入再被控制器回滚。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24** — 已知节点属于成员集群（例如 `agent`），当在节点详情或列表里增删污点并提交，则请求发往该成员集群的 core 组成员形态 `/api/clusters/<cluster>/v1/nodes/<name>`（host 集群仍为 `/api/v1/nodes/<name>`），携带该节点自己的 `resourceVersion` 做 merge patch，成功后节点 `spec.taints` 与提交内容一致、提示更新数量并刷新。控制台服务端把 `/kube-frontend/api/clusters/...` 与 `/kube-frontend/api/v1/...` 一样转发给 ks-apiserver，不落到前端静态资源或 SPA 外壳——否则浏览器会把 `index.html` 当 JSON 解析并报「Not Found」，而服务端其实能完成这次写入。写入失败时按节点名列出真实原因，不再出现「成员集群的节点无法从控制台写入」这类平台限制提示，因为该限制不存在。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27** — 已知节点带有几十个标签（`agent` 集群每节点 44–47 个），其中绝大多数由 Kubernetes、Node Feature Discovery 或设备插件写入，当浏览节点列表的「标签」列，则**只显示运维分类用的标签**：`kubernetes.io/`、`beta.kubernetes.io/`、`k8s.io/`、`feature.node.kubernetes.io/`、`node.kubernetes.io/`、`node-role.kubernetes.io/`、`topology.kubernetes.io/`、`volume.kubernetes.io/` 以及各加速卡厂商前缀（`nvidia.com/`、`amd.com/`、`huawei.com/`、`cambricon.com/`、`mthreads.com/`、`metax-tech.com/`）一律不显示；`xpu` / `xpu-vendor` / `xpu-model` 也不显示，因为「算力卡类型」列已经给出同一事实。其余标签（如 `vgpu=off`、`lubricant-demo/node-purpose=flash-next-training`）按原始键值显示。最多显示三个，超出折叠为「+N」按钮，按钮的可访问名为「还有 {N} 个标签」；点击后浮层**逐行列出全部**分类标签（包括已显示的那三个），每行是原始键（等宽字体）加值，面板内容超过可视高度时可滚动。一个分类标签都没有的节点显示「-」而不是空白单元格。列默认可见但可隐藏；因为列头承载筛选控件，该列不在窄屏自动收起（隐藏列会连带隐藏筛选），由表格横向滚动承载。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28** — 已知节点列表的「标签」列头有筛选控件（与「算力卡类型」「状态」「角色」列头同一形态、同一尺寸、同一激活色），当打开它，则选项来自该集群实际存在的分类标签键值对（与角色筛选一样按集群发现，不是固定清单），按有多少节点使用排序，可输入键名或值缩小范围，可多选。选择后的查询参数为 Kubernetes 标签选择器：**同一个键的多个值为 OR、不同键之间为 AND**，同一个键写成 `key in (v1,v2)` 而不是重复 `key=v1,key=v2`（后者是 AND，永远查不到）。例如同时选 `vgpu=off` 与 `vxpu=off` 得到 `…,vgpu in (off),vxpu in (off)`。筛选条件变化时回到第一页，并与「集群节点 / 控制平面节点 / 厂商」统计项互不覆盖：统计项点击按既有规则改写 role 与 vendor，标签条件保留。筛选后「全选」勾选的是**当前页**的行，选中的行数显示在批量操作旁；批量编辑污点等既有操作只作用于被选中的节点。清空标签筛选后列表恢复未过滤状态。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29** — 已知集群可能有上万个节点，当打开节点列表，则角色与标签的筛选项**不通过拉取全量节点在浏览器里聚合**：服务端的 `GET /nodes/stats` 在同一响应里返回 `roles` 与 `labels` 聚合（含每个取值的节点数），前端只读这一个请求。响应中的扁平数值（`total`/`healthy`/各厂商计数）形状不变，既有调用方读到的数字不受影响。聚合结果排序稳定，同一集群连续两次加载的顺序一致。facets 计算失败时降级为空选项，统计数字仍然正确显示。显卡列表页的「节点」筛选是服务端分页搜索：**打开面板即请求第一页**（50 条，按名称升序），读者立刻看到有哪些节点可选；输入关键词后按 `name` 重新查询同一页大小，不出现 `limit=-1` 的全量请求。请求只在面板打开时发出，面板关闭时不预取。



- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22** — 已知节点带有一条或多条污点（不论是否因此无法调度），当查看状态列，则状态徽标下方显示「N 条污点」的计数徽标；无污点时该行不出现。污点是调度属性而非状态：`dedicated=gpu` 会让普通工作负载避开一个本来健康的节点，只在「无法调度」时显示计数会把这种常见情况藏起来。悬停计数徽标，则浮层逐条列出这些污点，每条分三部分：可读名（Kubernetes 内置键才有，未知键不臆造）与原始键、值（若为空则不显示该行）、Effect（中文说明 + 原始值）。原始键与原始值以等宽小字保留，因为那是 `kubectl describe` 打印、也是读者要粘走的内容；每条与节点「元数据」页签的污点行同一形态，两处描述同一个对象的方式一致。多条污点之间用分隔线分开，不挤成一段。浮层是反色面板（深色主题下浅底、浅色主题下深底），因此内容**不得自行指定前景色**：可读行继承面板的反色墨水，次要信息（原始键、原始值、字段名）用不透明度降级而不是另一个前景 token；实测对比度不低于 4.5:1（mlu370 实测 13.83:1）。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16** — 已知节点上运行着容器组，当打开节点详情「容器组」页签，则列表按旧卡片的阅读顺序显示**七列**：名称、项目、容器组 IP、GPU 用量、GPU 显存用量、CPU、内存。名称单元格为两行：第一行是容器组名称（链到该容器组详情）与「就绪数/总数」徽标；第二行是**状态徽标 + kubectl 原因（原因与阶段不同时才显示）+ 创建时间**（运行中/已完成显示 `YYYY-MM-DD HH:mm:ss`，未运行显示其原因）——与旧卡片一致，名称之后紧跟它的状态与年龄，状态不再单独成列。状态阶段取客户端的 `running` / `waiting` / `terminated` 词表并翻译，不输出英文枚举。容器组 IP 取 `status.podIP`，未上报显示 `-`；`k8s.v1.cni.cncf.io/networks-status` 里的其余地址不新增列，而是以「+N」徽标承载，悬停逐条列出，主地址单元格的文本仍是主 IP 本身（不含徽标）。GPU 用量以卡数显示（可带小数）、GPU 显存按 B/KiB/MiB/GiB 显示；CPU 低于 1 核按毫核、内存按 B/KiB/MiB/GiB；某个容器组没有该指标时显示 `-` 而不是 0（未采集与空闲是两件事），监控接口整体失败时列表照常可用，并在表格上方说明四个指标都不可用。初始化容器按其 `initContainerStatuses` 的 `terminated.exitCode === 0` 计为就绪（不再永远显示未就绪）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30** — 已知节点详情「容器组」页签有容器组，当读者**点击**某一行任意位置（链接、按钮与输入框除外），则在该行下方展开该容器组的容器列表（旧卡片「卡内展开」的形态），再次点击同一行收起；同一时刻至多展开一行。**悬停不展开**：展开会移动指针下方的行，预览会在表格里跳行，且点击时指针必然在行上、会与悬停的开关互相抵消。行首另有展开按钮承载同样的操作，供键盘与读屏使用，带 `aria-expanded` 与稳定句柄。展开区的容器行按旧 console 的容器行排布：行首是容器图标与其状态指示点，名称单元格两行（第一行名称、初始化/探针/生命周期标签，第二行是等待或终止的原因，没有原因时显示「镜像：<image>」），随后是状态（就绪徽标 + 该容器自身状态）、重启次数、端口（`containerPort/protocol`）、请求、上限，行尾是日志与终端两个图标动作（终端仅对运行中容器出现）。请求与上限各占一列，只列出容器声明了的资源（`cpu 250m, memory 2Gi`），未声明任何资源显示 `-`。名称链到容器详情页。没有容器的容器组不显示展开按钮，点击该行也不展开。展开不发起额外请求：容器数据随容器组列表一次返回。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25** — 已知节点详情「容器组」页签有监控数据，当浏览列表，则 GPU 用量、GPU 显存用量、CPU、内存四个指标单元格各自在数值下方带一条该容器组的迷你趋势，四条曲线固定覆盖最近 1 小时。**页签内不提供时间范围控件**——上方没有一套档位按钮，行内也没有第二个选择器；曲线是读数的补充说明，不随读者选择的周期变化，换周期看趋势属于「监控」页签（那里有覆盖整页的时间范围）。理由是一个列表上方的周期选择器会被读成「筛选这些行」，而它只影响四张 40px 的小图，是全页签唯一不作用于列表的控件；旧 console 的卡片同样只有一段固定窗口。趋势只读取当前页可见的容器组（`resources_filter` 限定到本页），不按整节点拉取；某容器组在某指标上没有序列时该格不画曲线、也不画零值直线（未上报不是 0）。窗口起止在切换节点时解析一次，不随渲染次数变化，因此同一页面停留期间不会重复请求。趋势读取失败与当前值读取失败合并为同一句「监控不可用」，列表与已加载的当前值仍然保留。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26** — 已知节点详情「容器组」页签，当展开某个容器组的容器列表（见 AC-…-NODES-30；同一份列表也作为弹窗内容供无展开槽位的宿主使用），则逐容器列出名称、镜像、状态、重启次数、端口、CPU 请求/上限、内存请求/上限与行操作。名称链到该容器自己的详情页（项目控制台的 `/pods/<pod>/containers/<container>`）；状态列在就绪徽标下补该容器自身的状态（运行中 / 等待中 / 已终止，或等待/终止的原始原因如 `CrashLoopBackOff`；`terminated` 且退出码 0 显示「已完成」），因为徽标只说「就绪/未就绪」，回答不了「为什么在重启」。端口按 `containerPort/protocol` 逗号连接，未声明显示 `-`。探针与生命周期各以一个可悬停的标签承载，浮层逐条列出处理器（`GET /health on port 8080 (HTTP)`、`Open socket on port 9000 (TCP)`、exec 命令）以及探针的初始延迟与超时。行操作提供「日志」（打开该容器的日志控制台）与「终端」（仅对 `running` 容器出现，其他状态不提供会必然失败的入口）。未声明资源显示 `-`，初始化容器排在最前并标注。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20** — 已知节点详情的「容器组」与「事件」页签都带搜索框，当在任一搜索框输入关键字，则出现带无障碍名称的清除按钮（中文「清除按名称搜索」/英文 Clear search by name），点击后输入框清空、按钮消失、列表恢复未过滤状态；清除按钮的可访问名随语言切换器变化，不固定为组件内置文案。两个页签的搜索框与页面级搜索框（如节点列表）使用同一个搜索组件，视觉与交互一致；其余列表页同样不出现「有搜索框但无法一键清空」的情况。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21** — 已知节点详情「事件」页签的原因列显示 Kubernetes 的原始原因（如 `BackOff`、`FailedScheduling`），当该原因在内置目录中，则单元格分两行：第一行是中文说明（如「反复重启，正在退避重试」），第二行是原始原因（等宽小字）；原始原因始终可见，不藏在 tooltip 里，因为它正是读者要粘进 `kubectl describe` 和搜索的内容。目录中没有的原因只显示原始原因本身，不臆造说明。原因匹配区分大小写（Kubernetes 原因是 CamelCase 标识符，不是散文）；目录与查找表必须一一对应，任一侧缺项时契约测试失败。目录至少覆盖 Kubernetes 为容器组定义的全部原因（容器等待、容器终止、Pod 级原因，见后端 pod 状态模型）以及节点页会遇到的调度、存储、控制器、服务与节点生命周期原因，不以下列观测到的那批为上限——只覆盖当前集群出现的十几个原因，下一个新原因就又会裸露。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22** — 已知节点详情「事件」页签的每一行都来自 Kubernetes 事件对象，当浏览列表，则状态列把事件的 `type` 显示为读者语言（`Normal` → 正常、`Warning` → 一般告警），不是原始枚举；`Warning` 用警示色、`Normal` 用常规色，两者不共用文案——事件的「一般告警」与节点条件的「告警」是不同概念，不能合并成一张表。已发生时间列同时回答「最近一次何时」与「持续多久、多频繁」：只发生一次时显示相对时间（如「3 分钟前」），重复发生时在同一格内追加一段（如「42 秒前（近 3 天发生 9 次）」），括号里的跨度按该事件首次发生到现在计算；次数不再单列，因为孤立的「× 9」说明不了这九次是发生在一天内还是一个月内。绝对时间放在单元格的 title 里，读者需要精确时刻时仍能取到。整张表不出现英文枚举（原因列的原始 token 除外，那是刻意保留的可检索值）。
- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23** — 已知节点详情「硬件」页签要回答「这台机器上是什么卡、怎么配的」，当浏览物理显卡表，则列与老 console 的显卡列表一致：序号、显卡 ID、状态、型号、NUMA 节点、厂商、模式、vGPU、核心（已分配/总量）、显存（已分配/总量）——共十列，不只显示前六列；显卡 ID 完整显示 36 字符，不截断成省略号（同一节点上两张卡只能靠它区分）。区块标题右侧显示健康汇总（如「8 / 8 正常」），与相邻的 RDMA 端口区块同一形态、同一右边缘对齐，读者不必数状态列就知道有没有卡掉线。显卡列表页（集群级）使用同一套列名，其中 NUMA 写「NUMA 节点」而不是「NUMA」，核心与显存带「已分配/总量」。节点内显卡互联拓扑按连接**速度等级**着色而非只印 token：NVLink（`NV*`）一种颜色、PCIe（`PIX`/`PXB`/`PHB` 及寒武纪 `H_B`/`SGL`/`MUL`、沐曦 `MLK*`）一种、跨 NUMA/插槽（`NODE`/`SYS`）一种、对角线自身一种，并配图例说明每种颜色代表什么。悬停任一行或列时十字高亮、其余淡出，点击设备名可锁定高亮；原始 token 保留在单元格里并作为 title，读者仍能与 `nvidia-smi topo -m` 对照。拓扑标题为「节点内显卡互联拓扑」，不写「GPU / NIC」——后者把矩阵里恰好出现的两类设备写进了标题，寒武纪或昇腾节点上会读着别扭。

## 设计目标

Ready 状态、可调度状态与监控负载分开呈现，筛选不改变集群总览。

## 约束与边界

- 读集群级 `nodes` 集合，无 namespace 段。
- 角色取 `node-role.kubernetes.io/*` 标签，缺省为 `worker`。
- 节点终端由后端校验 `create nodes/exec`，后端负责特权访问 Pod 生命周期；前端不能借普通 pods/exec 绕过权限。
- 标签与污点编辑带 resourceVersion；409 不覆盖其他管理员修改，保留输入并显示错误。

```mermaid
flowchart LR
  Nodes[节点列表与详情] --> Dialog[共享近全屏终端]
  Dialog --> NodeAPI[节点 JSON WebSocket]
  NodeAPI --> RBAC[nodes/exec 授权与节点访问 Pod]
```

## UI 交互设计

状态徽章：Ready 成功色，其余危险色；CPU/内存用量保留既有百分比。详情按运行状态、硬件、容器组、监控、事件、元数据分区；身份信息保持侧栏，资源、趋势和健康为主栏重点。
节点终端只在用户点击时连接；终端模拟器与容器终端共用，不提供多余命令表单。

## 文案与校验

- 列：名称、状态、角色、CPU、内存。
- 状态：Ready / NotReady / Unknown。

## 边界情况

- 没有 Ready 条件的节点显示 Unknown。
- 没有内部 IP 时副行显示 `-`。

## 明确不做

- 节点排空、删除；不在生产环境验证 GPU 模式切换。RDMA 端口和已上报拓扑此前缺少确认契约，本批确认 B200 只读接口后迁移；不探测未上报设备或推断连接。（批量污点已于 2026-11-19 重纳，见 `AC-…-NODES-13`。）

## 重纳能力（2026-11-17 产品复核）

原登记「节点导入不做」（见上条与[节点技术方案](../../../design/kube-frontend/cluster-management/nodes.md)的非目标）。**2026-11-17 产品复核决定重纳**（N-10，见[重纳决策记录](../../../docs/plans/reinclusion-decisions-20261117.md)）。

**路径修正（2026-11-17 后端探测）**：老 console 的入口编辑 KubeKey Cluster CR（`apis/kubekey.kubesphere.io/v1alpha1`），但当前 ks-apiserver（kube-server）没有 KubeKey 集成，B200 与 mlu370 上该 CRD/组均 404。因此改为**原生 kubeadm join 路径**：ks-apiserver 新增 `POST /kapis/resources.kubesphere.io/v1alpha3/nodes/join-command`，签发 24h（可配 ttlHours 1-168）bootstrap token 并返回带 CA hash 的 `kubeadm join` 命令；控制台展示命令与说明，管理员在目标主机执行后节点自动加入。该路径不依赖 KubeKey，适用于所有 kubeadm 集群，也不需要控制台持有主机清单。

约束：

1. 节点列表顶部提供「添加节点」；后端未提供该接口（404）时，弹窗明确说明「当前 ks-apiserver 版本不支持节点加入，需升级后端」，不显示成权限错误。
2. 命令只读展示 + 复制；token 到期/权限失败/后端错误分别映射原因，保留可重试。
3. 不把 token 写入日志或页面 URL；成功后提示节点会在 kubelet 启动后出现，列表刷新由用户触发或返回列表时加载。

**交付登记**：`US8` / `AC-…-NODES-12` 随本节补齐；后端实现与测试见 [节点加入后端记录](../../../docs/plans/node-add-backend-20261117.md)。

## 假设

- 节点状态由 kubelet 上报。

## 验收用例

- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-03`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-04`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-05`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-06`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-07`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-08`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-09`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-10`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-11`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-12`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-13`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-26`
- `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30`

## 功能需求

- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01** — 列表展示五列，状态取自 Ready 条件。
- **FR-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-02** — 节点详情「容器组」页签按旧卡片的八列（创建时间并入名称）与四条行内趋势呈现；容器列表在行内展开（点击或悬停），保留旧容器行的端口、探针、生命周期与日志/终端入口。

## 成功标准

- **SC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-01** — 名称集合与 `kubectl get nodes` 一致。