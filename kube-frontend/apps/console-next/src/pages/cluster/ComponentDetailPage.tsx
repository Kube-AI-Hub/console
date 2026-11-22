import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import {
  clusterApi,
  componentsApi,
  componentStatus,
  nodeResourcesApi,
  type ComponentSummary,
} from '@kube-ai-hub/api-client';
import { AiSurface, Badge, DescriptionList, Skeleton, type DescriptionItem } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { formatTimestamp } from '@/lib/time';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { PodsTable } from './PodsTable';
import { componentDescriptionKey } from './componentDescriptions';

export interface ComponentDetailPageProps {}

/**
 * 系统组件详情.
 *
 * The components endpoint is an aggregate (healthy/total backend counts), not an object,
 * so this page reads the same list the index page does and picks its row.
 *
 * ## The backends are found by the Service selector, not by name
 *
 * `kube-server` copies the backing Service's `spec.selector` into each component's
 * `label` (`pkg/models/components/components.go`), and that is the relation it counted
 * when it filled `totalBackends`. Matching pods by name prefix instead — which this page
 * did first — found **nothing** for 20 of 47 components on mlu370 (`ks-minio-svc` →
 * `ks-minio-0`, `mc-agent` → `tower-…`, `kube-scheduler-svc` → `kube-scheduler-…`,
 * `s2ioperator-*-service` → `s2ioperator-0`) and additionally claimed `devops-jenkins`'s
 * pods for `devops-jenkins-agent`. Measured both ways: selector counts equal
 * `totalBackends` for all 47; prefix counts differ for 21.
 */
export function ComponentDetailPage(_props: ComponentDetailPageProps): React.ReactElement {
  const t = useT();
  const { cluster, name } = useParams({ from: '/kube-frontend/clusters/$cluster/components/$name' });

  const components = useQuery({
    queryKey: ['components', cluster],
    queryFn: ({ signal }) => componentsApi(apiClient).list({ cluster, signal }),
  });
  const component: ComponentSummary | undefined = (components.data?.items ?? []).find((row) => row.name === name);

  /*
   * The cluster's own name and alias, for the 集群 row.
   *
   * Shared query key with the overview, so the read is usually a cache hit. A failed
   * read leaves the row saying `-` rather than claiming a name.
   */
  const clusterDetail = useQuery({
    queryKey: ['cluster-detail', cluster],
    queryFn: ({ signal }) => clusterApi(apiClient).get({ cluster, signal }),
    staleTime: 60_000,
    retry: false,
  });

  const state = components.isPending ? 'loading' : components.isError ? 'error' : component ? 'ready' : 'empty';

  const health = component ? componentStatus(component) : undefined;
  const descriptionKey = componentDescriptionKey(name);
  const attrs: DescriptionItem[] = component ? [
    {
      label: t('cluster.column.status'),
      aiId: 'component-detail:status',
      value: (
        /*
         * 已停止 is neutral here too: a stopped component is a permitted state, not a
         * fault. Only 异常 (some backends down) carries the warning colour.
         */
        <Badge tone={health === 'healthy' ? 'success' : health === 'warning' ? 'warning' : 'neutral'}>
          {t(`cluster.components.status.${health ?? 'warning'}` as 'cluster.components.status.healthy')}
        </Badge>
      ),
    },
    {
      label: t('component.detail.cluster'),
      aiId: 'component-detail:cluster',
      value: clusterDetail.data
        ? `${clusterDetail.data.alias || clusterDetail.data.name} (${clusterDetail.data.name})`
        : cluster,
    },
    {
      label: t('cluster.workloads.column.project'),
      aiId: 'component-detail:namespace',
      value: component.namespace || '-',
    },
    {
      label: t('component.detail.backends'),
      aiId: 'component-detail:health',
      value: component.total === 0 ? t('cluster.components.noBackends') : `${component.healthy}/${component.total}`,
    },
    {
      label: t('cluster.components.startedAt'),
      aiId: 'component-detail:started-at',
      value: component.startedAt ? formatTimestamp(component.startedAt) : '-',
    },
    {
      /*
       * The selector itself, because it is the link between this component and the pods
       * below: a reader who wonders why `ks-minio-svc` lists `ks-minio-0` finds the
       * answer here rather than in the source.
       */
      label: t('component.detail.selector'),
      aiId: 'component-detail:selector',
      value: Object.keys(component.selector).length === 0
        ? '-'
        : <span className="break-all font-ai-mono text-[11px]">{selectorText(component.selector)}</span>,
    },
  ] : [];

  return (
    <AiSurface as="section" aiId="component-detail" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Link to="/kube-frontend/clusters/$cluster/components" params={{ cluster }} className="text-sm text-ai-link hover:underline">
          ← {t('cluster.components.title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold text-ai-fg">{name}</h1>
          {component ? (
            <Badge data-ai-id="component-detail:backends">
              {t('component.detail.backends')} {component.healthy}/{component.total}
            </Badge>
          ) : null}
        </div>
        {/* The old page printed the component's own description under its name; the API
            has no such field, so it comes from the locale catalogue. */}
        {descriptionKey ? (
          <p className="text-xs text-ai-fg-muted" data-ai-id="component-detail:description">{t(descriptionKey)}</p>
        ) : null}
      </header>

      {components.isError ? (
        <ResourceErrorPanel error={components.error} retryAiId="component-detail:retry" onRetry={() => void components.refetch()} />
      ) : null}

      {components.isPending ? <Skeleton className="h-24 w-full" /> : null}

      {!components.isPending && !components.isError && !component ? (
        <p className="text-sm text-ai-fg-muted" data-ai-id="component-detail:not-found">
          {t('component.detail.notFound')}
        </p>
      ) : null}

      {component ? (
        <>
          <DescriptionList items={attrs} variant="dense" divided data-ai-id="component-detail:attrs" />

          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-ai-fg">{t('component.detail.pods')}</h2>
            <p className="text-xs text-ai-fg-muted">{t('component.detail.podsHint')}</p>
            {/*
              * The same table the node detail's 容器组 tab draws: the old console used
              * one card (`components/Cards/Pods`) for both, so the columns, the readings
              * and the in-row container expansion are one implementation.
              *
              * An empty selector cannot be sent (it would match the whole namespace), so
              * a component without one says it has no backends instead of listing
              * everything.
              */}
            {Object.keys(component.selector).length === 0 ? (
              <p className="text-sm text-ai-fg-muted" data-ai-id="component-detail:no-pods">
                {t('component.detail.noPods')}
              </p>
            ) : (
              <PodsTable
                cluster={cluster}
                aiPrefix="component-pods"
                load={({ signal }) => nodeResourcesApi(apiClient).podsBySelector({
                  cluster,
                  namespace: component.namespace,
                  selector: component.selector,
                  ...(signal ? { signal } : {}),
                })}
                loadMetrics={(pods, { signal }) => nodeResourcesApi(apiClient).namespacePodMetrics({
                  cluster,
                  namespace: component.namespace,
                  pods,
                  ...(signal ? { signal } : {}),
                })}
                loadTrends={(params) => nodeResourcesApi(apiClient).namespacePodTrends({
                  cluster,
                  namespace: component.namespace,
                  ...params,
                })}
                emptyTitle={t('component.detail.noPods')}
                emptyDescription={t('component.detail.podsHint')}
              />            )}
          </section>
        </>
      ) : null}
    </AiSurface>
  );
}

/** `app=minio,release=ks-minio`, sorted so the text is stable. */
function selectorText(selector: Record<string, string>): string {
  return Object.entries(selector)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join(',');
}
