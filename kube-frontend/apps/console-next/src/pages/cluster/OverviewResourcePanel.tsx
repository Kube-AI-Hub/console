import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { clusterMetricsApi, clusterStatusApi, rangeMetricsApi, type ClusterUsage, type MetricSeries } from '@kube-ai-hub/api-client';
import { Icon, MetricCard, MetricRing, Panel, Progress, Skeleton } from '@kube-ai-hub/ui';
import {
  ChartPanel,
  presetRange,
  resolveRange,
  type ChartPanelLabels,
  type TimeRange,
} from '@kube-ai-hub/ui/charts';
import { api } from '@/api';
import { useT } from '@/i18n';
import {
  OVERVIEW_RESOURCES, formatOverviewValue, overviewRatio, overviewRatioPoints,
  type OverviewResource,
} from './overviewResourceMetrics';

/**
 * The copy the shared chart panel needs, assembled once.
 *
 * Every monitoring surface passes the same sentences; keeping the assembly in one
 * helper means a wording change lands everywhere instead of on the page that was
 * edited.
 */
export function chartPanelLabels(t: ReturnType<typeof useT>): ChartPanelLabels {
  return {
    placeholder: t('cluster.monitor.range.1h'),
    presets: t('cluster.monitor.rangeLabel'),
    custom: t('cluster.monitor.rangeCustom'),
    rangePlaceholder: t('cluster.monitor.rangePlaceholder'),
    /*
     * The preset labels are localised here, not left as bare keys.
     *
     * `TimeRangePicker` falls back to the preset key when the host passes none, which
     * is fine for a story but reads as `1h` / `6h` on a Chinese page — the picker's
     * menu was a column of identifiers.
     */
    presetLabels: {
      '10m': t('cluster.monitor.range.10m'),
      '20m': t('cluster.monitor.range.20m'),
      '30m': t('cluster.monitor.range.30m'),
      '1h': t('cluster.monitor.range.1h'),
      '2h': t('cluster.monitor.range.2h'),
      '3h': t('cluster.monitor.range.3h'),
      '5h': t('cluster.monitor.range.5h'),
      '12h': t('cluster.monitor.range.12h'),
      '1d': t('cluster.monitor.range.1d'),
      '2d': t('cluster.monitor.range.2d'),
      '3d': t('cluster.monitor.range.3d'),
      '7d': t('cluster.monitor.range.7d'),
    },
    step: t('cluster.monitor.step'),
    stepHint: t('cluster.monitor.stepHint'),
    stepOptions: [],
    cancel: t('common.cancel'),
    confirm: t('common.confirm'),
    invalid: t('cluster.monitor.rangeInvalid'),
    refresh: t('common.refresh'),
    error: t('cluster.overview.emptyTrend'),
    retry: t('common.retry'),
    loading: t('common.loading'),
    refreshing: t('cluster.monitor.refreshing'),
    /*
     * Two empty states, not one.
     *
     * A plot can be empty because the object does not report the metric, or because
     * the metric exists and this window holds no sample. The reader's next step
     * differs — change the metric, or change the window — so the sentence has to.
     * Hosts override with their own wording where they know more.
     */
    notReported: t('node.monitor.notReported'),
    noSamples: t('cluster.overview.emptyTrend'),
    autoPause: t('cluster.monitor.autoPause'),
    autoResume: t('cluster.monitor.autoResume'),
    /*
     * The cadence in these labels must be the one the timer actually keeps.
     *
     * Every host that builds its labels here — the overview, the GPU card, the node
     * monitor — moves its window every 30 seconds (`useOverviewRefresh`,
     * `NODE_MONITOR_INTERVAL_MS`). The 5-second wording belongs to 集群监控, which
     * spells its own labels out at the call site, so the shared default is 30.
     */
    autoPauseLabel: t('node.monitor.autoPauseLabel'),
    autoResumeLabel: t('node.monitor.autoResumeLabel'),
  };
}

function ResourceMetricCard({ entry, data, active, onSelect }: {
  entry: (typeof OVERVIEW_RESOURCES)[number]; data: ClusterUsage; active: boolean;
  onSelect: () => void;
}): React.ReactElement {
  const t = useT();
  const ratio = overviewRatio(data[entry.used], data[entry.total]);
  const allocated = 'allocated' in entry ? formatOverviewValue(data[entry.allocated], entry.unit, t('node.list.cards')) : undefined;
  const percent = ratio === undefined ? '-' : `${Math.round(ratio * 100)}%`;
  /*
   * 已使用 / 已分配 / 总计 as labelled figures, the way the old console lays them out.
   *
   * One sentence (`已使用 118.1GiB · 总量 276.4GiB`) reads as prose; three labelled
   * cells let a reader compare two cards without parsing either. The allocation row is
   * omitted for resources that have no such concept rather than printed as a dash.
   */
  const facts = [
    { field: 'used', label: t('cluster.overview.used'), value: formatOverviewValue(data[entry.used], entry.unit, t('node.list.cards')) },
    ...(allocated === undefined ? [] : [{ field: 'allocated', label: t('cluster.overview.allocated'), value: allocated }]),
    { field: 'total', label: t('cluster.overview.total'), value: formatOverviewValue(data[entry.total], entry.unit, t('node.list.cards')) },
  ];
  return <MetricCard
    variant="figure"
    label={t(entry.label)}
    value={percent}
    valueField="ratio"
    facts={facts}
    figure={<MetricRing value={ratio === undefined ? undefined : ratio * 100} aria-label={t(entry.label)}
      tone={'health' in entry ? ratio === 1 ? 'success' : 'warning' : 'auto'} className="size-14">
      <Icon name={entry.icon} size={22} />
    </MetricRing>}
    onSelect={onSelect}
    selected={active}
    /*
     * The name is the resource, not `内存: 4%`. These tiles are a tab strip for the
     * chart below: a screen reader should hear the same name before and after a
     * refresh, and a name that carries a number changes on every poll.
     */
    ariaLabel={t(entry.label)}
    data-ai-id={`overview:usage-${entry.key}`}
    /*
     * No `bg-` or `border-` here: the selected state changes both, and a trailing
     * className in `cn()` overrides the variant — which is why clicking a card used
     * to leave every card looking identical.
     */
    className="p-3" />;
}

/**
 * 节点数.
 *
 * Node readiness is the one number on this page that answers "can this cluster accept
 * work at all", so it gets its own block beside the ranking rather than a seventh card in
 * the resource grid. The block shares the 1:2 row with the ranking and stretches to the
 * same height, which means the content has to fill that height: a 134px card in a 324px
 * panel left most of the block empty and read as a rendering fault.
 *
 * The proportions are the same facts as before — ready nodes, total, ready rate — only
 * larger. No trend, no time window, no action inside the block: the readiness rate over
 * time is the node page's job, and a control here would duplicate its entry.
 */
function NodeReadinessBlock({ entry, data }: {
  entry: (typeof OVERVIEW_RESOURCES)[number]; data: ClusterUsage;
}): React.ReactElement {
  const t = useT();
  const ratio = overviewRatio(data[entry.used], data[entry.total]);
  const percent = ratio === undefined ? undefined : Math.round(ratio * 100);
  const used = formatOverviewValue(data[entry.used], entry.unit, t('node.list.cards'));
  const total = formatOverviewValue(data[entry.total], entry.unit, t('node.list.cards'));
  // Full health is healthy; anything less is a warning, not a neutral colour. The ring
  // and the bar share this tone so they cannot disagree.
  const tone = ratio === undefined ? 'auto' : ratio === 1 ? 'success' : 'warning';
  /*
   * Ring on the left, figures on the right, the pair centred in the block.
   *
   * A top-aligned number row plus a bottom-aligned progress bar left a dead band in the
   * middle of a panel that is stretched by its neighbour. Centring one visual unit —
   * ring, counts and rate read together — fills the height without inventing a spacer,
   * and the ratio it displays is the ring's own number rather than a second fact.
   *
   * The three figures and their names are 集群监控's node block exactly: 在线节点 /
   * 全部节点 / 可调度, with the ring labelled 健康率. Two pages answering the same
   * question must not name the same numbers differently, and a reader comparing them
   * should be able to read across.
   */
  return <div className="flex min-w-0 flex-1 items-center gap-5" data-ai-id={`overview:usage-${entry.key}`}>
    <MetricRing value={percent} aria-label={t('cluster.overview.nodeHealthRate')} tone={tone}
      className="size-24 shrink-0 sm:size-28">
      <span className="flex flex-col items-center leading-none">
        <span className="text-xl font-semibold tabular-nums" data-ai-field="ratio">
          {percent === undefined ? '-' : `${percent}%`}
        </span>
        <span className="mt-1 text-[10px] font-normal opacity-80">{t('cluster.overview.nodeHealthRate')}</span>
      </span>
    </MetricRing>
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <dl className="grid min-w-0 grid-cols-3 gap-x-3 gap-y-1">
        <div className="min-w-0">
          <dt className="text-[11px] text-ai-fg-muted">{t('cluster.monitor.status.onlineNodes')}</dt>
          <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg" data-ai-field="used">
            {used}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] text-ai-fg-muted">{t('cluster.monitor.status.allNodes')}</dt>
          <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg-secondary" data-ai-field="total">
            {total}
          </dd>
        </div>
        {/*
          * The strict count, printed beside the Ready pair so a cordoned node shows up
          * as the gap between them instead of counting as healthy here and not on the
          * node list. `data.nodeReady` already carries `nodes/stats.healthy` when that
          * read succeeded (see `NodeSummaryPanel`), so this is the same number the ring
          * is drawing.
          */}
        <div className="min-w-0">
          <dt className="text-[11px] text-ai-fg-muted" title={t('cluster.monitor.status.schedulableHint')}>
            {t('cluster.monitor.status.schedulableNodes')}
          </dt>
          <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg"
            data-ai-field="schedulable" data-ai-id="overview:node-summary:schedulable">
            {data.nodeReady === undefined ? '-' : data.nodeReady}
          </dd>
        </div>
      </dl>
      {percent === undefined ? null : <Progress value={percent} tone={tone} aria-label={t('cluster.overview.nodeHealthRate')} />}
      {/* Kept for the field-grid contract shared with the resource cards: nodes have no
          allocation concept, so the slot stays empty rather than inventing a value. */}
      <span className="sr-only" data-ai-field="allocated" />
    </div>
  </div>;
}

export function NodeSummaryPanel({ cluster }: {
  cluster: string;
}): React.ReactElement {
  const t = useT();
  const usage = useQuery({
    queryKey: ['cluster-usage', cluster], retry: false, staleTime: 30_000,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: ({ signal }) => clusterMetricsApi(api).usage({ cluster, signal }),
  });
  /*
   * The strict node-health pair, from the same endpoint the node list's health ratio
   * reads.
   *
   * `clusterMetricsApi.usage` answers `cluster_node_online`, i.e. `Ready=True` only —
   * a cordoned node counts there and cannot take work. `nodes/stats.healthy` excludes
   * cordoned nodes and pressure conditions, which is what 健康率 means on the node
   * list, and the two pages have to agree on it. Sharing the key with the monitoring
   * page's status band means one request serves both.
   */
  const health = useQuery({
    queryKey: ['cluster-status', cluster, 'node-vendor-stats'],
    queryFn: ({ signal }) => clusterStatusApi(api).nodeVendorStats({ cluster, signal }),
    staleTime: 30_000,
    retry: false,
  });
  const entry = OVERVIEW_RESOURCES.find((resource) => resource.key === 'nodes')!;
  /*
   * The strict count when it is available, the metrics one otherwise.
   *
   * Falling back rather than showing `-` keeps the block useful on an installation
   * whose `nodes/stats` is forbidden for this account; the label still says 健康率, and
   * on a cluster with no cordoned or pressured nodes the two numbers are identical.
   * The test is on the values, not on the response: an endpoint that answers 200 with
   * an unexpected body yields `{}`, and spreading that in would blank the totals.
   */
  const strictHealthy = health.data?.['healthy'];
  const strictTotal = health.data?.['total'];
  const data = usage.data && strictHealthy !== undefined && strictTotal !== undefined
    ? { ...usage.data, nodeReady: strictHealthy, nodeTotal: strictTotal }
    : usage.data;
  return <Panel title={t('cluster.overview.nodeCount')} icon="nodes" titleLevel={2}
    data-ai-id="overview:node-summary" aria-busy={usage.isFetching || health.isFetching}
    className="flex h-full min-w-0 flex-col"
    /*
     * `min-h` matches the ranking header, which is taller because it carries a select
     * control: without it the two panels start their content on different baselines and
     * the row looks assembled from two designs.
     */
    headerClassName="min-h-[3.75rem] items-center"
    bodyClassName="flex min-h-0 flex-1 flex-col"
    actions={<Link to="/kube-frontend/clusters/$cluster/nodes" params={{ cluster }}
      className="text-xs text-ai-link underline-offset-4 hover:underline" data-ai-id="overview:node-summary-more">
      {t('cluster.overview.viewNodes')}
    </Link>}>
    {usage.isError ? <p role="alert" data-ai-id="overview:no-node-metrics" className="mb-3 text-sm text-ai-warning">
      {t('cluster.overview.noMetrics')}{usage.data ? ` · ${t('cluster.overview.staleValues')}` : ''}
    </p> : null}
    {usage.isPending ? <Skeleton className="h-36" /> : data
      ? <NodeReadinessBlock entry={entry} data={data} />
      : null}
  </Panel>;
}

export function OverviewResourcePanel({ cluster, refreshAt, manualRefresh, autoRefresh }: {
  cluster: string;
  /**
   * The page's refresh tick.
   *
   * Kept in the signature because the page passes it and because a rolling window
   * has to move with the tick: the plot's `range` is a `TimeRange` now, so the
   * component re-resolves it whenever this value changes rather than freezing the
   * window at mount.
   */
  refreshAt: number;
  /**
   * Whether a **reader-initiated** refresh is in flight, from the page's scheduler.
   *
   * The page header and this panel both start the same reads. The header's button has
   * no chart of its own to veil, so it reports the intent here; without it the two
   * buttons behaved differently — one dimmed the plot, the other changed it silently.
   */
  manualRefresh?: boolean;
  /**
   * The page's auto-refresh switch, shown as the chart's own 自动刷新 button.
   *
   * The timer itself lives on the page (`useOverviewRefresh`), because it moves the
   * window for every block at once. The button belongs here, in the plot's title row,
   * so the three controls sit together in the order the rest of the console uses:
   * 自动刷新 → 刷新 → 时间范围.
   */
  autoRefresh?: { value: boolean; onChange: (next: boolean) => void };
}): React.ReactElement {
  const t = useT();
  const [selected, setSelected] = React.useState<OverviewResource>('gpu-memory');
  /*
   * The window is the shared range selection, not a local key: this panel is one of
   * four monitoring surfaces, and a reader who picked "last 10 minutes" on the
   * cluster monitor expects the same choice to mean the same thing here.
   */
  const [range, setRange] = React.useState<TimeRange>(() => presetRange('1h'));
  /*
   * Re-resolve the rolling window on every auto-refresh tick.
   *
   * `resolveRange` reads `Date.now()`; without this the window would be pinned to
   * the instant the panel mounted and the page's timer would re-query the same
   * frozen minutes. A fixed span is unaffected (its timestamps do not move).
   */
  const resolved = React.useMemo(() => resolveRange(range), [range, refreshAt]);
  const usage = useQuery({
    queryKey: ['cluster-usage', cluster], retry: false, staleTime: 30_000,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: ({ signal }) => clusterMetricsApi(api).usage({ cluster, signal }),
  });
  const resources = OVERVIEW_RESOURCES.filter((resource) => resource.key !== 'nodes' &&
    (!('gpu' in resource) || usage.data?.gpuTotal !== 0));
  const resource = resources.find((entry) => entry.key === selected) ?? resources[0]!;
  const trends = useQuery<MetricSeries[]>({
    queryKey: ['overview-trends', cluster, resource.key, resolved.start, resolved.end],
    enabled: Boolean(usage.data), retry: false, staleTime: 30_000, refetchOnWindowFocus: false, refetchOnReconnect: false,
    /*
     * Keep the previous window's points while the new one loads — but only when the
     * window is what changed.
     *
     * A rolling window moves on every refresh, so the query key changes and the query
     * would otherwise report `pending` with no data — the plot vanished for a frame and
     * came back. Keeping the last answer means a refresh *updates* the chart, which is
     * the whole point of veiling it rather than blanking it.
     *
     * The key carries the metric too (`resource.key`), and that dimension must not be
     * carried across. An unconditional placeholder handed the previous metric's series
     * to the new metric's query, so `data` was defined (no skeleton), the series were
     * filtered against a name they did not have (no points), and the panel reported
     * `empty` — 当前时间窗没有有效采样 — for a read that had not finished yet. Comparing
     * the metric slot tells "same chart, new window" from "different chart", which is
     * exactly the difference between updating and reloading.
     */
    placeholderData: (previous: MetricSeries[] | undefined, previousQuery): MetricSeries[] | undefined =>
      previousQuery?.queryKey[2] === resource.key ? previous : undefined,
    queryFn: ({ signal }) => rangeMetricsApi(api).cluster({
      cluster, metrics: [resource.metric, resource.capacity], start: resolved.start, end: resolved.end, step: resolved.step, signal,
    }),
  });
  /*
   * Whether the current read is the reader's or the page's timer.
   *
   * Two entry points start the same reads: this panel's own 刷新 and the page
   * header's. The page reports the header click through `manualRefresh`; the panel
   * reports its own through `ownRefresh`. Either one means "a person asked", and
   * both must veil the plot — the same action cannot behave two ways depending on
   * which button was clicked.
   *
   * The timer (`refreshAt` moving) sets neither, so the line animates to the new
   * shape with no veil.
   */
  const [ownRefresh, setOwnRefresh] = React.useState(false);
  const refreshNow = React.useCallback(() => {
    setOwnRefresh(true);
    void trends.refetch().finally(() => setOwnRefresh(false));
  }, [trends]);
  const isManualRefresh = ownRefresh || manualRefresh === true;
  const points = React.useMemo(() => overviewRatioPoints(trends.data ?? [], resource.metric, resource.capacity),
    [trends.data, resource.metric, resource.capacity]);
  const title = `${t(resource.label)} · ${t('cluster.overview.trend')}`;
  const prefix = 'overview:trend';
  const chartLabels = React.useMemo(() => chartPanelLabels(t), [t]);
  /*
   * The chart takes raw signals and decides for itself.
   *
   * The old derivation mapped `isFetching` to `refreshing`, which veiled the plot on
   * every timer tick — this panel re-reads on the page's 30-second refresh, so the
   * curve strobed. `pending` is `data === undefined`, not `isPending`: a tick changes
   * the key and the observer reports a brand-new query, while `placeholderData` has
   * already supplied the previous curves.
   *
   * Switching a resource card is the other half of that rule: there the placeholder is
   * deliberately dropped (see `placeholderData` above), so `data` really is undefined
   * and `pending` is true — the skeleton stands in for a curve that does not exist yet.
   * Without that, `points` came back empty for the new metric and this panel said
   * "no valid samples in this window" while the read was still in flight.
   */
  const pending = trends.data === undefined;
  /*
   * `trendState` stays, but only for the wrapper's `data-ai-state` — the automation
   * contract on `overview:usage`. It is not passed to `ChartPanel` any more, because
   * a pre-decided state is exactly what let `isFetching` leak into a veil.
   */
  const trendState: 'loading' | 'refreshing' | 'ready' | 'error' | 'empty' = trends.isError
    ? 'error'
    : pending
      ? 'loading'
      : points.length === 0
        ? 'empty'
        : 'ready';
  return <Panel title={t('cluster.overview.resourceOverview')} icon="computing" titleLevel={2}
    data-ai-id="overview:usage" aria-busy={usage.isFetching} className="min-w-0"
    actions={<span className="hidden text-xs text-ai-fg-muted sm:inline">{t('cluster.overview.selectTrend')}</span>}>
    {usage.isError ? <p role="alert" data-ai-id="overview:no-metrics" className="mb-3 text-sm text-ai-warning">
      {t('cluster.overview.noMetrics')}{usage.data ? ` · ${t('cluster.overview.staleValues')}` : ''}
    </p> : null}
    {/*
      * `auto-rows-fr` so every card in a row is the same height.
      *
      * Resources have different numbers of facts — GPU has 已使用/已分配/总计, 容器组
      * only 已使用/总计 — and a grid that sizes each cell to its content produced two
      * heights (106px and 140px) side by side, which reads as a broken layout rather
      * than as cards that happen to carry different amounts of detail.
      */}
    {usage.isPending ? <Skeleton className="h-72" /> : usage.data ? <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {resources.map((entry) => <ResourceMetricCard key={entry.key} entry={entry} data={usage.data}
        active={entry.key === resource.key} onSelect={() => setSelected(entry.key)} />)}
    </div> : null}
    {usage.data ? <div
      className="mt-4 border-t border-ai-line pt-3"
      data-ai-id={`${prefix}-panel`}
      /*
       * The panel's state stays on this wrapper: it is the handle the page's
       * automation and the older tests address, and it answers "does this section
       * have data" — which the chart's own state also answers, but from a node that
       * only exists once the plot has been laid out.
       */
      data-ai-state={trendState}
    >
      {/*
        * `ChartPanel` owns the window picker, the refresh and the fixed-height plot.
        *
        * The previous version had three problems the reader could see: the plot grew
        * after its first paint (a `Skeleton` of a different height was swapped for the
        * chart), the refresh replaced the whole chart with a skeleton, and the window
        * was three buttons rather than the shared picker every other monitoring page
        * uses.
        */}
      <ChartPanel
        aiId={prefix}
        title={title}
        series={[{ key: title, label: title, points, area: true, smooth: true }]}
        range={range}
        onRangeChange={setRange}
        start={resolved.start}
        end={resolved.end}
        step={resolved.step}
        labels={chartLabels}
        pending={pending}
        fetching={trends.isFetching}
        error={trends.isError}
        notReportedText={t('cluster.monitor.status.notReported')}
        noSamplesText={t('cluster.overview.emptyTrend')}
        onRetry={() => void trends.refetch()}
        onRefresh={refreshNow}
        manualRefresh={isManualRefresh}
        {...(autoRefresh ? { autoRefresh } : {})}
        height={180}
        yDomain={[0, Math.max(100, ...points.map((point) => point.value))]}
        formatValue={(value) => `${Math.round(value)}%`}
        formatAxis={(value) => `${Math.round(value)}%`}
        formatTime={(at) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
        className="border-0 bg-transparent p-0"
      />
    </div> : null}
  </Panel>;
}
