import * as React from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { ClusterVolumeSnapshotContentsPage } from '@/pages/cluster/ClusterVolumeSnapshotContentsPage';

/** `…/clusters/$cluster/volume-snapshot-content` — 集群级快照内容（跨项目）。 */
export const Route = createFileRoute('/kube-frontend/clusters/$cluster/volume-snapshot-content/')({
  component: snapshotContentsRoute,
});

function snapshotContentsRoute(): React.ReactElement {
  const { cluster } = Route.useParams();
  return <ClusterVolumeSnapshotContentsPage cluster={cluster} />;
}
