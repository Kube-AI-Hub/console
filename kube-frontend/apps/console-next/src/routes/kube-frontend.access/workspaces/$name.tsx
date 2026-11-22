import * as React from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { WorkspaceDetailPage } from '@/pages/platform/WorkspaceDetailPage';

/** `/kube-frontend/access/workspaces/$name` — 租户(企业空间)详情。 */
export const Route = createFileRoute('/kube-frontend/access/workspaces/$name')({
  component: workspaceDetailRoute,
});

function workspaceDetailRoute(): React.ReactElement {
  return <WorkspaceDetailPage />;
}
