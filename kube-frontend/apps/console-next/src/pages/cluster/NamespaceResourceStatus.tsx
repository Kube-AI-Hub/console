import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  projectQuotaUsageApi,
  rangeMetricsApi,
  type ProjectQuotaUsage,
} from '@kube-ai-hub/api-client';
import { Icon, MetricCard, Skeleton, Tabs, TabsContent, Tooltip, type IconName } from '@kube-ai-hub/ui';
import { ChartPanel, presetRange, resolveRange, type ChartPanelLabels, type TimeRange } from '@kube-ai-hub/ui/charts';
import { api as apiClient } from '@/api';
import { useT } from '@/i18n';
import { chartPanelLabels } from './OverviewResourcePanel';
import { MonitorControls } from './MonitorControls';
import { useNodeMonitorWindow } from './useNodeMonitorWindow';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatBytes, formatCpu } from '@/lib/quantity';

/**
 * 资源状态 — the old console's project overview block, both halves.
 *
 * Two different questions, which is why they stay two tabs rather than one grid:
 *
 * - **应用资源** answers "how many of each thing does this project have, and is anything
 *   unhealthy". The numbers come from the kapis aggregate `namespaces/<ns>/quotas`,
 *   which is the *only* place the count keys exist: a ResourceQuota object carries
 *   `spec.hard` for what an administrator capped, so a project with nine deployments and
 *   no quota reports nothing there at all. The old console read the same endpoint, and
 *   its nine cards are reproduced here.
 * - **物理资源** answers "how much CPU / memory / GPU is it actually consuming over
 *   time". Those are monitoring series, one chart each, sharing one window.
 *
 * The two are tabs rather than one long page because the old console made them tabs, and
 * because they are read at different moments: the counts when something looks wrong, the
 * curves when something looks slow.
 *
 * ## What the counts are, and are not
 *
 * The aggregate's `used` is a **count of objects**, not a measurement: `count/pods` is
 * ten pods, not ten cores. It is rendered as a plain number with no unit and no ring,
 * because a percentage of an unknown total would be an invented denominator. Where the
 * project *does* cap a resource (`hard`), the card carries the cap as a qualifier — that
 * is the comparison a reader actually makes.
 *
 * ## The sparkline is deliberately absent
 *
 * The old console drew a 44px area chart under each count, from
 * `namespace_deployment_count` and friends. On this cluster **seven of those nine series
 * do not exist** (measured 2026-11-22: only pod / pvc / service / secret / configmap
 * report), so drawing them would be a row of empty boxes. A count with no series is a
 * count, not a broken chart; the physical tab is where curves belong.
 */
export interface NamespaceResourceStatusProps {
  cluster: string;
  namespace: string;
  /** Where a count card links: the project console's list for that kind. */
  projectHref: (segment: string) => string | undefined;
}

/** The nine counts the old console showed, in its order. */
const APPLICATION_CARDS = [
  { key: 'pods', quotaKey: 'count/pods', segment: 'pods', labelKey: 'cluster.workloads.pods.title', icon: 'pod' },
  { key: 'deployments', quotaKey: 'count/deployments.apps', segment: 'deployments', labelKey: 'workloads.deployments.title', icon: 'backup' },
  { key: 'statefulsets', quotaKey: 'count/statefulsets.apps', segment: 'statefulsets', labelKey: 'workloads.statefulsets.title', icon: 'stateful-set' },
  { key: 'daemonsets', quotaKey: 'count/daemonsets.apps', segment: 'daemonsets', labelKey: 'workloads.daemonsets.title', icon: 'deamon-set' },
  { key: 'jobs', quotaKey: 'count/jobs.batch', segment: 'jobs', labelKey: 'workloads.jobs.title', icon: 'backup' },
  { key: 'cronjobs', quotaKey: 'count/cronjobs.batch', segment: 'cronjobs', labelKey: 'workloads.cronjobs.title', icon: 'clock' },
  { key: 'volumes', quotaKey: 'persistentvolumeclaims', segment: 'persistentvolumeclaims', labelKey: 'storage.volumes.title', icon: 'storage' },
  { key: 'services', quotaKey: 'count/services', segment: 'services', labelKey: 'workloads.services.title', icon: 'service' },
  { key: 'routes', quotaKey: 'count/ingresses.extensions', segment: 'ingresses', labelKey: 'workloads.ingresses.title', icon: 'earth' },
] as const;

/**
 * Which `abnormalworkloads` key qualifies which card.
 *
 * The aggregate names them after the object, not after the quota key, so the mapping has
 * to be written down; four of the nine cards have no unhealthy notion at all (a Service
 * is either created or not) and get none.
 */
const ABNORMAL_OF: Record<string, string> = {
  pods: 'pods',
  deployments: 'deployments',
  statefulsets: 'statefulsets',
  daemonsets: 'daemonsets',
  jobs: 'jobs',
  volumes: 'persistentvolumeclaims',
};

/** The four physical readings, in the old console's order (GPU first on a GPU cluster). */
const PHYSICAL_CHARTS = [
  { key: 'gpu', metric: 'namespace_gpu_usage', titleKey: 'node.list.gpu', unit: 'cards' },
  { key: 'gpuMemory', metric: 'namespace_gpu_memory_usage', titleKey: 'node.list.gpuMemory', unit: 'bytes' },
  { key: 'cpu', metric: 'namespace_cpu_usage', titleKey: 'cluster.column.cpuUsage', unit: 'cpu' },
  { key: 'memory', metric: 'namespace_memory_usage_wo_cache', titleKey: 'cluster.column.memoryUsage', unit: 'bytes' },
] as const;

export function NamespaceResourceStatus({ cluster, namespace, projectHref }: NamespaceResourceStatusProps): React.ReactElement {
  const t = useT();
  const [kind, setKind] = React.useState<'application' | 'physical'>('application');

  return (
    <Tabs
      value={kind}
      onValueChange={(next) => setKind(next as 'application' | 'physical')}
      items={[
        { value: 'application', label: t('namespaceDetail.resources.application'), aiId: 'namespace-detail:resources:application' },
        { value: 'physical', label: t('namespaceDetail.resources.physical'), aiId: 'namespace-detail:resources:physical' },
      ]}
    >
      <TabsContent value="application">
        {kind === 'application' ? <ApplicationResources cluster={cluster} namespace={namespace} projectHref={projectHref} /> : null}
      </TabsContent>
      <TabsContent value="physical">
        {/*
          * Mounted only while the tab is open: four range queries behind a hidden panel
          * would keep re-reading a window nobody is looking at.
          */}
        {kind === 'physical' ? <PhysicalResources cluster={cluster} namespace={namespace} /> : null}
      </TabsContent>
    </Tabs>
  );
}

function ApplicationResources({
  cluster,
  namespace,
  projectHref,
}: {
  cluster: string;
  namespace: string;
  projectHref: (segment: string) => string | undefined;
}): React.ReactElement {
  const t = useT();
  const usage = useQuery({
    queryKey: ['namespace-quota-usage', cluster, namespace],
    queryFn: ({ signal }) => projectQuotaUsageApi(apiClient).get({ cluster, namespace, signal }),
    retry: false,
  });
  const abnormal = useQuery({
    queryKey: ['namespace-abnormal', cluster, namespace],
    queryFn: ({ signal }) => projectQuotaUsageApi(apiClient).abnormal({ cluster, namespace, signal }),
    retry: false,
  });

  if (usage.isPending) {
    return <Skeleton className="h-40 w-full" data-ai-id="namespace-detail:resources:loading" />;
  }
  if (usage.isError) {
    return (
      <ResourceErrorPanel
        error={usage.error}
        onRetry={() => void usage.refetch()}
        retryAiId="namespace-detail:resources:retry"
      />
    );
  }

  const counts: ProjectQuotaUsage = usage.data ?? { used: {}, hard: {}, left: {} };
  /*
   * `undefined` from `abnormal` means this cluster does not report it (a member answers
   * 404), which is not "nothing is unhealthy". One sentence above the grid says so; the
   * cards then show no badge rather than a green zero.
   */
  const abnormalUnavailable = abnormal.isSuccess && abnormal.data === undefined;
  const abnormalOf = abnormal.data ?? {};

  return (
    <div className="flex flex-col gap-3" data-ai-id="namespace-detail:resources:application">
      {abnormalUnavailable ? (
        <p className="text-[11px] text-ai-fg-muted" data-ai-id="namespace-detail:resources:abnormal-unavailable">
          {t('namespaceDetail.resources.abnormalUnavailable')}
        </p>
      ) : null}
      {/*
        * A definition-list grid, not `StatisticsGroup`: these cards are links, and each
        * one carries an optional "N abnormal" badge. `MetricCard` in its interactive form
        * is exactly that shape, and it is what the node and cluster pages use for a band
        * of readings.
        */}
      {/*
        * `grid-cols-1` until `xl`, then three.
        *
        * At 1024 the sidebar keeps its 260px and the content column is ~500px wide, so
        * `sm:grid-cols-2` produced 160px cards — a label and a number wrapped onto three
        * lines each, which reads as a broken grid rather than as a dense band. One column
        * until the content column can hold three 240px cards is the honest breakpoint.
        */}
      <div className="grid auto-rows-fr grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {APPLICATION_CARDS.map((card) => {
          const used = counts.used[card.quotaKey];
          const hard = counts.hard[card.quotaKey];
          const unhealthyKey = ABNORMAL_OF[card.key];
          const unhealthy = unhealthyKey ? abnormalOf[unhealthyKey] : undefined;
          const href = projectHref(card.segment);
          const value = used === undefined ? '-' : used;
          const body = (
            <MetricCard
              label={t(card.labelKey)}
              value={value}
              valueField="used"
              icon={<Icon name={card.icon as IconName} size={18} />}
              /*
               * The cap is the qualifier, and it is only printed when one exists: a
               * project without a quota shows the count alone, not "10 / 无上限", which
               * would suggest a limit was read and found empty.
               */
              {...(hard ? { detail: `/ ${hard}` } : {})}
              {...(unhealthy && unhealthy > 0
                ? {
                  status: (
                    <Tooltip content={t('namespaceDetail.resources.abnormalHint', { count: unhealthy })}>
                      <span className="rounded-ai-sm bg-ai-warning/15 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-ai-warning"
                        data-ai-id={`namespace-detail:resources:abnormal:${card.key}`}>
                        {unhealthy}
                      </span>
                    </Tooltip>
                  ),
                }
                : {})}
              state={used === undefined ? 'unknown' : 'ready'}
              unknownLabel={t('namespaceDetail.resources.notReported')}
              hover={href ? 'lift' : 'tint'}
              data-ai-id={`namespace-detail:resources:card:${card.key}`}
            />
          );
          return href ? (
            <a key={card.key} href={href} className="min-w-0 rounded-ai-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring">
              {body}
            </a>
          ) : (
            <div key={card.key} className="min-w-0">{body}</div>
          );
        })}
      </div>
    </div>
  );
}

function PhysicalResources({ cluster, namespace }: { cluster: string; namespace: string }): React.ReactElement {
  const t = useT();
  /*
   * One window for all four charts, and one auto-refresh: four pickers on four charts of
   * the same project would be four answers to "which period", which is the mistake the
   * node page already removed.
   */
  const window = useNodeMonitorWindow({ cluster, node: namespace, queryKeyPrefix: 'namespace-physical' });
  const resolved = window.resolved;

  const query = useQuery({
    queryKey: ['namespace-physical', cluster, namespace, resolved.start, resolved.end, resolved.step],
    queryFn: ({ signal }) => rangeMetricsApi(apiClient).cluster({
      cluster,
      scope: 'namespace',
      namespace,
      metrics: PHYSICAL_CHARTS.map((chart) => chart.metric),
      start: resolved.start,
      end: resolved.end,
      step: resolved.step,
      signal,
    }),
    /*
     * Keep the previous window's curves while the new one loads: the span is in the key,
     * so every tick would otherwise blank four plots at once.
     */
    placeholderData: (previous) => previous,
    retry: false,
  });

  const labels = React.useMemo<ChartPanelLabels>(() => ({
    ...chartPanelLabels(t),
    error: t('namespaceDetail.resources.unavailable'),
    notReported: t('namespaceDetail.resources.notReported'),
    noSamples: t('namespaceDetail.resources.noMetric'),
  }), [t]);

  const seriesOf = (metric: string) => query.data?.find((series) => series.name === metric)?.points ?? [];

  if (query.isError) {
    return (
      <ResourceErrorPanel
        error={query.error}
        onRetry={() => void query.refetch()}
        retryAiId="namespace-detail:resources:physical-retry"
      />
    );
  }

  return (
    <div className="flex flex-col gap-3" data-ai-id="namespace-detail:resources:physical">
      <MonitorControls window={window} aiPrefix="namespace-detail:resources" layout="bar" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {PHYSICAL_CHARTS.map((chart) => {
          const points = seriesOf(chart.metric);
          const formatValue = chart.unit === 'bytes'
            ? (value: number) => formatBytes(String(Math.round(value)))
            : chart.unit === 'cpu'
              ? (value: number) => `${formatCpu(String(value))} ${t('cluster.resourceMonitor.cores')}`
              : (value: number) => `${Number(value.toFixed(2))} ${t('node.list.cards')}`;
          return (
            <ChartPanel
              key={chart.key}
              aiId={`namespace-detail:resources:${chart.key}`}
              title={t(chart.titleKey)}
              series={[{ key: chart.metric, label: t(chart.titleKey), points, area: true }]}
              range={window.range}
              onRangeChange={window.setRange}
              start={resolved.start}
              end={resolved.end}
              step={resolved.step}
              labels={labels}
              showRangePicker={false}
              pending={query.data === undefined}
              fetching={query.isFetching}
              error={query.isError}
              manualRefresh={window.manual}
              notReportedText={t('namespaceDetail.resources.notReported')}
              noSamplesText={t('namespaceDetail.resources.noMetric')}
              onRetry={() => void query.refetch()}
              onRefresh={window.refresh}
              height={180}
              /*
               * The axis needs the same unit as the value, or a memory chart reads
               * `8000000000` — a byte count nobody converts in their head. `formatAxis`
               * is separate from `formatValue` because a compact axis (`8.0GiB`) and a
               * precise readout are allowed to differ, but here they agree.
               */
              formatValue={formatValue}
              formatAxis={formatValue}
            />
          );
        })}
      </div>
    </div>
  );
}

/** The chart helper the panel expects, re-exported so the tab owns no second copy. */
export type { TimeRange };
export { presetRange, resolveRange };
