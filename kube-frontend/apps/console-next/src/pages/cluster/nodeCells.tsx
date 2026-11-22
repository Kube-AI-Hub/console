import * as React from 'react';
import type { NodeMetricValues, NodeSummary } from '@kube-ai-hub/api-client';
import { Badge, MetricCell, Tooltip } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { formatCpu, formatBytes } from '@/lib/quantity';
import { formatGpuMemory } from './gpuFormat';
import { friendlyName } from './nodeLabels';
import { taintValueText } from './nodeTaints';

/**
 * The cells the two node lists draw the same way.
 *
 * 节点 and 边缘节点 are one object split by a label, so a metric that read
 * `43%` on one page and `0.43` on the other — or named a taint differently in its
 * tooltip — would describe one node two ways. Both pages import from here; neither
 * owns a second copy.
 */
export type NodeMetricKind = 'gpu' | 'gpuMemory' | 'cpu' | 'memory' | 'pods';

/**
 * One utilisation cell: percentage, used/total, and (for CPU and memory) the
 * allocation the scheduler has committed.
 *
 * "Used" and "allocated" are different measurements and the header cannot say so, so
 * the allocation rides as a third line rather than a column of its own — the old
 * console's 已分配 CPU / 已分配内存 columns answered the same question for the same row.
 */
export function NodeMetricCell({ row, kind, data, aiPrefix }: {
  row: NodeSummary;
  kind: NodeMetricKind;
  data: NodeMetricValues | undefined;
  /** Handle namespace, e.g. `nodes` / `edgenodes`. */
  aiPrefix: string;
}): React.ReactElement {
  const t = useT();
  const values = data ?? {};
  const gpu = kind === 'gpu' || kind === 'gpuMemory';
  if (gpu && (!row.gpuVendor || row.gpuVendor.toLowerCase() === 'cpu')) {
    return <MetricCell value="-" title={t('node.vendor.cpu')} />;
  }
  const [ratio, used, total] = kind === 'gpu' ? [values.node_gpu_utilisation, values.node_gpu_usage, values.node_gpu_total] :
    kind === 'gpuMemory' ? [values.node_gpu_memory_utilisation, values.node_gpu_memory_usage, values.node_gpu_memory_total] :
    kind === 'cpu' ? [values.node_cpu_utilisation, values.node_cpu_usage, values.node_cpu_total] :
    kind === 'memory' ? [values.node_memory_utilisation, values.node_memory_usage_wo_cache, values.node_memory_total] :
    [values.node_pod_quota && values.node_pod_running_count !== undefined ? values.node_pod_running_count / values.node_pod_quota : undefined,
      values.node_pod_running_count, values.node_pod_quota];
  const value = ratio !== undefined && total !== undefined && total > 0 ? `${Math.round(ratio * 100)}%` : '-';
  const formatted = (number: number) => kind === 'gpuMemory' || kind === 'memory' ? formatGpuMemory(number / 1024 ** 2) :
    kind === 'pods' ? String(Math.round(number)) : number.toFixed(2);
  const unit = kind === 'gpu' ? ` ${t('node.list.cards')}` : kind === 'cpu' ? ` ${t('node.list.cores')}` : '';
  const detail = used !== undefined && total !== undefined && total > 0 ? `${formatted(used)} / ${formatted(total)}${unit}` : '-';
  const allocated = kind === 'gpu' ? values.node_gpu_allocated === undefined ? undefined : `${values.node_gpu_allocated} ${t('node.list.cards')}` :
    kind === 'cpu' ? row.cpuRequested === undefined ? undefined : `${formatCpu(row.cpuRequested)} ${t('node.list.cores')}` :
    kind === 'memory' ? row.memoryRequested === undefined ? undefined : formatBytes(row.memoryRequested) : undefined;
  return <MetricCell value={value} detail={detail} {...(allocated === undefined ? {} : { allocation: t('node.list.allocated', { value: allocated }) })}
    data-ai-id={`${aiPrefix}:metric:${kind}:${row.name}`} tone={ratio !== undefined && ratio >= .9 ? 'warning' : 'neutral'} />;
}

/**
 * The taint count and its tooltip, shown beside the status in every state.
 *
 * A taint is a scheduling property, not a status: `dedicated=gpu` keeps ordinary
 * workloads off a node that is otherwise healthy. Showing the count only when the node
 * was cordoned hid that case, and made the taint look like a fourth status value.
 *
 * The tooltip is where the raw form lives. Each taint reads as a small block instead of
 * one `key=value:effect` string: the reader scans the readable name, and the raw key and
 * value stay underneath because that is what `kubectl describe` prints and what they
 * will paste into a ticket.
 */
export function NodeTaintsTooltip({ row, aiPrefix }: { row: NodeSummary; aiPrefix: string }): React.ReactElement {
  const t = useT();
  return <Tooltip content={<span className="flex flex-col gap-1.5" data-ai-id={`${aiPrefix}:taints:tip:${row.name}`}>
    <span className="font-medium">{t('node.status.taints')}</span>
    {row.taints.map((taint) => {
      const name = friendlyName(taint.key);
      const effect = t(`node.taints.effect.${taint.effect}` as 'node.taints.effect.NoSchedule');
      const valueText = taintValueText(taint.value);
      /*
       * No `text-ai-fg-*` anywhere in here: the panel is inverted (`bg-ai-fg` with
       * `text-ai-bg`), so a foreground token is ink on ink. The readable line inherits
       * the panel's own colour; the raw key and value step back with opacity rather
       * than a second token, which keeps them legible whatever the panel's palette is.
       */
      return <span key={`${taint.key}=${taint.value}:${taint.effect}`}
        className="flex flex-col gap-0.5 border-t border-current/25 pt-1.5 first:border-t-0 first:pt-0"
        data-ai-row={`${taint.key}=${taint.value}:${taint.effect}`}>
        <span className="flex flex-col">
          {name ? <span>{name}</span> : null}
          <span className="break-all font-ai-mono text-[11px] opacity-75">{taint.key}</span>
        </span>
        {taint.value ? <span className="flex items-baseline gap-1.5">
          <span className="opacity-75">{t('node.taints.value')}</span>
          {valueText ? <span>{valueText}</span> : null}
          <span className="break-all font-ai-mono text-[11px] opacity-75">{taint.value}</span>
        </span> : null}
        <span className="flex items-baseline gap-1.5">
          <span className="opacity-75">{t('node.taints.effect')}</span>
          <span>{effect}</span>
          <span className="font-ai-mono text-[11px] opacity-75">{taint.effect}</span>
        </span>
      </span>;
    })}
  </span>}>
    <span data-ai-id={`${aiPrefix}:taints:${row.name}`} className="cursor-help">
      <Badge tone="warning">{t('node.taints.countLabel', { count: row.taints.length })}</Badge>
    </span>
  </Tooltip>;
}
