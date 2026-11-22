import * as React from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  NamespaceDetailPage,
  isNamespaceTabKey,
  type NamespaceTabKey,
} from '@/pages/cluster/NamespaceDetailPage';

/**
 * `…/clusters/$cluster/namespaces/$name` — 集群作用域的项目详情.
 *
 * The tab lives in the URL (`?tab=pods`) so a link can point at "the project's pods"
 * rather than at the page's default tab. An unknown value is ignored and the page opens
 * on 概览: a stale bookmark should land somewhere useful, not on a blank panel.
 */
export const Route = createFileRoute('/kube-frontend/clusters/$cluster/namespaces/$name')({
  validateSearch: (search: Record<string, unknown>): { tab?: NamespaceTabKey } => {
    const tab = typeof search['tab'] === 'string' ? search['tab'] : undefined;
    return isNamespaceTabKey(tab) ? { tab } : {};
  },
  component: namespaceDetailRoute,
});

function namespaceDetailRoute(): React.ReactElement {
  const { cluster, name } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <NamespaceDetailPage
      cluster={cluster}
      name={name}
      {...(tab ? { tab } : {})}
      /*
       * `replace`: switching tabs is not a navigation the reader wants to walk back
       * through one tab at a time.
       */
      onTabChange={(next) => void navigate({ to: '.', search: { tab: next }, replace: true })}
    />
  );
}
