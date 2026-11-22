import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { clusterGatewaysApi, projectGatewaysApi, type ClusterGateway, type GatewayDetail } from '@kube-ai-hub/api-client';
import { Badge, Skeleton } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { DefinitionRow as Row } from '@/components/resource/DefinitionRow';
import { formatTimestamp } from '@/lib/time';

/**
 * 网关 — the old console's project gateway tab.
 *
 * Two cards, in the old order: the **cluster** gateway (where the project's routes leave
 * the cluster) and the **project** gateway (the router this project owns). They are
 * separate objects, and a project can have the second without the first being visible —
 * which is exactly the state that made a reader ask "where does my route actually go".
 *
 * Both are read-only here. Creating, editing and deleting a gateway is a write on the
 * `Gateway` CR with its own dialog and permission check, and the project settings page
 * already owns it (`pages/settings/GatewayPage.tsx`); a second entry here would be two
 * places to change one object. The card links there instead — and to the cluster gateway's
 * full detail, which is the page that explains the installer-owned object.
 *
 * A project with no gateway is not an error: the old console showed 「网关未启用」 with a
 * sentence saying what it means, and that is what this does, with a link to the settings
 * page where it can be enabled.
 */
export interface NamespaceGatewayTabProps {
  cluster: string;
  namespace: string;
  /** Where "enable it" goes: the project console's gateway settings page. */
  settingsHref?: string;
}

export function NamespaceGatewayTab({ cluster, namespace, settingsHref }: NamespaceGatewayTabProps): React.ReactElement {
  const t = useT();
  const gateway = useQuery({
    queryKey: ['project-gateway', cluster, namespace],
    queryFn: ({ signal }) => projectGatewaysApi(apiClient).get({ cluster, namespace, signal }),
    // The controller needs a moment to deploy; polling keeps the card honest without a
    // manual reload.
    refetchInterval: (state) => (state.state.data?.exists && !state.state.data.ready ? 5000 : false),
  });
  const clusterGateway = useQuery({
    queryKey: ['cluster-gateways', cluster],
    queryFn: ({ signal }) => clusterGatewaysApi(apiClient).list({ cluster, signal }),
    staleTime: 60_000,
  });

  /*
   * Which row is *the* cluster gateway.
   *
   * The API client marks every Gateway in `kubesphere-system` / `kubesphere-controls-system`
   * as cluster scope, but older installs also put project routers there. The cluster
   * gateway is the one the installer has always named, so the card picks that row and
   * nothing else.
   */
  const clusterGatewayRow: ClusterGateway | undefined = (clusterGateway.data ?? []).find(
    (row) => row.name === 'kubesphere-router-kubesphere-system',
  );

  if (gateway.isError) {
    return (
      <ResourceErrorPanel error={gateway.error} onRetry={() => void gateway.refetch()} retryAiId="namespace-detail:gateway:retry" />
    );
  }

  const data: GatewayDetail | undefined = gateway.data;

  return (
    <div className="flex flex-col gap-4" data-ai-id="namespace-detail:gateway">
      {clusterGatewayRow ? (
        <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:gateway:cluster">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ai-fg">{t('namespaceDetail.gateway.clusterTitle')}</h2>
            <a
              href={`/kube-frontend/clusters/${encodeURIComponent(cluster)}/gateways/${encodeURIComponent(clusterGatewayRow.name)}`}
              className="inline-flex min-h-6 items-center px-1 text-xs text-ai-link hover:underline"
              data-ai-id="namespace-detail:gateway:cluster-detail"
            >
              {t('namespaceDetail.gateway.viewDetail')}
            </a>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-[minmax(6rem,auto)_1fr]">
            <Row label={t('settings.gateway.name')} value={clusterGatewayRow.name} aiId="namespace-detail:gateway:cluster-name" />
            <Row label={t('namespaceDetail.gateway.type')} value={clusterGatewayRow.type || clusterGatewayRow.serviceType || '-'} aiId="namespace-detail:gateway:cluster-type" />
            <Row label={t('namespaceDetail.gateway.address')} value={clusterGatewayRow.address || '-'} aiId="namespace-detail:gateway:cluster-address" />
          </dl>
          <p className="mt-3 text-[11px] text-ai-fg-muted">{t('namespaceDetail.gateway.clusterHint')}</p>
        </section>
      ) : null}

      {gateway.isPending ? <Skeleton className="h-32 w-full" /> : null}

      {data ? (
        data.exists ? (
          <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:gateway:project">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ai-fg">{t('namespaceDetail.gateway.projectTitle')}</h2>
              <Badge tone={data.ready ? 'success' : 'warning'} data-ai-id="namespace-detail:gateway:state">
                {data.ready ? t('namespaceDetail.gateway.ready') : t('namespaceDetail.gateway.pending')}
              </Badge>
            </div>
            <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-[minmax(6rem,auto)_1fr]">
              <Row label={t('settings.gateway.name')} value={data.name} aiId="namespace-detail:gateway:name" />
              <Row label={t('namespaceDetail.gateway.type')} value={data.type || data.serviceType || '-'} aiId="namespace-detail:gateway:type" />
              <Row label={t('namespaceDetail.gateway.address')} value={data.address || '-'} aiId="namespace-detail:gateway:address" />
              <Row label={t('namespaceDetail.gateway.nodePorts')} value={formatNodePorts(data.ports)} aiId="namespace-detail:gateway:node-ports" />
              <Row
                label={t('namespaceDetail.gateway.replicas')}
                value={data.replicas === undefined ? '-' : String(data.replicas)}
                aiId="namespace-detail:gateway:replicas"
              />
              <Row
                label={t('namespaceDetail.gateway.tracing')}
                value={data.tracing ? t('namespaceDetail.gateway.on') : t('namespaceDetail.gateway.off')}
                aiId="namespace-detail:gateway:tracing"
              />
              <Row label={t('namespaceDetail.gateway.creator')} value={data.creator || '-'} aiId="namespace-detail:gateway:creator" />
              <Row
                label={t('namespaceDetail.gateway.createdAt')}
                value={data.createdAt ? formatTimestamp(data.createdAt) : '-'}
                aiId="namespace-detail:gateway:created-at"
              />
              {data.message ? <Row label={t('settings.gateway.message')} value={data.message} aiId="namespace-detail:gateway:message" /> : null}
            </dl>
          </section>
        ) : (
          <section className="flex flex-col gap-3 rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:gateway:empty">
            <h2 className="text-sm font-semibold text-ai-fg">{t('namespaceDetail.gateway.notEnabled')}</h2>
            <p className="text-xs text-ai-fg-muted">{t('namespaceDetail.gateway.notEnabledHint')}</p>
            {settingsHref ? (
              <div>
                <a
                  href={settingsHref}
                  className="inline-flex min-h-8 items-center rounded-ai-md border border-ai-line px-3 text-xs text-ai-fg-secondary transition-colors hover:border-ai-accent hover:text-ai-accent"
                  data-ai-id="namespace-detail:gateway:settings-link"
                >
                  {t('namespaceDetail.gateway.goSettings')}
                </a>
              </div>
            ) : null}
          </section>
        )
      ) : null}
    </div>
  );
}

/** NodePort display in the old console's shape: `HTTP: 3xxxx/HTTPS: 3xxxx`. */
function formatNodePorts(ports: GatewayDetail['ports']): string {
  const pinned = ports.filter((port) => port.nodePort !== undefined);
  if (pinned.length === 0) return '-';
  return pinned.map((port) => port.name.toUpperCase() + ': ' + port.nodePort).join('/ ');
}
