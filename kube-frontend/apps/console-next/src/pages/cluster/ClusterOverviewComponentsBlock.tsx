import * as React from 'react';
import { Icon, MetricCard, TREND_SERIES_COLORS, type TrendSeries } from '@kube-ai-hub/ui';
import { ChartSkeleton, TimeSeriesChart } from '@kube-ai-hub/ui/charts';
import type { LocaleKey } from '@kube-ai-hub/locales';
import { useT } from '@/i18n';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { toComponentCharts, useComponentMetrics, type ComponentChart } from './componentMonitorQueries';
import { formatComponentValue } from './monitorFormat';

/**
 * 服务组件监控: the old overview's fourth block, restored.
 *
 * The old console previewed the control plane from the overview — APIServer request
 * latency (split by verb) and rate, scheduler attempts and attempt rate — with the full
 * pages one click away. The tabbed rewrite dropped the block entirely, which made the
 * overview answer "how busy" but not "is the control plane degrading".
 *
 * Each tab renders one chart from the same component reads the dedicated tabs use, so a
 * series identity (verb / result) is merged the same way in both places.
 */

interface ComponentsTabSpec {
  key: string;
  labelKey: LocaleKey;
  component: 'apiserver' | 'scheduler';
  /** The chart key inside `COMPONENT_CHARTS`. */
  chartKey: string;
}

export const COMPONENTS_TABS: readonly ComponentsTabSpec[] = [
  { key: 'latency', labelKey: 'cluster.monitor.component.requestLatency', component: 'apiserver', chartKey: 'requestLatency' },
  { key: 'requestRate', labelKey: 'cluster.monitor.component.requestRate', component: 'apiserver', chartKey: 'requestRate' },
  { key: 'attempts', labelKey: 'cluster.monitor.component.scheduleAttempts', component: 'scheduler', chartKey: 'scheduleAttempts' },
  { key: 'attemptRate', labelKey: 'cluster.monitor.component.scheduleAttemptRate', component: 'scheduler', chartKey: 'scheduleAttemptRate' },
];

function toTrend(chart: ComponentChart | undefined): TrendSeries[] {
  if (!chart) return [];
  return chart.lines
    .filter((line) => line.points.length > 0)
    .map((line) => ({ key: line.key, label: line.label, points: line.points }));
}

export function ClusterOverviewComponentsBlock({
  cluster,
  rangeKey,
  start,
  end,
  step,
}: {
  cluster: string;
  rangeKey: string;
  start: number;
  end: number;
  step: string;
}): React.ReactElement {
  const t = useT();
  const [selected, setSelected] = React.useState<string>('latency');
  const tab = COMPONENTS_TABS.find((entry) => entry.key === selected) ?? COMPONENTS_TABS[0]!;

  const units = React.useMemo(() => ({ perSecond: t('cluster.monitor.unit.perSecond') }), [t]);
  const apiserver = useComponentMetrics({ cluster, component: 'apiserver', rangeKey, start, end, step });
  const scheduler = useComponentMetrics({ cluster, component: 'scheduler', rangeKey, start, end, step });
  const query = tab.component === 'apiserver' ? apiserver : scheduler;

  const charts = React.useMemo(() => {
    const source = tab.component === 'apiserver' ? apiserver.data : scheduler.data;
    return toComponentCharts(tab.component, source ?? [], t);
  }, [apiserver.data, scheduler.data, t, tab.component]);

  const chart = charts.find((entry) => entry.key === tab.chartKey);
  const lines = toTrend(chart);
  /*
   * `data === undefined`, not `isPending`: an auto-refresh tick moves the window, the
   * key changes, and the observer reports a brand-new query as `pending` even though
   * `placeholderData` supplied the previous window's lines. Reading `isPending` here
   * replaced the plot with a skeleton on every tick.
   */
  const state = query.data === undefined ? 'loading' : query.isError ? 'error' : lines.length === 0 ? 'empty' : 'ready';

  return (
    <section className="flex flex-col gap-3" data-ai-id="cluster-monitor:overview:components">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-ai-fg-secondary">{t('cluster.monitor.overview.components')}</h2>
        <p className="text-xs text-ai-fg-muted">{t('cluster.monitor.overview.componentsHint')}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5 rounded-ai-lg border border-ai-line bg-ai-surface-1 p-1.5" data-ai-id="cluster-monitor:overview:components:tabs">
          {COMPONENTS_TABS.map((entry) => {
            const source = entry.component === 'apiserver' ? apiserver.data : scheduler.data;
            const entryCharts = toComponentCharts(entry.component, source ?? [], t);
            const entryChart = entryCharts.find((candidate) => candidate.key === entry.chartKey);
            const entryLines = toTrend(entryChart);
            const active = entry.key === selected;
            const latest = entryLines[0]?.points[entryLines[0].points.length - 1]?.value;
            return (
              <MetricCard
                key={entry.key}
                label={t(entry.labelKey)}
                icon={<Icon name={entry.component === 'apiserver' ? 'api' : 'scheduler'} size={18} />}
                value={latest === undefined ? '-' : formatComponentValue(latest, entryChart?.kind ?? 'perSecond', units)}
                state={entryLines.length > 0 ? 'ready' : 'unknown'}
                unknownLabel={t('cluster.overview.noMetrics')}
                selected={active}
                onSelect={() => setSelected(entry.key)}
                ariaLabel={t(entry.labelKey)}
                data-ai-id={`cluster-monitor:overview:components:tab:${entry.key}`}
                className="px-2 py-1.5"
              />
            );
          })}
        </div>

        <section
          className="flex min-w-0 flex-col gap-2 rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4"
          data-ai-id="cluster-monitor:overview:components:chart"
          data-ai-state={state}
          aria-label={t(tab.labelKey)}
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium text-ai-fg">{t(tab.labelKey)}</h3>
            <span className="text-xs tabular-nums text-ai-fg-muted" data-ai-id="cluster-monitor:overview:components:chart:now">
              {lines.length === 0
                ? '-'
                : lines.map((line) => formatComponentValue(line.points[line.points.length - 1]!.value, chart?.kind ?? 'perSecond', units)).join(' / ')}
            </span>
          </div>
          {state === 'loading' ? <ChartSkeleton height={160} aiId="cluster-monitor:overview:components:loading" /> : null}
          {state === 'error' ? (
            <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="cluster-monitor:overview:components:retry" />
          ) : null}
          {state === 'empty' ? (
            <div className="flex flex-col gap-1 py-10" data-ai-id="cluster-monitor:overview:components:chart:empty">
              <p className="text-sm text-ai-fg-secondary">{t('cluster.monitor.components.notReported')}</p>
              <p className="text-xs text-ai-fg-muted">{t('cluster.monitor.components.notReportedHint')}</p>
            </div>
          ) : null}
          {state === 'ready' ? (
            <>
              <TimeSeriesChart
                series={lines.map((line) => ({ ...line, smooth: true }))}
                start={start}
                end={end}
                label={t(tab.labelKey)}
                emptyText={t('cluster.monitor.empty')}
                height={160}
                formatValue={(value) => formatComponentValue(value, chart?.kind ?? 'perSecond', units)}
                /*
                 * The block prints its own legend below (`:components:chart:legend`,
                 * one row per line with the current value). The chart's legend would
                 * restate the same labels directly above it, so it is suppressed here
                 * and the richer block legend is the only one.
                 */
                legend="none"
                data-ai-id="cluster-monitor:overview:components:chart:plot"
              />
              <div className="flex flex-wrap items-center gap-3 text-xs" data-ai-id="cluster-monitor:overview:components:chart:legend">
                {lines.map((line, index) => (
                  <span key={line.key} className="flex items-center gap-1.5" data-ai-id={`cluster-monitor:overview:components:legend:${line.key}`}>
                    <i className="size-2 rounded-full" style={{ background: TREND_SERIES_COLORS[index % TREND_SERIES_COLORS.length] }} />
                    <span className="text-ai-fg-secondary">{line.label}</span>
                    <span className="tabular-nums text-ai-fg-muted">
                      {formatComponentValue(line.points[line.points.length - 1]!.value, chart?.kind ?? 'perSecond', units)}
                    </span>
                  </span>
                ))}
              </div>
            </>
          ) : null}
        </section>
      </div>
    </section>
  );
}