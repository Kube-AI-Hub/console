import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { Badge, MetricCell, type ListColumn } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import type { NamespaceSummary } from '@kube-ai-hub/api-client';
import { useT } from '@/i18n';
import { formatTimestamp } from '@/lib/time';
import { statusLabel } from '@/lib/status';
import { useProjectGpuUsage, useProjectPods, withProjectGpu, withProjectUsage, type ProjectUsage } from '@/pages/cluster/queries';

/**
 * A project row with its metrics attached.
 *
 * `NamespaceSummary` plus the optional measurement fields `withProjectUsage` /
 * `withProjectGpu` add. Optional because a project absent from the metrics response has
 * no reading — see the `-` rule below.
 */
export type ProjectRow = NamespaceSummary & Partial<ProjectUsage>;

/** Where a project name links to, which differs between the two lists. */
export interface ProjectColumnOptions {
  /** Row-level metric handle prefix, e.g. `projects` / `workspace-projects`. */
  aiPrefix: string;
  /** The name cell's destination. */
  href: (row: ProjectRow) => { to: string; params: Record<string, string> };
}

/**
 * The columns both project lists carry.
 *
 * Extracted rather than duplicated: the cluster list and the workspace list read the
 * same collection and showed different subsets of the same fields, which is exactly how
 * the old console ended up with two drifting implementations of one table. Order matches
 * the old cluster page: name, status, workspace, GPU, GPU memory, CPU, memory, pods,
 * created.
 *
 * The name cell prints `别名(名称)` (the old console's `getDisplayNameNew`) and there is
 * no separate alias column: two cells for one object made the reader match them by eye.
 */
export function useProjectColumns(options: ProjectColumnOptions): Array<ListColumn<ProjectRow>> {
  const { aiPrefix, href } = options;
  const t = useT();

  return React.useMemo(() => {
    /*
     * A metric column renders `-` until the reading exists.
     *
     * An empty cell reads as "not loaded", while `-` is the old console's own word for
     * "no series" (`getLastValue` defaults to `-`, never 0). `0` would be a claim nobody
     * measured — on mlu370 one project of 31 holds a GPU.
     */
    const metricColumn = (
      key: 'gpu' | 'gpuMemory' | 'cpu' | 'memory' | 'pods',
      title: string,
      read: (row: ProjectRow) => string | number | undefined,
      extra: { width: number; hideable?: boolean; hideBelow?: 'md' | 'lg' | 'xl' },
    ): ListColumn<ProjectRow> => ({
      key,
      title,
      ...extra,
      render: (row) => {
        const value = read(row);
        return (
          <MetricCell
            value={value === undefined || value === '' ? '-' : value}
            data-ai-id={`${aiPrefix}:${key}:${row.name}`}
          />
        );
      },
    });

    return [
      {
        key: 'name',
        title: t('cluster.column.name'),
        // Pinned: the row's identity, kept in place while the metric columns scroll.
        width: 260,
        pin: 'start',
        render: (row) => (
          <span className="flex min-w-0 flex-col" {...actionProps(`${aiPrefix}:name:${row.name}`)}>
            <Link
              {...href(row)}
              className="truncate font-medium text-ai-link hover:underline"
              data-ai-id={`${aiPrefix}:link:${row.name}`}
            >
              {displayName(row)}
            </Link>
            <span className="truncate text-[11px] text-ai-fg-muted">{row.description || '-'}</span>
          </span>
        ),
      },
      {
        key: 'status',
        title: t('cluster.column.status'),
        width: 120,
        hideBelow: 'md',
        render: (row) => (
          <Badge tone={row.status === 'Active' ? 'success' : 'warning'}>{statusLabel(t, row.status)}</Badge>
        ),
      },
      {
        key: 'workspace',
        title: t('cluster.column.workspace'),
        width: 160,
        hideable: true,
        hideBelow: 'lg',
        render: (row) => (
          <span className="truncate text-ai-fg-secondary">{row.workspace || t('project.filter.unassigned')}</span>
        ),
      },
      metricColumn('gpu', t('node.list.gpu'), (row) => row.gpuUsed, { width: 100, hideable: true, hideBelow: 'xl' }),
      metricColumn('gpuMemory', t('node.list.gpuMemory'), (row) => row.gpuMemoryUsed, { width: 110, hideable: true, hideBelow: 'xl' }),
      metricColumn('cpu', t('cluster.column.cpuUsage'), (row) => row.cpuUsed, { width: 100, hideBelow: 'lg' }),
      metricColumn('memory', t('cluster.column.memoryUsage'), (row) => row.memoryUsed, { width: 110, hideBelow: 'lg' }),
      metricColumn('pods', t('cluster.column.pods'), (row) => row.podCount, { width: 90, hideable: true, hideBelow: 'xl' }),
      {
        key: 'createTime',
        title: t('cluster.column.createdAt'),
        width: 170,
        hideable: true,
        hideBelow: 'xl',
        render: (row) => <span className="tabular-nums text-ai-fg-muted">{formatTimestamp(row.createdAt)}</span>,
      },
    ];
  }, [aiPrefix, href, t]);
}

/**
 * `别名(名称)`, the old console's `getDisplayNameNew`.
 *
 * The alias first because it is the name a reader recognises, the namespace in
 * parentheses because that is what `kubectl get ns` and every API call uses. Showing the
 * alias alone loses the second; showing them in two columns costs a column and makes the
 * reader match two cells by eye.
 */
export function displayName(row: { name: string; alias: string }): string {
  return row.alias ? `${row.alias}(${row.name})` : row.name;
}

/**
 * Attach usage to rows for either list.
 *
 * Both metric families are read cluster-wide, not per project: one request covers every
 * row, while filtering by project or workspace would add a request and buy nothing. The
 * identical query keys also mean the two lists warm each other's data.
 */
export function useProjectRows(cluster: string, rows: NamespaceSummary[]): ProjectRow[] {
  const t = useT();
  const pods = useProjectPods(cluster);
  const gpu = useProjectGpuUsage(cluster);
  return React.useMemo(
    () => withProjectGpu(
      withProjectUsage(rows, pods.data, t('cluster.resourceMonitor.cores')),
      gpu.data,
      { cards: t('node.list.cards') },
    ),
    [rows, pods.data, gpu.data, t],
  );
}
