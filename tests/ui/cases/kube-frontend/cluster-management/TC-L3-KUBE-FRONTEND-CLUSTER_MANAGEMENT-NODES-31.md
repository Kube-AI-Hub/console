# TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31 节点详情 · 元数据页签内改标签值与删标签

- **用例 ID**: `TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31`
- **级别**: L3  **套件**: `point`
- **模块**: `kube-frontend` / `cluster-management` `nodes`
- **入口**: `{BASE_URL}/kube-frontend/clusters/{cluster}/nodes`
- **需求**: `prd/kube-frontend/cluster-management/nodes.md`

## 产品功能

改一个标签的值或删掉一个临时标签，不用打开整份标签列表。

### 关联需求

- `prd/kube-frontend/cluster-management/nodes.md`

### 覆盖的验收场景

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `covers` 对应；改需求即改这里。

- **AC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31** — 已知节点详情「元数据」页签的标签区可写，当浏览标签列表，则每一行除键与值之外，值**下方**有「编辑」、行尾有删除图标；注解区不出现这两个控件（注解仍只读）。点击「编辑」打开**弹窗**（不是行内输入框），风格与「编辑标签」对话框一致：说明行、警示条、带边框的区块（区块内先给出该标签的可读名与原始键，再是值字段）、底部「取消 / 保存」。弹窗打开期间标签列表不重排——每行高度与打开前一致、行内不出现输入框、删除图标仍在。**每次打开编辑值、删除、编辑标签对话框都重新读取该节点**（与编辑污点同一做法）：先显示骨架、读到之后才渲染表单，写入使用这次读到的 `resourceVersion`，而不是页面加载时的那份——kubelet 持续写 `status` 会推进版本，用旧版本提交必然得到 `the object has been modified`。值字段预填这次读到的当前值，并按 Kubernetes 标签值语法在本地校验（最多 63 个字符，字母数字与 `-_.`，首尾为字母数字，允许空值），不合法时在弹窗内说明并指出该值、不关闭也不写请求；值未变化时保存不发起请求。值字段是组合框：候选为 `true` / `false` / `on` / `off`，每项同时显示原始拼写与可读词（是 / 否 / 开 / 关），字段仍可自由输入任意合法值。若写入仍因并发更新返回 409，则**保留已输入的值与已编辑的行、立即再读一次节点并把版本前移**，弹窗内说明本次未写入、可再次提交（同一次打开内重试即成功），而不是把服务端原文抛给读者或关闭弹窗丢弃输入。删除标签必须先在确认框里看到 `键=值`（有友好名时同时显示；值取自这次读取），确认后以 `null` 写入；取消不写入。**新增标签仍只在「编辑标签」对话框中进行**：页内编辑只改值或删行，不改键，因此不需要去重；对话框保留逐键去重、常见键候选与键语法校验，其值字段同样提供上述四个候选。搜索框在弹窗编辑期间继续生效。

### 关联设计

- 技术方案 [`design/kube-frontend/cluster-management/nodes.md`](../../../../design/kube-frontend/cluster-management/nodes.md)

## 覆盖的用户故事

文案来自需求 [`prd/kube-frontend/cluster-management/nodes.md`](../../../../prd/kube-frontend/cluster-management/nodes.md)，与用例的 `story` 对应；改需求即改这里。

### US5 - 查看节点关联资源并维护元数据 (Priority: P1)

作为 **集群管理员**，我希望 **查看节点的容器组、事件与趋势并编辑标签和污点**，以便 **判断调度问题而不编辑整份节点 YAML**。

**Independent Test**：增加临时标签并回读；无效污点不能提交，取消不改原污点；切换关联资源和监控页签后得到该节点数据。

## 前置与配置

- 当前账号可写节点；节点上至少有一个运维自己写的标签（如 `example.com/pool=training`）

## 测试步骤

1. 打开节点详情，切到「元数据」页签，读取标签区每一行
2. 在标签搜索框输入该标签的键，确认列表收窄到一行
3. 点击该行值下方的「编辑」，读取弹窗的加载态与随后内容
4. 在值输入框里点击，读取候选项
5. 清空后输入一个含空格的非法值并保存
6. 改为合法值并保存
7. 重新打开编辑，改写后取消
8. 点击该行行尾的删除图标，读取确认框
9. 取消确认框，再打开并确认删除
10. 打开「编辑标签」对话框，读取其加载态与行内容；点击某一行的值输入框，读取候选项
11. finally 用「编辑标签」对话框把该标签恢复为原值

## 期望结果

- 标签行有值下方的「编辑」与行尾删除图标；注解行没有这两个控件
- 点击「编辑」打开弹窗（风格与「编辑标签」一致：说明、警示条、带边框区块、底部按钮），弹窗显示该标签的可读名与原始键，输入框预填当前值
- 每次打开编辑值、删除、编辑标签对话框都会重新 GET 该节点：先出现骨架/加载态，读到之后表单才可编辑，保存按钮在读到之前不可用
- 写入的 PATCH 体里 `resourceVersion` 等于该次打开时 GET 返回的版本，而不是页面加载时的版本
- 弹窗打开期间标签列表不重排：每行高度与打开前一致，行内不出现输入框，删除按钮仍在
- 值输入框的候选为 `true` / `false` / `on` / `off`，每项同时显示原始拼写与可读词（是 / 否 / 开 / 关）；字段仍可自由输入任意合法值
- 非法值不发起请求，弹窗内说明该值不合法且不关闭
- 保存后请求为只带该键的 merge patch，携带本次读取的 resourceVersion；行内显示新值，节点详情与列表随后刷新
- 取消不写入，重新打开时输入框回到节点当前值；值未变化时保存不发起请求
- 若打开后节点被外部更新，保存得到 409：弹窗保持打开、输入保留、显示「本次没有写入、已重新读取、请再提交一次」，并立即再 GET 一次；同一次打开内再次保存成功，PATCH 使用新读到的版本
- 删除前确认框显示「键=值」（有友好名时一并显示，值取自本次读取），取消不写入
- 确认删除后该行消失，标签从节点上移除
- 「编辑标签」对话框仍可新增标签、仍拒绝重复键，其值字段同样提供四个候选
- 搜索在弹窗编辑期间继续生效

## 失败排查

- 先看 `tests/ui/artifacts/` 下的截图与日志

## 产品改版后如何更新自动化

- 句柄：node-metadata:labels:value:edit:<key>、node-metadata:value:dialog（带 data-ai-state=loading/ready）、node-metadata:value:input（含 :clear）、node-metadata:value:submit、node-metadata:value:cancel、node-metadata:value:error、node-metadata:value:conflict、node-metadata:labels:delete:<key>、node-metadata:labels:delete:confirm、node-metadata:labels:delete:cancel、node-metadata:labels:delete:dialog（带 data-ai-state）、node-metadata:labels:delete:conflict、node-metadata-edit:labels（带 data-ai-state）、node-labels:value:<i>
- 断言「每次打开都重新读」用 `page.on("response")` 统计该节点的 GET 次数，并比对 PATCH 体里的 resourceVersion 与最后一次 GET 返回的 metadata.resourceVersion
- 断言「不撑开列表」用每行 getBoundingClientRect 高度：弹窗打开前后数组相等
- 写入断言看 PATCH 体：改值为只含该键的 labels 对象，删除时该键的值为 null
