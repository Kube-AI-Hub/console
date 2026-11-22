import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { NodePodRow, NodePodTrend, NodePodUsage } from '@kube-ai-hub/api-client';
import { Badge, ResourceList, Tooltip, type ListColumn, type ListSchema } from '@kube-ai-hub/ui';
import { resolveRange, type TimeRange } from '@kube-ai-hub/ui/charts';
import { useT } from '@/i18n';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatTimestamp } from '@/lib/time';
import { statusLabel } from '@/lib/status';
import { formatCpuCores, formatMetricBytes } from '@/lib/metrics';
import { useClusterProjectIndex } from './useClusterProjectIndex';
import { NodePodContainersList } from './NodePodContainersDialog';
import { PodSparkline } from './PodSparkline';

/**
 * 容器组表：the pod table shared by the node detail and the component detail.
 *
 * Both pages ask the same question about a different set of pods — the node tab about
 * one machine's, the component detail about one Service's backends — and the old
 * console used the *same* card for both (`components/Cards/Pods`). The columns, the
 * GPU-first order, the in-row container expansion and the `-` rule for unreported
 * metrics are therefore written once here.
 *
 * The two callers differ in exactly two ways, and both are parameters rather than
 * branches:
 * - **how the pods are read**, because a node is read by `nodeName` and a component by
 *   its Service selector;
 * - **how the readings are read**, because the monitoring API has a node-scoped and a
 *   namespace-scoped form of the same four metrics.
 *
 * The node tab keeps its own query because it also has an 事件 tab, project and status
 * filters and a not-ready notice; it consumes `podTableColumns` and the shared
 * `usePodMetrics` / `usePodTrends` rather than a second copy of them.
 */

/**
 * The four per-pod metrics, in the order the old card read them.
 *
 * GPU first: this is an AI-compute console, and on a GPU node the card a pod is holding
 * and its memory are the numbers the reader came for. CPU and memory are the context.
 * The order is fixed here rather than left to the response, so two nodes never list the
 * same four readings differently.
 */
export const POD_METRICS = [
  { key: 'gpu', metric: 'pod_gpu_usage', columnKey: 'gpu', titleKey: 'node.list.gpu' },
  { key: 'gpuMemory', metric: 'pod_gpu_memory_usage', columnKey: 'gpuMemory', titleKey: 'node.list.gpuMemory' },
  { key: 'cpu', metric: 'pod_cpu_usage', columnKey: 'cpu', titleKey: 'cluster.column.cpu' },
  { key: 'memory', metric: 'pod_memory_usage_wo_cache', columnKey: 'memory', titleKey: 'cluster.column.memory' },
] as const;

export type PodMetricKey = (typeof POD_METRICS)[number]['key'];

/**
 * The window every row's curve covers.
 *
 * One fixed hour, with no control to change it. The table is a list: its question is
 * "how busy is this pod right now, and is that new", and an hour answers it. A picker
 * above a table reads as a *filter on the rows* — the reader expects the list to narrow,
 * not four sparklines to re-sample — and it was the only control that did not act on
 * the list. Trends over another period belong on the 监控 tab, which owns a window
 * control for the whole page.
 */
export const TREND_WINDOW_MS = 60 * 60 * 1000;

/** The one relative range these curves use. */
export function trendRange(): TimeRange {
  return { kind: 'relative', key: '1h', ms: TREND_WINDOW_MS };
}

/**
 * The window, resolved once per scope.
 *
 * `resolveRange` reads `Date.now()`, so calling it during render produced a new `end`
 * every second and therefore a new query key — the trend read refetched forever and the
 * curves never settled. There is no control to change the window, so the only event that
 * re-resolves it is moving to another object.
 */
export function usePodTrendWindow(scope: readonly unknown[]): { start: number; end: number; step: string } {
  const [resolved, setResolved] = React.useState(() => resolveRange(trendRange()));
  const key = JSON.stringify(scope);
  React.useEffect(() => { setResolved(resolveRange(trendRange())); }, [key]);
  return resolved;
}

/**
 * One reading, formatted the way the old card printed it.
 *
 * `undefined` is `-`, never 0: "idle" and "not collected" are different facts, and a
 * GPU node with no `pod_gpu_usage` series is the common case rather than an idle card.
 */
export function formatPodMetric(
  t: ReturnType<typeof useT>,
  key: PodMetricKey,
  value: number | undefined,
): string {
  if (value === undefined) return '-';
  if (key === 'cpu') return formatCpuCores(value, t('cluster.resourceMonitor.cores'));
  if (key === 'gpu') return `${Number(value.toFixed(2))} ${t('node.list.cards')}`;
  return formatMetricBytes(value);
}

export interface PodTableColumnsOptions {
  /** Stable prefix for every `data-ai-id`, e.g. `node-pods` / `component-pods`. */
  aiPrefix: string;
  cluster: string;
  /** `namespace → workspace`, so a row can link into its own project console. */
  workspaceOf: ReadonlyMap<string, string>;
  /** `namespace/pod` → the four readings. */
  usageOf: (row: NodePodRow) => NodePodUsage | undefined;
  /** `namespace/pod` + metric → one curve. */
  trendOf: (row: NodePodRow, metric: string) => NodePodTrend['points'];
  /** The window the curves cover, shared by every row in the table. */
  window: { start: number; end: number };
}

/**
 * The columns both pod tables carry, in the old card's reading order.
 *
 * 名称（+ 状态/原因/时间） → 项目 / 容器组 IP → GPU → GPU 显存 → CPU → 内存.
 * The container counter rides as a badge beside the name; 容器, 创建时间 and 状态 are
 * not columns, because each qualifies the name rather than adding a fact of its own.
 */
export function podTableColumns(options: PodTableColumnsOptions): Array<ListColumn<NodePodRow>> {
  const { aiPrefix, cluster, workspaceOf, usageOf, trendOf, window } = options;
  const t = useT();

  const metricColumn = (entry: (typeof POD_METRICS)[number]): ListColumn<NodePodRow> => ({
    key: entry.columnKey,
    title: t(entry.titleKey),
    hideable: true,
    render: (row) => {
      const usage = usageOf(row);
      const value = entry.key === 'cpu' ? usage?.cpu
        : entry.key === 'memory' ? usage?.memory
          : entry.key === 'gpu' ? usage?.gpu : usage?.gpuMemory;
      const points = trendOf(row, entry.metric);
      return <span className="flex min-w-0 flex-col" data-ai-id={`${aiPrefix}:${entry.key}:${row.name}`}>
        <span className="tabular-nums text-ai-fg-secondary" data-ai-id={`${aiPrefix}:${entry.key}`}>
          {formatPodMetric(t, entry.key, value)}
        </span>
        <PodSparkline
          start={window.start}
          end={window.end}
          points={points}
          label={`${t(entry.titleKey)} · ${row.name}`}
          aiId={`${aiPrefix}:trend:${entry.key}:${row.name}`}
        />
      </span>;
    },
  });

  return [
    {
      key: 'name',
      title: t('cluster.column.name'),
      /*
       * Pinned: the row's identity, kept in place while the metric columns scroll. A
       * 7-column table on a 1024px screen scrolls, and an unpinned name scrolls out of
       * view — the reader then sees four numbers with no idea which pod they belong to.
       */
      width: 260,
      pin: 'start',
      /*
       * Two lines, the way the old card read: the name and, under it, what qualifies it.
       *
       * The second line carries three facts the table used to spend columns on: the
       * status badge, the kubectl reason when it says more than the phase, and the
       * creation time (or, for a pod that is not running, the reason). The card read
       * them in that order too — name, then its state, then its age.
       */
      render: (row) => {
        const workspace = workspaceOf.get(row.namespace) ?? 'public';
        const running = row.status === 'running' || row.status === 'completed';
        return <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <a className="truncate text-ai-link hover:underline"
              href={`/kube-frontend/${encodeURIComponent(workspace)}/clusters/${encodeURIComponent(cluster)}/projects/${encodeURIComponent(row.namespace)}/pods/${encodeURIComponent(row.name)}`}
              data-ai-id={`${aiPrefix}:link:${row.name}`}>{row.name}</a>
            {/* The counter is also the affordance: a pod with containers opens its list,
                and the number says how many there are before the reader commits. */}
            {row.totalContainers > 0 ? (
              <span className="shrink-0 rounded-ai-sm bg-ai-surface-3 px-1 text-[11px] tabular-nums text-ai-fg-secondary"
                data-ai-id={`${aiPrefix}:containers:${row.name}`}
                title={t('node.pods.containers.hint')}>
                {row.readyContainers}/{row.totalContainers}
              </span>
            ) : null}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge data-ai-id={`${aiPrefix}:status:${row.name}`}>{statusLabel(t, row.status)}</Badge>
            {/* The old card printed the kubectl reason under the name; without it a
                waiting pod and a waiting-because-the-image-is-wrong pod look the same. */}
            {row.statusReason ? (
              <span className="text-[11px] text-ai-fg-muted" data-ai-id={`${aiPrefix}:status-reason`}>{row.statusReason}</span>
            ) : null}
            <span className="text-[11px] tabular-nums text-ai-fg-muted" data-ai-id={`${aiPrefix}:created-at`}>
              {running ? formatTimestamp(row.createdAt) : (row.statusReason ? '' : '-')}
            </span>
          </span>
        </span>;
      },
    },
    {
      /*
       * 项目 and 容器组 IP are one column, stacked.
       *
       * Both are short strings about the same object — a pod lives in exactly one
       * project and holds one primary address — and each on its own spent a column's
       * width on ten characters. The IP keeps its own handle and its text stays the
       * primary address alone; the `+N` badge is a sibling, so an automation reading the
       * cell still gets `10.233.71.9`, never `10.233.71.9+1`.
       */
      key: 'namespace',
      title: t('node.pods.column.projectIp'),
      render: (row) => {
        const [primary, ...rest] = row.podIPs;
        return <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-ai-fg-secondary" data-ai-id={`${aiPrefix}:project`}>{row.namespace || '-'}</span>
          <span className="flex items-center gap-1">
            <span className="font-mono text-[11px] tabular-nums text-ai-fg-muted" data-ai-id={`${aiPrefix}:pod-ip`}>
              {primary || '-'}
            </span>
            {/* Every address, not just the primary. A pod on a multi-NIC network has one
                IP per attachment, and the old card showed the count as a badge whose
                tooltip listed them; a reader debugging SR-IOV needs the second one and
                cannot get it from `status.podIP`. */}
            {rest.length > 0 ? (
              <Tooltip content={<ul className="flex flex-col gap-0.5">
                {rest.map((ip) => <li key={ip} className="font-mono">{ip}</li>)}
              </ul>}>
                <span className="rounded-ai-sm bg-ai-surface-3 px-1 text-[11px] tabular-nums text-ai-fg-secondary"
                  data-ai-id={`${aiPrefix}:pod-ip-more`} aria-label={t('node.pods.containers.moreIps', { count: rest.length })}>
                  +{rest.length}
                </span>
              </Tooltip>
            ) : null}
          </span>
        </span>;
      },
    },
    ...POD_METRICS.map(metricColumn),
  ];
}

/**
 * The container list, in place under the pod it belongs to (the old card's expansion).
 *
 * Kept as a named component rather than a helper returning JSX: `expandedRow`'s
 * `ReactNode` comes from ai-kit's own React types, so each call site inlines the
 * element (see `PodsTable` / `NodeResourcesPanel`) instead of returning it from a
 * function annotated in the app's namespace.
 */
export function PodContainerRow({
  cluster,
  workspaceOf,
  row,
}: {
  cluster: string;
  workspaceOf: ReadonlyMap<string, string>;
  row: NodePodRow;
}): React.ReactElement | null {
  if (row.totalContainers === 0) return null;
  return <NodePodContainersList
    cluster={cluster}
    namespace={row.namespace}
    podName={row.name}
    containers={row.containers}
    workspace={workspaceOf.get(row.namespace) ?? 'public'}
  />;
}
export interface PodsTableProps {
  cluster: string;
  /** Stable prefix for every `data-ai-id`, e.g. `component-pods`. */
  aiPrefix: string;
  /** Where the rows come from: a Service selector, a node, … */
  load: (params: { signal?: AbortSignal }) => Promise<NodePodRow[]>;
  /** Current values of the four readings, keyed `namespace/pod`. */
  loadMetrics: (pods: readonly string[], params: { signal?: AbortSignal }) => Promise<Record<string, NodePodUsage>>;
  /** Curves for the visible page, over `start`–`end` at `step`. */
  loadTrends: (params: {
    pods: readonly string[];
    metrics: readonly string[];
    start: number;
    end: number;
    step: string;
    signal?: AbortSignal;
  }) => Promise<NodePodTrend[]>;
  /**
   * The empty state's two answers: "this component has no backends" and "nothing
   * matches the search". They are different facts and the table never merges them.
   */
  emptyTitle: string;
  emptyDescription: string;
}

/**
 * A whole pod table: rows, the four readings, their curves, the container expansion.
 *
 * Used by the component detail. The node detail's 容器组 tab keeps its own list because
 * it also carries an 事件 tab, two filters and a not-ready notice, but it draws the same
 * columns through `podTableColumns`.
 */
export function PodsTable({
  cluster,
  aiPrefix,
  load,
  loadMetrics,
  loadTrends,
  emptyTitle,
  emptyDescription,
}: PodsTableProps): React.ReactElement {
  const t = useT();
  const workspaceOf = useClusterProjectIndex(cluster);
  const list = useResourceListState<'name'>({ defaultSortBy: 'name', resetOn: [cluster] });

  const query = useQuery<NodePodRow[]>({
    queryKey: [aiPrefix, cluster],
    queryFn: ({ signal }) => load({ signal }),
  });

  const searched = React.useMemo(
    () => (query.data ?? []).filter((row) => JSON.stringify(row).toLowerCase().includes(list.search.toLowerCase())),
    [list.search, query.data],
  );
  const pageRows = React.useMemo(
    () => searched.slice((list.page - 1) * list.pageSize, list.page * list.pageSize),
    [list.page, list.pageSize, searched],
  );
  const visiblePods = React.useMemo(() => pageRows.map((row) => `${row.namespace}/${row.name}`), [pageRows]);

  /*
   * Current values are a **second** read, and its failure must not take the list down:
   * a cluster without a monitoring backend still has pods, and hiding them because a
   * metric is missing would be the "read failed looks like nothing" mistake in reverse.
   * Nothing is polled: this is a current-value read on a list that refreshes on demand.
   */
  const metrics = useQuery<Record<string, NodePodUsage>>({
    queryKey: [aiPrefix, cluster, 'metrics', visiblePods.join(',')],
    queryFn: ({ signal }) => loadMetrics(visiblePods, { signal }),
    enabled: visiblePods.length > 0,
    staleTime: 30_000,
    retry: false,
  });

  const window = usePodTrendWindow([cluster, aiPrefix]);
  const trends = useQuery<NodePodTrend[]>({
    queryKey: [aiPrefix, cluster, 'trends', window.start, window.end, window.step, visiblePods.join(',')],
    queryFn: ({ signal }) => loadTrends({
      pods: visiblePods,
      metrics: POD_METRICS.map((entry) => entry.metric),
      start: window.start,
      end: window.end,
      step: window.step,
      signal,
    }),
    enabled: visiblePods.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  /**
   * `namespace/pod` + metric → the curve to draw in that cell.
   *
   * The node-scoped read keys by `namespace/pod` (a node runs pods from several
   * projects, and pod names are not unique across them); the namespace-scoped read keys
   * by pod name alone (there is only one project in scope). Both are accepted so a
   * caller never has to know which form it is talking to.
   */
  const trendOf = React.useCallback(
    (row: NodePodRow, metric: string) => {
      const points = trends.data?.find(
        (entry) => (entry.key === `${row.namespace}/${row.name}` || entry.key === row.name) && entry.metric === metric,
      )?.points;
      return points ?? [];
    },
    [trends.data],
  );
  /**
   * `namespace/pod` → the four readings.
   *
   * Same two key shapes as `trendOf`: the namespace-scoped read answers one project, so
   * it keys by pod name; the node-scoped read keys by `namespace/pod`.
   */
  const usageOf = (row: NodePodRow): NodePodUsage | undefined =>
    metrics.data?.[`${row.namespace}/${row.name}`] ?? metrics.data?.[row.name];

  const columns: ListColumn<NodePodRow>[] = podTableColumns({ aiPrefix, cluster, workspaceOf, usageOf, trendOf, window });

  const schema: ListSchema<NodePodRow> = {
    rowKey: (row) => `${row.namespace}/${row.name}`,
    rowAttributes: (row) => ({ 'data-ai-row': row.name }),
    search: { placeholder: t('cluster.searchPlaceholder'), aiId: `${aiPrefix}:search` },
    // Only the identity column is permanent; the four readings can be hidden, which is
    // how a narrow screen keeps name / project / status.
    columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: `${aiPrefix}:columns` },
    columns,
    expandedRow: (row) => {
      if (row.totalContainers === 0) return null;
      return (
        <NodePodContainersList
          cluster={cluster}
          namespace={row.namespace}
          podName={row.name}
          containers={row.containers}
          workspace={workspaceOf.get(row.namespace) ?? 'public'}
        />
      );
    },
    narrowed: Boolean(list.search.trim()),
    empty: {
      title: emptyTitle,
      description: emptyDescription,
      // "Nothing here yet" and "nothing matches what you typed" are different answers,
      // and the second one is the only one that tells the reader to clear the box.
      noMatchTitle: t('node.list.noMatch'),
      noMatchDescription: emptyDescription,
    },
    labels: { selectAll: t('table.selectAll'), selectRow: (index) => t('table.selectRow', { index }),
      moreActions: t('table.moreActions'), previous: t('table.previous'), next: t('table.next'),
      selected: (count) => t('table.selectedCount', { count }), pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'),
      // Without this the search box falls back to ai-kit's built-in wording, which
      // does not follow the language switcher.
      clearSearch: t('node.filter.clear', { title: t('cluster.searchPlaceholder') }),
      clearFilters: t('node.filter.clearAll') },
    pagination: { page: list.page, pageSize: list.pageSize, total: searched.length, pageSizeOptions: [20, 50, 100] },
  };

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility(aiPrefix, columnKeys);

  /*
   * One notice for both monitoring failures: a reader who sees `-` in four columns and
   * no curves does not need two sentences saying the same thing; what matters is that
   * the reason is stated and the rows are still true.
   */
  const metricsUnavailable = metrics.isError || trends.isError;

  return <div data-ai-id={aiPrefix}>
    {query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId={`${aiPrefix}:retry`} /> : (
      <>
        {metricsUnavailable ? (
          <p className="mb-2 text-xs text-ai-fg-muted" data-ai-id={`${aiPrefix}:metrics-unavailable`}>
            {t('node.pods.metricsUnavailable')}
          </p>
        ) : null}
        <ResourceList schema={schema} rows={pageRows}
          loading={query.isPending} searchValue={list.keyword} onSearchChange={list.setKeyword}
          refreshing={query.isFetching && !query.isPending}
          {...(columnVisibility.visibleColumnKeys
            ? { visibleColumnKeys: columnVisibility.visibleColumnKeys }
            : {})}
          onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
          onRefresh={() => { void query.refetch(); void metrics.refetch(); void trends.refetch(); }}
          onPageChange={list.setPage}
          onPageSizeChange={(size: number) => { list.setPageSize(size); list.setPage(1); }} />
      </>
    )}
  </div>;
}
