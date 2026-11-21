import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { gpusApi, nodesApi } from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { AiSurface, Badge, Skeleton, Tabs, TabsContent } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { gpuHealthTone } from './gpuFormat';
import { GpuInfoSidebar } from './GpuInfoSidebar';
import { GpuOverviewPanel } from './GpuOverviewPanel';
import { GpuMonitorPanel } from './GpuMonitorPanel';
import { GpuPodsPanel } from './GpuPodsPanel';
import { NodeResourcesPanel } from './NodeResourcesPanel';

/**
 * 单卡详情.
 *
 * The URL parameter is the card UUID. There is no per-card endpoint (`/gpus/<uuid>`
 * is a 404), so the read is the cluster list filtered by `uuid`; the API already
 * knows the node from its cache and returns it on the item, which is why this page
 * needs no second request to resolve the node name.
 *
 * A UUID that is no longer reported means the card was removed from the node (or
 * the device plugin stopped reporting it). That is shown as an explicit message,
 * not as an empty page: a blank detail page is indistinguishable from a broken read.
 */
export interface GpuDetailPageProps {
  cluster: string;
}

export function GpuDetailPage({ cluster }: GpuDetailPageProps): React.ReactElement {
  const t = useT();
  const { name } = useParams({ from: '/kube-frontend/clusters/$cluster/gpus/$name' });
  const [tab, setTab] = React.useState('status');
  React.useEffect(() => setTab('status'), [cluster, name]);

  const query = useQuery({
    queryKey: ['gpu-detail', cluster, name],
    queryFn: ({ signal }) => gpusApi(apiClient).get({ cluster, uuid: name, signal }),
  });

  const state = query.isPending ? 'loading' : query.isError ? 'error' : 'ready';
  // `null` is the API's "this UUID is not reported any more" answer, not a failure.
  const gpu = query.data ?? null;
  /*
   * The node that owns this card.
   *
   * Four facts on the old page (driver version, engine version, split count, vGPU mode)
   * are properties of the node's device plugin rather than of the card, so they cannot
   * come from the GPU read. They are fetched separately and only once the card's own
   * node name is known — a card is not a Kubernetes object, so there is nothing to read
   * without that name.
   */
  const nodeQuery = useQuery({
    queryKey: ['node-detail', cluster, gpu?.node],
    enabled: Boolean(gpu?.node),
    queryFn: ({ signal }) => nodesApi(apiClient).get({ name: gpu!.node, cluster, namespace: '', signal }),
  });

  return (
    <AiSurface as="section" aiId="gpu-detail:surface" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Link
          to="/kube-frontend/clusters/$cluster/gpus"
          params={{ cluster }}
          className="text-sm text-ai-link hover:underline"
          {...actionProps('gpu-detail:back')}
        >
          ← {t('cluster.gpu.title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-all font-mono text-lg font-semibold text-ai-fg" data-ai-id="gpu-detail:uuid">
            {gpu?.uuid || name}
          </h1>
          {/*
            * Health sits beside the name, so the sidebar does not repeat it.
            *
            * There is no refresh button here either: the header used to carry one, and
            * so does the node page. Both pages are refreshed by the thing that actually
            * needs refreshing — the charts' own toolbar, which owns the window — and a
            * page-level button that re-read the card while the plots kept their own span
            * was a second, weaker way to say the same thing.
            */}
          {gpu ? (
            <span data-ai-id="gpu-detail:health">
              <Badge tone={gpuHealthTone(gpu)}>
                {gpu.health ? t('cluster.gpu.healthy') : t('cluster.gpu.unhealthy')}
              </Badge>
            </span>
          ) : null}
        </div>
      </header>

      {state === 'loading' ? <Skeleton className="h-40 w-full" /> : null}
      {state === 'error' ? (
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="gpu-detail:retry" />
      ) : null}
      {state === 'ready' && !gpu ? (
        <p className="text-sm text-ai-fg-muted" data-ai-id="gpu-detail:missing">
          {t('cluster.gpu.detail.notFound')}
        </p>
      ) : null}

      {gpu ? (
        /*
         * The same two-column shape as the node page: facts on the left, work on the
         * right. The old console had exactly this split, and it is what makes the two
         * detail pages read as one product rather than two.
         *
         * Tabs follow the old page's order — 运行状态, 监控, 容器组, 事件. The order is
         * the reader's path: first "what is this card doing", then "what has it been
         * doing", then "who is using it", then "what went wrong".
         */
        <div className="grid min-w-0 gap-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]">
          <GpuInfoSidebar gpu={gpu} node={nodeQuery.data} cluster={cluster} />
          <Tabs className="min-w-0" value={tab} onValueChange={setTab} items={[
            { value: 'status', label: t('node.detail.statusTab'), aiId: 'gpu-detail:tab:status' },
            { value: 'monitor', label: t('node.detail.monitor'), aiId: 'gpu-detail:tab:monitor' },
            { value: 'pods', label: t('cluster.workloads.pods.title'), aiId: 'gpu-detail:tab:pods' },
            { value: 'events', label: t('node.detail.events'), aiId: 'gpu-detail:tab:events' },
          ]}>
            <TabsContent value="status">
              <GpuOverviewPanel cluster={cluster} gpu={gpu} node={nodeQuery.data} />
            </TabsContent>
            <TabsContent value="monitor">{tab === 'monitor' ? <GpuMonitorPanel cluster={cluster} node={gpu.node} uuid={gpu.uuid} /> : null}</TabsContent>
            <TabsContent value="pods">{tab === 'pods' ? <GpuPodsPanel cluster={cluster} node={gpu.node} uuid={gpu.uuid} /> : null}</TabsContent>
            <TabsContent value="events">{tab === 'events' ? <div className="flex flex-col gap-3">
              <p className="text-xs text-ai-fg-muted">{t('gpu.detail.eventsHint')}</p>
              <NodeResourcesPanel cluster={cluster} node={gpu.node} kind="events" />
            </div> : null}</TabsContent>
          </Tabs>
        </div>
      ) : null}
    </AiSurface>
  );
}
