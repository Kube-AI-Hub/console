import type { Meta, StoryObj } from '@storybook/react';
import * as React from 'react';
import { MetricCard } from '../src/primitives/MetricCard';
import { Badge } from '../src/primitives/Display';
import { Icon } from '../src/primitives/Icon';
import { MetricRing } from '../src/primitives/MetricRing';
import { StatisticsGroup, type StatisticItem } from '../src/primitives/Statistics';
import { ComponentDocs } from './_docs-layout';

const meta: Meta<typeof MetricCard> = {
  title: 'Components/MetricCard',
  component: MetricCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      page: () => (
        <ComponentDocs
          name="MetricCard"
          summary="一个指标：标记、名称、数值，以及限定它的副值与状态。"
          description={
            <>
              资源总量、资源用量、节点统计条、状态条件、概览资源卡——产品里每一处「几个数字并排」都长这样。
              它们曾经各有各的实现：图标 22 / 32 / 40px、数值 16 / 18 / 36px、副值有时在卡上有时只在 tooltip 里。
              四套实现就是一个想法漂移了四次，这个组件是它们共用的那一个。
              <br />
              它<strong>不是 <code>Card</code></strong>。Card 是容器：没有 <code>dt</code>/<code>dd</code> 语义、
              没有「加载中 / 未上报」的概念，而它的 <code>interactive</code> 把 <code>cursor-pointer</code> 与
              <code>ai-lift</code> 绑在一起——对「能打开的卡」正确，对「只会在悬停时解释自己的读数」错误。
              这三件正是指标需要而容器不需要的。
              <br />
              需要成组展示时用 <code>StatisticsGroup</code>，它把 <code>items</code> 编排成一条
              <code>&lt;dl&gt;</code>，每个格子仍是 <code>MetricCard</code>。
            </>
          }
        />
      ),
    },
  },
};

export default meta;
type Story = StoryObj<typeof MetricCard>;

/** 最简形态：标记、名称、数值。 */
export const Basic: Story = {
  name: 'basic',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard label="CPU 总量" value="128 Core" icon={<Icon name="cpu" size={32} />} className="w-56" />
      <MetricCard label="内存总量" value="2.0 TiB" icon={<Icon name="memory" size={32} />} className="w-56" />
      <MetricCard label="容器组总量" value="300" icon={<Icon name="pod" size={32} />} className="w-56" />
    </div>
  ),
};

/**
 * 副值与第三行限定数值的含义。
 *
 * `detail` 写「分母是什么」（`118.1 GiB / 276.4 GiB`），`allocation` 写第三个事实
 * （`已分配 7 卡`）。只有百分比没有分母，读者无法判断这是好还是坏。
 */
export const WithDetail: Story = {
  name: 'with detail and allocation',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard label="GPU 显存用量" value="43%" detail="118.1 GiB / 276.4 GiB" icon={<Icon name="memory" size={32} />} className="w-64" />
      <MetricCard label="GPU 用量" value="0%" detail="0 卡 / 7 卡" allocation="已分配 7 卡" icon={<Icon name="gpu" size={32} />} className="w-64" />
    </div>
  ),
};

/**
 * 五种状态。
 *
 * `unknown` 与 `error` 都显示 `unknownLabel`——「未上报」和「0」是两个不同的事实，
 * 用 0 补会让读者以为这台机器真的没有这张卡。
 */
export const States: Story = {
  name: 'states',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard label="就绪" value="43%" state="ready" icon={<Icon name="cpu" size={32} />} className="w-48" />
      <MetricCard label="加载中" value="43%" state="loading" icon={<Icon name="cpu" size={32} />} className="w-48" />
      <MetricCard label="未上报" value="43%" state="unknown" unknownLabel="-" icon={<Icon name="cpu" size={32} />} className="w-48" />
      <MetricCard label="读取失败" value="43%" state="error" unknownLabel="-" icon={<Icon name="cpu" size={32} />} className="w-48" />
    </div>
  ),
};

/** 语义色：成功、警告、危险。超过阈值时数值本身变色，不靠旁边的说明文字。 */
export const Tones: Story = {
  name: 'tones',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard label="正常" value="12%" tone="neutral" icon={<Icon name="cpu" size={32} />} className="w-44" />
      <MetricCard label="健康" value="100%" tone="success" icon={<Icon name="cpu" size={32} />} className="w-44" />
      <MetricCard label="接近上限" value="87%" tone="warning" icon={<Icon name="cpu" size={32} />} className="w-44" />
      <MetricCard label="超限" value="103%" tone="danger" icon={<Icon name="cpu" size={32} />} className="w-44" />
    </div>
  ),
};

/**
 * 右侧状态徽标。
 *
 * 条件卡片用它标「正常 / 异常」：徽标限定的是名称，不是数值，所以放在名称行尾而不是数值下面。
 */
export const WithStatus: Story = {
  name: 'with status',
  render: () => (
    <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
      <MetricCard label="内存压力" value="KubeletHasSufficientMemory" detail="2026-11-20 07:11:13"
        status={<Badge tone="success">正常</Badge>} icon={<Icon name="memory" size={32} />}
        className="border border-ai-line p-3" />
      <MetricCard label="磁盘压力" value="KubeletHasNoDiskPressure" detail="2026-11-20 07:11:13"
        status={<Badge tone="success">正常</Badge>} icon={<Icon name="storage" size={32} />}
        className="border border-ai-line p-3" />
    </div>
  ),
};

/**
 * 可点击：变成 `<button>`，`aria-pressed` 携带选中态。
 *
 * `hover` 默认从 `tint` 变成 `lift`，但两者是独立的：只读格子也能有悬停反馈，
 * 只是不加 `cursor-pointer` 与抬升——看起来能点却点不动，比不加更糟。
 */
export const Selectable: Story = {
  name: 'selectable',
  render: () => {
    const [selected, setSelected] = React.useState<string | null>('nvidia');
    return (
      <div className="flex max-w-2xl flex-wrap gap-4">
        {['nvidia', 'ascend', 'cambricon'].map((vendor) => (
          <MetricCard key={vendor}
            label={vendor === 'nvidia' ? '英伟达' : vendor === 'ascend' ? '昇腾' : '寒武纪'}
            value={vendor === 'nvidia' ? 3 : 1}
            icon={<Icon name="gpu" size={32} />}
            onSelect={() => setSelected(selected === vendor ? null : vendor)}
            selected={selected === vendor}
            className="w-44" />
        ))}
      </div>
    );
  },
};

/**
 * tooltip：内容由宿主提供，配色由组件负责。
 *
 * `Tooltip` 是反色的（`bg-ai-fg` + `text-ai-bg`），在 content 里写 `text-ai-fg-*`
 * 就是深色字画在深色底上——这个错误在两个页面各犯过一次。`MetricCard` 包住
 * tooltip 之后，宿主只传内容、不传颜色，就没法再犯。
 */
export const WithTooltip: Story = {
  name: 'with tooltip',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard label="MLU370 - Cambricon/寒武纪" value="8" icon={<Icon name="gpu" size={32} />} className="w-64"
        tooltip={
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">MLU370 - Cambricon/寒武纪</span>
            <span className="tabular-nums opacity-90">8</span>
            <span className="break-all font-ai-mono text-[10px] opacity-70">cambricon.com/mlu370</span>
          </span>
        } />
      <MetricCard label="RDMA 设备" value="1" icon={<Icon name="network" size={32} />} className="w-64"
        tooltip={
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">RDMA 设备</span>
            <span className="tabular-nums opacity-90">1</span>
            <span className="break-all font-ai-mono text-[10px] opacity-70">rdma/rdma_shared_device_a</span>
          </span>
        } />
    </div>
  ),
};

/**
 * `figure` 变体：前导槽位放图表，文字列承载两三行。
 *
 * 概览的资源卡用它：环形表示占比，右侧是 used / total / 已分配。数值图形的尺寸由
 * 宿主决定——一个 56px 的环和一个 96px 的环是两种阅读距离，组件不该替页面选。
 */
export const WithFigure: Story = {
  name: 'with figure',
  render: () => (
    <div className="flex max-w-2xl flex-wrap gap-4">
      <MetricCard variant="figure" label="GPU 用量" value="43%" detail="3.44 卡 / 8 卡" allocation="已分配 3 卡"
        figure={<MetricRing value={43} aria-label="GPU 用量" className="size-14"><Icon name="gpu" size={22} /></MetricRing>}
        className="w-72 border border-ai-line bg-ai-surface-2 p-3" />
      <MetricCard variant="figure" label="内存用量" value="5%" detail="103.7 GiB / 2.0 TiB"
        figure={<MetricRing value={5} aria-label="内存用量" className="size-14"><Icon name="memory" size={22} /></MetricRing>}
        className="w-72 border border-ai-line bg-ai-surface-2 p-3" />
    </div>
  ),
};

/**
 * 放进 `StatisticsGroup`：一条 `<dl>`、可分组、只读项与可点项混排。
 *
 * 分组按「连续」合并，不按 group 聚合——跨过未分组项去合并会把那个项挪走，
 * 等于组件改写了调用方排好的顺序。
 */
export const InGroup: Story = {
  name: 'in a group',
  render: () => {
    const [role, setRole] = React.useState(false);
    const [vendor, setVendor] = React.useState(false);
    const items: StatisticItem[] = [
      { key: 'total', label: '集群节点', value: 5, icon: <Icon name="nodes" size={40} />, onSelect: () => { setRole(false); setVendor(false); }, selected: !role && !vendor },
      { key: 'control-plane', label: '控制平面节点', value: 1, icon: <Icon name="kubernetes" size={40} />, onSelect: () => setRole(!role), selected: role },
      { key: 'health', label: '节点健康率', value: '100%', description: '5 / 5', icon: <Icon name="nodes" size={40} /> },
      { key: 'nvidia', label: '英伟达', value: 3, icon: <Icon name="gpu" size={40} />, group: 'vendors', groupLabel: '按算力卡类型', onSelect: () => setVendor(!vendor), selected: vendor },
      { key: 'ascend', label: '昇腾', value: 1, icon: <Icon name="gpu" size={40} />, group: 'vendors', groupLabel: '按算力卡类型' },
    ];
    return <StatisticsGroup items={items} unknownLabel="-" data-ai-id="story:stats" />;
  },
};
