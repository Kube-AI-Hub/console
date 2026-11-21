import * as React from 'react';
import { cn } from '../utils/cn';
import { Button } from '../primitives/Button';
import { Icon } from '../primitives/Icon/Icon';
import { ChartSkeleton, RefreshVeil } from '../primitives/RefreshVeil';
import { TimeRangePicker, type TimeRangePickerLabels } from './TimeRangePicker';
import { TimeSeriesChart, type TimeSeries } from './TimeSeriesChart';
import { gapForStep, resolveRange, stepToMs, type TimeRange } from './timeRange';

export interface ChartPanelLabels extends TimeRangePickerLabels {
  refresh: string;
  /** Shown instead of the plot when the query failed. */
  error: string;
  retry: string;
  /** Shown while the first load is in flight. */
  loading: string;
  /** Shown on the veil while a manual refresh runs. */
  refreshing: string;
  /**
   * Shown when the read finished and this object reports no such metric.
   *
   * Distinct from {@link noSamples}: a node without an RDMA counter is a different
   * fact from a metric that exists but has no point in the selected window, and the
   * reader's next step differs — change the metric, or change the window.
   */
  notReported: string;
  /** Shown when the metric exists but the window holds no sample. */
  noSamples: string;
  /**
   * Auto-refresh control, worded as a verb rather than a state.
   *
   * The cluster overview sets the precedent: the button reads 暂停 while refreshing
   * and 继续 while paused, so it always names what the click will do. "自动刷新：开"
   * describes the current state instead, which leaves the reader to work out
   * whether pressing it turns it on or off.
   */
  autoPause: string;
  autoResume: string;
  /** Accessible names, including the cadence. */
  autoPauseLabel: string;
  autoResumeLabel: string;
}

export interface ChartPanelProps {
  /** Stable handle, e.g. `cluster-monitor:gpu`. Child ids derive from it. */
  aiId: string;
  title: string;
  description?: string;
  series: TimeSeries[];
  range: TimeRange;
  onRangeChange: (next: TimeRange) => void;
  /**
   * The absolute span the host actually queried.
   *
   * A rolling range (`最近 1 小时`) is resolved against `Date.now()` **by whoever
   * issues the request**. When the panel resolved it a second time, the axis and the
   * data described two different spans — a few seconds apart, which showed up as the
   * curve's start sliding right on every auto-refresh: the points were drawn from
   * their own timestamps while the axis had already moved on.
   *
   * Pass the same values the query used and the two cannot disagree. Omit it only
   * for a static story, where the panel resolves the range once.
   */
  start?: number;
  end?: number;
  /** Prometheus step, printed under the plot. Defaults to the one the span implies. */
  step?: string;
  labels: ChartPanelLabels;
  /**
   * The visual state, when the host has already decided it.
   *
   * Prefer the three raw signals below (`pending` / `error` / `manualRefresh`): every
   * monitoring surface derives this the same way, and five copies of that derivation
   * had already drifted — three of them mapped `isFetching` to `refreshing`, which
   * draws a veil on every auto-refresh tick. This prop stays for stories and static
   * hosts that own no query.
   */
  state?: 'loading' | 'refreshing' | 'ready' | 'error' | 'empty';
  /**
   * Nothing to draw yet: the first read is still in flight, or the key changed and
   * no placeholder covers it. This is "show the skeleton", not "a request is running".
   */
  pending?: boolean;
  /** A request is in flight. Never produces a visual on its own — see `manualRefresh`. */
  fetching?: boolean;
  /** The read failed. */
  error?: boolean;
  /**
   * Shown inside the plot when no line has a sample.
   *
   * Prefer {@link notReportedText} / {@link noSamplesText}, which split the two
   * different reasons a plot can be empty. This one is the older, single-string form.
   */
  emptyText?: string;
  /** The read finished and this object reports no such metric. */
  notReportedText?: string;
  /** The metric exists but the selected window holds no sample. */
  noSamplesText?: string;
  onRetry?: () => void;
  onRefresh?: () => void;
  /** Auto-refresh toggle; omit the pair to hide the control. */
  autoRefresh?: { value: boolean; onChange: (next: boolean) => void };
  /** Plot height. Defaults to 220. */
  height?: number;
  yDomain?: [number, number];
  formatAxis?: (value: number) => string;
  formatValue?: (value: number) => string;
  formatTime?: (at: number) => string;
  /** Render as bars instead of lines. */
  chartType?: 'line' | 'bar';
  /**
   * Fill under the line and smooth it.
   *
   * Defaults to on when there is exactly one series: a single filled curve is what
   * makes a lone metric legible at a glance, while several filled curves stack into
   * mud. Pass `false` to keep a single series as a bare line.
   */
  area?: boolean;
  /** Smooth the curve instead of joining samples with straight segments. */
  smooth?: boolean;
  /**
   * This refresh was started by the reader, not by the clock.
   *
   * Only a manual refresh draws the translucent veil: an auto-refresh moves the
   * window every few seconds, and a veil on each tick would strobe. The host owns
   * the distinction because only it knows which request it started.
   */
  manualRefresh?: boolean;
  /** Extra controls in the header, e.g. a metric picker. */
  actions?: React.ReactNode;
  /**
   * Whether the panel carries its own window picker. Defaults to true.
   *
   * A panel inside a page that already owns one window control must not show a
   * second: two pickers on one screen is two answers to "which period", and the
   * reader cannot tell which one the plot is following.
   */
  showRangePicker?: boolean;
  className?: string;
}

/**
 * A monitoring chart with its own window control.
 *
 * The shape the four monitoring surfaces share: a title, the period, a refresh, the
 * plot, and a legend the reader can toggle. It is one component rather than four
 * copies so that "a chart's window, its step and its gaps" cannot be decided
 * differently on each page — a gap drawn as a straight line on one page and as a
 * break on another makes the same incident look like two different events.
 *
 * The plot is **not** unmounted while a refresh runs: the previous series stay on
 * screen, dimmed, and the new points animate in. Replacing the chart with a
 * skeleton on every auto-refresh tick is the flicker this exists to avoid.
 */
export function ChartPanel({
  aiId,
  title,
  description,
  series,
  range,
  onRangeChange,
  start,
  end,
  step,
  labels,
  state,
  pending,
  fetching,
  error,
  emptyText,
  notReportedText,
  noSamplesText,
  onRetry,
  onRefresh,
  autoRefresh,
  height = 220,
  yDomain,
  formatAxis,
  formatValue,
  formatTime,
  chartType = 'line',
  area,
  smooth = true,
  manualRefresh,
  showRangePicker = true,
  actions,
  className,
  ...attributes
}: ChartPanelProps): React.ReactElement {
  /*
   * The reader's legend toggles, kept here rather than in the host.
   *
   * They reset when the series identity changes (a different metric set), because a
   * hidden key from the previous metric would otherwise hide an unrelated line with
   * the same name.
   */
  const seriesKey = series.map((entry) => entry.key).join('|');
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(() => new Set());
  React.useEffect(() => setHidden(new Set()), [seriesKey]);

  /*
   * The axis must be the span the host queried, not a fresh reading of the clock.
   *
   * `start`/`end` are what the request used; `resolveRange` is the fallback for a
   * host that does not own a query (a story). Resolving here unconditionally is the
   * bug this guards: a rolling window read twice lands a few seconds apart, so the
   * points — placed by their own timestamps — slid right against a moving axis on
   * every auto-refresh.
   */
  const resolved = React.useMemo(() => {
    const auto = resolveRange(range);
    return {
      start: start ?? auto.start,
      end: end ?? auto.end,
      step: step ?? auto.step,
    };
  }, [range, start, end, step]);
  const fill = area ?? series.length === 1;
  const plotted = React.useMemo(
    () => series.map((entry) => ({
      ...entry,
      ...(chartType === 'bar' ? { type: 'bar' as const } : {}),
      // A bar has no curve to smooth and no area to fill.
      ...(chartType === 'line' ? { area: entry.area ?? fill, smooth: entry.smooth ?? smooth } : {}),
      hidden: hidden.has(entry.key),
    })),
    [series, hidden, chartType, fill, smooth],
  );

  const toggle = (key: string): void => {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
        return next;
      }
      /*
       * Never hide the last line that carries data.
       *
       * Hiding it collapses the plot into its empty state, which reads as "the data
       * disappeared" rather than "I switched a line off". `TimeSeriesChart` enforces
       * the same rule for the set it owns; when the host owns the toggles (this
       * component), the rule has to live here or the guard is bypassed — the node
       * monitor's per-card charts are exactly that case.
       */
      const withData = series.filter((entry) => entry.points.length > 0);
      const visible = withData.filter((entry) => entry.key !== key && !current.has(entry.key));
      if (visible.length === 0 && withData.some((entry) => entry.key === key)) return current;
      next.add(key);
      return next;
    });
  };

  /*
   * The state, derived here unless the host decided it.
   *
   * One place, because the rule is "how the panel draws", not "what the host knows".
   * Five surfaces had each written their own copy and three of them mapped
   * `isFetching` to `refreshing` — which veils the plot on every auto-refresh tick,
   * the strobe this component exists to avoid. The three raw signals cannot express
   * that mistake: `fetching` on its own produces nothing, and only `manualRefresh`
   * turns a refresh into a veil.
   *
   * `pending` means "nothing to draw", not "a request is running" — a tick that
   * changes the query key is `pending` even when `placeholderData` supplied the
   * previous curves, so a host must pass `data === undefined` here.
   *
   * `empty` is derived here too, not left to the plot: the panel is the element the
   * automation addresses (`data-ai-state` on the panel itself), and it used to report
   * `ready` while the plot underneath drew "no data". A host that wrote its own
   * `data-ai-state` to fix that overwrote the whole attribute instead — so during a
   * first load the panel said `loading` and the host relabelled it `empty`.
   */
  const resolvedState: 'loading' | 'refreshing' | 'ready' | 'error' | 'empty' = state ?? (
    pending ? 'loading'
      : error ? 'error'
        : manualRefresh ? 'refreshing'
          : plotted.every((entry) => entry.points.length === 0) ? 'empty'
            : 'ready'
  );
  /*
   * `fetching` is accepted but deliberately unused for the visual: it distinguishes
   * "a read is running" from "nothing is happening", and that difference is only
   * visible through `manualRefresh`. Kept in the signature so a host can pass its
   * whole query state without deciding which parts matter.
   */
  void fetching;

  const busy = resolvedState === 'refreshing';
  /*
   * What the plot says when it has no line to draw.
   *
   * Three different facts were being collapsed into one string, and the fallback was
   * `labels.loading` — so a node that reports no RDMA counters showed 加载中 forever,
   * and the reader waited for data that was never coming. The two reasons a plot can
   * be empty are now separate:
   *
   * - the object does not report this metric (`notReported`), and
   * - the metric exists but this window holds no sample (`noSamples`).
   *
   * Which one applies is decided by whether the read returned **any series at all**:
   * a metric that exists but is quiet in this window still returns a series, just one
   * with no points, whereas an unreported metric returns nothing to draw. Deciding on
   * "does any series have a point" got this backwards — an empty-but-present series
   * has no point either, so it was reported as 未上报. A host that knows better (it
   * knows which metrics it asked for) overrides the text.
   *
   * `labels.loading` is never the fallback: `emptyText` is only drawn when the state
   * is not `loading`, so using it here was two states sharing one string.
   */
  const hasAnySeries = plotted.length > 0;
  const emptyLabel = emptyText ?? (hasAnySeries ? noSamplesText ?? labels.noSamples : notReportedText ?? labels.notReported);
  /*
   * Whether this refresh is the reader's or the clock's.
   *
   * `resolvedState === 'refreshing'` can only come from `manualRefresh`, so no
   * fallback is needed: a veil means a person asked. The old `manualRefresh ===
   * undefined` escape hatch existed because a host could pass `state="refreshing"`
   * without the flag — that path is now the story-only `state` prop, where a veil is
   * the correct rendering of an explicit "refreshing".
   */
  const manual = busy && (manualRefresh === true || state === 'refreshing');

  return (
    <section
      {...attributes}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4',
        'transition-colors duration-ai-base',
        className,
      )}
      data-ai-id={aiId}
      data-ai-state={resolvedState}
      aria-busy={busy}
      aria-label={title}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="truncate text-sm font-medium text-ai-fg">{title}</h3>
          {description ? <p className="text-[11px] text-ai-fg-muted">{description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {actions}
          {autoRefresh ? (
            /*
             * Ghost buttons with a glyph, matching the cluster overview's header: the
             * auto-refresh control and the manual refresh are the same kind of action
             * (re-read the window), so they look the same and sit together. The label
             * is the verb — 暂停 while running, 继续 while paused.
             */
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={autoRefresh.value}
              aria-label={autoRefresh.value ? labels.autoPauseLabel : labels.autoResumeLabel}
              title={autoRefresh.value ? labels.autoPauseLabel : labels.autoResumeLabel}
              data-ai-id={`${aiId}:auto-refresh`}
              onClick={() => autoRefresh.onChange(!autoRefresh.value)}
            >
              <Icon name={autoRefresh.value ? 'pause' : 'start'} />
              {autoRefresh.value ? labels.autoPause : labels.autoResume}
            </Button>
          ) : null}
          {onRefresh ? (
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              aria-label={labels.refresh}
              title={labels.refresh}
              data-ai-id={`${aiId}:refresh`}
              onClick={onRefresh}
            >
              {!busy ? <Icon name="refresh" /> : null}
              {labels.refresh}
            </Button>
          ) : null}
          {showRangePicker ? (
            <TimeRangePicker
              value={range}
              onChange={onRangeChange}
              labels={labels}
              aiId={`${aiId}:range`}
            />
          ) : null}
        </div>
      </header>

      {/*
       * The plot keeps its height in every state, so a refresh or an error never
       * moves the page under the reader's cursor.
       */}
      <div className="relative" style={{ minHeight: height }}>
        {resolvedState === 'loading' ? (
          /*
           * The skeleton reserves a legend row only when the chart will draw one:
           * `TimeSeriesChart` omits the legend for a single series, and a placeholder
           * row for a row that never arrives makes the panel shrink on load.
           */
          <ChartSkeleton height={height} legend={plotted.length > 1} aiId={`${aiId}:loading`} />
        ) : null}

        {resolvedState === 'error' ? (
          <div className="flex flex-col items-start gap-2 py-6" data-ai-id={`${aiId}:error`}>
            <p className="text-xs text-ai-fg-muted">{labels.error}</p>
            {onRetry ? (
              <Button size="sm" variant="secondary" data-ai-id={`${aiId}:retry`} onClick={onRetry}>
                {labels.retry}
              </Button>
            ) : null}
          </div>
        ) : null}

        {/*
         * The plot is not drawn on the first load: the skeleton stands in its box.
         *
         * Rendering both put the skeleton in the flow above the plot, so a 220px panel
         * measured 468px and the empty axes showed underneath the placeholder. A
         * refresh is different — there the previous series stay on screen, dimmed.
         */}
        {resolvedState !== 'error' && resolvedState !== 'loading' ? (
          <div
            /*
             * Dimming is for a *manual* refresh only. An auto-refresh moves the window
             * every few seconds; dimming on each tick would strobe, so that path lets
             * the line animate to its new shape instead. The `refreshing` prop (which
             * draws the veil) is likewise only set for a manual read — see `manual`.
             */
            className={cn('transition-opacity duration-ai-base', manual && 'opacity-70')}
            data-ai-id={`${aiId}:plot`}
          >
            <TimeSeriesChart
              series={plotted}
              start={resolved.start}
              end={resolved.end}
              label={title}
              emptyText={emptyLabel}
              height={height}
              maxGap={gapForStep(resolved.step)}
              gridSlack={stepToMs(resolved.step) / 2}
              {...(yDomain ? { yDomain } : {})}
              {...(formatAxis ? { formatAxis } : {})}
              {...(formatValue ? { formatValue } : {})}
              {...(formatTime ? { formatTime } : {})}
              onToggleSeries={toggle}
              data-ai-id={`${aiId}:chart`}
            />
            {/*
              * The legend lives inside the chart; this handle names it for automation
              * that addressed the previous panel shape. It wraps nothing, so it costs
              * no layout — a zero-height marker with the panel's id.
              */}
            <span className="sr-only" data-ai-id={`${aiId}:legend`} aria-hidden="true" />
            {/*
             * The veil is drawn here, not inside the plot.
             *
             * The plot renders an empty state when a series has no points — and a
             * refresh is exactly when that can happen. A veil nested in the plot would
             * vanish with it, so the panel owns the layer: the same `RefreshVeil` every
             * table uses, always covering the plot box.
             */}
            {manual ? <RefreshVeil aiId={`${aiId}:refreshing`} label={labels.refreshing} /> : null}
          </div>
        ) : null}
      </div>

      {/*
       * The step is printed because it decides what a spike looks like: the same
       * metric at a 15-second step and a 1-hour step draws two different stories.
       */}
      <p className="text-[11px] tabular-nums text-ai-fg-faint" data-ai-id={`${aiId}:step`}>
        {labels.step}: {resolved.step}
      </p>
      {/*
       * The empty-state handle.
       *
       * A panel whose series have no points still renders its frame and its window
       * control — the reader can widen the period — but the plot area is the empty
       * picture, and that is what this handle marks. Kept as a sibling of the plot so
       * an automation can tell "no data in this window" from "still loading".
       *
       * The panel itself already carries `data-ai-state="empty"`; this handle exists
       * for the id and the text, so it does not repeat the attribute.
       */}
      {resolvedState === 'empty' ? (
        <div className="sr-only" data-ai-id={`${aiId}:empty`}>
          {emptyLabel}
        </div>
      ) : null}
    </section>
  );
}
