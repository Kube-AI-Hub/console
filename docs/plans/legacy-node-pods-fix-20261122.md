# 旧 console · 节点详情「容器组」页签：缺陷修复记录（2026-11-22）

> 日期：2026-11-22。范围：**旧 AGPL console**（`console/src`）的节点详情「容器组」页签，
> 即 `/clusters/:cluster/nodes/:node/pods`。新 console 的同名页签见
> [page-node-pods-20261122.md](page-node-pods-20261122.md)。
> 环境：mlu370 `host` / `njc-0f06-ai02-ds4`（寒武纪 MLU370-S4，185 个容器组），`admin`。
> 提交：`c145b6e64`（`develop`，已推送）。镜像：`ks-console:develop-nodepodsfix-20261122`
> `@sha256:506e3668ade772d87827a41bee79d40f3509449083c9d17681f2a61992597b66`，已滚动到 mlu370。

## 1. 怎么发现的

不是读源码推断，而是在部署页上逐项对照后确认的。三条症状都在**同一屏**里，各自看起来都像
「某个功能正常」而不是 bug：

| # | 症状（修复前实测） | 看起来像 |
| --- | --- | --- |
| 1 | 状态浮层里健康的容器组显示 `Running`，而 `已完成` 是中文 | 「中英混排」，不像缺翻译 |
| 2 | 有真实 CPU/内存读数的卡片打印「未发现监控数据」 | 「这个容器组没被监控」 |
| 3 | 每张有数据的卡片画了 4 个 40px 框，其中 2 个只有边框、无标题无曲线 | 「图表还在加载」 |

修复前的一屏（3/6 张卡片错误地显示无数据，每张有数据的卡片有 8 个空框统计）：

- `before-cards.png`：状态显示 `Running`，有 CPU 读数的卡片旁边是「未发现监控数据」
- `after-cards.png`：`运行中`、只画有序列的两条曲线

## 2. 根因与修法

### 2.1 状态未翻译（`Cards/Pods/Item.jsx`）

字典里这个键写作 `RUNNING`（`locales/zh/l10n-clusterManagement-monitoring&Alerting-clusterStatus.js`），
而卡片把 `podStatus.status` 的原文 `Running` 直接交给 `t()`。`@pitrix/lego-locale` 的 `get()`
是**字面查找**，查不到就原样返回，所以只有恰好有 `Completed` 词条的「已完成」被翻译了。

修法：`status` getter 增加 `label: t(status.toUpperCase())`，`name` 保留原始值——
`isCreating` 拿它跟 `ContainerCreating` 比较，就地翻译会让「正在创建」分支永远不成立。
容器行（`Cards/Containers/Item.jsx`）本来就用 `t(status.toUpperCase())`，所以它是对的，
也印证了这是本卡片漏了这一步。

### 2.2 有数据却报「未发现监控数据」（`Cards/Pods/Item.jsx`）

`renderMonitorings` 的判据是「CPU **和** 内存都没有」，但 `getMonitoringCfgs` 的清单里还有
GPU 与 GPU 显存，而过滤写在了 `getAreaChartOps` **之后**，判据本身却仍然只看 CPU/内存——
真正的错误是 GPU 两项被无条件加进图表清单：本节点 174 条 CPU 序列、174 条内存序列、
**1 条** GPU 序列，于是没有 GPU 序列的容器组被画了两个空框，而判据又让「有 CPU 有内存」
的卡片走了正常分支（空框就是那 2 个）。

修法两条：

1. 判据只保留 CPU/内存（`isEmpty(metrics.cpu) && isEmpty(metrics.memory)`）——GPU 是可选读数，
   不能因为它缺席就否定整张卡片有数据。
2. 图表清单按 `data[0]` 过滤未上报的指标。**这里踩了一个坑**：每个条目是
   `data: [metrics.gpu]`，未上报时是 `[undefined]`——一个长度 1 的数组，`lodash.isEmpty`
   认为它非空，所以第一版 `filter(item => !isEmpty(item.data))` 什么也没过滤掉。
   判据必须是 `!isEmpty(item.data[0])`。

### 2.3 同名容器组跨项目串读数（`Cards/Pods/index.jsx`）

`getPodMetrics` 只用 `metric.pod === pod.name` 匹配。节点级监控读会返回该节点上**所有项目**的
容器组，而容器组名在不同项目里可以重名；一旦重名，两行会显示同一条曲线——看起来像指标错乱，
实际是查找错了。改为同时匹配 `metric.namespace`。

本机 185 个容器组当前没有重名（实测 185/185 唯一），所以这一条**没有在环境上复现**，
属于按契约修正的防御性修复，由单测固定。

## 3. 测试基础设施：旧 console 的 Jest 此前根本跑不起来

改完代码要跑测试，发现**任何**用例都起不来（包括仓库里既有的 `Cards/Banner/index.test.js`）：

```
Cannot find module 'node:stream' from 'index.js'
  at node_modules/parse5-parser-stream/dist/cjs/index.js
  at node_modules/enzyme/build/Utils.js
```

enzyme → cheerio 1.2.0 引入了 `node:` 前缀的内置模块，而本仓库打包的 Jest 解析器（较旧）
不认这个 scheme。三处修正：

1. `package.json` 的 `resolutions` 加 `"cheerio": "1.0.0-rc.12"`（enzyme 3.11 声明 `^1.0.0-rc.3`，
   rc.12 是最后一个不带 `node:` 前缀的版本）。
2. `jest.config.js` 补 `^node:(.*)$` → `$1` 的映射（对 rc.12 已非必需，但能挡住同类依赖再次引入）。
3. `jest.config.js` 补 webpack 已有、Jest 缺失的模块根：`pages/`、`projects/`、`clusters/`。
   缺 `pages/` 时，`components/Modals/ContainerLog` → `pages/clusters/.../GatewayContext`
   会让任何挂载到该组件的用例在解析阶段失败。

修完这三处，既有套件能启动了（`Cards/Banner` 转为 adapter 层的失败，见下）。

### 3.1 为什么新测试断言的是方法而不是渲染结果

`enzyme-adapter-react-16` 无法驱动本仓库安装的 **React 18**：
`detectFiberTags` 抛 `Cannot read properties of undefined (reading 'child')`，
`mount()` 在创建 renderer 时就失败。改用 `react-dom/server` 也不行——
卡片的 `Tooltip` 走 Portal，SSR 直接报
「Portals are not currently supported by the server renderer」。

所以 `Item.test.js` 断言的是组件自己算出来的值（`status.label`、`isCreating`、
`renderMonitorings()` 选出的图表清单）。每条断言都是关于一个计算结果，方法就是这个组件
在这套环境里可被诚实观察的那一面；换掉渲染器不会改变被测逻辑。

**字典在测试里是注入的**：`global.t` 被替换成与 `@pitrix/lego-locale` 同样语义的字面查找
（查不到返回原 key）。用恒等 stub 会把这个 bug 藏起来——正是它让 `Running` 通过了所有既有检查。

## 4. 验证

| 项 | 命令 | 结果 |
| --- | --- | --- |
| Lint | `npx eslint src/components/Cards/Pods/{Item.jsx,index.jsx,Item.test.js}` | 通过（0 error） |
| 单测 | `npx jest src/components/Cards/Pods/Item.test.js` | **5 passed** |
| 旧 console 构建 | `yarn build:client`（cam，Node 22 容器内） | **Compiled successfully in 1.55m** |
| 镜像 | `docker buildx build -f build/Dockerfile --push` | 推送成功，digest 见文首 |
| 部署 | `kubectl -n kubesphere-system set image deploy/ks-console ks-console=…` | rollout 成功，1/1 Ready |

### 4.1 部署后实测（同一节点，同一屏）

| 断言 | 修复前 | 修复后 |
| --- | --- | --- |
| 页面出现 `Running` 字样 | 是 | **否** |
| 有 CPU/内存读数的卡片显示「未发现监控数据」 | 是 | **否** |
| 有数据卡片的图表框数 | 4（其中 2 个空框） | **2**（CPU + 内存，各有标题与曲线） |
| 无数据卡片（已完成容器组） | 「未发现监控数据」 | 「未发现监控数据」，0 个框 |
| `ks-apiserver` 卡片 | 4 框 | CPU 27 m、内存 288.71 Mi，各 1 条曲线 |
| `tower` 卡片 | 4 框 | CPU 3 m、内存 32.73 Mi，各 1 条曲线 |

一条**不是**缺陷的观察：`ks-console-788474956-bz6pt` 只画了内存、没有 CPU。查接口确认该容器组
（05:06 刚重启）此刻只有 `pod_memory_usage_wo_cache` 序列，没有 `pod_cpu_usage`——只画有序列的
那条正是本次修复的行为。

截图：`docs/plans/assets/node-pods-legacy-20261122/{before,after}-cards.png`。

## 5. 未覆盖

1. **同名容器组跨项目**（§2.3）只在单测层面成立，环境上没有重名容器组可复现。
2. **浅色主题 / 英文界面**未走查；本次只看了深色 + 中文。
3. **GPU 读数**：本节点只有 1 个容器组有 GPU 序列，且它没有同时具备 GPU 显存之外的问题；
   GPU 两框的渲染没有在「有序列」的卡片上逐一核对。
4. 旧 console 的其余页签（运行状态/元数据/监控/事件）不在本次范围，未回归。
5. `Cards/Banner` 等既有套件仍然失败（enzyme adapter 与 React 18 不兼容），本次只修到
   「套件能启动」，没有迁移既有用例。
