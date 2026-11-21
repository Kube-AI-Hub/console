import * as React from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accessReviewApi, nodesWriteApi, type NodeSummary, type NodeMetricValues } from '@kube-ai-hub/api-client';
import { AiSurface, Badge, Button, Icon, MetricCell, MetricRing, ResourceList, StatisticsGroup, Tooltip, cn, type ListColumn, type ListSchema, type StatisticItem } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useVendorFilter } from '@/components/resource/listFilters';
import { MutationAlert, ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { ExecConsoleDialog } from '@/components/resource/ExecConsoleDialog';
import { formatCpu, formatBytes } from '@/lib/quantity';
import { GPU_MODES } from './gpuModeConfig';
import { GPU_VENDOR_LABEL_KEYS, vendorKey } from './gpuVendors';
import { formatGpuMemory } from './gpuFormat';
import { roleLabel, roleLabels } from './nodeRoles';
import { classificationFacets, friendlyName } from './nodeLabels';
import { NodeLabelChips } from './NodeLabelChips';
import { taintValueText } from './nodeTaints';
import { GpuModeDialog } from './GpuModeDialog';
import { NodeJoinDialog } from './NodeJoinDialog';
import { NodeTaintsBulkDialog } from './NodeTaintsBulkDialog';
import { hasPendingMode, timeOffsets, useNodesList, useNodesMetrics, useNodesStats, useNodesTime } from './nodeListQueries';
import { VendorIcon } from './VendorIcon';

/**
 * Text size for the ring's centre label.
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

export function NodesPage({ cluster }: { cluster: string }): React.ReactElement {
  const t = useT();
  const client = useQueryClient();
  /*
   * `defaultOrder: 'asc'` is not cosmetic. `Table`'s header cycle is
   * ascending → descending → `sortFallback`, and `sortFallback` is this same
   * default. With the hook's `desc` default, a name column started descending and
   * the first click asked for `desc` again — the same value, so React saw no state
   * change, sent no request, and the header looked dead. Names read ascending.
   */
  const list = useResourceListState<'name' | 'createTime'>({ defaultSortBy: 'name', defaultOrder: 'asc', defaultPageSize: 10, resetOn: [cluster] });
  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const [model, setModel] = React.useState('');
  const [terminal, setTerminal] = React.useState<string | null>(null);
  const [modeNode, setModeNode] = React.useState<string | null>(null);
  const [joinOpen, setJoinOpen] = React.useState(false);
  /*
   * Which taint editor is open: the bulk one takes the current selection, the row
   * action takes one node. One state rather than two booleans, because the two
   * dialogs must never be open at once and a single value makes that impossible.
   */
  const [taintsTarget, setTaintsTarget] = React.useState<{ names: string[] } | null>(null);
  // The node-add dialog only makes sense for readers allowed to create nodes. Hide the
  // entry only on an explicit "false"; a failed check must not remove a permitted action.
  const canAddNode = useQuery({
    queryKey: ['can-create-nodes', cluster],
    queryFn: ({ signal }) => accessReviewApi(api).allowed({ cluster, verb: 'create', resource: 'nodes', group: 'resources.kubesphere.io', signal }),
    staleTime: 60_000,
    retry: false,
  });
  const [visibleColumns, setVisibleColumns] = React.useState<string[] | undefined>();
  React.useEffect(() => { const timer = setTimeout(() => setModel(filters.model?.trim() ?? ''), 250); return () => clearTimeout(timer); }, [filters.model]);
  React.useEffect(() => { setTerminal(null); setModeNode(null); setTaintsTarget(null); setFilters({}); list.setPage(1); list.setKeyword(''); }, [cluster]);
  const nodes = useNodesList({
    cluster, page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, order: list.order,
    keyword: list.search, status: filters.status ?? '', role: filters.role ?? '',
    deviceVendors: (filters.vendor ?? '').split(',').filter(Boolean), xpuModel: model,
    labels: (filters.labels ?? '').split(',').filter(Boolean),
  });
  const rows = nodes.data?.items ?? [];
  const names = React.useMemo(() => rows.map((row) => row.name), [nodes.data?.items]);
  const metrics = useNodesMetrics(cluster, names);
  const { stats, controlPlane } = useNodesStats(cluster);
  /*
   * The NTP offsets are keyed by node name, and the names come from the statistics
   * aggregation — which already walks every node. Asking for them separately meant a
   * `limit=-1` read of 34 KB per node to extract ~20 bytes.
   */
  const time = useNodesTime(cluster, stats.data?.names ?? []);
  const offsets = React.useMemo(() => timeOffsets(time.data ?? {}), [time.data]);
  /*
   * The role and label options arrive with the statistics, not from their own read.
   *
   * They used to be two `limit=-1` fetches of every node — 323 MiB at 10000 nodes, all
   * parsed on the main thread, to fill two dropdowns. `GET /nodes/stats` aggregates
   * them from the same informer objects it already counts.
   */
  /*
   * Label options come from the cluster, like roles: an operator can label a machine
   * with anything, and a fixed list would leave their label unreachable from the
   * dropdown. One read serves both the role and the label dropdowns.
   */

  const refresh = () => { void nodes.refetch(); void metrics.refetch(); void time.refetch(); void stats.refetch(); void controlPlane.refetch(); };
  const invalidate = () => {
    for (const key of ['node-list', 'node-list-stats', 'node-list-control-plane', 'node-list-metrics', 'node-list-time', 'node-detail', 'node-taints-bulk', 'cluster']) {
      void client.invalidateQueries({ queryKey: key === 'cluster' ? [key, 'nodes', cluster] : [key, cluster] });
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
  const vendorName = (vendor: string) => { const key = vendorKey(vendor); return key ? t(GPU_VENDOR_LABEL_KEYS[key]) : vendor || t('node.list.unknown'); };
  /* Multi-select: this endpoint splits `deviceVendor` on commas. */
  const vendorFilter = useVendorFilter({
    discovered: (stats.data?.vendors ?? []).map((entry) => entry.vendor),
    title: t('node.filter.vendor'), allLabel: t('node.filter.all'), label: vendorName,
    aiId: 'nodes:filter:vendor', column: 'vendor', multiple: true, emptyText: t('common.empty'),
  });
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
  /*
   * A statistics tile sets the same filters the toolbar's controls set.
   *
   * Clicking is a toggle, not a one-way switch: a reader who clicked "control-plane
   * nodes" to see them and got what they asked for must be able to get back without
   * hunting for the dropdown. The vendors are a multi-select on the wire
   * (`vendor=a,b`), so clicking one adds it and clicking it again removes it rather
   * than replacing the set.
   *
   * Role and vendor are not independent here. Control-plane nodes are almost always
   * CPU machines, so `role=master` together with a vendor asks for a set that
   * usually does not exist — the reader gets an empty list and no clue that the two
   * tiles contradict each other. Picking one therefore drops the conflicting half:
   * control-plane clears the vendor filter, and a vendor clears `role` when it is
   * `master`. A non-master role (worker, edge) is left alone, because "NVIDIA worker
   * nodes" is a real question.
   */
  const toggleStat = React.useCallback((patch: { role?: string; vendor?: string }) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (patch.role !== undefined) {
        const turningOn = prev.role !== patch.role;
        next.role = turningOn ? patch.role : '';
        /*
         * Only when switching *to* the control plane. Clearing the vendor on the
         * way off would silently undo a choice the reader made in another control
         * — turning a tile off should remove that tile's filter and nothing else.
         */
        if (turningOn) next.vendor = '';
      }
      if (patch.vendor !== undefined) {
        const current = (prev.vendor ?? '').split(',').filter(Boolean);
        const merged = current.includes(patch.vendor)
          ? current.filter((value) => value !== patch.vendor)
          : [...current, patch.vendor];
        next.vendor = merged.join(',');
        if (prev.role === 'master') next.role = '';
      }
      return next;
    });
    list.setPage(1);
  }, [list]);
  const selectedVendors = React.useMemo(() => (filters.vendor ?? '').split(',').filter(Boolean), [filters.vendor]);
  /*
   * Applied to the toolbar's own controls too, not just the tiles.
   *
   * The dropdowns can produce the same contradiction (role=master + a vendor), and
   * a rule that only holds for one of the two entry points is worse than no rule:
   * the reader would see the tiles disagree with the chips next to them. One
   * reconciler keeps both paths honest.
   */
  const reconcile = (next: Record<string, string>): Record<string, string> =>
    next.role === 'master' ? { ...next, vendor: '' } : next;
  const changeFilters = (next: Record<string, string>): void => {
    setFilters(reconcile(next));
    list.setPage(1);
  };
  const noFilters = !filters.status && !filters.role && !filters.vendor && !filters.model && !filters.labels && !list.search;
  const hasVendors = (stats.data?.vendors?.length ?? 0) > 0;
  const summary: StatisticItem[] = [
    /*
     * "Cluster nodes" clears everything — it is the total, so its own filter is the
     * absence of filters. It stays clickable (rather than being a label) because a
     * reader who has narrowed the list by clicking a vendor needs one obvious way
     * back to the whole fleet.
     */
    { key: 'total', label: t('node.stats.total'), value: stats.data?.total, state: statState,
      icon: <Icon name="nodes" size={40} />,
      onSelect: () => { setFilters({}); list.setPage(1); }, selected: noFilters,
      selectHint: t('node.stats.filterHint') },
    { key: 'control-plane', label: t('node.stats.controlPlane'), value: controlPlane.data,
      state: controlPlane.isPending ? 'loading' : controlPlane.isError ? 'error' : 'ready',
      icon: <Icon name="kubernetes" size={40} />,
      onSelect: () => toggleStat({ role: 'master' }), selected: filters.role === 'master',
      selectHint: t('node.stats.filterHint') },
    /*
     * Health: the chart *is* the leading visual, and the text keeps the name and the
     * percentage.
     *
     * The old console put a `SimpleCircle` in this slot — a two-segment ring whose
     * arc is "healthy / total" — and left the number in the text column. Doing the
     * same here keeps the band legible in one pass: every tile is "mark or chart,
     * then label, then value", so the eye compares like with like instead of reading
     * a percentage that happens to sit beside a circle.
     *
     * `MetricRing` is this design system's equivalent: one arc, tone by ratio. The
     * counts go **inside** the ring — `healthy / total`, the pair the old chart
     * prints in its centre — and the tooltip restates them in words.
     *
     * The percentage therefore appears **once**, in the value column, which is what
     * the old console does: its `SimpleCircle` draws `1/1` in the middle and the
     * adjacent `Text` carries `100.0%`. Putting the percentage in both places is the
     * duplication to avoid.
     */
    { key: 'health', label: t('node.stats.health'),
      value: healthPercent === undefined ? '-' : `${healthPercent}%`,
      state: statState, tone: healthRatio === 1 ? 'success' : healthRatio === undefined ? 'neutral' : 'warning',
      icon: healthPercent === undefined ? <Icon name="nodes" size={40} /> :
        <Tooltip content={t('node.stats.healthTooltip', { healthy: stats.data?.healthy ?? 0, total: stats.data?.total ?? 0, percent: healthPercent })}>
          <MetricRing value={healthPercent} tone={healthRatio === 1 ? 'success' : 'warning'} className="size-10"
            aria-label={t('node.stats.healthTooltip', { healthy: stats.data?.healthy ?? 0, total: stats.data?.total ?? 0, percent: healthPercent })}>
            {/*
              * `healthy/total`, the pair the old chart prints in its centre.
              *
              * The size steps down for longer text: `100/128` measures 41px at 11px
              * and would spill outside a 40px ring, which reads as a rendering fault
              * rather than as a number.
              */}
            <span className={cn('font-semibold tabular-nums', healthRatioLabelSize(stats.data?.healthy, stats.data?.total))}
              data-ai-id="nodes:health-ratio">
              {stats.data ? `${stats.data.healthy}/${stats.data.total}` : '-'}
            </span>
          </MetricRing>
        </Tooltip> },
    /*
     * One tile per accelerator vendor, each with its own mark.
     *
     * This is the part that makes heterogeneity readable: three accelerators plus a
     * CPU-only node set is four glyphs of different shapes, not four identical
     * numbers under four unfamiliar names.
     *
     * Grouped under a heading, because these count a different thing from the three
     * tiles before them: those answer "how many nodes, and are they well", these
     * answer "of which hardware". A flat run of seven made the vendor counts read as
     * more of the same quantity.
     */
    ...(stats.data?.vendors ?? []).map((entry) => ({
      key: `vendor:${entry.vendor}`, label: vendorName(entry.vendor), value: entry.count,
      icon: <VendorIcon vendor={entry.vendor} size={40} />,
      onSelect: () => toggleStat({ vendor: entry.vendor }),
      selected: selectedVendors.includes(entry.vendor),
      selectHint: t('node.stats.filterHint'),
      ...(hasVendors ? { group: 'vendors', groupLabel: t('node.stats.vendors') } : {}),
    })),
  ];
  const metric = (row: NodeSummary, kind: 'gpu' | 'gpuMemory' | 'cpu' | 'memory' | 'pods') => {
    const data: NodeMetricValues = metrics.data?.[row.name] ?? {};
    const gpu = kind === 'gpu' || kind === 'gpuMemory';
    if (gpu && (!row.gpuVendor || row.gpuVendor.toLowerCase() === 'cpu')) return <MetricCell value="-" title={t('node.vendor.cpu')} />;
    const [ratio, used, total] = kind === 'gpu' ? [data.node_gpu_utilisation, data.node_gpu_usage, data.node_gpu_total] :
      kind === 'gpuMemory' ? [data.node_gpu_memory_utilisation, data.node_gpu_memory_usage, data.node_gpu_memory_total] :
      kind === 'cpu' ? [data.node_cpu_utilisation, data.node_cpu_usage, data.node_cpu_total] :
      kind === 'memory' ? [data.node_memory_utilisation, data.node_memory_usage_wo_cache, data.node_memory_total] :
      [data.node_pod_quota && data.node_pod_running_count !== undefined ? data.node_pod_running_count / data.node_pod_quota : undefined, data.node_pod_running_count, data.node_pod_quota];
    const value = ratio !== undefined && total !== undefined && total > 0 ? `${Math.round(ratio * 100)}%` : '-';
    const formatted = (number: number) => kind === 'gpuMemory' || kind === 'memory' ? formatGpuMemory(number / 1024 ** 2) :
      kind === 'pods' ? String(Math.round(number)) : number.toFixed(2);
    const unit = kind === 'gpu' ? ` ${t('node.list.cards')}` : kind === 'cpu' ? ` ${t('node.list.cores')}` : '';
    const detail = used !== undefined && total !== undefined && total > 0 ? `${formatted(used)} / ${formatted(total)}${unit}` : '-';
    const allocated = kind === 'gpu' ? data.node_gpu_allocated === undefined ? undefined : `${data.node_gpu_allocated} ${t('node.list.cards')}` :
      kind === 'cpu' ? row.cpuRequested === undefined ? undefined : `${formatCpu(row.cpuRequested)} ${t('node.list.cores')}` :
      kind === 'memory' ? row.memoryRequested === undefined ? undefined : formatBytes(row.memoryRequested) : undefined;
    return <MetricCell value={value} detail={detail} {...(allocated === undefined ? {} : { allocation: t('node.list.allocated', { value: allocated }) })}
      data-ai-id={`nodes:metric:${kind}:${row.name}`} tone={ratio !== undefined && ratio >= .9 ? 'warning' : 'neutral'} />;
  };
  const columns: ListColumn<NodeSummary>[] = [
    /*
     * The name column is pinned: it is how a reader keeps their place while the
     * metric columns scroll past. It carries a width because a pinned column
     * without one shifts as names change length.
     */
    { key: 'name', title: t('cluster.column.name'), width: 170, pin: 'start', render: (row) => <span className="flex flex-col">
      <Link to="/kube-frontend/clusters/$cluster/nodes/$name" params={{ cluster, name: row.name }} className="text-ai-link hover:underline">{row.name}</Link>
      <span className="text-[11px] text-ai-fg-muted">{row.internalIP || '-'}</span></span> },
    { key: 'status', title: t('cluster.column.status'), hideable: true, render: (row) => <span className="flex flex-col items-start gap-1">
      {/*
        * Three states, the way `kube-server` derives them: cordoned, a condition out
        * of its expected value, or healthy. The old console shows the same three.
        */}
      <Badge tone={row.status === 'Running' ? 'success' : row.status === 'Warning' ? 'warning' : 'danger'}>
        {nodeStatusLabel(row.status)}
      </Badge>
      {/*
        * Taints get their own line, in every state — not only when the node is
        * cordoned.
        *
        * The old console lists the count beside the status because a taint changes who
        * can land on the node even when the node is healthy: `dedicated=gpu` keeps
        * ordinary workloads off it without making it 「无法调度」. Showing the count
        * only for cordon made the common case invisible, and made a taint look like a
        * status rather than a property.
        */}
      {row.taints.length > 0 ? <NodeTaintsTooltip row={row} /> : null}
    </span> },
    { key: 'role', title: t('cluster.column.role'), hideable: true, render: (row) => (
      /*
       * One line per role, not a comma-joined string: a node can be `storage` and
       * `worker` and `control-plane` at once, and the joined form wrapped
       * unpredictably inside the column. A stack keeps every role readable and the
       * column width stable.
       */
      <span className="flex flex-col items-start gap-1" data-ai-id={`nodes:roles:${row.name}`}>
        {roleLabels(row.role, t).map((label) => <Badge key={label} tone="neutral">{label}</Badge>)}
      </span>) },
    ...(['gpu', 'gpuMemory', 'cpu', 'memory', 'pods'] as const).map((key) => ({ key, hideable: true as const, width: 150,
      title: t(key === 'gpu' ? 'node.list.gpu' : key === 'gpuMemory' ? 'node.list.gpuMemory' : key === 'cpu' ? 'cluster.column.cpuUsage' : key === 'memory' ? 'cluster.column.memoryUsage' : 'cluster.workloads.pods.title'),
      // The metric columns are where a number is most easily misread: "used" and
      // "allocated" are different measurements and the header cannot say so.
      ...(key === 'gpu' ? { hint: t('node.list.hint.gpu') } :
        key === 'gpuMemory' ? { hint: t('node.list.hint.gpuMemory') } :
        key === 'cpu' ? { hint: t('node.list.hint.cpu') } :
        key === 'memory' ? { hint: t('node.list.hint.memory') } : {}),
      render: (row: NodeSummary) => metric(row, key) })),
    /* Each readable cell carries its own handle, like the mode column: without one the vendor
       and model values are the only fields a reader (or an agent) cannot address per row. */
    /*
     * The compute-card column carries the old console's explanation of where the value
     * comes from. Four lines is more than a hint usually holds, but this is the column
     * readers most often ask about ("why does it say CPU?"), and the answer is the
     * label format rather than anything about the node.
     */
    { key: 'vendor', title: t('node.detail.xpu'), hideable: true, width: 150,
      hintLabel: t('node.detail.xpu'),
      hint: <span className="flex flex-col gap-0.5">
        <span>{t('node.list.hint.vendor')}</span>
        <span>{t('node.list.hint.vendorFormat')}</span>
        <span>{t('node.list.hint.vendorExamples')}</span>
        <span>{t('node.list.hint.vendorDefault')}</span>
      </span>,
      /*
       * Vendor and model share one column.
       *
       * They are two halves of the same fact — the model is only meaningful next to
       * its vendor, and a reader asking "what card is in here" wants both — so the
       * model rides as the cell's detail line instead of taking a column of its own.
       * The list was fourteen columns wide and most of the extra width came from
       * fields like this that read as one answer.
       */
      render: (row) => <span
      className="flex min-w-0 items-center gap-2" data-ai-id={`nodes:vendor:${row.name}`}>
      {/*
        * The mark is decorative here: the value beside it already spells the vendor
        * out, and `VendorIcon` would otherwise put the name in the cell's text twice
        * ("英伟达英伟达A100_40G") — once from its `<title>`, once from the text.
        */}
      <VendorIcon vendor={row.gpuVendor || 'CPU'} size={18} decorative className="text-ai-fg-secondary" />
      <MetricCell value={vendorName(row.gpuVendor || 'CPU')} detail={row.gpuModel || '-'} /></span> },
    /*
     * The operator's own labels, folded.
     *
     * A GPU node carries 44–47 labels and all but a handful come from Kubernetes or a
     * device plugin; those are hardware facts and already answered by the columns to
     * the left. What is left is how a person classified the machine — the pool, the
     * purpose, whether vGPU is on — which is what this column and the filter on its
     * header are for.
     *
     * No `hideBelow`: the header carries the label filter, and hiding the column
     * would take the filter with it. The table scrolls horizontally, so the column can
     * stay at narrow widths — the same trade the vendor column (also a filter host)
     * makes.
     */
    { key: 'labels', title: t('node.list.labels'), hideable: true, width: 220,
      render: (row: NodeSummary) => <NodeLabelChips labels={row.labels} name={row.name} /> },
    { key: 'mode', title: t('node.detail.gpuMode'), hideable: true, width: 130, render: (row) => {
      const definition = GPU_MODES[row.gpuVendor?.toLowerCase() ?? '']?.find((entry) => entry.value === row.gpuMode);
      const current = definition ? t(definition.labelKey) : row.gpuMode || '-';
      const pending = hasPendingMode(row);
      return <MetricCell value={pending ? t(row.gpuModeStatus?.status === 'in_progress' ? 'node.mode.in_progress' : 'node.mode.waiting') : current}
        detail={row.gpuModeStatus?.status === 'failed' ? row.gpuModeStatus.message || t('node.mode.failed') : undefined}
        data-ai-id={`nodes:mode:${row.name}`} />;
    } },
    { key: 'ntp', title: t('node.list.ntp'), hideable: true, width: 110, hint: t('node.list.hint.ntp'), render: (row) => {
      const entry = offsets[row.name];
      return <MetricCell value={entry?.offset === undefined ? '-' : `${entry.offset > 0 ? '+' : ''}${entry.offset}s`}
        detail={entry?.synced === undefined ? t('node.list.unknown') : t(entry.synced ? 'node.list.synced' : 'node.list.notSynced')}
        tone={entry?.offset !== undefined && Math.abs(entry.offset) >= 120 ? 'danger' : entry?.offset !== undefined && Math.abs(entry.offset) >= 30 ? 'warning' : 'neutral'}
        data-ai-id={`nodes:ntp:${row.name}`} />;
    } },
  ];
  const schema: ListSchema<NodeSummary> = {
    rowKey: 'name', rowAttributes: (row) => ({ 'data-ai-row': row.name }), columns,
    search: { placeholder: t('node.filter.name'), aiId: 'nodes:search' },
    filters: [
      /*
       * Field filters live on their columns, not in the toolbar.
       *
       * A reader narrows "status" by clicking the status header — the control sits
       * where the value is. The model filter stays in the toolbar: it is free text,
       * and its column is now the vendor cell's detail line rather than a column of
       * its own, so there is no header to hang it from.
       */
      { key: 'status', column: 'status', title: t('node.filter.status'), allLabel: t('node.filter.all'), aiId: 'nodes:filter:status', options: [
        { value: 'running', label: t('node.list.running') }, { value: 'warning', label: t('node.list.warning') }, { value: 'unschedulable', label: t('node.status.unschedulable') }] },
      /*
       * Roles come from the cluster, not from a constant.
       *
       * The server matches any `node-role.kubernetes.io/<value>` label, and an
       * administrator can add one this console has never heard of. A fixed list
       * would leave those nodes unreachable from the dropdown.
       *
       * `master` and `worker` are the two values that are not plain label matches —
       * `master` spans two label names, `worker` means "not control-plane" — so they
       * are prepended and appended around the discovered ones. `roles()` already
       * drops the labels those two cover.
       */
      { key: 'role', column: 'role', title: t('node.filter.role'), allLabel: t('node.filter.all'), aiId: 'nodes:filter:role', options: [
        { value: 'master', label: t('node.list.controlPlane') },
        ...(stats.data?.roles ?? []).map((entry) => ({ value: entry.role, label: roleLabel(entry.role, t) })),
        { value: 'worker', label: t('node.list.worker') }] },
      /*
       * Multi-select here, single-select on the GPU list: this page's endpoint splits
       * `deviceVendor` on commas, that one matches a single substring. The shared
       * filter takes the flag rather than guessing from the caller's API.
       */
      vendorFilter,
      { key: 'model', title: t('node.filter.model'), type: 'text', aiId: 'nodes:filter:model' },
      /*
       * On the label column's header, like status, role and vendor.
       *
       * The filter belongs where the value is: a reader who wants "narrow this to
       * nodes labelled X" is looking at the labels, and the header is where every
       * other per-field narrowing on this page already sits. Options come from the
       * cluster — an operator can label a machine with anything, and a fixed list
       * would leave their own label unreachable.
       */
      { key: 'labels', column: 'labels', title: t('node.filter.labels'), allLabel: t('node.filter.all'),
        aiId: 'nodes:filter:labels', searchable: true, multiple: true,
        emptyText: t('node.list.noLabels'),
        options: classificationFacets(stats.data?.labels ?? []).map(({ key, value, count }) => ({
          value: `${key}=${value}`,
          // Readable name first when we have one, then the value — and the raw pair
          // as the hint, because that is what `kubectl get -l` takes.
          label: `${friendlyName(key) ?? key}${value === '' ? '' : `=${value}`}`,
          hint: `${key}=${value}`,
          keywords: `${key} ${value} ${count}`,
        })) },
    ],
    columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'nodes:columns' },
    refresh: { label: t('common.refresh'), aiId: 'nodes:refresh', busy: nodes.isFetching },
    /*
     * Selection exists for one operation: editing taints across several nodes.
     *
     * It is not enabled speculatively — a checkbox column with no bulk action is
     * noise, and every row is 40px narrower for a control that does nothing. The
     * action below is declared even when nothing is selected because a bulk button
     * that appears out of nowhere is harder to find than one that starts disabled.
     */
    selection: 'multiple',
    selectAiId: 'nodes:select',
    actions: [
      { key: 'taints', label: t('node.action.taints'), aiId: 'nodes:bulk-taints', aiNeeds: ['nodes:select'] },
    ],
    /*
     * Adding a node is an action on this list, so it belongs in the list's action
     * cluster rather than in the page header: the header carries identity, and a
     * button there sat in a second row of its own for the whole page.
     */
    ...(canAddNode.data !== false
      ? { primaryAction: { key: 'add', label: t('node.add.button'), aiId: 'nodes:add' } }
      : {}),
    rowActions: [
      { key: 'cordon', label: t('node.action.cordon'), aiId: 'nodes:cordon', visible: (row) => !row.unschedulable, disabled: () => cordon.isPending },
      { key: 'uncordon', label: t('node.action.uncordon'), aiId: 'nodes:uncordon', visible: (row) => row.unschedulable, disabled: () => cordon.isPending },
      { key: 'taints', label: t('node.action.taints'), aiId: 'nodes:taints' },
      { key: 'terminal', label: t('container.terminal.open'), aiId: 'nodes:terminal-open', disabled: (row) => row.status !== 'Running' },
      { key: 'gpu-mode', label: t('node.mode.title'), aiId: 'nodes:gpu-mode', visible: (row) => Boolean(row.gpuVendor && row.gpuVendor.toLowerCase() !== 'cpu'),
        /*
         * No `cluster === 'host'` guard: the mode endpoint takes the cluster as a
         * query parameter and the GPU read path already works on member clusters
         * (verified against `agent`: `GET …/gpus?cluster=agent` answers 200 with real
         * cards, and `PUT …/device-plugins/gpu/mode?cluster=agent` is accepted by the
         * same backend). Gating on `host` hid the action on every member cluster for
         * no reason the API imposes.
         */
        disabled: (row) => hasPendingMode(row) },
    ],
    sortableKeys: ['name'], sortAiPrefix: 'nodes', sort: { key: list.sortBy, order: list.order },
    // Third click of the header cycle returns to the page's default order;
    // a server list must send a sort key, so "off" cannot be absent.
    sortFallback: list.sortFallback,
    empty: { title: list.search || Object.values(filters).some(Boolean) ? t('node.list.noMatch') : t('cluster.nodes.emptyTitle') },
    pagination: { page: list.page, pageSize: list.pageSize, total: nodes.data?.total ?? 0, pageSizeOptions: [10, 20, 50, 100] },
    labels: { selectAll: t('table.selectAll'), selectRow: (index) => t('table.selectRow', { index }),
      selected: (count) => t('table.selectedCount', { count }),
      moreActions: t('table.moreActions'), previous: t('table.previous'), next: t('table.next'),
      range: (from, to, total) => t('table.range', { from, to, total }), goToPage: t('table.goToPage'), jumpTo: t('table.jumpTo'),
      pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'), clearSearch: t('node.filter.clear', { title: t('node.filter.name') }),
      clearFilters: t('node.filter.clearAll'), clearFilter: (title) => t('node.filter.clear', { title }) },
  };
  const state = nodes.isPending ? 'loading' : nodes.isError ? 'error' : rows.length === 0 ? 'empty' : 'ready';
  return <AiSurface as="section" aiId="nodes:surface" state={state} className="flex min-w-0 flex-col gap-4">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-lg font-semibold text-ai-fg">{t('node.list.title')}</h1><p className="mt-1 text-xs text-ai-fg-muted">{t('node.list.description')}</p></div></header>
    <StatisticsGroup items={summary} unknownLabel={t('node.list.unknown')} data-ai-id="nodes:stats" />
    {/*
      * No separate vendor strip.
      *
      * The statistics tiles already carry one tile per vendor with its mark and its
      * count; a strip repeating "NVIDIA 2, Cambricon 1, CPU 1" below them stated the
      * same three facts a second time, and on a cluster with three vendors the two
      * rows were visually indistinguishable. The tiles answer "is this platform
      * managing mixed accelerators" on their own.
      */}
    {stats.isError || controlPlane.isError ? <div className="text-xs"><ResourceErrorPanel error={stats.error || controlPlane.error}
      onRetry={() => { void stats.refetch(); void controlPlane.refetch(); }} retryAiId="nodes:stats-retry" /></div> : null}
    {metrics.isError || time.isError ? <p className="text-xs text-ai-warning">{t('node.list.metricsUnavailable')} <Button size="sm" variant="ghost" onClick={() => { void metrics.refetch(); void time.refetch(); }}>{t('common.retry')}</Button></p> : null}
    {Object.values(offsets).some((entry) => entry.offset !== undefined && Math.abs(entry.offset) >= 120) ? <p role="alert" className="text-xs text-ai-danger">{t('node.list.timeWarning')}</p> : null}
    {nodes.isError ? <ResourceErrorPanel error={nodes.error} onRetry={() => void nodes.refetch()} retryAiId="nodes:retry" /> :
      <ResourceList schema={schema} rows={rows} loading={nodes.isPending}
        // A refetch keeps the rows on screen: replacing them with skeletons made the
        // table blink on every filter change, and the reader lost the row they were
        // reading while the request was in flight.
        refreshing={nodes.isFetching && !nodes.isPending}
        filters={filters} onFiltersChange={changeFilters}
        searchValue={list.keyword} onSearchChange={list.setKeyword} onPageChange={list.setPage} onPageSizeChange={list.setPageSize}
        onRefresh={refresh} onSortChange={list.setSort}
        selectedKeys={list.selected} onSelectionChange={list.setSelected}
        onBulkAction={(action, keys) => { if (action === 'taints' && keys.length) setTaintsTarget({ names: keys }); }}
        {...(visibleColumns ? { visibleColumnKeys: visibleColumns } : {})} onVisibleColumnsChange={setVisibleColumns}
        onAction={(action, row) => {
          // The primary action arrives without a row; the row actions always have one.
          if (action === 'add') { setJoinOpen(true); return; }
          if (action === 'terminal') setTerminal(row.name);
          else if (action === 'taints') setTaintsTarget({ names: [row.name] });
          else if (action === 'gpu-mode') setModeNode(row.name);
          else cordon.mutate(row);
        }} />}
    <MutationAlert error={cordon.error} />
    {terminal ? <ExecConsoleDialog target={{ cluster, node: terminal }} title={`${t('container.terminal.title')} · ${terminal}`} aiPrefix="node" onClose={() => setTerminal(null)} /> : null}
    {modeNode ? <GpuModeDialog cluster={cluster} name={modeNode} onClose={() => setModeNode(null)} onUpdated={invalidate} /> : null}
    {taintsTarget ? <NodeTaintsBulkDialog cluster={cluster} names={taintsTarget.names}
      onClose={() => setTaintsTarget(null)}
      // The selection outlives the dialog on purpose: a partial failure leaves rows
      // that still need attention, and clearing the checkboxes would make the reader
      // re-select exactly the ones the error list just named.
      onSaved={invalidate} /> : null}
    <NodeJoinDialog cluster={cluster} open={joinOpen} onOpenChange={setJoinOpen} />
  </AiSurface>;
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
 * will paste into a ticket. Same shape as the metadata tab's taint table, so the two
 * screens describe one object one way.
 */
function NodeTaintsTooltip({ row }: { row: NodeSummary }): React.ReactElement {
  const t = useT();
  return <Tooltip content={<span className="flex flex-col gap-1.5" data-ai-id={`nodes:taints:tip:${row.name}`}>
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
    <span data-ai-id={`nodes:taints:${row.name}`} className="cursor-help">
      <Badge tone="warning">{t('node.taints.countLabel', { count: row.taints.length })}</Badge>
    </span>
  </Tooltip>;
}
