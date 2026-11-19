import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { nodeInsightsApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Icon, StatisticsGroup, type IconName, type StatisticItem } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { formatBytes } from '@/lib/quantity';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { NodeTrendPanel } from './NodeTrendPanel';
import { NodeTotalsPanel } from './NodeTotalsPanel';
import { NodeAllocationPanel } from './NodeAllocationPanel';
import { NodeHealthPanel } from './NodeHealthPanel';

/**
 * Per-resource usage tiles.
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
    key: string; label: string; icon: IconName;
    /*
     * Explicitly `| undefined`: the metrics object is `Partial`, so every one of these
     * is absent until the query resolves, and `exactOptionalPropertyTypes` rejects
     * writing `undefined` into an optional field.
     */
    ratio: number | undefined; used: number | undefined; total: number | undefined; unit: string;
  }> = [
    ...(gpu ? [
      { key: 'gpu', label: t('node.list.gpu'), icon: 'gpu' as const, ratio: data.node_gpu_utilisation, used: data.node_gpu_usage, total: data.node_gpu_total, unit: t('node.list.cards') },
      { key: 'gpuMemory', label: t('node.list.gpuMemory'), icon: 'memory' as const, ratio: data.node_gpu_memory_utilisation, used: data.node_gpu_memory_usage, total: data.node_gpu_memory_total, unit: 'bytes' },
    ] : []),
    { key: 'cpu', label: t('cluster.column.cpuUsage'), icon: 'cpu', ratio: data.node_cpu_utilisation, used: data.node_cpu_usage, total: data.node_cpu_total, unit: t('node.list.cores') },
    { key: 'memory', label: t('cluster.column.memoryUsage'), icon: 'memory', ratio: data.node_memory_utilisation, used: data.node_memory_usage_wo_cache, total: data.node_memory_total, unit: 'bytes' },
    { key: 'pods', label: t('cluster.workloads.pods.title'), icon: 'pod',
      ratio: data.node_pod_quota && data.node_pod_running_count !== undefined ? data.node_pod_running_count / data.node_pod_quota : undefined,
      used: data.node_pod_running_count, total: data.node_pod_quota, unit: '' },
    { key: 'disk', label: t('node.trend.disk'), icon: 'storage', ratio: data.node_disk_size_utilisation, used: data.node_disk_size_usage, total: data.node_disk_size_capacity, unit: 'bytes' },
  ];
  const summary: StatisticItem[] = resources.map((resource) => {
    const known = resource.ratio !== undefined && resource.total !== undefined && resource.total > 0;
    const absolute = (number: number) => resource.unit === 'bytes' ? formatBytes(String(number)) :
      `${Number.isInteger(number) ? number : number.toFixed(2)} ${resource.unit}`.trim();
    const measured = resource.used !== undefined && resource.total !== undefined && resource.total > 0 ?
      `${absolute(resource.used)} / ${absolute(resource.total)}` : undefined;
    const allocated = resource.key === 'gpu' && data.node_gpu_allocated !== undefined
      ? t('node.list.allocated', { value: `${data.node_gpu_allocated} ${t('node.list.cards')}` }) : undefined;
    const percent = known ? `${Math.round(resource.ratio! * 100)}%` : '-';
    const detail = [measured, allocated].filter(Boolean).join(' · ');
    return {
      key: resource.key,
      label: resource.label,
      value: percent,
      description: detail || '-',
      icon: <Icon name={resource.icon} size={36} />,
      state: query.isPending ? 'loading' : query.isError ? 'error' : known ? 'ready' : 'unknown',
      tone: known && resource.ratio! >= .9 ? 'warning' : 'neutral',
      /* The tooltip restates the two numbers in words; the tile shows them as a ratio. */
      ...(detail ? { tooltip: t('node.usage.tooltip', { label: resource.label, detail, percent }) } : {}),
    };
  });
  return <div className="flex flex-col gap-4">
    {/*
      * Totals before usage, the way the old console reads: how big is this machine,
      * then how full is it. Reversing them made a heterogeneous node look like a
      * percentage chart with no context.
      */}
    <NodeTotalsPanel node={node} {...(data ? { usage: data } : {})} />
    <StatisticsGroup items={summary} unknownLabel={t('node.list.unknown')} className="grid grid-cols-2 gap-x-4 xl:grid-cols-3"
      data-ai-id="node-detail:usage" aria-busy={query.isFetching} />
    {query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="node-detail:usage-retry" /> : null}
    <NodeTrendPanel cluster={cluster} node={node.name} gpu={gpu} />
    <NodeHealthPanel node={node} cluster={cluster} />
    <NodeAllocationPanel node={node} />
  </div>;
}
