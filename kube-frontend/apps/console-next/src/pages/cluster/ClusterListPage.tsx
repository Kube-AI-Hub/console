import * as React from 'react';
import type { ClusterKind } from './queries';
import { NodesPage } from './NodesPage';
import { ProjectsPage } from './ProjectsPage';

/**
 * The cluster console's two lists: 节点 and 项目.
 *
 * A dispatcher rather than one file with two branches: the node list and the project
 * list share nothing but their route shape — nodes are a read-only fleet view, projects
 * carry metrics, filters, a create form and four row actions. Keeping them in one
 * component meant every project-only concern sat behind `kind === 'namespaces' ? … : …`,
 * which is how the two drifted apart in the first place.
 */
export interface ClusterListPageProps {
  kind: ClusterKind;
  cluster: string;
}

export function ClusterListPage(props: ClusterListPageProps): React.ReactElement {
  return props.kind === 'nodes' ? <NodesPage cluster={props.cluster} /> : <ProjectsPage cluster={props.cluster} />;
}
