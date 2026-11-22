import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accessReviewApi, nodesWriteApi, type NodeSummary } from '@kube-ai-hub/api-client';
import { AiSurface, Badge, Button, Icon, MetricRing, ResourceList, StatisticsGroup, Tooltip, cn, type ListColumn, type ListSchema, type StatisticItem } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useListRefresh } from '@/components/resource/useListRefresh';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { MutationAlert, ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { ExecConsoleDialog } from '@/components/resource/ExecConsoleDialog';
import { formatTimestamp } from '@/lib/time';
import { roleLabels } from './nodeRoles';
import { NodeMetricCell, NodeTaintsTooltip } from './nodeCells';
import { EdgeNodeJoinDialog } from './EdgeNodeJoinDialog';
import { NodeTaintsBulkDialog } from './NodeTaintsBulkDialog';
import { useNodesList, useNodesMetrics, useNodesStats } from './nodeListQueries';

/**
 * 边缘节点.
 *
 * The cluster node list deliberately excludes edge nodes (`labelSelector=!node-role.kubernetes.io/edge`):
 * a node that may be intermittently connected belongs in its own list, which is what the old
 * console does. This page reads the same kapis collection with the inverse selector, so no new
 * backend is involved, and links into the shared node detail (running status, pods, monitoring).
 *
 * The shape follows 节点 on purpose. These are the same objects split by one label, so a column,
 * a filter, a statistic or a row action that exists on one page and not the other reads as a
 * missing feature rather than as a scoped difference. What differs is only what "edge" implies:
 * the empty state offers the join dialog, and the join command is edge-specific.
 */

/**
 * Text size for the ring's centre label, matching the node list.
 *
 * `1/1` and `12/16` fit a 40px ring at 11px; `100/128` measures 41px and would
 * spill outside it. Stepping the size down keeps the counts inside the arc at any
 * fleet size instead of letting a large cluster look like a broken glyph.
 */
function healthRatioLabelSize(healthy: number | undefined, total: number | undefined): string {
  const label = `${healthy ?? 0}/${total ?? 0}`;
  if (label.length >= 7) return 'text-[9px]';
  if (label.length >= 5) return 'text-[10px]';
  return 'text-[11px]';
}

export interface EdgeNodesPageProps {
  cluster: string;
}

export function EdgeNodesPage({ cluster }: EdgeNodesPageProps): React.ReactElement {
  const t = useT();
  const client = useQueryClient();
  /*
   * `defaultOrder: 'asc'` for the same reason as the node list: the header cycle is
   * ascending → descending → `sortFallback`, and a descending default made the first
   * click ask for the order already in effect, so React saw no state change and the
   * header looked dead.
   */
  const list = useResourceListState<'name' | 'createTime'>({ defaultSortBy: 'name', defaultOrder: 'asc', defaultPageSize: 10, resetOn: [cluster] });
  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const [terminal, setTerminal] = React.useState<string | null>(null);
  const [joinOpen, setJoinOpen] = React.useState(false);
  /*
   * Which taint editor is open: the bulk one takes the current selection, the row
   * action takes one node. One state rather than two booleans, because the two
   * dialogs must never be open at once and a single value makes that impossible.
   */
  const [taintsTarget, setTaintsTarget] = React.useState<{ names: string[] } | null>(null);
  // The join dialog only makes sense for readers allowed to create nodes. Hide the entry
  // only on an explicit "false"; a failed check must not remove a permitted action.
  const canAddNode = useQuery({
    queryKey: ['can-create-nodes', cluster],
    queryFn: ({ signal }) => accessReviewApi(api).allowed({ cluster, verb: 'create', resource: 'nodes', group: 'resources.kubesphere.io', signal }),
    staleTime: 60_000,
    retry: false,
  });
  React.useEffect(() => {
    setTerminal(null);
    setTaintsTarget(null);
    setFilters({});
    setJoinOpen(false);
  }, [cluster]);
  const nodes = useNodesList({
    cluster, scope: 'edge', page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, order: list.order,
    keyword: list.search, status: filters.status ?? '',
  });
  const rows = nodes.data?.items ?? [];
  const names = React.useMemo(() => rows.map((row) => row.name), [nodes.data?.items]);
  const metrics = useNodesMetrics(cluster, names);
  /*
   * The statistics read is scoped to edge nodes, not borrowed from the node page.
   *
   * `/nodes/stats` answers for whatever the selector matches, so the unscoped call would
   * count the whole fleet and put a "2/3 healthy" ring above a one-row edge list — a
   * number about a different population. Same request, edge selector.
   */
  const { stats } = useNodesStats(cluster, 'edge');
  const refresh = useListRefresh('edgenodes', nodes);
  const invalidate = () => {
    for (const key of ['node-list', 'node-list-stats', 'node-list-metrics', 'node-detail', 'node-taints-bulk']) {
      void client.invalidateQueries({ queryKey: [key, cluster] });
    }
  };
  const cordon = useMutation({
    mutationFn: (node: NodeSummary) => nodesWriteApi(api).setUnschedulable({ cluster, name: node.name, unschedulable: !node.unschedulable }),
    onSuccess: invalidate,
  });
  React.useEffect(() => {
    if (nodes.isPlaceholderData || !nodes.data || list.page === 1) return;
    const pages = Math.max(1, Math.ceil(nodes.data.total / list.pageSize));
    if (list.page > pages) list.setPage(pages);
  }, [nodes.data, nodes.isPlaceholderData, list.page, list.pageSize]);
  /*
   * The API's status values are English because `kube-server` derives them; the
   * catalogue carries the three the list can actually see.
   */
  const nodeStatusLabel = (status: string) => status === 'Running' ? t('node.status.running')
    : status === 'Warning' ? t('node.status.warning')
      : status === 'Unschedulable' ? t('node.status.unschedulable') : status;
  const statState = stats.isPending ? 'loading' : stats.isError ? 'error' : 'ready';
  const healthRatio = stats.data?.total ? stats.data.healthy / stats.data.total : undefined;
  const healthPercent = healthRatio === undefined ? undefined : Math.round(healthRatio * 100);
  const hasVendors = (stats.data?.vendors?.length ?? 0) > 0;
  /*
   * The tiles set the same filters the toolbar does, and clicking is a toggle.
   *
   * The total clears everything (it *is* the absence of a filter); a vendor tile adds or
   * removes that vendor. Role is not offered as a tile: every row on this page is an edge
   * node, so "edge" as a filter would be a control that can never narrow anything.
   */
  const toggleVendor = React.useCallback((vendor: string) => {
    setFilters((prev) => {
      const current = (prev.vendor ?? '').split(',').filter(Boolean);
      const next = current.includes(vendor) ? current.filter((value) => value !== vendor) : [...current, vendor];
      return { ...prev, vendor: next.join(',') };
    });
    list.setPage(1);
  }, [list]);
  const selectedVendors = React.useMemo(() => (filters.vendor ?? '').split(',').filter(Boolean), [filters.vendor]);
  const noFilters = !filters.status && !filters.vendor && !list.search;
  const summary: StatisticItem[] = [
    { key: 'total', label: t('cluster.edgeNodes.stats.total'), value: stats.data?.total, state: statState,
      icon: <Icon name="nodes" size={40} />,
      /*
       * Clearing every condition means the search box too, not just the dropdowns.
       *
       * The tile is the page's "show me everything" control; leaving the keyword in place
       * made it look broken — a reader who clicked 总数 after typing a name still saw an
       * empty list, because the search was still narrowing it. `setKeyword` drives the
       * debounced `search`, which is what the request reads.
       */
      onSelect: () => { setFilters({}); list.setKeyword(''); list.setPage(1); }, selected: noFilters,
      selectHint: t('node.stats.filterHint') },
    /*
     * Health: the ring *is* the leading visual, and the counts sit inside it — the pair
     * the node list prints there. The percentage appears once, in the value column.
     */
    { key: 'health', label: t('node.stats.health'),
      value: healthPercent === undefined ? '-' : `${healthPercent}%`,
      state: statState, tone: healthRatio === 1 ? 'success' : healthRatio === undefined ? 'neutral' : 'warning',
      icon: healthPercent === undefined ? <Icon name="nodes" size={40} /> :
        <Tooltip content={t('node.stats.healthTooltip', { healthy: stats.data?.healthy ?? 0, total: stats.data?.total ?? 0, percent: healthPercent })}>
          <MetricRing value={healthPercent} tone={healthRatio === 1 ? 'success' : 'warning'} className="size-10"
            aria-label={t('node.stats.healthTooltip', { healthy: stats.data?.healthy ?? 0, total: stats.data?.total ?? 0, percent: healthPercent })}>
            <span className={cn('font-semibold tabular-nums', healthRatioLabelSize(stats.data?.healthy, stats.data?.total))}
              data-ai-id="edgenodes:health-ratio">
              {stats.data ? `${stats.data.healthy}/${stats.data.total}` : '-'}
            </span>
          </MetricRing>
        </Tooltip> },
    ...(stats.data?.vendors ?? []).map((entry) => ({
      key: `vendor:${entry.vendor}`, label: entry.vendor, value: entry.count,
      icon: <Icon name="cpu" size={40} />,
      onSelect: () => toggleVendor(entry.vendor),
      selected: selectedVendors.includes(entry.vendor),
      selectHint: t('node.stats.filterHint'),
      ...(hasVendors ? { group: 'vendors', groupLabel: t('node.stats.vendors') } : {}),
    })),
  ];
  const columns: ListColumn<NodeSummary>[] = [
    /*
     * The name column is pinned: it is how a reader keeps their place while the
     * metric columns scroll past. It carries a width because a pinned column
     * without one shifts as names change length.
     */
    { key: 'name', title: t('cluster.column.name'), width: 170, pin: 'start', render: (row) => <span className="flex flex-col">
      <Link to="/kube-frontend/clusters/$cluster/edgenodes/$name" params={{ cluster, name: row.name }}
        className="text-ai-link hover:underline" data-ai-id={`edgenodes:link:${row.name}`}>{row.name}</Link>
      <span className="text-[11px] text-ai-fg-muted">{row.internalIP || '-'}</span></span> },
    { key: 'status', title: t('cluster.column.status'), hideable: true, render: (row) => <span className="flex flex-col items-start gap-1">
      <Badge tone={row.status === 'Running' ? 'success' : row.status === 'Warning' ? 'warning' : 'danger'}>
        {nodeStatusLabel(row.status)}
      </Badge>
      {/*
        * Taints get their own line, in every state — not only when the node is
        * cordoned. An edge node carries `node-role.kubernetes.io/edge:NoSchedule` by
        * default, so the count is the normal case here rather than the exception.
        */}
      {row.taints.length > 0 ? <NodeTaintsTooltip row={row} aiPrefix="edgenodes" /> : null}
    </span> },
    { key: 'role', title: t('cluster.column.role'), hideable: true, render: (row) => (
      /*
       * One line per role, not a comma-joined string: an edge node is usually
       * `agent` and `edge` at once, and the joined form wrapped unpredictably inside
       * the column.
       */
      <span className="flex flex-col items-start gap-1" data-ai-id={`edgenodes:roles:${row.name}`}>
        {roleLabels(row.role, t).map((label) => <Badge key={label} tone="neutral">{label}</Badge>)}
      </span>) },
    /*
     * The metric columns are written out rather than generated from a key list.
     *
     * `prd/tools/column_audit.py` reads this array as source text to compare the column
     * set against the old console's; a `.map()` over keys is invisible to it, and the
     * page would keep being reported as missing CPU/memory/pods while showing them. The
     * repetition is three entries and it keeps the audit honest.
     */
    { key: 'cpu', title: t('cluster.column.cpuUsage'), hideable: true, width: 150,
      // "used" and "allocated" are different measurements and the header cannot say so.
      hint: t('node.list.hint.cpu'),
      render: (row: NodeSummary) => <NodeMetricCell row={row} kind="cpu" data={metrics.data?.[row.name]} aiPrefix="edgenodes" /> },
    { key: 'memory', title: t('cluster.column.memoryUsage'), hideable: true, width: 150,
      hint: t('node.list.hint.memory'),
      render: (row: NodeSummary) => <NodeMetricCell row={row} kind="memory" data={metrics.data?.[row.name]} aiPrefix="edgenodes" /> },
    { key: 'pods', title: t('cluster.workloads.pods.title'), hideable: true, width: 150,
      render: (row: NodeSummary) => <NodeMetricCell row={row} kind="pods" data={metrics.data?.[row.name]} aiPrefix="edgenodes" /> },
    { key: 'createdAt', title: t('cluster.column.createdAt'), hideable: true, hideBelow: 'lg',
      /*
       * `formatTimestamp`, not the raw value: `createdAt` arrives as an RFC 3339 string
       * and every other list in the console renders it in the reader's zone. Printing it
       * verbatim left one column reading `2026-11-14T19:05:02Z` in the middle of a
       * Chinese page — the same defect the status column had before `statusLabel`.
       */
      render: (row) => <span className="tabular-nums text-ai-fg-muted">{row.createdAt ? formatTimestamp(row.createdAt) : '-'}</span> },
  ];
  const schema: ListSchema<NodeSummary> = {
    rowKey: 'name', rowAttributes: (row) => ({ 'data-ai-row': row.name }), columns,
    search: { placeholder: t('node.filter.name'), aiId: 'edgenodes:search' },
    filters: [
      /*
       * Field filters live on their columns, not in the toolbar: a reader narrows
       * "status" by clicking the status header, so the control sits where the value is.
       */
      { key: 'status', column: 'status', title: t('node.filter.status'), allLabel: t('node.filter.all'), aiId: 'edgenodes:filter:status', options: [
        { value: 'running', label: t('node.list.running') }, { value: 'warning', label: t('node.list.warning') }, { value: 'unschedulable', label: t('node.status.unschedulable') }] },
    ],
    columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'edgenodes:columns' },
    refresh: refresh.refresh,
    /*
     * Selection exists for one operation: editing taints across several edge nodes.
     * It is not enabled speculatively — a checkbox column with no bulk action is noise.
     */
    selection: 'multiple',
    selectAiId: 'edgenodes:select',
    actions: [
      { key: 'taints', label: t('node.action.taints'), aiId: 'edgenodes:bulk-taints', aiNeeds: ['edgenodes:select'] },
    ],
    /*
     * Adding an edge node is an action on this list, so it belongs in the list's action
     * cluster rather than in the page header. It also carries the empty state's way out:
     * an empty edge list is exactly when a reader needs the join command.
     */
    ...(canAddNode.data !== false
      ? { primaryAction: { key: 'add', label: t('cluster.edgeNodes.add.button'), aiId: 'edgenodes:add' } }
      : {}),
    rowActions: [
      { key: 'cordon', label: t('node.action.cordon'), aiId: 'edgenodes:cordon', visible: (row) => !row.unschedulable, disabled: () => cordon.isPending },
      { key: 'uncordon', label: t('node.action.uncordon'), aiId: 'edgenodes:uncordon', visible: (row) => row.unschedulable, disabled: () => cordon.isPending },
      { key: 'taints', label: t('node.action.taints'), aiId: 'edgenodes:taints' },
      { key: 'terminal', label: t('container.terminal.open'), aiId: 'edgenodes:terminal-open', disabled: (row) => row.status !== 'Running' },
    ],
    sortableKeys: ['name', 'createTime'], sortAiPrefix: 'edgenodes', sort: { key: list.sortBy, order: list.order },
    // Third click of the header cycle returns to the page's default order;
    // a server list must send a sort key, so "off" cannot be absent.
    sortFallback: list.sortFallback,
    /*
     * "Nothing here" and "nothing matches" are different answers. The empty state also
     * points at the join dialog, because an empty edge list is the moment the reader
     * needs it — and the flow is the one thing this page can offer that 节点 cannot.
     */
    empty: { title: list.search || Object.values(filters).some(Boolean) ? t('node.list.noMatch') : t('cluster.edgeNodes.emptyTitle'),
      ...(list.search || Object.values(filters).some(Boolean) ? {} : { description: t('cluster.edgeNodes.emptyDescription') }) },
    pagination: { page: list.page, pageSize: list.pageSize, total: nodes.data?.total ?? 0, pageSizeOptions: [10, 20, 50, 100] },
    labels: { selectAll: t('table.selectAll'), selectRow: (index) => t('table.selectRow', { index }),
      selected: (count) => t('table.selectedCount', { count }),
      moreActions: t('table.moreActions'), previous: t('table.previous'), next: t('table.next'),
      range: (from, to, total) => t('table.range', { from, to, total }), goToPage: t('table.goToPage'), jumpTo: t('table.jumpTo'),
      pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'), clearSearch: t('node.filter.clear', { title: t('node.filter.name') }),
      clearFilters: t('node.filter.clearAll'), clearFilter: (title) => t('node.filter.clear', { title }) },
  };
  const state = nodes.isPending ? 'loading' : nodes.isError ? 'error' : rows.length === 0 ? 'empty' : 'ready';
  const columnKeys = React.useMemo(() => columns.map((column) => column.key), [columns]);
  const columnVisibility = useColumnVisibility('edge-nodes', columnKeys);
  return <AiSurface as="section" aiId="edgenodes:surface" data-ai-id="edgenodes:surface" state={state} className="flex min-w-0 flex-col gap-4">
    <header className="flex flex-wrap items-start justify-between gap-3"><div>
      <h1 className="text-lg font-semibold text-ai-fg">{t('cluster.edgeNodes.title')}</h1>
      <p className="mt-1 text-xs text-ai-fg-muted">{t('cluster.edgeNodes.description')}</p>
    </div></header>
    <StatisticsGroup items={summary} unknownLabel={t('node.list.unknown')} data-ai-id="edgenodes:stats" />
    {stats.isError ? <div className="text-xs"><ResourceErrorPanel error={stats.error}
      onRetry={() => void stats.refetch()} retryAiId="edgenodes:stats-retry" /></div> : null}
    {metrics.isError ? <p className="text-xs text-ai-warning">{t('node.list.metricsUnavailable')} <Button size="sm" variant="ghost" onClick={() => void metrics.refetch()}>{t('common.retry')}</Button></p> : null}
    {nodes.isError ? <ResourceErrorPanel error={nodes.error} onRetry={() => void nodes.refetch()} retryAiId="edgenodes:retry" /> :
      <ResourceList schema={schema} rows={rows} loading={nodes.isPending}
        // A refetch keeps the rows on screen: replacing them with skeletons made the
        // table blink on every filter change, and the reader lost the row they were
        // reading while the request was in flight.
        refreshing={refresh.refreshing}
        filters={filters} onFiltersChange={(next) => { setFilters(next); list.setPage(1); }}
        searchValue={list.keyword} onSearchChange={list.setKeyword} onPageChange={list.setPage} onPageSizeChange={list.setPageSize}
        onRefresh={refresh.onRefresh} onSortChange={list.setSort}
        selectedKeys={list.selected} onSelectionChange={list.setSelected}
        onBulkAction={(action, keys) => { if (action === 'taints' && keys.length) setTaintsTarget({ names: keys }); }}
        {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
        onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
        onAction={(action, row) => {
          // The primary action arrives without a row; the row actions always have one.
          if (action === 'add') { setJoinOpen(true); return; }
          if (action === 'terminal') setTerminal(row.name);
          else if (action === 'taints') setTaintsTarget({ names: [row.name] });
          else cordon.mutate(row);
        }} />}
    <MutationAlert error={cordon.error} />
    {terminal ? <ExecConsoleDialog target={{ cluster, node: terminal }} title={`${t('container.terminal.title')} · ${terminal}`} aiPrefix="edge-node" onClose={() => setTerminal(null)} /> : null}
    {taintsTarget ? <NodeTaintsBulkDialog cluster={cluster} names={taintsTarget.names}
      onClose={() => setTaintsTarget(null)}
      // The selection outlives the dialog on purpose: a partial failure leaves rows
      // that still need attention, and clearing the checkboxes would make the reader
      // re-select exactly the ones the error list just named.
      onSaved={invalidate} /> : null}
    <EdgeNodeJoinDialog cluster={cluster} open={joinOpen} onOpenChange={setJoinOpen} onJoined={invalidate} />
  </AiSurface>;
}
