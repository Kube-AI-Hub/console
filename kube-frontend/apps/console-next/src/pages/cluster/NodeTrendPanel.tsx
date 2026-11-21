import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { rangeMetricsApi, type LabeledSeries, type MetricSeries } from '@kube-ai-hub/api-client';
import { Select } from '@kube-ai-hub/ui';
import { ChartPanel, type ChartPanelLabels, type TimeRange } from '@kube-ai-hub/ui/charts';
import { api } from '@/api';
import { useT } from '@/i18n';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { chartPanelLabels } from './OverviewResourcePanel';
import { MonitorControls } from './MonitorControls';
import { useNodeMonitorWindow } from './useNodeMonitorWindow';
import {
  NODE_CARD_METRICS,
  NODE_CHART_AI_PREFIX,
  NODE_MONITOR_CHARTS,
  NODE_MONITOR_GROUPS,
  NODE_NODE_METRICS,
  NODE_GROUP_TITLE_KEYS,
  chartsInNodeGroup,
  formatNodeMetric,
  toNodeChart,
  toNodeCharts,
  type NodeChart,
  type NodeChartSpec,
  type NodeMonitorGroup,
} from './nodeMonitorCharts';

/** The metrics the status tab's drill-down may plot, by card key. */
export type ChartKey = 'gpu' | 'gpuMemory' | 'gpuAllocated' | 'cpu' | 'memory' | 'pods' | 'disk';

/**
 * The status tab's drill-down keys, mapped onto catalogue entries.
 *
 * Kept as a list rather than derived from the catalogue: these seven are the ones the
 * usage cards above can select, and the mapping is what lets the card grid and the
 * plot agree on a label, a unit and a scale. Adding a chart to the 监控 tab does not
 * silently add a card to this one.
 */
const TREND_KEYS: readonly ChartKey[] = ['gpu', 'gpuMemory', 'gpuAllocated', 'cpu', 'memory', 'pods', 'disk'];

function specFor(key: ChartKey): NodeChartSpec {
  return NODE_MONITOR_CHARTS.find((chart) => chart.key === key) ?? NODE_MONITOR_CHARTS[0]!;
}

/** What one node-trend read returns: the flattened series, the card series, and the span. */
interface NodeTrendData {
  nodeSeries: MetricSeries[];
  cardSeries: LabeledSeries[];
  start: number;
  end: number;
  step: string;
}

/**
 * One node's trends.
 *
 * Two shapes, and they differ in who owns the window:
 *
 * - **`all`** (the 监控 tab): nineteen charts in six groups, with **one** window
 *   picker, **one** auto-refresh switch and **one** 刷新 at the top of the tab. Seven
 *   charts used to each carry their own copy of those three controls, which meant
 *   seven answers to "which period" and no way to stop the window moving without
 *   clicking seven buttons. The timer rolls the window every thirty seconds and never
 *   veils the plots — a veil per tick would strobe; only a click does.
 * - **drill-down** (`metric` given, the status tab): one plot chosen by the usage
 *   cards above it, keeping its own picker and auto-refresh switch. It is one chart,
 *   so a second set of page-level controls would be one too many.
 *
 * The panel — not a hand-built section — is what makes the first load a skeleton
 * shaped like a plot and a refresh a veil over the previous curve. A bare
 * `<TimeSeriesChart>` here used to show a single grey block while loading and no
 * feedback at all while refreshing.
 */
export function NodeTrendPanel({ cluster, node, gpu, all = false, metric, window: controlled }: {
  cluster: string; node: string; gpu: boolean; all?: boolean;
  /**
   * The metric to plot, when the host owns the choice.
   *
   * A key from {@link TREND_KEYS}; an unknown key falls back to the first available
   * chart so a node that lost an accelerator mid-session does not blank the plot.
   */
  metric?: ChartKey;
  /**
   * The window, when the host owns it.
   *
   * The detail page owns the selection for the 监控 tab because that tab is unmounted
   * while the reader looks at another one; the drill-down omits this and the panel
   * keeps its own.
   */
  window?: {
    range: TimeRange;
    onRangeChange: (next: TimeRange) => void;
    auto: boolean;
    onAutoChange: (next: boolean) => void;
  };
}): React.ReactElement {
  const t = useT();
  /*
   * The shared labels, with the two auto-refresh strings replaced.
   *
   * `chartPanelLabels` carries the cluster monitor's wording — "every 5 seconds" —
   * because that page ticks at 5s. This panel's timer is `NODE_MONITOR_INTERVAL_MS`
   * (30s, see `useNodeMonitorWindow`), so reusing the sentence verbatim told the
   * reader the plot refreshes six times faster than it does. The label is the only
   * place the interval is stated, which makes it the only place the two can disagree.
   */
  const labels = React.useMemo<ChartPanelLabels>(() => ({
    ...chartPanelLabels(t),
    autoPauseLabel: t('node.monitor.autoPauseLabel'),
    autoResumeLabel: t('node.monitor.autoResumeLabel'),
  }), [t]);
  const trendKeys = gpu ? TREND_KEYS : TREND_KEYS.slice(3);
  const [localSelected, setLocalSelected] = React.useState<ChartKey>(gpu ? 'gpu' : 'cpu');
  const selected: ChartKey = metric !== undefined && trendKeys.includes(metric)
    ? metric
    : metric !== undefined ? trendKeys[0]! : localSelected;

  /*
   * The metrics the request must carry.
   *
   * The 监控 tab asks for all nineteen at once — one request, one window, one state —
   * while the drill-down asks only for the chart on screen. A node without an
   * accelerator never asks for `gpu_card_*`: the card read is a separate endpoint call
   * and a CPU-only node would pay for a round trip that can only return nothing.
   */
  const wanted = React.useMemo(() => {
    if (all) return { node: NODE_NODE_METRICS, card: NODE_CARD_METRICS };
    const spec = specFor(selected);
    const metrics = spec.series.map((line) => line.metric);
    const card = spec.seriesPer === 'card' ? metrics : [];
    return { node: metrics.filter((name) => !card.includes(name)), card };
  }, [all, selected]);

  /*
   * The one window control, declared before the query because the query key carries
   * its resolved span and tick.
   */
  const window = useNodeMonitorWindow({
    cluster,
    node,
    ...(controlled ? {
      range: controlled.range,
      onRangeChange: controlled.onRangeChange,
      auto: controlled.auto,
      onAutoChange: controlled.onAutoChange,
    } : {}),
  });

  const query = useQuery<NodeTrendData>({
    /*
     * The window's identity is in the key — including its `tick`.
     *
     * A `refetch()` issued before React applied a new window would read the previous
     * span; putting the span (and the tick that produced it) in the key makes every
     * tick and every reader action one new read, with `placeholderData` keeping the
     * previous curves on screen while it lands.
     */
    queryKey: ['node-trend', cluster, node, all, all ? 'all' : selected, ...wanted.card, window.resolved.tick],
    /*
     * `placeholderData` keeps the previous window's points while the new one loads.
     *
     * An auto-refresh tick changes the key, so the query would otherwise report
     * `pending` with no data — every plot vanished for a frame and came back, nineteen
     * times. Keeping the last answer is what makes a tick *update* the charts.
     *
     * Only for the *same* metric set. Switching a usage card changes `selected`, and
     * a placeholder carried across that boundary would draw the previous metric's
     * curve under the new metric's title — a GPU line labelled 内存使用率. The tick and
     * the metric are both part of the key, so comparing the metric slot is enough to
     * tell "same chart, new window" from "different chart".
     */
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[4] === (all ? 'all' : selected) ? previous : undefined,
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const { start, end, step } = window.resolved;
      const [nodeSeries, cardSeries] = await Promise.all([
        wanted.node.length === 0 ? Promise.resolve<MetricSeries[]>([]) : rangeMetricsApi(api).cluster({
          cluster, scope: 'node', node, metrics: [...wanted.node],
          start, end, step, signal,
        }),
        wanted.card.length === 0 ? Promise.resolve<LabeledSeries[]>([]) : rangeMetricsApi(api).nodeLabeled({
          cluster, node, metrics: [...wanted.card],
          start, end, step, signal,
        }),
      ]);
      return { nodeSeries, cardSeries, start, end, step };
    },
  });

  /*
   * A first load has nothing to show; a refresh has curves to keep. `empty` is its
   * own state because "this node reports none of these metrics" is a different answer
   * from "still loading" and must not be drawn as nineteen empty axes.
   */
  const charts = React.useMemo(
    () => (query.data ? toNodeCharts(query.data.nodeSeries, query.data.cardSeries, t) : []),
    [query.data, t],
  );
  /*
   * The three raw signals, handed to `ChartPanel` so the drawing rule lives there.
   *
   * `pending` is "nothing to draw", not "a read is in flight": a tick changes the
   * query key, so the observer sees a brand-new query whose status is `pending` even
   * though `placeholderData` supplied the previous curves. `query.data` is the honest
   * test — with a placeholder there is data, and with data there is something to keep
   * on screen.
   *
   * `manual` is the reader's own refresh. An auto tick leaves the panel in `ready` so
   * the line animates to its new shape instead of being veiled.
   */
  const pending = query.data === undefined;
  const state: 'loading' | 'refreshing' | 'ready' | 'error' | 'empty' = query.isError
    ? 'error'
    : pending
      ? 'loading'
      : window.manual
        ? 'refreshing'
        : all && charts.every((chart) => !chart.hasData)
          ? 'empty'
          : 'ready';
  const step = query.data?.step ?? window.resolved.step;
  const start = query.data?.start ?? window.resolved.start;
  const end = query.data?.end ?? window.resolved.end;

  if (!all) {
    const chart = toNodeChart(specFor(selected), query.data?.nodeSeries ?? [], query.data?.cardSeries ?? [], t);
    return <ChartPanel
      aiId="node-detail:trend"
      title={`${t(specFor(selected).titleKey)} · ${t('cluster.overview.trend')}`}
      series={chart.series}
      range={window.range}
      onRangeChange={window.setRange}
      start={start}
      end={end}
      step={step}
      /*
       * `labels` carries this page's own cadence: `chartPanelLabels` is the shared
       * copy worded for the cluster monitor's 5-second timer, and the two auto-refresh
       * sentences are replaced above so the button cannot promise a cadence the code
       * does not keep.
       */
      labels={labels}
      pending={pending}
      fetching={query.isFetching}
      error={query.isError}
      /*
       * Both empty sentences, because this panel can be empty for both reasons: a
       * node without an accelerator reports no `gpu_card_*` series, and a metric that
       * exists can still be quiet in a five-minute window.
       */
      notReportedText={t('node.monitor.notReported')}
      noSamplesText={t('cluster.overview.emptyTrend')}
      onRetry={() => void query.refetch()}
      onRefresh={window.refresh}
      manualRefresh={window.manual}
      autoRefresh={{ value: window.auto, onChange: window.setAuto }}
      height={180}
      formatValue={(value) => formatNodeMetric(value, specFor(selected).kind)}
      /*
       * The dropdown exists only for hosts that do not supply a metric. The node page
       * does (its usage cards are the control); a future caller that just wants a
       * self-contained panel can still get one.
       */
      {...(metric === undefined ? {
        actions: <Select value={localSelected} aria-label={t('node.trend.metric')} data-ai-id="node-detail:trend-select"
          options={trendKeys.map((key) => ({ value: key, label: t(specFor(key).titleKey) }))}
          onValueChange={(next) => setLocalSelected(next as ChartKey)} className="w-40" />,
      } : {})}
    />;
  }

  return <div className="flex min-w-0 flex-col gap-5" data-ai-id="node-detail:monitor" data-ai-state={state}>
    {/*
      * A title row with the controls at its right end, the same shape the 事件 tab uses
      * (`ResourceList` prints its title with the toolbar beside it). The controls used to
      * be a bar of their own above this row, which left the tab without a heading and put
      * the three buttons where a reader looks for a title.
      */}
    <div className="flex flex-wrap items-center justify-between gap-2" data-ai-id="node-detail:monitor:header">
      <h2 className="text-sm font-semibold">{t('node.detail.monitor')}</h2>
      <MonitorControls window={window} aiPrefix="node-detail:monitor" />
    </div>
    {query.isError ? (
      /*
       * One error for the tab, not nineteen.
       *
       * Every chart shares one request, so a failure is one fact: nineteen retry
       * buttons would suggest nineteen problems and nineteen independent fixes. The
       * panel keeps the charts off screen rather than drawing empty axes, because an
       * empty plot reads as "no data" — a different claim from "the read failed".
       */
      <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="node-detail:monitor:retry" />
    ) : null}
    {NODE_MONITOR_GROUPS.map((group) => {
      const specs = chartsInNodeGroup(group);
      if (specs.length === 0) return null;
      return <NodeMonitorGroupBlock
        key={group}
        group={group}
        specs={specs}
        charts={charts}
        pending={pending}
        fetching={query.isFetching}
        labels={labels}
        start={start}
        end={end}
        step={step}
        range={window.range}
        onRangeChange={window.setRange}
        manual={window.manual}
        onRetry={() => void query.refetch()}
      />;
    })}
  </div>;
}

/** One group: a heading and its charts on a two-column grid. */
function NodeMonitorGroupBlock({ group, specs, charts, pending, fetching, labels, start, end, step, range, onRangeChange, manual, onRetry }: {
  group: NodeMonitorGroup;
  specs: NodeChartSpec[];
  charts: NodeChart[];
  pending: boolean;
  fetching: boolean;
  labels: ChartPanelLabels;
  start: number;
  end: number;
  step: string;
  range: TimeRange;
  onRangeChange: (next: TimeRange) => void;
  manual: boolean;
  onRetry: () => void;
}): React.ReactElement {
  const t = useT();
  const byKey = new Map(charts.map((chart) => [chart.spec.key, chart]));
  return <section className="flex min-w-0 flex-col gap-3" data-ai-id={`node-detail:monitor:group:${group}`}>
    <h2 className="text-sm font-semibold text-ai-fg-secondary">{t(NODE_GROUP_TITLE_KEYS[group])}</h2>
    <div className="grid min-w-0 grid-cols-1 gap-4 2xl:grid-cols-2">
      {specs.map((spec) => {
        const chart = byKey.get(spec.key);
        return <ChartPanel
          key={spec.key}
          aiId={`${NODE_CHART_AI_PREFIX}:${spec.key}`}
          title={t(spec.titleKey)}
          {...(spec.descriptionKey ? { description: t(spec.descriptionKey) } : {})}
          series={chart?.series ?? []}
          range={range}
          onRangeChange={onRangeChange}
          start={start}
          end={end}
          step={step}
          labels={labels}
          pending={pending}
          fetching={fetching}
          /*
           * The tab draws one error above the groups, so a failed read must not also
           * put every plot into its own error box: nineteen error boxes would suggest
           * nineteen problems. `error` stays false here and the plots simply keep
           * their empty text.
           */
          error={false}
          notReportedText={t('node.monitor.notReported')}
          noSamplesText={t('cluster.overview.emptyTrend')}
          /*
           * The window, the timer and 刷新 live in the toolbar. Passing them here as
           * well would give every plot its own picker — the thing this tab was
           * rebuilt to remove.
           */
          showRangePicker={false}
          onRetry={onRetry}
          manualRefresh={manual}
          height={140}
          formatValue={(value) => formatNodeMetric(value, spec.kind)}
        />;
      })}
    </div>
  </section>;
}
