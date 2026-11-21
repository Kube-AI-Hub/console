import * as React from 'react';
import { Panel } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { useClusterReady } from './useClusterReady';

/**
 * What a cluster's pages show while the cluster cannot answer.
 *
 * One component for both scopes, because the underlying fact is one fact:
 *
 * - The **cluster console's layout** covers every page under
 *   `/clusters/<id>/…`. A member cluster that has not joined answers most kapis
 *   reads with **200 and an empty list** rather than an error — measured on `agent`
 *   at `Ready=False`, where the pods endpoint returned `totalItems: 0`. Every list on
 *   every page goes empty at once, which reads as "this cluster has nothing" instead
 *   of "this cluster is down".
 * - The **node detail page** sits under the same prefix but keeps its own header and
 *   tabs, so it needs the same sentence rather than a different one.
 *
 * The message is the catalogue's existing "page unavailable until the cluster is
 * ready" sentence plus a link to 概览, which is the page that explains the state and
 * carries the join steps. Reusing it keeps one wording for one situation.
 *
 * `overview` is exempt: it is the page that explains what to do.
 */
export function ClusterNotReadyPanel({ cluster, showOverviewLink = true }: {
  cluster: string;
  showOverviewLink?: boolean;
}): React.ReactElement | null {
  const readiness = useClusterReady(cluster);
  return <NotReadyBody cluster={cluster} notReady={readiness.notReady}
    message={readiness.message} showOverviewLink={showOverviewLink} />;
}

/**
 * The panel itself, without the readiness read.
 *
 * Split out so a caller that already knows the answer — the cluster layout holds the
 * same `clusters` query the shell uses — does not ask again for a flag it has.
 */
export function NotReadyBody({ cluster, notReady, message, showOverviewLink = true }: {
  cluster: string;
  notReady: boolean;
  message?: string;
  showOverviewLink?: boolean;
}): React.ReactElement | null {
  const t = useT();
  // Unknown readiness (in flight, or the read failed) must not turn a working page
  // into a warning: "we could not check" is not "the cluster is down".
  if (!notReady) return null;
  return (
    <Panel title={t('cluster.overview.waitTitle')} icon="cluster" titleLevel={2} data-ai-id="cluster:not-ready">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ai-fg">{t('cluster.notReady.pageUnavailable')}</p>
        {message ? <p className="text-xs text-ai-fg-muted">{message}</p> : null}
        {showOverviewLink ? (
          <a className="text-sm text-ai-link underline-offset-4 hover:underline"
            href={`/kube-frontend/clusters/${encodeURIComponent(cluster)}/overview`}
            data-ai-id="cluster:not-ready-overview">
            {t('cluster.notReady.goOverview')}
          </a>
        ) : null}
      </div>
    </Panel>
  );
}
