import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ApiError, clusterApi, clusterStatusApi, type ClusterModule } from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { AiButton, Badge, MetricCard, MetricRing, Panel, Progress, Skeleton, TREND_SERIES_COLORS } from '@kube-ai-hub/ui';
/*
 * DonutChart lives on a subpath, not the barrel: it carries recharts, whose React
 * resolves from ai-kit's own install. Re-exporting it from the barrel pulled that
 * second React into every page and test that imports a Button.
 */
import { PieChart } from '@kube-ai-hub/ui/charts';
import type { LocaleKey } from '@kube-ai-hub/locales';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { GPU_VENDOR_LABEL_KEYS, vendorKey } from './gpuVendors';
import { VendorIcon } from './VendorIcon';

/**
 * 集群状态：the old console's 集群状态 page, restored on the overview tab.
 *
 * The three blocks are the ones the old page opened with: node online status, node
 * accelerator-vendor distribution and component status. They sit above the resource
 * charts because they describe what the cluster *is* before the charts describe what
 * it is doing.
 *
 * Three independent reads, one block each, so a failure stays local:
 *
 * - componenthealth (v1alpha2) answers node counts, per-component backends and the
 *   control-plane labels;
 * - nodes/stats (v1alpha3) answers node counts per accelerator vendor;
 * - the etcd ServiceMonitor object answers whether etcd is scraped at all.
 *
 * A block's state is its own: loading skeleton, empty, 403 (retry cannot help),
 * 5xx (retry offered), "not reported" and "not installed" are five different
 * answers and never stand in for one another. The section itself is not tied to
 * the resource-usage query: the charts failing must not blank the cluster's status.
 *
 * Layout: three equal-height cards on a wide screen, and the components card uses a
 * 3×2 tile grid plus one core-component row. The old page drew status as six
 * full-width rows; at that density the eye cannot compare the two services that are
 * actually unhealthy in one glance.
 */

export interface ClusterStatusSectionProps {
  cluster: string;
  /**
   * Whether the page's 自动刷新 control is on.
   *
   * The switch has to mean one thing for the whole page: the tabs already move
   * their window every five seconds, so the status band re-reads at the same cadence
   * instead of becoming "the half of the page that does not refresh". The cluster
   * object is deliberately not polled -- readiness and the installed-module list are
   * register-once information, and re-reading them every tick would be load without a
   * fact attached.
   */
  live: boolean;
}

/** One of the six KubeSphere services, keyed by the namespace health reports. */
interface ServiceSpec {
  namespace: string;
  labelKey: LocaleKey;
  /** 'configz' key that must be enabled; undefined for components the platform always installs. */
  module?: string;
}

/** The six services the old console drew, in its order. */
const SERVICE_COMPONENTS: readonly ServiceSpec[] = [
  { namespace: 'kubesphere-system', labelKey: 'cluster.monitor.status.service.platform' },
  { namespace: 'kube-system', labelKey: 'cluster.monitor.status.service.kubernetes' },
  { namespace: 'istio-system', labelKey: 'cluster.monitor.status.service.istio', module: 'servicemesh' },
  { namespace: 'kubesphere-monitoring-system', labelKey: 'cluster.monitor.status.service.monitoring', module: 'monitoring' },
  { namespace: 'kubesphere-logging-system', labelKey: 'cluster.monitor.status.service.logging', module: 'logging' },
  { namespace: 'kubesphere-devops-system', labelKey: 'cluster.monitor.status.service.devops', module: 'devops' },
];

/** The control-plane names the health endpoint reports through 'label.component'. */
const CORE_COMPONENTS = [
  { key: 'etcd', labelKey: 'cluster.monitor.status.core.etcd' },
  { key: 'controller-manager', labelKey: 'cluster.monitor.status.core.controllerManager', labelValue: 'kube-controller-manager' },
  { key: 'scheduler', labelKey: 'cluster.monitor.status.core.scheduler', labelValue: 'kube-scheduler' },
] as const;

type BadgeTone = React.ComponentProps<typeof Badge>['tone'];

/** What a service row can be, which is not just healthy/unhealthy. */
type ServiceState = 'healthy' | 'unhealthy' | 'not-installed' | 'not-reported';

/** What a core row can be besides the etcd probe. */
type CoreState = 'healthy' | 'unhealthy' | 'not-reported';

/** Whether a configz module is known to be off. Unknown configz never answers "off". */
function moduleInstalled(modules: ClusterModule[] | undefined, key: string | undefined): boolean {
  if (!key) return true;
  if (!modules) return true;
  return modules.some((module) => module.key === key && module.enabled);
}

/**
 * Aggregate one namespace's backends.
 *
 * The endpoint reports **backends**, not components: a Deployment with three
 * replicas contributes 3/3 to its namespace. That is the number the old console's
 * 'counts' table summed ('totalBackends'/'healthyBackends'), and it is what a
 * reader means by "监控 12/12" -- three healthy backends of one component still
 * weigh three, and a component with 0 healthy backends out of 2 must not read
 * as 0/1.
 */
function serviceState(
  health: { namespace: string; healthyBackends?: number; totalBackends?: number }[] | undefined,
  spec: ServiceSpec,
  modules: ClusterModule[] | undefined,
): { state: ServiceState; healthy?: number; total?: number } {
  if (!moduleInstalled(modules, spec.module)) return { state: 'not-installed' };
  const rows = (health ?? []).filter((row) => row.namespace === spec.namespace);
  if (rows.length === 0) return { state: 'not-reported' };
  let healthy = 0;
  let total = 0;
  for (const row of rows) {
    healthy += Number(row.healthyBackends ?? 0);
    total += Number(row.totalBackends ?? 0);
  }
  // A namespace that reported only stopped backends has nothing to call healthy;
  // "0/0 正常" is exactly the claim the old page got wrong on a broken cluster.
  if (total <= 0) return { state: 'not-reported' };
  return { state: healthy === total ? 'healthy' : 'unhealthy', healthy, total };
}

/** controller-manager and scheduler: matched by label, normal only when a backend is healthy. */
function coreState(
  health: { label?: Record<string, string>; healthyBackends?: number }[] | undefined,
  labelValue: string,
): CoreState {
  const rows = (health ?? []).filter((row) => row.label?.['component'] === labelValue);
  if (rows.length === 0) return 'not-reported';
  return rows.some((row) => Number(row.healthyBackends ?? 0) > 0) ? 'healthy' : 'unhealthy';
}

/** A percentage printed with at most one decimal and no trailing '.0'. */
function formatPercent(part: number, whole: number): string {
  if (whole <= 0) return '0%';
  const value = Math.round((part / whole) * 1000) / 10;
  return Number.isInteger(value) ? value.toFixed(0) + '%' : value.toFixed(1) + '%';
}

/** Map a block's detailed state onto the four values an agent surface understands. */
function surfaceStateOf(state: string): 'loading' | 'ready' | 'empty' | 'error' {
  if (state === 'loading') return 'loading';
  if (state === 'error' || state === 'permission') return 'error';
  if (state === 'empty' || state === 'unreported' || state === 'not-reported') return 'empty';
  return 'ready';
}

/** The translated name of a vendor key; CPU is a vendor-shaped row, not an accelerator. */
function vendorLabel(t: ReturnType<typeof useT>, vendor: string): string {
  const key = vendorKey(vendor);
  return t(key ? (GPU_VENDOR_LABEL_KEYS[key] as LocaleKey) : 'node.vendor.unknown');
}

export function ClusterStatusSection({ cluster, live }: ClusterStatusSectionProps): React.ReactElement {
  const t = useT();

  /*
   * 'status.configz' decides which modules are installed, so the section reads the
   * cluster object itself under the overview's query key. Sharing the identity means
   * navigating between the two pages costs no second request, and a failed detail read
   * is not fatal here: 'modules' stays undefined and the section simply does not claim
   * a module is "not installed" (absence is unknown, not disabled).
   */
  const clusterDetail = useQuery({
    queryKey: ['cluster-detail', cluster],
    queryFn: ({ signal }) => clusterApi(apiClient).get({ cluster, signal }),
  });
  const modules = clusterDetail.data?.modules;

  const componentHealth = useQuery({
    queryKey: ['cluster-status', cluster, 'component-health'],
    queryFn: ({ signal }) => clusterStatusApi(apiClient).componentHealth({ cluster, signal }),
    staleTime: 30_000,
    retry: false,
    refetchInterval: live ? 5000 : false,
  });
  const vendorStats = useQuery({
    queryKey: ['cluster-status', cluster, 'node-vendor-stats'],
    queryFn: ({ signal }) => clusterStatusApi(apiClient).nodeVendorStats({ cluster, signal }),
    staleTime: 30_000,
    retry: false,
    refetchInterval: live ? 5000 : false,
  });
  const etcd = useQuery({
    queryKey: ['cluster-status', cluster, 'etcd-service-monitor'],
    staleTime: 30_000,
    retry: false,
    refetchInterval: live ? 5000 : false,
    queryFn: async ({ signal }): Promise<'monitoring' | 'not-monitored'> => {
      try {
        await clusterStatusApi(apiClient).etcdServiceMonitor({ cluster, signal });
        return 'monitoring';
      } catch (error) {
        // 404 is the answer "not wired into monitoring"; every other failure is a
        // real error the block has to show (403 in particular is not "absent").
        if (error instanceof ApiError && error.isNotFound) return 'not-monitored';
        throw error;
      }
    },
  });

  const nodeStatus = componentHealth.data?.nodeStatus;
  const nodeState = componentHealth.isPending
    ? 'loading'
    : componentHealth.isError
      ? (componentHealth.error instanceof ApiError && componentHealth.error.isPermission ? 'permission' : 'error')
      : nodeStatus?.totalNodes === undefined || nodeStatus?.healthyNodes === undefined
        ? 'unreported'
        : nodeStatus.totalNodes === 0
          ? 'empty'
          : 'ready';

  const vendors = React.useMemo(() => {
    const byKey = new Map<string, number>();
    for (const [raw, count] of Object.entries(vendorStats.data ?? {})) {
      if (raw === 'healthy' || raw === 'total') continue;
      // Normalise the label the same way the node list does ('huawei' is 'ascend',
      // 'CPU' is the CPU case); two spellings for one vendor add up rather than
      // becoming two rows.
      const key = vendorKey(raw) ?? raw;
      byKey.set(key, (byKey.get(key) ?? 0) + count);
    }
    return [...byKey.entries()]
      .filter(([, count]) => count > 0)
      .map(([vendor, count]) => ({ vendor, count }))
      .sort((a, b) => b.count - a.count || a.vendor.localeCompare(b.vendor));
  }, [vendorStats.data]);
  const vendorTotal = vendors.reduce((sum, row) => sum + row.count, 0);
  const vendorState = vendorStats.isPending
    ? 'loading'
    : vendorStats.isError
      ? (vendorStats.error instanceof ApiError && vendorStats.error.isPermission ? 'permission' : 'error')
      : vendors.length === 0
        ? 'empty'
        : 'ready';

  const componentsState = componentHealth.isPending
    ? 'loading'
    : componentHealth.isError
      ? (componentHealth.error instanceof ApiError && componentHealth.error.isPermission ? 'permission' : 'error')
      : 'ready';

  const blocks = [nodeState, vendorState, componentsState];
  const sectionState = blocks.some((state) => state === 'error' || state === 'permission')
    ? 'error'
    : blocks.some((state) => state === 'loading')
      ? 'loading'
      : blocks.every((state) => state === 'empty' || state === 'unreported')
        ? 'empty'
        : 'ready';

  const segments = vendors.map((row) => ({ key: row.vendor, label: vendorLabel(t, row.vendor), value: row.count }));

  return (
    <section className="flex flex-col gap-2" data-ai-id="cluster-monitor:status" data-ai-state={sectionState}>
      <h2 className="text-sm font-semibold text-ai-fg-secondary">{t('cluster.monitor.status.title')}</h2>
      <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-3">
        {/* ---- Node online ring ------------------------------------------------ */}
        <Panel
          title={t('cluster.monitor.status.nodeOnline')}
          icon="nodes"
          titleLevel={3}
          /*
           * `flex flex-col` on the section, not only `h-full`.
           *
           * `Panel` puts `bodyClassName` on its inner `<div>`; that div can only
           * stretch to the card's height if the section itself is a column flex box.
           * With just `h-full` the body was 128px tall inside a 369px card and the
           * content sat at the top with ~150px of empty space below it — which is what
           * "not vertically centred" looked like.
           */
          className="flex h-full flex-col"
          headerClassName="min-h-[52px]"
          bodyClassName="flex flex-1 flex-col justify-center gap-3"
          data-ai-id="cluster-monitor:overview:node-ring"
          data-ai-state={surfaceStateOf(nodeState)}
        >
          {nodeState === 'loading' ? (
            <Skeleton className="h-28 w-full" data-ai-id="cluster-monitor:status:node-online:loading" />
          ) : null}
          {nodeState === 'error' || nodeState === 'permission' ? (
            <BlockError
              prefix="cluster-monitor:status:node-online"
              error={componentHealth.error}
              onRetry={() => void componentHealth.refetch()}
            />
          ) : null}
          {nodeState === 'unreported' ? (
            <div className="flex flex-1 flex-col justify-center gap-1" data-ai-id="cluster-monitor:status:node-online:unreported">
              <p className="text-sm text-ai-fg-secondary">{t('cluster.monitor.status.notReported')}</p>
              <p className="text-xs text-ai-fg-muted">{t('cluster.monitor.status.nodeUnreportedHint')}</p>
            </div>
          ) : null}
          {nodeState === 'empty' ? (
            <div className="flex flex-1 flex-col justify-center gap-1" data-ai-id="cluster-monitor:status:node-online:empty">
              <p className="text-sm text-ai-fg-secondary">{t('cluster.monitor.status.nodeEmpty')}</p>
              <p className="text-xs text-ai-fg-muted">{t('cluster.monitor.status.nodeEmptyHint')}</p>
            </div>
          ) : null}
          {nodeState === 'ready' && nodeStatus?.totalNodes !== undefined && nodeStatus.healthyNodes !== undefined ? (
            <NodeOnlineBody
              cluster={cluster}
              healthy={nodeStatus.healthyNodes}
              total={nodeStatus.totalNodes}
              /*
               * `nodes/stats.healthy` is the stricter count: it excludes cordoned
               * nodes and nodes with a pressure condition (`getNodeStatus` in
               * kube-server), while `healthyNodes` above only reads `Ready=True`.
               * Both are shown so a cordoned node is visible as the gap between them
               * instead of silently counting as healthy on this card and not on the
               * node list.
               */
              schedulable={vendorStats.data?.['healthy']}
            />
          ) : null}
        </Panel>

        {/* ---- Vendor composition ring ----------------------------------------- */}
        <Panel
          title={t('cluster.monitor.status.vendor')}
          icon="gpu"
          titleLevel={3}
          /* Same column-flex section as the node card: see the note there. */
          className="flex h-full flex-col"
          headerClassName="min-h-[52px]"
          bodyClassName="flex flex-1 flex-col justify-center gap-3"
          data-ai-id="cluster-monitor:overview:vendor-donut"
          data-ai-state={surfaceStateOf(vendorState)}
        >
          {vendorState === 'loading' ? (
            <Skeleton className="h-28 w-full" data-ai-id="cluster-monitor:status:vendor:loading" />
          ) : null}
          {vendorState === 'error' || vendorState === 'permission' ? (
            <BlockError
              prefix="cluster-monitor:status:vendor"
              error={vendorStats.error}
              onRetry={() => void vendorStats.refetch()}
            />
          ) : null}
          {vendorState === 'empty' ? (
            <div className="flex flex-1 flex-col justify-center gap-1" data-ai-id="cluster-monitor:overview:vendor-donut:empty">
              <p className="text-sm text-ai-fg-secondary" data-ai-id="cluster-monitor:status:vendor:empty">
                {t('cluster.monitor.status.vendorEmpty')}
              </p>
              <p className="text-xs text-ai-fg-muted">{t('cluster.monitor.status.vendorEmptyHint')}</p>
            </div>
          ) : null}
          {vendorState === 'ready' ? (
            /*
             * List on the left, ring on the right — the old console's arrangement
             * (`.vendorList` beside `.pieChart`).
             *
             * Stacked vertically the rows were one 20px line under a 132px ring, so
             * the block was mostly empty width. Side by side the list uses the card's
             * height and the ring anchors the right edge. The list takes the flexible
             * share rather than the old console's fixed 240px: this card is narrower
             * than the old one, and a fixed list would squeeze the ring under 180px.
             */
            <div className="flex flex-1 flex-row items-center gap-4">
              <ul className="flex min-w-0 flex-1 flex-col gap-2" data-ai-id="cluster-monitor:overview:vendor-donut:legend">
                {vendors.map((row, index) => (
                  <VendorRow
                    key={row.vendor}
                    vendor={row.vendor}
                    count={row.count}
                    total={vendorTotal}
                    color={TREND_SERIES_COLORS[index % TREND_SERIES_COLORS.length] ?? TREND_SERIES_COLORS[0]}
                  />
                ))}
              </ul>
              {/*
                * The ring is drawn by the shared PieChart in donut mode; the rows are the
                * host's own because they carry a count and a share as well as a name, and
                * because the agent contract wants one stable handle per vendor. Passing
                * showLegend={false} keeps the chart from printing a second, thinner list.
                * The ring is thin (a band, not a disc) so the total in the hole reads as a
                * caption rather than as a value competing with the ring.
                */}
              <PieChart
                slices={segments}
                label={t('cluster.monitor.status.vendor')}
                emptyText={t('cluster.monitor.status.vendorEmpty')}
                formatValue={(value) => String(value)}
                showLegend={false}
                donut
                thickness={0.22}
                size={132}
                className="shrink-0"
                centerLabel={
                  <span className="flex flex-col items-center leading-tight">
                    <span className="text-base font-semibold tabular-nums text-ai-fg" data-ai-id="cluster-monitor:overview:vendor-donut:total">
                      {vendorTotal}
                    </span>
                  </span>
                }
              />
            </div>
          ) : null}
        </Panel>

        {/* ---- Component status tiles ------------------------------------------ */}
        <Panel
          title={t('cluster.monitor.status.components')}
          icon="components"
          titleLevel={3}
          className="h-full"
          headerClassName="min-h-[52px]"
          bodyClassName="flex flex-1 flex-col gap-4"
          data-ai-id="cluster-monitor:status:components"
          data-ai-state={surfaceStateOf(componentsState)}
        >
          {componentsState === 'loading' ? (
            <Skeleton className="h-40 w-full" data-ai-id="cluster-monitor:status:components:loading" />
          ) : null}
          {componentsState === 'error' || componentsState === 'permission' ? (
            <BlockError
              prefix="cluster-monitor:status"
              error={componentHealth.error}
              onRetry={() => void componentHealth.refetch()}
            />
          ) : null}
          {componentsState === 'ready' ? (
            <div className="flex flex-1 flex-col gap-4">
              <section className="flex flex-col gap-2">
                <h4 className="text-xs font-medium text-ai-fg-muted">{t('cluster.monitor.status.serviceTitle')}</h4>
                <ul className="grid auto-rows-fr grid-cols-3 gap-2">
                  {SERVICE_COMPONENTS.map((spec) => (
                    <ServiceTile
                      key={spec.namespace}
                      spec={spec}
                      status={serviceState(componentHealth.data?.kubesphereStatus, spec, modules)}
                    />
                  ))}
                </ul>
              </section>
              <section className="flex flex-col gap-2 border-t border-ai-line pt-3">
                <h4 className="text-xs font-medium text-ai-fg-muted">{t('cluster.monitor.status.coreTitle')}</h4>
                <ul className="grid auto-rows-fr grid-cols-3 gap-2">
                  {CORE_COMPONENTS.map((core) => (
                    <CoreTile
                      key={core.key}
                      core={core}
                      status={
                        'labelValue' in core
                          ? coreState(componentHealth.data?.kubesphereStatus, core.labelValue)
                          : undefined
                      }
                      etcd={etcd.data}
                      etcdPending={etcd.isPending}
                      etcdError={etcd.error}
                      onEtcdRetry={() => void etcd.refetch()}
                    />
                  ))}
                </ul>
              </section>
            </div>
          ) : null}
        </Panel>
      </div>
    </section>
  );
}

/** The node ratio as the card body: a ring, the raw counts and the way to the node list. */
/**
 * The node ratio as the card body, laid out the way 集群概览 draws 节点数.
 *
 * Ring on the left, figures on the right, the pair centred in the block: one visual
 * unit — ring, counts and rate read together — instead of the vertical stack this
 * block used to be, which left roughly a third of the card empty on each side once
 * the panel stretched to its neighbours' height.
 *
 * The three figures and their names are 集群概览's block exactly: 在线节点 / 全部节点 /
 * 可调度, with the ring labelled 健康率. Both pages answer "how many nodes can take
 * work", so two sets of names for the same three facts would make a reader compare
 * numbers that looked like different measurements.
 */
function NodeOnlineBody({
  cluster,
  healthy,
  total,
  schedulable,
}: {
  cluster: string;
  healthy: number;
  total: number;
  /**
   * Nodes that can accept new pods, from `nodes/stats`.
   *
   * `undefined` means the read failed or is still in flight: the row prints `-` rather
   * than repeating the Ready count, because "all ready nodes are schedulable" is a
   * claim this card has not verified.
   */
  schedulable?: number | undefined;
}): React.ReactElement {
  const t = useT();
  /*
   * The ring is the **health** rate, not the Ready rate.
   *
   * `healthy / total` counts `Ready=True`, which includes cordoned nodes. The number
   * the ring shows is the strict one — the same count the node list calls 健康率 and
   * `nodes/stats` computes — so the two pages cannot disagree about "how much of this
   * cluster can take work". Falling back to the Ready ratio when the strict read is
   * unavailable keeps the ring populated on an installation where `nodes/stats` is
   * forbidden for this account.
   */
  const healthBase = schedulable ?? healthy;
  const percent = Math.round((healthBase / total) * 100);
  const tone = healthBase === total ? 'success' : 'warning';
  return (
    <Link
      to="/kube-frontend/clusters/$cluster/nodes"
      params={{ cluster }}
      className="flex min-w-0 flex-1 items-center gap-5 rounded-ai-md p-2 transition-colors duration-ai-fast hover:bg-ai-surface-2"
      {...actionProps('cluster-monitor:overview:node-ring:link')}
    >
      <MetricRing value={percent} aria-label={t('cluster.overview.nodeHealthRate')} tone={tone}
        className="size-24 shrink-0 sm:size-28" data-ai-id="cluster-monitor:overview:node-ring:gauge">
        <span className="flex flex-col items-center leading-none">
          {/*
            * The percentage keeps its own handle: it is the number a reader compares
            * across clusters, and the agent contract already addresses it by this id.
            */}
          <span className="text-xl font-semibold tabular-nums" data-ai-id="cluster-monitor:overview:node-ring:value">
            {formatPercent(healthBase, total)}
          </span>
          <span className="mt-1 text-[10px] font-normal opacity-80">{t('cluster.overview.nodeHealthRate')}</span>
        </span>
      </MetricRing>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <dl className="grid min-w-0 grid-cols-3 gap-x-3 gap-y-1">
          <div className="min-w-0">
            <dt className="text-[11px] text-ai-fg-muted">{t('cluster.monitor.status.onlineNodes')}</dt>
            <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg" data-ai-field="used">
              {healthy}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] text-ai-fg-muted">{t('cluster.monitor.status.allNodes')}</dt>
            <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg-secondary" data-ai-field="total">
              {total}
            </dd>
          </div>
          {/*
            * Ready and schedulable are different questions, so both are shown.
            *
            * `healthyNodes` counts `Ready=True` only; a cordoned node or one with a
            * memory/disk pressure condition is still "online" but cannot take new
            * pods. The node list's health ratio is the stricter one (`nodes/stats`
            * counts a node only when it is Ready *and* schedulable *and* pressure-free),
            * and a reader comparing the two pages would otherwise see two different
            * "healthy" numbers with no way to tell why. Showing the pair makes the gap
            * itself the information: 3 在线 / 2 可调度 means one node is cordoned.
            */}
          <div className="min-w-0">
            <dt className="text-[11px] text-ai-fg-muted" title={t('cluster.monitor.status.schedulableHint')}>
              {t('cluster.monitor.status.schedulableNodes')}
            </dt>
            <dd className="mt-1 whitespace-nowrap text-3xl font-semibold leading-none tabular-nums text-ai-fg"
              data-ai-field="schedulable" data-ai-id="cluster-monitor:overview:node-ring:schedulable">
              {schedulable ?? '-'}
            </dd>
          </div>
        </dl>
        <Progress value={percent} tone={tone} aria-label={t('cluster.overview.nodeHealthRate')} />
        {/*
          * The pair as one string, kept for the agent contract.
          *
          * `MONITOR-01` reads `:node-ring:count` expecting `1/1`. The visible figures
          * are now three large numbers (the layout the overview uses), so the combined
          * form lives here rather than disappearing: an automation that asks "how many
          * of how many" still gets one answer, and the card's own `aria-label` carries
          * the same sentence for a screen reader.
          */}
        <span className="sr-only" data-ai-id="cluster-monitor:overview:node-ring:count">
          {healthy}/{total}
        </span>
      </div>
    </Link>
  );
}

/** One vendor: mark, name, count, share. The ring itself is drawn above this list. */
function VendorRow({ vendor, count, total, color }: {
  vendor: string;
  count: number;
  total: number;
  color: string;
}): React.ReactElement {
  const t = useT();
  const label = vendorLabel(t, vendor);
  return (
    <li
      className="flex items-center gap-2"
      data-ai-id={'cluster-monitor:overview:vendor:' + vendor}
      data-ai-count={count}
    >
      <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <VendorIcon vendor={vendor} size={18} className="shrink-0 text-ai-fg-secondary" />
      <span className="min-w-0 flex-1 truncate text-sm text-ai-fg" title={label}>
        {label}
      </span>
      <span
        className="text-xs tabular-nums text-ai-fg-secondary"
        data-ai-id={'cluster-monitor:overview:vendor:' + vendor + ':count'}
      >
        {count}
      </span>
      {/*
        * The unit rides beside the count, not inside its handle.
        *
        * "1" alone left the reader guessing whether the number counted nodes, cards or
        * ports — the block is about nodes, but the same row shape exists for GPUs
        * elsewhere on the page. Keeping `:count` a bare number preserves the
        * automation contract (`toHaveTextContent('3')` and numeric comparisons); the
        * visible pair reads "1 节点".
        */}
      <span className="shrink-0 text-xs text-ai-fg-muted">{t('cluster.overview.nodes')}</span>
      <span
        className="w-12 text-right text-xs tabular-nums text-ai-fg-muted"
        data-ai-id={'cluster-monitor:overview:vendor:' + vendor + ':percent'}
      >
        {formatPercent(count, total)}
      </span>
    </li>
  );
}

const SERVICE_TONE: Record<ServiceState, BadgeTone> = {
  healthy: 'success',
  unhealthy: 'warning',
  'not-installed': 'neutral',
  'not-reported': 'neutral',
};

/** One of the six services as a compact tile: namespace aggregate, or why there is no number. */
function ServiceTile({
  spec,
  status,
}: {
  spec: ServiceSpec;
  status: { state: ServiceState; healthy?: number; total?: number };
}): React.ReactElement {
  const t = useT();
  const label = t(spec.labelKey);
  const text =
    status.state === 'not-installed'
      ? t('cluster.monitor.status.notInstalled')
      : status.state === 'not-reported'
        ? t('cluster.monitor.status.notReported')
        : status.state === 'healthy'
          ? t('cluster.monitor.status.healthy')
          : t('cluster.monitor.status.unhealthy');
  return (
    <li data-ai-id={'cluster-monitor:status:components:service:' + spec.namespace}
      data-ai-status={status.state}
      title={status.state === 'not-installed' ? t('cluster.monitor.status.notInstalledHint') : undefined}>
      {/*
        * `MetricCard` with the verdict in its `status` slot.
        *
        * The tile was a local two-line box: a muted label over `12/12` plus a badge.
        * That is the shared card's shape — label, figure, status pill — so the status
        * band now matches the resource band above it instead of being the one place
        * with its own tile.
        *
        * A healthy tile still prints the ratio alone: '12/12 正常' restates the same
        * fact twice. An unhealthy or absent tile keeps the text badge, because there
        * the number is the count and the badge is the verdict — colour alone would not
        * survive a greyscale screenshot or a screen reader.
        */}
      <MetricCard
        label={label}
        /*
         * No icon here, unlike the other bands.
         *
         * These tiles sit three to a 400px row, so a 40px mark plus a badge leaves the
         * label about 60px — it truncated and the badge wrapped onto a second line,
         * making a 102px tile out of a 62px one. The status band's job is the ratio and
         * the verdict; the glyph only competed with them for width.
         */
        value={status.healthy !== undefined && status.total !== undefined ? `${status.healthy}/${status.total}` : '-'}
        state={status.healthy !== undefined ? 'ready' : 'unknown'}
        unknownLabel={text}
        hover="none"
        status={status.state === 'healthy' ? undefined : <Badge tone={SERVICE_TONE[status.state]}>{text}</Badge>}
        className="border border-ai-line/60 bg-ai-surface-2/40 px-2.5 py-2"
      />
    </li>
  );
}

/** etcd's probe state; separate from the label-matched control plane. */
type EtcdState = 'loading' | 'monitoring' | 'not-monitored' | 'permission' | 'error';

/** One core-component tile: the two label-matched ones, plus etcd's ServiceMonitor probe. */
function CoreTile({ core, status, etcd, etcdPending, etcdError, onEtcdRetry }: {
  core: (typeof CORE_COMPONENTS)[number];
  /** Undefined for etcd, which is not label-matched. */
  status: CoreState | undefined;
  etcd: 'monitoring' | 'not-monitored' | undefined;
  etcdPending: boolean;
  etcdError: unknown;
  onEtcdRetry: () => void;
}): React.ReactElement {
  const t = useT();
  const label = t(core.labelKey);
  const etcdState: EtcdState | undefined = core.key === 'etcd'
    ? etcdPending
      ? 'loading'
      : etcdError
        ? (etcdError instanceof ApiError && etcdError.isPermission ? 'permission' : 'error')
        : etcd
    : undefined;
  const coreTone: Record<CoreState, BadgeTone> = {
    healthy: 'success',
    unhealthy: 'warning',
    'not-reported': 'neutral',
  };
  const coreText: Record<CoreState, string> = {
    healthy: t('cluster.monitor.status.healthy'),
    unhealthy: t('cluster.monitor.status.unhealthy'),
    'not-reported': t('cluster.monitor.status.notReported'),
  };
  const etcdText: Record<EtcdState, string> = {
    loading: t('common.loading'),
    monitoring: t('cluster.monitor.status.etcd.monitoring'),
    'not-monitored': t('cluster.monitor.status.etcd.notMonitored'),
    permission: t('cluster.monitor.status.etcd.noPermission'),
    error: t('cluster.monitor.status.etcd.failed'),
  };
  const etcdTone: Record<EtcdState, BadgeTone> = {
    loading: 'neutral',
    monitoring: 'success',
    'not-monitored': 'neutral',
    permission: 'warning',
    error: 'danger',
  };
  const rowState = etcdState === undefined
    ? (status ?? 'not-reported')
    : etcdState === 'loading'
      ? 'loading'
      : etcdState === 'monitoring'
        ? 'healthy'
        : etcdState === 'not-monitored'
          ? 'not-reported'
          : etcdState;
  return (
    <li
      className="flex min-w-0 flex-col gap-1 rounded-ai-md border border-ai-line/60 bg-ai-surface-2/40 px-2.5 py-2"
      data-ai-id={'cluster-monitor:status:components:core:' + core.key}
      data-ai-status={rowState}
    >
      <span className="min-w-0 truncate text-xs text-ai-fg-muted" title={label}>
        {label}
      </span>
      <span className="flex flex-wrap items-center gap-1">
        {etcdState !== undefined ? (
          <Badge tone={etcdTone[etcdState]}>{etcdText[etcdState]}</Badge>
        ) : (
          <Badge tone={coreTone[status ?? 'not-reported']}>{coreText[status ?? 'not-reported']}</Badge>
        )}
        {etcdState === 'error' ? (
          <AiButton
            aiId="cluster-monitor:status:components:core:etcd:retry"
            bare
            className="text-xs text-ai-link hover:underline"
            onClick={onEtcdRetry}
          >
            {t('common.retry')}
          </AiButton>
        ) : null}
      </span>
    </li>
  );
}

/** The two failure pictures a block can show: permission (no retry) and failure (retry). */
function BlockError({
  prefix,
  error,
  onRetry,
}: {
  prefix: string;
  error: unknown;
  onRetry: () => void;
}): React.ReactElement {
  const t = useT();
  if (error instanceof ApiError && error.isPermission) {
    return (
      <div
        role="alert"
        className="flex flex-1 flex-col justify-center gap-1 rounded-ai-md border border-ai-line p-4"
        data-ai-id={prefix + ':permission'}
      >
        <p className="text-sm font-medium text-ai-fg">{t('cluster.monitor.status.permission')}</p>
        <p className="text-xs leading-5 text-ai-fg-muted">{t('cluster.monitor.status.permissionHint')}</p>
      </div>
    );
  }
  return (
    <div data-ai-id={prefix + ':error'}>
      <ResourceErrorPanel error={error} onRetry={onRetry} retryAiId={prefix + ':retry'} />
    </div>
  );
}
