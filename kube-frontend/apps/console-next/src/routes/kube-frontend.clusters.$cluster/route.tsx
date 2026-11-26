import * as React from 'react';
import { createFileRoute, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { clustersApi } from '@kube-ai-hub/api-client';
import { api as apiClient } from '@/api';
import { NotReadyBody } from '@/pages/cluster/ClusterNotReadyPanel';
import { areaOfPage, findPage, tabPages } from '@/areas/registry';
import { TabStrip } from '@/shell/AreaTabs';
import { useT } from '@/i18n';

/**
 * `/kube-frontend/clusters/$cluster`
 *
 * The cluster console's layout. It renders no navigation of its own: the cluster's
 * pages are listed in the **left sidebar** (the shell switches to the cluster menu for
 * this path prefix), which is how the old console presents "进入集群后管理它".
 *
 * It used to repeat the same list as a tab strip. Two identical menus stacked — one in
 * the sidebar, one under the header — is not a feature; the strip also carried the
 * breadcrumb, which the pages themselves provide.
 */
export const Route = createFileRoute('/kube-frontend/clusters/$cluster')({
  component: ClusterWorkspace,
});

function ClusterWorkspace(): React.ReactElement {
  const { cluster } = Route.useParams();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const page = /^\/kube-frontend\/clusters\/[^/]+\/([^/?#]+)/.exec(pathname)?.[1] ?? 'overview';
  /*
   * A plain left click becomes a client-side transition; everything else keeps the
   * browser's behaviour (open in new tab, …). Same rule as the sidebar's and the
   * project area tabs'.
   */
  const onNavigate = React.useCallback(
    (href: string, event: React.MouseEvent<HTMLAnchorElement>): boolean => {
      if (event.defaultPrevented) return false;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return false;
      void navigate({ href });
      return true;
    },
    [navigate],
  );

  /*
   * The sidebar disables these rows for a cluster that has not joined, but a bookmark,
   * a pasted URL or the browser's back button still gets here. Every page below reads
   * through the cluster's agent, so it can only answer "cluster <id> is not ready" — in
   * English, with no next step, which is the failure the sidebar change exists to avoid.
   *
   * 概览 stays reachable: it is the page that explains the state and carries the join
   * instructions. Anything else gets the same sentence, in the reader's language, and a
   * link to that page.
   *
   * Same query key as the shell, so this costs no extra request.
   */
  const clusters = useQuery({
    queryKey: ['clusters'],
    queryFn: ({ signal }) => clustersApi(apiClient).list({ signal }),
    staleTime: 30_000,
  });
  const ready = clusters.data?.items.find((item) => item.name === cluster)?.ready;

  if (ready === false && page !== 'overview') {
    /*
     * One component for the whole console: the node detail page keeps its own header
     * and tabs but sits under this same prefix, so it renders the same panel rather
     * than a second wording for the same situation. The readiness is already known
     * here (same `clusters` query as the shell), so it is passed in rather than
     * re-read.
     */
    const message = clusters.data?.items.find((item) => item.name === cluster)?.readyMessage ?? '';
    return <NotReadyBody cluster={cluster} notReady message={message} />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ClusterTabStrip cluster={cluster} segment={page} onNavigate={onNavigate} />
      <Outlet />
    </div>
  );
}

/**
 * The strip above a cluster page whose menu entry is a **tab group**.
 *
 * 应用负载 / 任务 / 卷快照 are one sidebar row each, because the three pages in a
 * group are views of the same collection, not separate destinations. The row has to
 * lead somewhere, so it opens the first tab and this strip switches the rest.
 *
 * Pages outside a group render no strip: the sidebar already says where the reader
 * is, and a one-item strip would be a heading with nothing to switch.
 */
function ClusterTabStrip({
  cluster,
  segment,
  onNavigate,
}: {
  cluster: string;
  segment: string;
  onNavigate: (href: string, event: React.MouseEvent<HTMLAnchorElement>) => boolean;
}): React.ReactElement | null {
  const t = useT();
  const area = areaOfPage('cluster', segment);
  const current = area ? findPage(area, segment) : undefined;
  const tabs = area && current ? tabPages(area, current) : [];
  if (!area || !current?.tabGroupKey || tabs.length === 0) return null;
  return (
    <TabStrip
      label={t(current.tabGroupKey)}
      pages={tabs}
      activeKey={current.key}
      scopeRoot={`/kube-frontend/clusters/${encodeURIComponent(cluster)}`}
      onNavigate={onNavigate}
      aiId={`cluster-tabs:${current.tabGroupKey}`}
    />
  );
}
