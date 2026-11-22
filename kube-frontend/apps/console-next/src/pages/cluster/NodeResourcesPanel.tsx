import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  nodeResourcesApi,
  type NodePodRow,
  type NodePodTrend,
  type NodePodUsage,
} from '@kube-ai-hub/api-client';
import { ResourceList, Badge, type ListSchema } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatAge, formatDuration, formatTimestamp } from '@/lib/time';
import { eventReasonText, eventTypeLabel } from '@/lib/status';
import { useClusterProjectIndex } from './useClusterProjectIndex';
import { useClusterReady } from './useClusterReady';
import { NotReadyBody } from './ClusterNotReadyPanel';
import {
  POD_METRICS,
  podTableColumns,
  usePodTrendWindow,
} from './PodsTable';
import { NodePodContainersList } from './NodePodContainersDialog';

type NodeEvent = Awaited<ReturnType<ReturnType<typeof nodeResourcesApi>['events']>>[number];
type Row = NodePodRow | NodeEvent;

/**
 * The node detail's 容器组 and 事件 tabs.
 *
 * 容器组 follows the old console's card (`components/Cards/Pods/Item.jsx`) in a denser
 * shape than a column per fact:
 *
 * - **Seven columns, not eleven.** 容器, 创建时间 and 状态 each cost a column for a fact
 *   that qualifies the pod's name. The counter is a badge beside the name, and the
 *   status badge, its kubectl reason and the creation time share the name cell's second
 *   line — the card's own reading order, name first and its state and age below.
 * - **The container list opens from the row.** A click anywhere in the row expands the
 *   pod's containers in a full-width row beneath it, and a second click closes it. The
 *   old card expanded in place, and a dialog per pod was one extra action for something
 *   the card showed inline. Hover was tried and removed: an expanding row moves the rows
 *   below the pointer, so the preview jumped down the table.
 *
 * Two rounds of fixes live in this file's history, and both are instructive:
 *
 * 1. 2026-11-21 the tab rendered only 名称 / 项目 / 状态. The data was in the response all
 *    along (`WorkloadSummary.podIP`, and the pod object behind it), so it was a
 *    rendering gap, not a missing read.
 * 2. 2026-11-22 every CPU/内存 cell read `-` while the API answered 174 series: the read
 *    asked for a **range matrix** and parsed the **instant vector** field. That is fixed
 *    in `podMetrics`, and the value cells now share one formatter with the trend.
 *
 * Column order follows the card's reading order: 名称 → 项目/容器组 IP → GPU →
 * GPU 显存 → CPU → 内存. 项目 stays because a node runs pods from several projects, and
 * it shares a cell with the pod's address: both are one short string about the same
 * object, and stacking them costs the width of one.
 */
export function NodeResourcesPanel({ cluster, node, kind }: { cluster: string; node: string; kind: 'pods' | 'events' }): React.ReactElement {
  const t = useT();
  const workspaceOf = useClusterProjectIndex(cluster);
  const readiness = useClusterReady(cluster);
  const list = useResourceListState<'name'>({ defaultSortBy: 'name', resetOn: [cluster, node, kind] });
  const query = useQuery<Row[]>({
    queryKey: ['node-resources', cluster, node, kind],
    /*
     * Not gated on readiness: a disabled query sits in `isPending` forever, which
     * renders as a table that is still loading rather than as an answer. Letting it
     * run costs one request and lets the response speak — a not-ready cluster answers
     * 500 with "cluster x is not ready", which the error panel shows with a retry,
     * while a member cluster that answers 200-with-empty is caught by the notice
     * above. Both are visible; neither is a silent spinner.
     */
    queryFn: ({ signal }) => kind === 'pods' ? nodeResourcesApi(api).pods({ cluster, node, signal }) : nodeResourcesApi(api).events({ cluster, node, signal }),
  });

  /*
   * 项目 and 状态 filters.
   *
   * Both narrow a list that is already loaded whole (one node's pods, read in one
   * paged sweep), so they filter in the browser rather than sending a second request:
   * the node read has no status/namespace parameter that the old console used, and a
   * round trip per keystroke would make a 185-pod node feel slower than the table.
   *
   * Reset on node or tab change: a project name from the previous node may not exist on
   * this one, and an event row has no pod status to match.
   */
  const [projectFilter, setProjectFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  React.useEffect(() => {
    setProjectFilter('');
    setStatusFilter('');
  }, [cluster, node, kind]);

  /** Every project this node's pods belong to, in first-seen order. */
  const projectOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of (query.data ?? []) as Row[]) {
      if (!('namespace' in row) || !row.namespace) continue;
      if (!seen.has(row.namespace)) seen.set(row.namespace, row.namespace);
    }
    return [...seen.keys()].sort((left, right) => left.localeCompare(right))
      .map((namespace) => ({ value: namespace, label: namespace }));
  }, [query.data]);

  const projectFilterControl = React.useMemo(() => ({
    key: 'project',
    title: t('cluster.workloads.column.project'),
    allLabel: t('node.pods.filter.allProjects'),
    options: projectOptions,
    // A node can run pods from dozens of projects; typing part of a name beats scrolling.
    searchable: true,
    emptyText: t('node.pods.filter.noProject'),
    aiId: 'node-pods:filter:project',
    // 312px: project names here run to ~40 characters (`envoy-ai-gateway-system`), and the
    // 208px trigger ellipsised most of them. 50% wider than the shared `w-52` default.
    widthClass: 'w-full sm:w-[19.5rem]',
  }), [t, projectOptions]);

  const statusFilterControl = React.useMemo(() => ({
    key: 'status',
    title: t('workloads.filter.statusLabel'),
    allLabel: t('workloads.filter.status'),
    /*
     * The three states a pod reports in this client's vocabulary (`POD_STATUS`), not the
     * API's `Running` / `Pending` / `Succeeded` phases: the cell prints `statusLabel` of
     * the same value, so the option a reader picks is the word they see in the column.
     */
    options: [
      { value: 'running', label: t('workloads.filter.status.running') },
      { value: 'waiting', label: t('workloads.filter.status.waiting') },
      { value: 'terminated', label: t('workloads.status.terminated') },
    ],
    aiId: 'node-pods:filter:status',
    widthClass: 'w-full sm:w-40',
  }), [t]);

  /*
   * Current values are a **second** read, and its failure must not take the list down:
   * a cluster without a monitoring backend still has pods, and hiding them because a
   * metric is missing would be the "read failed looks like nothing" mistake in reverse.
   * `undefined` therefore means "unreported" and renders `-`; only a real 0 is printed
   * as 0. Nothing is polled: this is a current-value read on a list that refreshes on
   * demand.
   */
  const metrics = useQuery<Record<string, NodePodUsage>>({
    queryKey: ['node-pod-metrics', cluster, node],
    queryFn: ({ signal }) => nodeResourcesApi(api).podMetrics({ cluster, node, signal }),
    enabled: kind === 'pods',
    staleTime: 30_000,
    retry: false,
  });

  const filtered = (query.data ?? []).filter((row) => {
    if (!JSON.stringify(row).toLowerCase().includes(list.search.toLowerCase())) return false;
    // The filters are client-side: the node read returns every pod on the node in one
    // sweep, so narrowing it here is a re-render, not a second round trip.
    if (projectFilter && (!('namespace' in row) || row.namespace !== projectFilter)) return false;
    if (statusFilter && (!('status' in row) || row.status !== statusFilter)) return false;
    return true;
  });
  const narrowed = Boolean(projectFilter || statusFilter || list.search.trim());

  /*
   * Trends are read for the **visible page only**.
   *
   * Four metrics for every pod on a 185-pod node over an hour is ~760 KB; the rows on
   * screen are the only ones whose curves anybody can see. The slice below is the same
   * one the table renders, so the request and the drawing cannot disagree about which
   * pods are being asked about.
   */
  const pageRows = filtered.slice((list.page - 1) * list.pageSize, list.page * list.pageSize);
  const visiblePods = React.useMemo(
    () => (kind === 'pods' ? (pageRows as NodePodRow[]).map((row) => `${row.namespace}/${row.name}`) : []),
    [kind, pageRows],
  );
  /*
   * The window is resolved **once per node**, not per render.
   *
   * `resolveRange` reads `Date.now()`, so calling it during render produced a new `end`
   * every second and therefore a new query key — the trend read refetched forever and the
   * curves never settled. There is no control to change the window now, so the only event
   * that re-resolves it is moving to another node.
   */
  const resolved = usePodTrendWindow([cluster, node]);
  const trends = useQuery<NodePodTrend[]>({
    queryKey: ['node-pod-trends', cluster, node, resolved.start, resolved.end, resolved.step, visiblePods.join(',')],
    queryFn: ({ signal }) => nodeResourcesApi(api).podTrends({
      cluster, node,
      pods: visiblePods,
      metrics: POD_METRICS.map((entry) => entry.metric),
      start: resolved.start,
      end: resolved.end,
      step: resolved.step,
      signal,
    }),
    enabled: kind === 'pods' && visiblePods.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  /** `namespace/pod` + metric → the curve to draw in that cell. */
  const trendOf = React.useCallback(
    (row: NodePodRow, metric: string) =>
      trends.data?.find((entry) => entry.key === `${row.namespace}/${row.name}` && entry.metric === metric)?.points ?? [],
    [trends.data],
  );

  const usageOf = (row: NodePodRow): NodePodUsage | undefined =>
    metrics.data?.[`${row.namespace}/${row.name}`];

  /*
   * The pod columns come from `PodsTable`, not from a copy here.
   *
   * The component detail draws the same table for a Service's backends, and the old
   * console used one card for both. Two copies would drift the way this file already
   * drifted twice from the old card.
   */
  const podColumns = podTableColumns({
    aiPrefix: 'node-pods',
    cluster,
    workspaceOf,
    usageOf,
    trendOf,
    window: resolved,
  }) as ListSchema<Row>['columns'];

  const schema: ListSchema<Row> = {
    title: t(kind === 'pods' ? 'cluster.workloads.pods.title' : 'node.detail.events'), description: '',
    rowKey: (row) => 'namespace' in row ? `${row.namespace}/${row.name}` : row.name,
    rowAttributes: (row) => ({ 'data-ai-row': row.name }),
    search: { placeholder: t('cluster.searchPlaceholder'), aiId: `node-${kind}:search` },
    refresh: { label: t('common.refresh'), aiId: `node-${kind}:refresh`, busy: query.isFetching },
    // Only the identity column is permanent; the four readings can be hidden, which is
    // how a narrow screen keeps name / project / status.
    columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: `node-${kind}:columns` },    columns: kind === 'pods' ? podColumns : [
      /*
       * The old console's event card, column for column: 类型 / 原因 / 来源 / 消息,
       * plus one time column that carries both facts.
       *
       * 事件年龄 became 已发生时间 at the reader's request, and the repeat count moved
       * into the same cell rather than keeping a column of its own: an event's time and
       * "how many times" are read together ("3 分钟前 × 3"), and a separate 次数 column
       * spent a whole column on a number that is usually 1.
       */
      { key: 'type', title: t('cluster.column.status'), render: (row) => {
        // `Warning` is the only type that needs attention; `Normal` is the default.
        const type = (row as NodeEvent).type || '-';
        return <Badge tone={type === 'Warning' ? 'warning' : 'success'}>{eventTypeLabel(t, type)}</Badge>;
      } },
      { key: 'reason', title: t('node.event.reason'), render: (row) => {
        const reason = (row as NodeEvent).reason || '-';
        const readable = eventReasonText(t, reason);
        /*
         * Both spellings, not one.
         *
         * The sentence is what a reader can act on; the raw token is what they will
         * search for and what `kubectl describe` prints, so hiding it behind a tooltip
         * would break the comparison they are about to make. Two lines in one cell is
         * the cheapest way to keep both.
         *
         * An unknown reason shows only itself: a guessed sentence is worse than a
         * token the reader can look up.
         */
        if (!readable) return <span className="font-ai-mono text-[11px] text-ai-fg-secondary">{reason}</span>;
        return <span className="flex flex-col gap-0.5">
          <span className="text-ai-fg">{readable}</span>
          <span className="font-ai-mono text-[11px] text-ai-fg-muted">{reason}</span>
        </span>;
      } },
      { key: 'lastSeen', title: t('node.event.lastSeen'), render: (row) => {
        const event = row as NodeEvent;
        /*
         * The old console's `EventsMapper` shape, reproduced: one line when the event
         * fired once, two when it repeats —
         *
         *   3 分钟前
         *   3 分钟前（近 5 小时发生 7 次）
         *
         * The first line is "how long ago", the bracket is "over what span, how many
         * times". Reading them together is why the count belongs in this cell and not
         * in a column of its own: `× 7` beside a timestamp says nothing about whether
         * the seven happened in a minute or a week.
         *
         * `title` carries the absolute time of the last occurrence — the relative
         * wording is easier to scan, but "when exactly" still has to be reachable.
         */
        const last = formatAge(event.lastSeen, t);
        const span = event.count > 1
          ? formatDuration(event.firstSeen, t)
          : '';
        return <span className="flex flex-col" title={formatTimestamp(event.lastSeen)}>
          <span className="whitespace-nowrap">
            {event.count === 1 ? last
              : event.count === 2 ? t('node.event.ageTwice' as never, { lastTime: last, duration: span })
                : t('node.event.ageRepeated' as never, { lastTime: last, count: event.count, duration: span })}
          </span>
        </span>;
      } },
      { key: 'source', title: t('node.event.source'), render: (row) => {
        const source = (row as NodeEvent).source;
        return <span className="block max-w-56 truncate" title={source}>{source || '-'}</span>;
      } },
      { key: 'message', title: t('node.event.message') },
    ],
    /*
     * The container list, in place under the pod it belongs to.
     *
     * This is the old card's expansion, not a dialog: the row grows and the containers
     * appear beneath it, so comparing two pods' containers does not mean opening and
     * closing an overlay. A pod with no containers has nothing to show and returns
     * `null`, which also removes its disclosure control.
     *
     * Declared only for the pods tab: `expandedRow` adds a disclosure column to the
     * table, and the events tab has nothing to expand — declaring it unconditionally
     * shifted every event column one cell to the right.
     */
    ...(kind === 'pods' ? {
      expandedRow: (row: Row) => {
        const pod = row as NodePodRow;
        if (pod.totalContainers === 0) return null;
        return (
          <NodePodContainersList
            cluster={cluster}
            namespace={pod.namespace}
            podName={pod.name}
            containers={pod.containers}
            workspace={workspaceOf.get(pod.namespace) ?? 'public'}
          />
        );
      },
    } : {}),
    /*
     * The project and status pickers narrow several rows at once, so they live in the
     * toolbar rather than on a column header — the name cell already carries the status,
     * and a header filter on it would have to sit beside a two-line title.
     */
    ...(kind === 'pods' ? { filters: [projectFilterControl, statusFilterControl] } : {}),
    narrowed,
    empty: {
      title: t('common.empty'),
      description: t('node.resources.empty'),
      // "Nothing here yet" and "nothing matches what you typed" are different answers,
      // and the second one is the only one that tells the reader to clear the box.
      noMatchTitle: t('node.list.noMatch'),
      noMatchDescription: t('node.resources.empty'),
    },
    labels: { selectAll: t('table.selectAll'), selectRow: (index) => t('table.selectRow', { index }),
      moreActions: t('table.moreActions'), previous: t('table.previous'), next: t('table.next'),
      selected: (count) => t('table.selectedCount', { count }), pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'),
      // Without this the search box falls back to ai-kit's built-in wording, which
      // does not follow the language switcher. Named after the search target, like the
      // node list's "清除按名称或 IP 搜索", so the two read as one family.
      clearSearch: t('node.filter.clear', { title: t('cluster.searchPlaceholder') }),
      // One button clears the search and both pickers, so a reader who filtered to
      // nothing has a way back that does not mean re-picking each control.
      clearFilters: t('node.filter.clearAll') },
    pagination: { page: list.page, pageSize: list.pageSize, total: filtered.length, pageSizeOptions: [20, 50, 100] },
  };

  /*
   * The column chooser needs a host to own the selection.
   *
   * The schema declared `columnVisibility` without either half of the wiring, so the
   * chooser rendered as an empty panel — `column-visibility-contract` caught it. The key
   * includes `kind` because pods and events have different column sets; sharing one
   * preference would hide a column the other list does not have.
   */
  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility(`node-${kind}`, columnKeys);

  /*
   * One notice for both monitoring failures.
   *
   * The current-value read and the trend read are separate requests, but a reader who
   * sees `-` in four columns and no curves does not need two sentences saying the same
   * thing; what matters is that the reason is stated and the rows are still true.
   */
  const metricsUnavailable = metrics.isError || trends.isError;

  return <div data-ai-id={`node-detail:${kind}`}>
    {readiness.notReady ? (
      /*
       * The same panel the cluster layout shows, not a second wording: this page keeps
       * its own header and tabs, so it does not get the layout's early return, but the
       * situation is identical. An empty table here would claim this node has no
       * resources — a fact nobody checked while the cluster is down.
       */
      <NotReadyBody cluster={cluster} notReady message={readiness.message} showOverviewLink={false} />
    ) : query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId={`node-${kind}:retry`} /> :
      <>
        {/* The metrics reads are their own failure: the rows are still true, so the
            table stays and the derived columns say why they are empty. */}
        {kind === 'pods' && metricsUnavailable ? (
          <p className="mb-2 text-xs text-ai-fg-muted" data-ai-id="node-pods:metrics-unavailable">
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
          {...(kind === 'pods' ? {
            filters: { project: projectFilter, status: statusFilter },
            onFiltersChange: (next: Record<string, string>) => {
              setProjectFilter(next['project'] ?? '');
              setStatusFilter(next['status'] ?? '');
              // A narrowed list starts at page one: otherwise the reader lands on an
              // empty page three of a one-page result.
              list.setPage(1);
            },
          } : {})}
          onPageChange={list.setPage} onPageSizeChange={list.setPageSize} onRefresh={() => void query.refetch()}
          {...(kind === 'pods' ? { rowClickable: true, expandAiPrefix: 'node-pods:expand' } : {})} />
      </>}
  </div>;
}
