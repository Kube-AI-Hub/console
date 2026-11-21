import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { rangeMetricsApi } from '@kube-ai-hub/api-client';
import { ChartPanel, type ChartPanelLabels } from '@kube-ai-hub/ui/charts';
import { api } from '@/api';
import { useT } from '@/i18n';
import { chartPanelLabels } from './OverviewResourcePanel';
import { gpuMemorySampleGib } from './gpuFormat';
import { MonitorControls } from './MonitorControls';
import { useNodeMonitorWindow } from './useNodeMonitorWindow';

const CHARTS = [
  { key: 'utilisation', metric: 'gpu_card_utilisation', unit: '%' },
  { key: 'memory', metric: 'gpu_card_memory_usage', unit: 'GiB' },
  { key: 'allocation', metric: 'gpu_card_allocation_rate', unit: '%' },
  { key: 'power', metric: 'gpu_card_power', unit: 'W' },
  { key: 'temperature', metric: 'gpu_card_temperature', unit: 'C' },
] as const;

/**
 * One GPU card's five metrics, in the shared chart panel.
 *
 * The controls are the node monitor's: one period, one pause/resume, one 刷新, above all
 * five plots. Five pickers — what this panel had — meant five answers to "which period",
 * and a reader comparing power against temperature had to check that two of them agreed.
 * `useNodeMonitorWindow` is the same hook the node page uses, so the timer, the
 * placeholder-while-refetching behaviour and the manual-only veil are identical rather
 * than re-implemented.
 */
export function GpuMonitorPanel({ cluster, node, uuid }: { cluster: string; node: string; uuid: string }): React.ReactElement {
  const t = useT();
  /*
   * The window's identity includes the card, so switching cards cannot reuse another
   * card's read; `tick` makes every timer beat and every reader action a new key.
   */
  const window = useNodeMonitorWindow({ cluster, node, queryKeyPrefix: 'gpu-card-monitor' });
  const query = useQuery({
    queryKey: ['gpu-card-monitor', cluster, node, uuid, window.range.kind === 'relative' ? window.range.key : 'custom', window.resolved.tick],
    queryFn: ({ signal }) => rangeMetricsApi(api).gpuCard({
      cluster, node, uuid, metrics: CHARTS.map((chart) => chart.metric),
      start: window.resolved.start, end: window.resolved.end, step: window.resolved.step, signal,
    }),
    retry: false,
    staleTime: 60_000,
    /*
     * Keep the previous window's curves while the new one loads: an auto tick changes
     * the key, and without a placeholder all five plots would swap their curves for
     * skeletons on every beat.
     */
    placeholderData: (previous) => previous,
  });
  const byName = new Map((query.data ?? []).map((series) => [series.name, series.points]));
  const labels = React.useMemo<ChartPanelLabels>(() => chartPanelLabels(t), [t]);
  return <div data-ai-id="gpu-detail:monitor" className="flex flex-col gap-3">
    {/*
      * Title row with the controls at its right end — one heading for five plots, and
      * the three window controls beside it. A bar of controls with no title read as
      * page furniture rather than as "these five charts share one period".
      */}
    <div className="flex flex-wrap items-center justify-between gap-2" data-ai-id="gpu-detail:monitor:header">
      <h2 className="text-sm font-semibold">{t('node.detail.monitor')}</h2>
      <MonitorControls window={window} aiPrefix="gpu-detail:monitor" />
    </div>
    <p className="text-xs text-ai-fg-muted">{t('gpu.monitor.hint')}</p>
    <div className="grid gap-3 xl:grid-cols-2">{CHARTS.map((chart) => {
      const raw = byName.get(chart.metric) ?? [];
      /*
       * `gpu_card_memory_usage` is reported in bytes, not the MiB the card inventory
       * uses. The conversion lives in `gpuMemorySampleGib` so this panel and the status
       * tab cannot drift.
       */
      const points = raw.map((point) => ({ at: point.at, value: chart.key === 'memory' ? gpuMemorySampleGib(point.value) : point.value }));
      const format = (value: number) => `${value.toFixed(2)} ${chart.unit}`;
      return <ChartPanel
        key={chart.key}
        aiId={`gpu-detail:metric:${chart.key}`}
        title={`${t(`gpu.monitor.${chart.key}`)} (${chart.unit})`}
        series={[{ key: chart.key, label: t(`gpu.monitor.${chart.key}`), points, area: true, smooth: true }]}
        range={window.range}
        onRangeChange={window.setRange}
        /*
         * No per-chart picker or refresh: the toolbar above owns both. A second control
         * would be a second period, and the plots would stop describing one window.
         */
        showRangePicker={false}
        start={window.resolved.start}
        end={window.resolved.end}
        step={window.resolved.step}
        labels={labels}
        /*
         * Raw signals, not a pre-decided `state`: an auto tick must not veil the plot,
         * and only `window.manual` (a click) produces the veil.
         */
        pending={query.data === undefined}
        fetching={query.isFetching}
        error={query.isError}
        notReportedText={t('gpu.monitor.notReported')}
        noSamplesText={t('cluster.overview.emptyTrend')}
        onRetry={() => void query.refetch()}
        manualRefresh={window.manual}
        height={140}
        formatValue={format}
      />;
    })}</div>
  </div>;
}
