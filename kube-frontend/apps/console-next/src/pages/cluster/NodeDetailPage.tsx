import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { nodesApi, nodesWriteApi, type KubeObject, type NodeDetail } from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { AiSurface, Badge, Button, Skeleton, Tabs, TabsContent } from '@kube-ai-hub/ui';
import { presetRange, type TimeRange } from '@kube-ai-hub/ui/charts';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { MutationAlert, ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { YamlDialog } from '@/components/resource/YamlDialog';
import { toYaml } from '@/components/resource/yaml';
import { ExecConsoleDialog } from '@/components/resource/ExecConsoleDialog';
import { NodeMetadataDialog } from './NodeMetadataDialog';
import { NodeMetadataPanel } from './NodeMetadataPanel';
import { NodeTaintsBulkDialog } from './NodeTaintsBulkDialog';
import { NodeResourcesPanel } from './NodeResourcesPanel';
import { NodeInfoSidebar } from './NodeInfoSidebar';
import { NodeResourceOverview } from './NodeResourceOverview';
import { NodeHardwarePanel } from './NodeHardwarePanel';
import { NodeTrendPanel } from './NodeTrendPanel';
import { GpuModeDialog } from './GpuModeDialog';
import { hasPendingMode } from './nodeListQueries';

/**
 * 节点详情.
 *
 * The list answers "which nodes are healthy"; this answers "what is this node" — its
 * conditions, what it can allocate, its labels and taints. Those are the four facts an
 * operator needs before cordoning or troubleshooting one, and none of them fit a row.
 *
 * Pods, monitoring and events use independent node-scoped queries, loaded only
 * when their tab opens. The terminal view is shared, but node access keeps its
 * own backend protocol and authorization.
 */
export interface NodeDetailPageProps {
  cluster: string;
  /**
   * Present when another route renders this page (edge nodes share it). Without it the
   * name comes from the node route, which is the common case.
   */
  name?: string;
  /** Where the breadcrumb goes back to; defaults to the cluster node list. */
  backTo?: '/kube-frontend/clusters/$cluster/nodes' | '/kube-frontend/clusters/$cluster/edgenodes';
}

export function NodeDetailPage({ cluster, name: nameProp, backTo = '/kube-frontend/clusters/$cluster/nodes' }: NodeDetailPageProps): React.ReactElement {
  const t = useT();
  const params = useParams({ strict: false }) as { name?: string };
  const name = nameProp ?? params.name ?? '';

  const query = useQuery({
    queryKey: ['node-detail', cluster, name],
    queryFn: ({ signal }) => nodesApi(apiClient).get({ name, cluster, namespace: '', signal }),
    refetchInterval: (entry) => entry.state.data && hasPendingMode(entry.state.data) ? 3000 : false,
  });

  const queryClient = useQueryClient();
  const [editingYaml, setEditingYaml] = React.useState(false);
  const [terminalOpen, setTerminalOpen] = React.useState(false);
  const [metadataKind, setMetadataKind] = React.useState<'labels' | 'taints' | null>(null);
  const [tab, setTab] = React.useState('status');
  const [modeOpen, setModeOpen] = React.useState(false);
  /*
   * The 监控 tab's window, lifted out of the panel.
   *
   * The tab strip mounts only the active panel, so a reader who checks 运行状态 and
   * comes back would otherwise find their period reset to the default — the panel is
   * a new instance. Keeping the selection here (and only here) is what makes "the
   * window survives a tab round trip" true without keeping nineteen charts mounted
   * behind a hidden tab.
   */
  const [monitorRange, setMonitorRange] = React.useState<TimeRange>(() => presetRange('1h'));
  const [monitorAuto, setMonitorAuto] = React.useState(true);
  React.useEffect(() => { setTerminalOpen(false); setMetadataKind(null); setTab('status'); setModeOpen(false); setEditingYaml(false); }, [cluster, name]);
  /*
   * A different node is a different question: reset the window with the rest of the
   * page's state rather than carrying one node's period to the next.
   */
  React.useEffect(() => {
    setMonitorRange(presetRange('1h'));
    setMonitorAuto(true);
  }, [cluster, name]);
  const refreshNode = () => {
    void queryClient.invalidateQueries({ queryKey: ['node-detail', cluster, name] });
    void queryClient.invalidateQueries({ queryKey: ['cluster', 'nodes', cluster] });
    for (const key of ['node-list', 'node-insights', 'node-cards', 'node-ports', 'node-trend', 'node-list-time']) {
      void queryClient.invalidateQueries({ queryKey: [key, cluster] });
    }
  };
  const cordon = useMutation({
    mutationFn: (unschedulable: boolean) => nodesWriteApi(apiClient).setUnschedulable({ cluster, name, unschedulable }),
    onSuccess: refreshNode,
  });
  /**
   * 编辑 YAML. The node object is written with a whole-object PUT carrying its
   * `resourceVersion`, exactly like every other editor in the app. A node is owned by
   * kubelet and the cloud controller, so a concurrent update answers 409; the dialog
   * keeps the text and the page shows the error instead of pretending it saved.
   */
  const update = useMutation({
    mutationFn: (body: KubeObject) => nodesApi(apiClient).update({ cluster, namespace: '', body }),
    onSuccess: refreshNode,
  });

  const state = query.isPending ? 'loading' : query.isError ? 'error' : 'ready';
  const node = query.data as NodeDetail | undefined;

  return (
    <AiSurface as="section" aiId="node-detail:surface" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          {/*
            * The back link names the list the reader came from. A shared detail page
            * that always said 节点 sent an edge-node reader to a page their node is
            * deliberately absent from, so the link's label has to follow `backTo`
            * rather than the page's own default.
            */}
          <Link to={backTo} params={{ cluster }} className="text-sm text-ai-link hover:underline">
            ← {t(backTo.endsWith('/edgenodes') ? 'cluster.edgeNodes.title' : 'cluster.nodes.title')}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-ai-fg">{name}</h1>
          {node ? (
            <Badge tone={node.status === 'Running' ? 'success' : node.status === 'Warning' ? 'warning' : 'danger'}>
              {node.status === 'Running' ? t('node.status.running') : node.status === 'Warning' ? t('node.status.warning')
                : node.status === 'Unschedulable' ? t('node.status.unschedulable') : node.status}
            </Badge>
          ) : null}
          {node?.unschedulable ? <span className="text-xs text-ai-fg-muted">{t('node.status.cordoned')}</span> : null}
          {/* The terminal needs a kubelet that is up; `Running` is exactly that (a
              cordoned node is still `Running`, and can still be exec'd into). */}
          <Button variant="primary" size="sm" className="ml-auto" disabled={node?.status !== 'Running'}
            {...actionProps('node-detail:terminal-open')} onClick={() => setTerminalOpen(true)}>
            {t('container.terminal.open')}
          </Button>
          {node ? <Button variant="secondary" size="sm" disabled={cordon.isPending}
            {...actionProps('node-detail:cordon')} onClick={() => cordon.mutate(!node.unschedulable)}>
            {t(node.unschedulable ? 'node.action.uncordon' : 'node.action.cordon')}
          </Button> : null}
          <Button
            variant="secondary"
            size="sm"
            disabled={!node || query.isFetching}
            {...actionProps('node-detail:edit-yaml')}
            onClick={() => setEditingYaml(true)}
          >
            {t('resource.action.editYaml')}
          </Button>
          {/*
            * No page-level 刷新.
            *
            * The monitoring tab owns a toolbar with its own refresh, and the card's
            * detail page does the same; a header button that re-read the node object
            * while the plots kept their own window was a second, weaker way to say
            * "refresh" — and on this page it refreshed neither the charts nor the pod
            * list, so it looked broken when the numbers did not change.
            */}
        </div>
      </header>

      {state === 'loading' ? <Skeleton className="h-40 w-full" /> : null}
      {state === 'error' ? (
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="node-detail:retry" />
      ) : null}

      {node ? (
        <div key={`${cluster}/${name}`} className="grid min-w-0 gap-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]">
        <NodeInfoSidebar node={node} onMode={() => setModeOpen(true)} />
        <Tabs className="min-w-0" value={tab} onValueChange={setTab} items={[
          { value: 'status', label: t('node.detail.statusTab'), aiId: 'node-detail:tab:status' },
          { value: 'hardware', label: t('node.hardware.title'), aiId: 'node-detail:tab:hardware' },
          { value: 'pods', label: t('cluster.workloads.pods.title'), aiId: 'node-detail:tab:pods' },
          { value: 'monitor', label: t('node.detail.monitor'), aiId: 'node-detail:tab:monitor' },
          { value: 'events', label: t('node.detail.events'), aiId: 'node-detail:tab:events' },
          { value: 'metadata', label: t('node.detail.metadata'), aiId: 'node-detail:tab:metadata' },
        ]}>
        <TabsContent value="status" className="flex flex-col gap-4">
          <NodeResourceOverview node={node} cluster={cluster} />
        </TabsContent>
        <TabsContent value="metadata">
          <NodeMetadataPanel cluster={cluster} node={node} onSaved={refreshNode}
            onEditLabels={() => setMetadataKind('labels')} onEditTaints={() => setMetadataKind('taints')} />
        </TabsContent>
        <TabsContent value="hardware">{tab === 'hardware' ? <NodeHardwarePanel node={node} cluster={cluster} /> : null}</TabsContent>
        <TabsContent value="pods">{tab === 'pods' ? <NodeResourcesPanel cluster={cluster} node={name} kind="pods" /> : null}</TabsContent>
        <TabsContent value="monitor">{tab === 'monitor' ? <NodeTrendPanel cluster={cluster} node={name} gpu={Boolean(node.gpuVendor && node.gpuVendor.toLowerCase() !== 'cpu')} all
          window={{ range: monitorRange, onRangeChange: setMonitorRange, auto: monitorAuto, onAutoChange: setMonitorAuto }} /> : null}</TabsContent>
        <TabsContent value="events">{tab === 'events' ? <NodeResourcesPanel cluster={cluster} node={name} kind="events" /> : null}</TabsContent>
        </Tabs>
        </div>
      ) : null}

      <MutationAlert error={update.error} />
      <MutationAlert error={cordon.error} />
      {/*
        * Taints go through the same dialog the node list uses, not a second one.
        *
        * The detail page used to edit taints as a YAML textarea while the list used a
        * structured row editor. Two ways to write the same field meant two ways to get
        * it wrong — and the YAML path could not tell the reader what `NoExecute` does
        * to the pods already running. `names` of one makes the bulk dialog take its
        * single-node branch (shared block only, no per-node collapse).
        */}
      {node && metadataKind === 'labels' ? <NodeMetadataDialog cluster={cluster} node={node}
        onClose={() => setMetadataKind(null)} onSaved={refreshNode} /> : null}
      {metadataKind === 'taints' ? <NodeTaintsBulkDialog cluster={cluster} names={[name]}
        onClose={() => setMetadataKind(null)} onSaved={refreshNode} /> : null}
      {modeOpen ? <GpuModeDialog cluster={cluster} name={name} onClose={() => setModeOpen(false)} onUpdated={refreshNode} /> : null}
      {terminalOpen && node ? <ExecConsoleDialog target={{ cluster, node: name }} title={`${t('container.terminal.title')} · ${name}`}
        aiPrefix="node" onClose={() => setTerminalOpen(false)} /> : null}

      {node ? (
        <YamlDialog
          open={editingYaml}
          onOpenChange={setEditingYaml}
          initialYaml={toYaml(node.raw)}
          lockName={name}
          title={t('resource.action.editYaml')}
          submitLabel={t('common.confirm')}
          pending={update.isPending}
          onSubmit={async (object) => {
            await update.mutateAsync(object);
            setEditingYaml(false);
          }}
        />
      ) : null}
    </AiSurface>
  );
}
