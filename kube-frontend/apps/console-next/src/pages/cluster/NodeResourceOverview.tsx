import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { nodeInsightsApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Icon, MetricCard, MetricRing, type IconName, type MetricState } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { formatBytes } from '@/lib/quantity';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { NodeTrendPanel, type ChartKey } from './NodeTrendPanel';
import { NodeTotalsPanel } from './NodeTotalsPanel';
import { NodeAllocationPanel } from './NodeAllocationPanel';
import { NodeHealthPanel } from './NodeHealthPanel';

/**
 * Per-resource usage, and the trend of whichever one is selected.
 *
 * The tiles and the plot are one block, not two: the cards choose what the curve
 * below draws. They used to be a readout band followed by a chart with its own
 * metric dropdown — two controls for one question, and the dropdown made the reader
 * re-find in a list the resource they had just been looking at.
 *
 * Three presentation rules, in the order they matter on this page:
 *
 * 1. **Accelerators first.** This is an AI-compute console; on a GPU node the card
 *    utilisation and card memory are the numbers the reader came for, and CPU is the
 *    context. The order is fixed here rather than left to the data's shape, so the
 *    same node always reads the same way.
 * 2. **Every tile carries a glyph.** Six text-and-percentage tiles in a row read as a
 *    wall; the marks are what let the eye jump to the one it wants.
 * 3. **Hover explains.** The tile states the percentage and its denominator; the
 *    tooltip says which number is which in words, because "43%" alone is a number
 *    without a meaning.
 */
export function NodeResourceOverview({ node, cluster }: { node: NodeDetail; cluster: string }): React.ReactElement {
  const t = useT();
  const gpu = Boolean(node.gpuVendor && node.gpuVendor.toLowerCase() !== 'cpu');
  const query = useQuery({
    queryKey: ['node-insights', cluster, node.name],
    queryFn: ({ signal }) => nodeInsightsApi(api).instant({ cluster, node: node.name, signal }),
    retry: false, staleTime: 15_000,
  });
  const data = query.data ?? {};
  /*
   * Accelerator rows first, then the rest. Written in that order on purpose: a reader
   * comparing two nodes should not have to hunt for the GPU tile because one node
   * reports its metrics in a different order.
   */
  const resources: Array<{
    key: ChartKey; label: string; icon: IconName;
    /*
     * Explicitly `| undefined`: the metrics object is `Partial`, so every one of these
     * is absent until the query resolves, and `exactOptionalPropertyTypes` rejects
     * writing `undefined` into an optional field.
     */
    ratio: number | undefined; used: number | undefined; total: number | undefined; unit: string;
  }> = [
    ...(gpu ? [
      { key: 'gpu' as const, label: t('node.list.gpu'), icon: 'gpu' as const, ratio: data.node_gpu_utilisation, used: data.node_gpu_usage, total: data.node_gpu_total, unit: t('node.list.cards') },
      { key: 'gpuMemory' as const, label: t('node.list.gpuMemory'), icon: 'memory' as const, ratio: data.node_gpu_memory_utilisation, used: data.node_gpu_memory_usage, total: data.node_gpu_memory_total, unit: 'bytes' },
    ] : []),
    { key: 'cpu' as const, label: t('cluster.column.cpuUsage'), icon: 'cpu' as const, ratio: data.node_cpu_utilisation, used: data.node_cpu_usage, total: data.node_cpu_total, unit: t('node.list.cores') },
    { key: 'memory' as const, label: t('cluster.column.memoryUsage'), icon: 'memory' as const, ratio: data.node_memory_utilisation, used: data.node_memory_usage_wo_cache, total: data.node_memory_total, unit: 'bytes' },
    { key: 'pods' as const, label: t('cluster.workloads.pods.title'), icon: 'pod' as const,
      ratio: data.node_pod_quota && data.node_pod_running_count !== undefined ? data.node_pod_running_count / data.node_pod_quota : undefined,
      used: data.node_pod_running_count, total: data.node_pod_quota, unit: '' },
    { key: 'disk' as const, label: t('node.trend.disk'), icon: 'storage' as const, ratio: data.node_disk_size_utilisation, used: data.node_disk_size_usage, total: data.node_disk_size_capacity, unit: 'bytes' },
  ];
  /*
   * Which resource the plot below draws.
   *
   * Initialised to the first row rather than a hard-coded key so a CPU-only node
   * lands on CPU without a special case, and a GPU node lands on the card usage —
   * the number this console exists to show.
   */
  const [selected, setSelected] = React.useState(() => resources[0]!.key);
  /*
   * A node that gained or lost an accelerator between renders (a device plugin
   * reload) can leave the selection pointing at a row that no longer exists. Falling
   * back to the first row keeps the plot and the card grid describing the same thing.
   */
  const active = resources.some((resource) => resource.key === selected) ? selected : resources[0]!.key;
  const cards = resources.map((resource) => {
    const known = resource.ratio !== undefined && resource.total !== undefined && resource.total > 0;
    const absolute = (number: number) => resource.unit === 'bytes' ? formatBytes(String(number)) :
      `${Number.isInteger(number) ? number : number.toFixed(2)} ${resource.unit}`.trim();
    const measured = resource.used !== undefined && resource.total !== undefined && resource.total > 0 ?
      `${absolute(resource.used)} / ${absolute(resource.total)}` : undefined;
    const allocated = resource.key === 'gpu' && data.node_gpu_allocated !== undefined
      ? t('node.list.allocated', { value: `${data.node_gpu_allocated} ${t('node.list.cards')}` }) : undefined;
    const percent = known ? `${Math.round(resource.ratio! * 100)}%` : '-';
    /*
     * `loading` only while there is nothing to show.
     *
     * `isPending` means "this query object has no successful read", which is also
     * true for a refetch after the key changed — the cards would blank and redraw on
     * a refresh that is only replacing numbers. `query.data` is the honest test, the
     * same rule the trend panel uses.
     */
    const state: MetricState = query.data === undefined ? 'loading' : query.isError ? 'error' : known ? 'ready' : 'unknown';
    return { resource, known, measured, allocated, percent, state, ratio: resource.ratio };
  });
  return <div className="flex flex-col gap-4">
    {/*
      * Totals before usage, the way the old console reads: how big is this machine,
      * then how full is it. Reversing them made a heterogeneous node look like a
      * percentage chart with no context.
      */}
    <NodeTotalsPanel node={node} {...(data ? { usage: data } : {})} />
    {/*
      * Usage and trend in one panel: the cards are the plot's legend *and* its
      * control. A separate heading for each would have said they are two facts when
      * they are one.
      */}
    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:usage-block">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('node.usage.title')}</h2>
        {/* The selected card is the only cue that the grid is clickable; this says so. */}
        <span className="text-[11px] text-ai-fg-muted">{t('node.usage.selectTrend')}</span>
      </div>
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4" data-ai-id="node-detail:usage"
        aria-busy={query.isFetching}>
        {cards.map(({ resource, known, measured, allocated, percent, state, ratio }) => <MetricCard
          key={resource.key}
          variant="figure"
          /*
           * A ring, not a bare glyph, in the leading slot.
           *
           * The card's subject is a percentage, and a ring is the one mark that shows
           * *and* quantifies it: the arc length is the same number the text prints, so
           * two cards can be compared without reading either. It is also what the
           * cluster overview's resource cards use — the two pages show the same six
           * facts, and they should not draw them two different ways.
           *
           * The glyph moves inside the ring: at `size-12` the ring leaves a 34px hole,
           * which is the space the icon already occupied.
           */
          figure={<MetricRing value={ratio === undefined ? undefined : ratio * 100} aria-label={resource.label}
            tone={known && ratio! >= .9 ? 'warning' : 'auto'} className="size-12">
            <Icon name={resource.icon} size={18} />
          </MetricRing>}
          label={resource.label}
          value={percent}
          /*
           * One line, the way the `with figure` story lays it out.
           *
           * The labelled `facts` grid was three lines tall (label row, value row, the
           * allocation row) and pushed each card to 111px; at four columns the card is
           * 270px wide and the extra height bought nothing — `0 卡 / 7 卡` is one fact
           * and reads faster as a ratio than as two labelled cells.
           *
           * The denominator stays on the card, not only in the tooltip: a percentage
           * whose base is invisible until you hover is a number without a meaning for
           * anyone reading without a pointer.
           */
          {...(measured ? { detail: measured } : {})}
          {...(allocated ? { allocation: allocated } : {})}
          state={state}
          tone={known && resource.ratio! >= .9 ? 'warning' : 'neutral'}
          onSelect={() => setSelected(resource.key)}
          selected={resource.key === active}
          {...(measured ? { tooltip: t('node.usage.tooltip', { label: resource.label, detail: measured, percent }) } : {})}
          data-stat-key={resource.key}
          data-ai-id={`node-detail:usage:${resource.key}`}
        />)}
      </div>
      {query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="node-detail:usage-retry" /> : null}
      <div className="mt-4 border-t border-ai-line pt-3">
        <NodeTrendPanel cluster={cluster} node={node.name} gpu={gpu} metric={active} />
      </div>
    </section>
    <NodeHealthPanel node={node} cluster={cluster} />
    <NodeAllocationPanel node={node} />
  </div>;
}
