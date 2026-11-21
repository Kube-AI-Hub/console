import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { rangeMetricsApi, type GpuDevice, type MetricSeries, type NodeDetail } from '@kube-ai-hub/api-client';
import { ChartPanel, type ChartPanelLabels } from '@kube-ai-hub/ui/charts';
import { Icon, MetricCard, MetricRing } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { chartPanelLabels } from './OverviewResourcePanel';
import { formatGpuMemory, gpuMemorySampleGib } from './gpuFormat';
import { topologyRows } from './nodeDetailModel';
import { NodeTopology } from './NodeTopology';
import { useNodeMonitorWindow } from './useNodeMonitorWindow';

/**
 * The five metrics the old console drew, in its order.
 *
 * Same list as `GpuMonitorPanel` on purpose: the 监控 tab is the same five curves as
 * separate plots, and the 运行状态 tab is them as one switchable plot plus the card's
 * own numbers. Two lists would let the tabs drift apart.
 */
const CHARTS = [
  { key: 'utilisation', metric: 'gpu_card_utilisation', unit: '%', titleKey: 'gpu.monitor.utilisation' },
  { key: 'memory', metric: 'gpu_card_memory_usage', unit: 'GiB', titleKey: 'gpu.monitor.memory' },
  { key: 'allocation', metric: 'gpu_card_allocation_rate', unit: '%', titleKey: 'gpu.monitor.allocation' },
  { key: 'power', metric: 'gpu_card_power', unit: 'W', titleKey: 'gpu.monitor.power' },
  { key: 'temperature', metric: 'gpu_card_temperature', unit: 'C', titleKey: 'gpu.monitor.temperature' },
] as const;

type ChartKey = (typeof CHARTS)[number]['key'];

/**
 * Percent when the metric is a ratio, otherwise the value in the metric's own unit.
 *
 * Memory arrives already converted to GiB (see `gpuMemorySampleGib`), so it must not go
 * through `formatGpuMemory` — that one takes MiB and divided a second time, which is how
 * a 24 GiB card came to read `11868160.00 GiB`.
 */
function formatMetric(key: ChartKey, value: number, unit: string): string {
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (key === 'memory') return `${value.toFixed(2)} GiB`;
  return `${value.toFixed(1)} ${unit}`;
}

/**
 * 运行状态: what this one card is doing right now.
 *
 * Three blocks, in the order the old console had them: the card's own numbers as three
 * tiles, the five metrics as one switchable plot, and the interconnect matrix with this
 * card lit. They answer three different questions — "how much of it is allocated", "what
 * has it been doing", "who can it talk to fast" — so they stay three blocks rather than
 * one grid of equal cards.
 */
export function GpuOverviewPanel({ cluster, gpu, node }: {
  cluster: string;
  gpu: GpuDevice;
  node: NodeDetail | undefined;
}): React.ReactElement {
  const t = useT();
  /*
   * The same window control the node monitor and the 监控 tab use.
   *
   * One period, one pause/resume, one 刷新, and they drive this block's plot. The
   * alternative — this block keeping its own picker while the 监控 tab keeps another —
   * meant two answers to "which period" on one page.
   */
  const window = useNodeMonitorWindow({ cluster, node: gpu.node, queryKeyPrefix: 'gpu-card-monitor' });
  const [selected, setSelected] = React.useState<ChartKey>('utilisation');

  const query = useQuery<MetricSeries[]>({
    queryKey: ['gpu-card-monitor', cluster, gpu.node, gpu.uuid, window.range.kind === 'relative' ? window.range.key : 'custom', window.resolved.tick],
    queryFn: ({ signal }) => rangeMetricsApi(api).gpuCard({
      cluster, node: gpu.node, uuid: gpu.uuid, metrics: CHARTS.map((chart) => chart.metric),
      start: window.resolved.start, end: window.resolved.end, step: window.resolved.step, signal,
    }),
    retry: false,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });

  const labels = React.useMemo<ChartPanelLabels>(() => chartPanelLabels(t), [t]);
  const chart = CHARTS.find((entry) => entry.key === selected) ?? CHARTS[0];
  const points = React.useMemo(() => {
    const series = (query.data ?? []).find((entry) => entry.name === chart.metric);
    return (series?.points ?? []).map((point) => ({
      at: point.at,
      value: chart.key === 'memory' ? gpuMemorySampleGib(point.value) : point.value,
    }));
  }, [query.data, chart]);

  const topology = React.useMemo(() => topologyRows(node?.gpuTopology ?? []), [node]);
  /* The matrix names devices `GPU0`, `GPU1`; the card knows its index. */
  const device = `GPU${gpu.index}`;
  const [litDevice, setLitDevice] = React.useState(device);
  React.useEffect(() => setLitDevice(device), [device]);

  /*
   * The three summary tiles, as the old `renderSummary` had them: compute, memory and
   * vGPU. A ratio whose denominator is zero is `undefined`, not 0 — a card that reports
   * no vGPU capacity should read as "not applicable", not as "0% used".
   */
  const summaries = [
    {
      key: 'core',
      label: t('cluster.gpu.detail.coreAllocated'),
      icon: 'cpu' as const,
      used: gpu.coreUsed, total: gpu.coreTotal,
      text: gpu.coreTotal > 0 ? `${gpu.coreUsed}/${gpu.coreTotal}` : '-',
      /*
       * The denominator is the card's capacity and the numerator is what the scheduler
       * has handed out — not what the card is currently doing. Live utilisation is the
       * 资源用量 block below; saying so here keeps the two from being read as one number
       * reported twice.
       */
      tooltip: t('cluster.gpu.detail.allocatedHint', {
        used: String(gpu.coreUsed), total: String(gpu.coreTotal),
      }),
    },
    {
      key: 'memory',
      label: t('cluster.gpu.detail.memoryAllocated'),
      icon: 'memory' as const,
      used: gpu.memoryUsedMiB, total: gpu.memoryTotalMiB,
      text: gpu.memoryTotalMiB > 0 ? `${formatGpuMemory(gpu.memoryUsedMiB)}/${formatGpuMemory(gpu.memoryTotalMiB)}` : '-',
      tooltip: t('cluster.gpu.detail.allocatedHint', {
        used: formatGpuMemory(gpu.memoryUsedMiB), total: formatGpuMemory(gpu.memoryTotalMiB),
      }),
    },
    {
      key: 'vgpu',
      label: t('cluster.gpu.detail.vgpu'),
      icon: 'pod' as const,
      used: gpu.vgpuUsed, total: gpu.vgpuTotal,
      text: gpu.vgpuTotal > 0 ? `${gpu.vgpuUsed}/${gpu.vgpuTotal}` : '-',
      tooltip: t('cluster.gpu.detail.allocatedHint', {
        used: String(gpu.vgpuUsed), total: String(gpu.vgpuTotal),
      }),
    },
  ];

  return <div className="flex min-w-0 flex-col gap-4" data-ai-id="gpu-detail:overview">
    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="gpu-detail:summary">
      <h2 className="mb-3 text-sm font-semibold">{t('cluster.gpu.detail.summary')}</h2>
      <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-3">
        {summaries.map((entry) => {
          const ratio = entry.total > 0 ? entry.used / entry.total : undefined;
          return <MetricCard
            key={entry.key}
            variant="figure"
            figure={<MetricRing value={ratio === undefined ? undefined : ratio * 100} aria-label={entry.label}
              tone={ratio !== undefined && ratio >= 0.9 ? 'warning' : 'auto'} className="size-12">
              <Icon name={entry.icon} size={18} />
            </MetricRing>}
            label={entry.label}
            value={entry.text}
            tooltip={entry.tooltip}
            state={ratio === undefined ? 'unknown' : 'ready'}
            data-ai-id={`gpu-detail:summary:${entry.key}`}
          />;
        })}
      </div>
    </section>

    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="gpu-detail:usage">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('cluster.gpu.detail.resourceUsage')}</h2>
        {/* The selected tile is the only cue that the row is a control. */}
        <span className="text-[11px] text-ai-fg-muted">{t('node.usage.selectTrend')}</span>
      </div>
      <div className="mb-4 grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5" data-ai-id="gpu-detail:usage-cards">
        {CHARTS.map((entry) => {
          const series = (query.data ?? []).find((item) => item.name === entry.metric);
          const rawLast = series?.points[series.points.length - 1]?.value;
          /*
           * Memory samples are bytes; every other metric is already in its own unit.
           * Converting here as well as in `points` is deliberate — the tile's number and
           * the curve's number are the same sample, and they must agree.
           */
          const last = rawLast === undefined ? undefined
            : entry.key === 'memory' ? gpuMemorySampleGib(rawLast) : rawLast;
          const ratio = entry.unit === '%' && last !== undefined ? last / 100 : undefined;
          return <MetricCard
            key={entry.key}
            variant="figure"
            figure={<MetricRing value={ratio === undefined ? undefined : ratio * 100} aria-label={t(entry.titleKey)}
              tone={ratio !== undefined && ratio >= 0.9 ? 'warning' : 'auto'} className="size-10">
              <Icon name={entry.key === 'memory' ? 'memory' : 'gpu'} size={16} />
            </MetricRing>}
            label={t(entry.titleKey)}
            value={last === undefined ? '-' : formatMetric(entry.key, last, entry.unit)}
            state={query.data === undefined ? 'loading' : last === undefined ? 'unknown' : 'ready'}
            onSelect={() => setSelected(entry.key)}
            selected={entry.key === selected}
            data-ai-id={`gpu-detail:usage:${entry.key}`}
          />;
        })}
      </div>
      {query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="gpu-detail:usage-retry" /> : null}
      {/*
        * The three window controls live in the plot's own title row, in the order the
        * rest of the console uses: 自动刷新 → 刷新 → 时间范围. They are `ChartPanel`'s
        * own controls, not a bar above it, because this block owns exactly one plot.
        */}
      <ChartPanel
        aiId="gpu-detail:usage-chart"
        title={t(chart.titleKey)}
        series={[{ key: chart.key, label: t(chart.titleKey), points, area: true, smooth: true }]}
        range={window.range}
        onRangeChange={window.setRange}
        start={window.resolved.start}
        end={window.resolved.end}
        step={window.resolved.step}
        labels={labels}
        pending={query.data === undefined}
        fetching={query.isFetching}
        error={query.isError}
        notReportedText={t('gpu.monitor.notReported')}
        noSamplesText={t('cluster.overview.emptyTrend')}
        onRetry={() => void query.refetch()}
        manualRefresh={window.manual}
        autoRefresh={{ value: window.auto, onChange: window.setAuto }}
        onRefresh={window.refresh}
        height={180}
        {...(chart.unit === '%' ? { yDomain: [0, 100] as [number, number] } : {})}
        formatValue={(value) => formatMetric(chart.key, value, chart.unit)}
        formatAxis={(value) => chart.unit === '%' ? `${Math.round(value)}%` : String(Math.round(value))}
        className="border-0 bg-transparent p-0"
      />
    </section>

    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="gpu-detail:topology">
      <h2 className="mb-3 text-sm font-semibold">{t('node.hardware.topology')}</h2>
      {topology.rows.length === 0
        ? <p className="text-xs text-ai-fg-muted">{t('node.hardware.noTopology')}</p>
        : <NodeTopology columns={topology.columns} rows={topology.rows} selected={litDevice} onSelect={setLitDevice} />}
    </section>
  </div>;
}
