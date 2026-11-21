import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { gpusApi, type GpuDevice, type GpuSortKey } from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { AiSurface, Badge, Icon, MetricCell, MetricRing, ResourceList, StatisticsGroup, type ListSchema, type StatisticItem } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatGpuMemory, formatGpuUsage, gpuHealthTone } from './gpuFormat';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useNodeFilter, useVendorFilter } from '@/components/resource/listFilters';
import { GPU_VENDOR_LABEL_KEYS, vendorKey } from './gpuVendors';
import { GPU_MODES } from './gpuModeConfig';
import { VendorIcon } from './VendorIcon';

/**
 * Compact card counts for the health ring's centre.
 *
 * `10000/10000` is eleven characters and cannot fit a 40px ring at any readable size —
 * the ring has no width constraint on its centre (`MetricRing` centres an
 * absolutely-positioned span), so a long label spills outside the arc instead of
 * shrinking. Abbreviating bounds the label regardless of fleet size, which is what lets
 * one font size serve every cluster.
 *
 * Two rules keep the abbreviation honest:
 *
 * - A unit is only used when it is the value's own magnitude. `100` is not `0.1千` and
 *   `1000` is not `0.1万`; the unit has to match the leading digit, or the label reads
 *   as a different order of magnitude.
 * - Rounding must not promote the value to a new order. `9994` is not `10.0千` (ten
 *   thousand); it is `1.0万`. The check is on the rounded result, so the cutover lands
 *   exactly where the shorter label would start lying.
 *
 * The exact numbers stay available: the tooltip spells them out and `data-ai-total` /
 * `data-ai-healthy` carry them for automation. The ring is a shape you read at a
 * glance, not the place to count to five digits.
 */
export function formatCardCount(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '-';
  if (value >= 10000) {
    const wan = Number((value / 10000).toFixed(1));
    return `${wan.toFixed(1)}万`;
  }
  if (value >= 1000) {
    const qian = Number((value / 1000).toFixed(1));
    // `9994` rounds to `10.0千`, which is a ten-thousand-scale label written in the
    // thousand unit. Say it in the unit it now belongs to.
    if (qian >= 10) return `${(value / 10000).toFixed(1)}万`;
    return `${qian.toFixed(1)}千`;
  }
  return String(value);
}

/**
 * The ring's centre label: `healthy/total`, abbreviated when the numbers are large.
 *
 * A single font size, because the abbreviation already bounds the length. Stepping
 * the size down by character count (what the node band does) works while the label
 * stays inside the ring; at five digits no size fits, so the abbreviation has to
 * come first and the size second.
 */
export function healthRatioLabel(healthy: number | undefined, total: number | undefined): string {
  if (healthy === undefined || total === undefined) return '-';
  return `${formatCardCount(healthy)}/${formatCardCount(total)}`;
}

/**
 * 集群显卡.
 *
 * One row per physical card, with server-side filters and pagination. Statistics
 * remain cluster-wide regardless of the current page or filter.
 *
 * Health is a verdict, not a computation: HAMi's device plugin decides it, gpu-agent
 * writes the summary into `hami.io/node-gpu-info`, and the API reports it as a bool.
 * The page never derives it from capacity or XID events.
 */
export interface GpusPageProps {
  cluster: string;
}

export function GpusPage({ cluster }: GpusPageProps): React.ReactElement {
  const t = useT();
  const list = useResourceListState<GpuSortKey>({ defaultSortBy: 'nodeName', defaultOrder: 'asc', defaultPageSize: 20, resetOn: [cluster] });
  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const [applied, setApplied] = React.useState<Record<string, string>>({});
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>();
  /*
   * Text filters are debounced, pickers are not.
   *
   * Typing is a stream of decisions the reader has not finished making; choosing from
   * a dropdown is one finished decision. Debouncing the second makes the list lag the
   * control by a quarter second for no benefit, so the split is by *kind* of control
   * rather than by field name — a new text filter is debounced and a new picker is
   * not, without anyone having to remember to add its key to a list.
   */
  const TEXT_FILTERS = React.useMemo(() => new Set(['type', 'uuid']), []);
  React.useEffect(() => {
    if (JSON.stringify(filters) === JSON.stringify(applied)) return;
    const changed = Object.keys(filters).filter((key) => filters[key] !== applied[key]);
    if (changed.some((key) => !TEXT_FILTERS.has(key))) {
      setApplied(filters);
      list.setPage(1);
      return;
    }
    const timer = setTimeout(() => { setApplied(filters); list.setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [filters, applied, TEXT_FILTERS]);
  React.useEffect(() => { setFilters({}); setApplied({}); }, [cluster]);
  const devices = useQuery({
    queryKey: ['cluster-gpus', cluster, list.page, list.pageSize, list.sortBy, list.order, applied],
    queryFn: ({ signal }) => gpusApi(apiClient).list({
      cluster, page: list.page, limit: list.pageSize, sortBy: list.sortBy, ascending: list.order === 'asc',
      uuid: applied.uuid ?? '', nodeName: applied.nodeName ?? '',
      type: applied.type ?? '', deviceVendor: applied.vendor ?? '',
      ...(applied.status ? { status: applied.status as 'healthy' | 'unhealthy' } : {}), signal,
    }),
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === cluster ? previous : undefined,
    retry: false,
  });

  /*
   * The overview totals come from the API's own stats endpoint, not from summing the
   * rows above: the list may be filtered or paged one day, and a sum of the visible
   * page would then silently describe only that page. The endpoint aggregates the same
   * cache the list reads, so the two cannot disagree.
   */
  const stats = useQuery({
    queryKey: ['cluster-gpus-stats', cluster],
    queryFn: ({ signal }) => gpusApi(apiClient).stats({ cluster, signal }),
    staleTime: 30_000,
    retry: false,
  });
  const vendorLabel = (vendor: string) => {
    const key = vendorKey(vendor);
    return key ? t(GPU_VENDOR_LABEL_KEYS[key]) : vendor || '-';
  };

  /*
   * Vendor and node pickers come from the shared filter module.
   *
   * The vendor list is the bundled names unioned with what this cluster reports, so a
   * vendor installed without a console rebuild is still filterable — the drift this
   * page had when it built its own list from the bundled names alone.
   */
  const vendorFilter = useVendorFilter({
    discovered: (stats.data?.byModel ?? []).map((entry) => entry.vendor),
    title: t('cluster.gpu.column.vendor'), allLabel: `${t('node.filter.all')} ${t('cluster.gpu.column.vendor')}`,
    label: vendorLabel, aiId: 'cluster-gpus:filter:vendor', column: 'deviceVendor', emptyText: t('common.empty'),
  });
  const nodeFilter = useNodeFilter({
    cluster, title: t('cluster.gpu.column.node'), aiId: 'cluster-gpus:filter:node',
    column: 'nodeName', emptyText: t('common.empty'),
  });

  const rows = devices.data?.items ?? [];
  const total = devices.data?.total ?? 0;
  React.useEffect(() => {
    if (devices.isPlaceholderData || !devices.data) return;
    const last = Math.max(1, Math.ceil(devices.data.total / list.pageSize));
    if (list.page > last) list.setPage(last);
  }, [devices.data, devices.isPlaceholderData, list.page, list.pageSize]);
  const modeLabel = (row: GpuDevice) => {
    const mode = GPU_MODES[row.vendor.toLowerCase()]?.find((entry) => entry.value === row.mode);
    return mode ? t(mode.labelKey) : row.mode || '-';
  };
  const state = devices.isPending ? 'loading' : devices.isError ? 'error' : rows.length === 0 ? 'empty' : 'ready';

  const schema = React.useMemo<ListSchema<GpuDevice>>(
    () => ({
      rowKey: 'uuid',
      rowAttributes: (row) => ({
        'data-ai-row': row.uuid,
        // The acceptance case targets one row by UUID; `data-ai-row` alone would make
        // an agent guess which attribute is the handle.
        'data-ai-id': `cluster-gpus:row:${row.uuid}`,
      }),
      /*
       * Every filter now lives on the field it narrows.
       *
       * There is no toolbar search any more: the UUID search was a second way to say
       * "this one card", and the card's own column header is where that belongs. The
       * node label selector is gone too — it only existed for debugging, and picking
       * the node is what a reader actually wants.
       */
      filters: [
        nodeFilter,
        { key: 'type', column: 'type', type: 'text', title: t('cluster.gpu.column.model'), aiId: 'cluster-gpus:filter:model' },
        vendorFilter,
        { key: 'status', column: 'health', title: t('cluster.column.status'), allLabel: `${t('node.filter.all')} ${t('cluster.column.status')}`, aiId: 'cluster-gpus:filter:status', options: [
          { value: 'healthy', label: t('cluster.gpu.healthy') }, { value: 'unhealthy', label: t('cluster.gpu.unhealthy') }] },
        /* The card id, where the id is shown. */
        { key: 'uuid', column: 'uuid', type: 'text', title: t('cluster.gpu.column.uuid'), aiId: 'cluster-gpus:filter:uuid' },
      ],
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'cluster-gpus:columns' },
      refresh: { label: t('common.refresh'), aiId: 'cluster-gpus:refresh', busy: devices.isFetching || stats.isFetching },
      sortableKeys: ['nodeName', 'index', 'uuid', 'health', 'type', 'deviceVendor'],
      // Third click of the header cycle returns to the page's default order;
      // a server list must send a sort key, so "off" cannot be absent.
      sortFallback: list.sortFallback,
      sortAiPrefix: 'cluster-gpus', sort: { key: list.sortBy, order: list.order },
      columns: [
        {
          key: 'nodeName',
          /* Pinned: the row's identity, kept in place while the other columns scroll. */
          width: 170,
          pin: 'start',
          title: t('cluster.gpu.column.node'),
          render: (row) => (
            <span className="flex min-w-0 flex-col">
              <Link
                to="/kube-frontend/clusters/$cluster/nodes/$name"
                params={{ cluster, name: row.node }}
                className="truncate font-medium text-ai-link hover:underline"
                {...actionProps(`cluster-gpus:node:${row.node}`)}
              >
                {row.node || '-'}
              </Link>
              <span className="truncate text-[11px] text-ai-fg-muted">{row.nodeIP || '-'}</span>
            </span>
          ),
        },
        {
          key: 'index',
          hideable: true,
          title: t('cluster.gpu.column.index'),
          width: 80,
          render: (row) => <span className="tabular-nums text-ai-fg-secondary">{row.index}</span>,
        },
        {
          key: 'uuid',
          title: t('cluster.gpu.column.uuid'),
          render: (row) => (
            <Link
              to="/kube-frontend/clusters/$cluster/gpus/$name"
              params={{ cluster, name: row.uuid }}
              /*
               * No width cap: the table distributes width across eleven columns, so a
               * `max-w-*` here only clipped the UUID while the column stayed narrow.
               * `whitespace-nowrap` lets the column ask for what the 36-character id
               * needs; `truncate` remains for a genuinely narrow viewport.
               */
              className="block whitespace-nowrap font-ai-mono text-[11px] text-ai-link hover:underline"
              title={row.uuid}
              {...actionProps(`cluster-gpus:uuid:${row.uuid}`)}
            >
              {row.uuid}
            </Link>
          ),
        },
        {
          key: 'health',
          hideable: true,
          title: t('cluster.column.status'),
          width: 110,
          render: (row) => (
            <Badge tone={gpuHealthTone(row)}>
              {row.health ? t('cluster.gpu.healthy') : t('cluster.gpu.unhealthy')}
            </Badge>
          ),
        },
        {
          key: 'type',
          hideable: true,
          title: t('cluster.gpu.column.model'),
          width: 140,
          render: (row) => <span className="truncate text-ai-fg-secondary">{row.model || '-'}</span>,
        },
        {
          key: 'memory',
          hideable: true,
          title: t('cluster.gpu.list.column.memory'),
          width: 210,
          render: (row) => <MetricCell className="whitespace-nowrap" value={row.memoryTotalMiB > 0 ? `${formatGpuMemory(row.memoryUsedMiB)} / ${formatGpuMemory(row.memoryTotalMiB)}` : '-'} />,
        },
        {
          key: 'deviceVendor',
          hideable: true,
          title: t('cluster.gpu.column.vendor'),
          width: 120,
          render: (row) => <span className="whitespace-nowrap text-ai-fg-secondary" title={row.vendor}>{vendorLabel(row.vendor)}</span>,
        },
        { key: 'numa', title: t('cluster.gpu.list.column.numa'), hideable: true, render: (row) => row.numa ?? '-' },
        { key: 'mode', title: t('cluster.gpu.detail.mode'), hideable: true, render: (row) => <span className="whitespace-nowrap">{modeLabel(row)}</span> },
        { key: 'vgpu', title: t('cluster.gpu.detail.vgpu'), hideable: true, render: (row) => <span className="whitespace-nowrap">{formatGpuUsage(row.vgpuUsed, row.vgpuTotal, '')}</span> },
        { key: 'core', title: t('cluster.gpu.list.column.core'), hideable: true, render: (row) => <span className="whitespace-nowrap">{formatGpuUsage(row.coreUsed, row.coreTotal, '')}</span> },
      ],
      empty: { title: Object.values(applied).some(Boolean) ? t('gpu.list.noMatch') : t('cluster.gpu.emptyTitle'), description: t('cluster.gpu.emptyDescription') },
      labels: {
        selectAll: t('table.selectAll'),
        selectRow: (index) => t('table.selectRow', { index }),
        moreActions: t('table.moreActions'),
        previous: t('table.previous'),
        next: t('table.next'),
        selected: (count) => t('table.selectedCount', { count }),
        pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'),
        range: (from, to, count) => t('table.range', { from, to, total: count }),
        goToPage: t('table.goToPage'), jumpTo: t('table.jumpTo'),
        clearFilters: t('node.filter.clearAll'),
        clearFilter: (title) => t('node.filter.clear', { title }),
      },
      pagination: { page: list.page, pageSize: list.pageSize, total, pageSizeOptions: [10, 20, 50, 100] },
    }),
    [cluster, list, total, applied, devices.isFetching, stats.isFetching, vendorFilter, nodeFilter, t],
  );

  const health = stats.data;
  const percent = health && health.total > 0 ? `${Math.round((health.healthy / health.total) * 100)}%` : '-';
  const healthRatio = health && health.total > 0 ? health.healthy / health.total : undefined;
  const statState = stats.isPending ? 'loading' : stats.isError ? 'error' : 'ready';
  /*
   * A tile click sets the same filter the header control sets.
   *
   * `applied` rather than `filters`: a click is a finished decision, and routing it
   * through the 250ms debounce would leave the tile's pressed state lagging behind
   * the pointer by a quarter second. The debounce exists for typing, not for a click.
   */
  const applyNow = (patch: Record<string, string>): void => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setApplied(next);
    list.setPage(1);
  };
  /*
   * Model tiles filter by `type`, which is what the API matches (substring,
   * case-insensitive). Two vendors can ship a card with the same model name — the
   * node page showed 昆仑芯 A100_80G next to 昇腾 A100_80G — so clicking one model
   * also matches the other vendor's card of that name. Accepted: the alternative is a
   * compound vendor+model filter the listing endpoint does not offer, and the model
   * name is what the tile shows.
   */
  const toggleModel = (model: string): void => {
    applyNow({ type: applied.type === model ? '' : model });
  };
  const noFilters = !applied.type && !applied.vendor && !applied.status
    && !applied.nodeName && !applied.uuid;
  const healthTooltip = health
    ? t('cluster.gpu.summary', { healthy: health.healthy, total: health.total })
    : undefined;
  const hasModels = (health?.byModel.length ?? 0) > 0;
  const summary: StatisticItem[] = [
    /*
     * "GPUs" clears everything: it is the total, so its own filter is the absence of
     * filters. It stays clickable because a reader who narrowed the list by clicking a
     * model needs one obvious way back to the whole fleet.
     */
    { key: 'total', label: t('cluster.gpu.title'), value: health?.total, state: statState,
      icon: <Icon name="gpu" size={40} />,
      onSelect: () => applyNow({ type: '', vendor: '', status: '', nodeName: '', uuid: '' }),
      selected: noFilters, selectHint: t('gpu.stats.filterHint') },
    /*
     * Health is a readout, not a control.
     *
     * The endpoint does accept `status=healthy|unhealthy`, so a click could filter —
     * but the tile means "how much of the fleet is healthy", and on a cluster where
     * everything is healthy that click would filter to the same list. An entrance that
     * never changes the answer is worse than no entrance. The node band's health tile
     * is read-only for the same reason.
     *
     * The ring is the leading visual and the text column keeps the name and the
     * percentage, so every tile in the band reads "mark or chart, then label, then
     * value". The counts go inside the ring; the tooltip restates them in words.
     */
    { key: 'health', label: t('cluster.gpu.health'), value: percent, state: statState,
      tone: healthRatio === 1 ? 'success' : healthRatio === undefined ? 'neutral' : 'warning',
      ...(healthTooltip ? { tooltip: healthTooltip } : {}),
      icon: healthRatio === undefined ? <Icon name="gpu" size={40} /> :
        <MetricRing value={healthRatio * 100} tone={healthRatio === 1 ? 'success' : 'warning'} className="size-10"
          aria-label={healthTooltip}>
          {/*
            * Abbreviated, not shrunk: see `healthRatioLabel`. The ring is 40px and its
            * centre span has no width constraint, so a five-digit pair would spill
            * outside the arc rather than wrap.
            */}
          <span className="text-[11px] font-semibold tabular-nums"
            data-ai-id="cluster-gpus:health-ratio">
            {healthRatioLabel(health?.healthy, health?.total)}
          </span>
        </MetricRing> },
    /*
     * One tile per vendor-model pair, each with its vendor's mark.
     *
     * This is what makes a mixed fleet readable: three accelerators are three glyphs of
     * different shapes, not three identical numbers under three unfamiliar names.
     *
     * Grouped, because these count a different thing from the two tiles before them:
     * those answer "how many cards, and are they well", these answer "of which model".
     */
    ...(health?.byModel ?? []).map((entry) => ({
      key: `${entry.vendor}-${entry.model}`, label: `${vendorLabel(entry.vendor)} ${entry.model}`,
      value: entry.count, icon: <VendorIcon vendor={entry.vendor} size={40} />,
      onSelect: () => toggleModel(entry.model),
      selected: applied.type === entry.model,
      selectHint: t('gpu.stats.filterHint'),
      ...(hasModels ? { group: 'models', groupLabel: t('gpu.stats.models') } : {}),
    })),
  ];

  return (
    <AiSurface as="section" aiId="cluster-gpus:surface" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold text-ai-fg">{t('cluster.gpu.title')}</h1>
        <p className="text-xs text-ai-fg-muted">{t('cluster.gpu.description')}</p>
      </header>

      {/*
        The health ratio is server-side (`/gpus/stats`), so it stays correct if the
        table is ever filtered or paged. The data attributes expose the two numbers
        the ratio is built from, for agents that must not parse the badge text.
      */}
      <StatisticsGroup items={summary} unknownLabel={t('node.list.unknown')}
        data-ai-id="cluster-gpus:health" data-ai-total={health?.total} data-ai-healthy={health?.healthy} />
      {stats.isError && cluster === 'host' ? <ResourceErrorPanel error={stats.error} onRetry={() => void stats.refetch()} retryAiId="cluster-gpus:stats-retry" /> : null}
      <ResourceList schema={schema} rows={rows} loading={state === 'loading'} refreshing={devices.isFetching && !devices.isPending}
        errorContent={devices.isError ? <ResourceErrorPanel error={devices.error} onRetry={() => void devices.refetch()} retryAiId="cluster-gpus:retry" retryable={cluster === 'host'} /> : undefined}
        filters={filters} onFiltersChange={setFilters}
        onPageChange={list.setPage} onPageSizeChange={list.setPageSize}
        onSortChange={(next) => { if (next) list.setSort(next); }}
        {...(visibleColumns ? { visibleColumnKeys: visibleColumns } : {})} onVisibleColumnsChange={setVisibleColumns}
        onRefresh={() => { void devices.refetch(); void stats.refetch(); }} />
    </AiSurface>
  );
}
