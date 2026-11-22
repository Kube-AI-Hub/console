import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  accessReviewApi,
  annotationKeys,
  limitRangesApi,
  namespacesApi,
  nodeResourcesApi,
  projectInfoApi,
  projectQuotaApi,
  type LimitRangeSummary,
  type NamespaceSummary,
  type ProjectInfo,
  type ProjectQuota,
} from '@kube-ai-hub/api-client';
import { AiSurface, Skeleton, Tabs, TabsContent } from '@kube-ai-hub/ui';
import { api as apiClient } from '@/api';
import { useT } from '@/i18n';
import { ResourceErrorPanel, MutationAlert, errorMessage } from '@/components/resource/ResourceErrorPanel';
import { DeleteDialog } from '@/components/resource/DeleteDialog';
import { EditInfoDialog } from '@/components/resource/EditInfoDialog';
import { QuotaEditDialog } from '@/pages/settings/QuotaEditDialog';
import { LimitRangeEditDialog } from '@/pages/settings/LimitRangeEditDialog';
import { NamespaceInfoSidebar } from './NamespaceInfoSidebar';
import { NamespaceResourceStatus } from './NamespaceResourceStatus';
import { NamespaceQuotaTab, containerDefaultsOf } from './NamespaceQuotaTab';
import { NamespaceGatewayTab } from './NamespaceGatewayTab';
import { PodsTable } from './PodsTable';
import { useAcceleratorKinds } from './useAcceleratorKinds';

/**
 * 项目详情（集群作用域）.
 *
 * The cluster's project list used to end at the row: a project's name was text, so
 * "what is this project, what is it running, how much is it using, where do its routes
 * go" could only be answered in the platform-managed project console. This page answers
 * all four from the cluster console.
 *
 * ## Why it is tabs
 *
 * The old console's cluster project detail is a sidebar plus **four tabs** — 概览 /
 * 容器组 / 网关 / 配额 — and each one is a different question asked at a different
 * moment: is anything unhealthy, what is running, where does traffic leave, is the quota
 * about to bite. Flattening them into one scrolling page is the regression the migration
 * guide records by name (pitfall 46): every block would still be present and the reader
 * would still have lost the navigation. So the tabs are tabs, the tab is in the URL
 * (`?tab=`), and a link to "the project's pods" is possible.
 *
 * ## Read-only is not the rule any more
 *
 * The first version of this page was read-only on purpose, because the cluster's write
 * webhooks were unavailable. They are available now (measured 2026-11-22: namespace,
 * ResourceQuota and LimitRange create/delete all answer 2xx), and the old page's four
 * write actions are what a cluster administrator actually needs here: rename, cap,
 * set the default container quota, delete. Each one is permission-gated with an IAM
 * self-subject review, and a failed review **fails open** — only an explicit `false`
 * hides an entry, so an older backend cannot take away a permitted action.
 *
 * ## State branches
 *
 * - 集群未就绪: taken over by the cluster route layout, so this page never mounts.
 * - 项目不存在: `:not-found`, with no retry — the resources proxy answers 500 +
 *   `namespace "<name>" not found` for a deleted namespace, and a retry cannot succeed.
 * - 读取失败: the error panel with a retry.
 * - 无写权限: the write entries are absent and the sidebar says why.
 */
export interface NamespaceDetailPageProps {
  cluster: string;
  /** The namespace (project) name from the route. */
  name: string;
  /** The tab to show; the route reads it from `?tab=`. Defaults to overview. */
  tab?: NamespaceTabKey;
  onTabChange?: (tab: NamespaceTabKey) => void;
}

export const NAMESPACE_TABS = ['overview', 'pods', 'gateway', 'quota'] as const;
export type NamespaceTabKey = (typeof NAMESPACE_TABS)[number];

export function isNamespaceTabKey(value: string | undefined): value is NamespaceTabKey {
  return value !== undefined && (NAMESPACE_TABS as readonly string[]).includes(value);
}

export function NamespaceDetailPage({ cluster, name, tab, onTabChange }: NamespaceDetailPageProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const [localTab, setLocalTab] = React.useState<NamespaceTabKey>('overview');
  const activeTab: NamespaceTabKey = tab !== undefined && isNamespaceTabKey(tab) ? tab : localTab;
  const setTab = (next: NamespaceTabKey): void => {
    setLocalTab(next);
    onTabChange?.(next);
  };

  const info = useQuery({
    queryKey: ['namespace-detail', cluster, name],
    queryFn: ({ signal }) => projectInfoApi(apiClient).get({ cluster, namespace: name, signal }),
  });
  const limits = useQuery({
    queryKey: ['namespace-detail-limitranges', cluster, name],
    queryFn: ({ signal }) => limitRangesApi(apiClient).list({ cluster, namespace: name, signal }),
    retry: false,
  });
  const kinds = useAcceleratorKinds();

  const [editingInfo, setEditingInfo] = React.useState(false);
  const [editingQuota, setEditingQuota] = React.useState(false);
  const [editingLimits, setEditingLimits] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  // A different project is a different question: close every dialog and go back to 概览.
  React.useEffect(() => {
    setEditingInfo(false);
    setEditingQuota(false);
    setEditingLimits(false);
    setDeleting(false);
    setLocalTab('overview');
  }, [cluster, name]);

  const project: ProjectInfo | undefined = info.data;

  /*
   * The namespace object as a list row, for the two dialogs that speak `NamespaceSummary`.
   * `EditInfoDialog` needs the annotation map it merges into, and `DeleteDialog` needs the
   * name; both come from the object the page already read.
   */
  const summary = React.useMemo<NamespaceSummary | undefined>(() => {
    if (!project) return undefined;
    return {
      name: project.name,
      namespace: '',
      description: project.description,
      alias: project.alias,
      createdAt: project.createdAt,
      creator: project.creator,
      federated: false,
      status: project.status,
      workspace: project.workspace,
      labels: project.labels,
    };
  }, [project]);

  /*
   * A missing namespace does not arrive as 404 here: the resources proxy answers **500**
   * with `namespace "<name>" not found` in the body, so the status alone cannot tell a
   * deleted project from a broken API. The message is the only signal.
   */
  const missing = info.error instanceof Error && /not found/i.test(info.error.message);

  const canUpdate = useQuery({
    queryKey: ['namespace-can-update', cluster, name],
    queryFn: () => accessReviewApi(apiClient).allowed({ cluster, verb: 'patch', resource: 'namespaces', group: '', namespace: '', name }),
    staleTime: 60_000,
    retry: false,
  });
  const canDelete = useQuery({
    queryKey: ['namespace-can-delete', cluster, name],
    queryFn: ({ signal }) => accessReviewApi(apiClient).allowed({ cluster, verb: 'delete', resource: 'namespaces', group: '', namespace: '', name, signal }),
    staleTime: 60_000,
    retry: false,
  });
  const canEditQuota = useQuery({
    queryKey: ['namespace-can-edit-quota', cluster, name],
    queryFn: ({ signal }) => accessReviewApi(apiClient).allowed({ cluster, verb: 'update', resource: 'resourcequotas', group: '', namespace: name, signal }),
    staleTime: 60_000,
    retry: false,
  });

  /** Fail open: only an explicit `false` removes an entry. */
  const writable = canUpdate.data !== false || canDelete.data !== false || canEditQuota.data !== false;
  /** The cluster's own infrastructure: deleting one of its namespaces takes ingress or cert-manager with it. */
  const systemWorkspace = project?.workspace === 'system-workspace';

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['namespace-detail', cluster, name] });
    void queryClient.invalidateQueries({ queryKey: ['namespace-detail-limitranges', cluster, name] });
    void queryClient.invalidateQueries({ queryKey: ['namespace-quota-usage', cluster, name] });
    void queryClient.invalidateQueries({ queryKey: ['namespace-abnormal', cluster, name] });
    void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
    void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
  };

  /*
   * 编辑信息 is a merge patch of the two annotations.
   *
   * The namespace carries labels and finalizers this dialog does not show, so a PUT of the
   * whole object would be a write it did not mean to make; and a cleared field has to be
   * `null` (RFC 7386) to be removed rather than left alone.
   */
  const updateInfo = useMutation({
    mutationFn: (annotations: Record<string, string>) =>
      namespacesApi(apiClient).patch({
        cluster,
        namespace: '',
        name,
        body: {
          metadata: {
            annotations: {
              [annotationKeys.alias]: annotations[annotationKeys.alias] ?? null,
              [annotationKeys.description]: annotations[annotationKeys.description] ?? null,
            },
          },
        },
      }),
    onSuccess: () => {
      refresh();
      setEditingInfo(false);
    },
  });

  const remove = useMutation({
    mutationFn: () => namespacesApi(apiClient).remove({ cluster, namespace: '', names: [name] }),
    onSuccess: () => {
      refresh();
      setDeleting(false);
    },
  });

  /*
   * 编辑项目配额 opens the shared quota dialog with the project's **existing** object, so
   * the update targets it instead of creating a second ResourceQuota (Kubernetes enforces
   * the intersection of several, which silently tightens every limit).
   */
  const quota = useQuery({
    queryKey: ['namespace-detail-quota-object', cluster, name],
    queryFn: () => projectQuotaApi(apiClient).list({ cluster, namespace: name }),
    retry: false,
    enabled: editingQuota,
  });
  const existingQuota: ProjectQuota | undefined = quota.data?.[0];

  const firstLimitRange: LimitRangeSummary | undefined = limits.data?.[0];
  const gpuResource = (kinds.kinds.find((kind) => kind.isDefault) ?? kinds.kinds[0])?.resourceName;

  const state = info.isPending ? 'loading' : info.isError && !missing ? 'error' : 'ready';

  const enterProjectHref = project?.workspace
    ? `/kube-frontend/${encodeURIComponent(project.workspace)}/clusters/${encodeURIComponent(cluster)}/projects/${encodeURIComponent(project.name)}/overview`
    : undefined;
  const projectConsoleBase = project?.workspace
    ? `/kube-frontend/${encodeURIComponent(project.workspace)}/clusters/${encodeURIComponent(cluster)}/projects/${encodeURIComponent(project.name)}`
    : undefined;

  return (
    <AiSurface as="section" aiId="namespace-detail:surface" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Link
          to="/kube-frontend/clusters/$cluster/namespaces"
          params={{ cluster }}
          className="text-sm text-ai-link hover:underline"
          data-ai-id="namespace-detail:back"
        >
          ← {t('namespaceDetail.backToProjects')}
        </Link>
        <h1 className="text-2xl font-semibold text-ai-fg" data-ai-id="namespace-detail:heading">
          {project ? (project.alias ? `${project.alias}(${project.name})` : project.name) : name}
        </h1>
        <p className="text-xs text-ai-fg-muted">{t('namespaceDetail.description')}</p>
      </header>

      {state === 'loading' ? <Skeleton className="h-40 w-full" /> : null}

      {missing ? (
        <div
          className="flex flex-col items-start gap-2 rounded-ai-lg border border-ai-line bg-ai-surface-1 p-8"
          data-ai-id="namespace-detail:not-found"
        >
          <p className="text-sm font-medium text-ai-fg">{t('namespaceDetail.notFound.title')}</p>
          <p className="text-xs text-ai-fg-muted">{t('namespaceDetail.notFound.description')}</p>
        </div>
      ) : null}
      {state === 'error' ? (
        <ResourceErrorPanel error={info.error} onRetry={() => void info.refetch()} retryAiId="namespace-detail:retry" />
      ) : null}

      {project && summary ? (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]">
          <NamespaceInfoSidebar
            project={project}
            cluster={cluster}
            clusterLabel={cluster}
            workspaceLabel={project.workspace}
            canWrite={writable}
            {...(canUpdate.data !== false ? { onEditInfo: () => setEditingInfo(true) } : {})}
            {...(canDelete.data !== false && !systemWorkspace ? { onDelete: () => setDeleting(true) } : {})}
            {...(enterProjectHref ? { enterProjectHref } : {})}
          />

          <Tabs
            className="min-w-0"
            value={activeTab}
            onValueChange={(next) => setTab(next as NamespaceTabKey)}
            items={[
              { value: 'overview', label: t('namespaceDetail.tab.overview'), aiId: 'namespace-detail:tab:overview' },
              { value: 'pods', label: t('namespaceDetail.tab.pods'), aiId: 'namespace-detail:tab:pods' },
              { value: 'gateway', label: t('namespaceDetail.tab.gateway'), aiId: 'namespace-detail:tab:gateway' },
              { value: 'quota', label: t('namespaceDetail.tab.quota'), aiId: 'namespace-detail:tab:quota' },
            ]}
          >
            <TabsContent value="overview" className="flex flex-col gap-4">
              {activeTab === 'overview' ? (
                <NamespaceResourceStatus
                  cluster={cluster}
                  namespace={name}
                  projectHref={(segment) => (projectConsoleBase ? `${projectConsoleBase}/${segment}` : undefined)}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="pods" className="flex flex-col gap-4">
              {activeTab === 'pods' ? (
                <PodsTable
                  cluster={cluster}
                  aiPrefix="namespace-detail:pods"
                  load={({ signal }) => nodeResourcesApi(apiClient).namespacePods({ cluster, namespace: name, ...(signal ? { signal } : {}) })}
                  /*
                   * Re-key by `namespace/pod` here.
                   *
                   * `namespacePodMetrics` / `namespacePodTrends` key by **pod name** (there is
                   * one project in scope, so the name is already unique), while `PodsTable`
                   * looks up `namespace/pod` because its other caller — the component detail —
                   * can span namespaces. Adapting at the call site keeps both readers correct
                   * without teaching either one about the other's identity rule.
                   */
                  loadMetrics={async (pods, { signal }) => {
                    const byName = await nodeResourcesApi(apiClient).namespacePodMetrics({
                      cluster, namespace: name, pods, ...(signal ? { signal } : {}),
                    });
                    return Object.fromEntries(Object.entries(byName).map(([pod, usage]) => [`${name}/${pod}`, usage]));
                  }}
                  loadTrends={async (params) => {
                    const trends = await nodeResourcesApi(apiClient).namespacePodTrends({ cluster, namespace: name, ...params });
                    return trends.map((trend) => ({ ...trend, key: `${name}/${trend.key}` }));
                  }}
                  emptyTitle={t('namespaceDetail.pods.emptyTitle')}
                  emptyDescription={t('namespaceDetail.pods.emptyDescription')}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="gateway" className="flex flex-col gap-4">
              {activeTab === 'gateway' ? (
                <NamespaceGatewayTab
                  cluster={cluster}
                  namespace={name}
                  {...(projectConsoleBase ? { settingsHref: `${projectConsoleBase}/gateways` } : {})}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="quota" className="flex flex-col gap-4">
              {activeTab === 'quota' ? (
                <NamespaceQuotaTab
                  cluster={cluster}
                  namespace={name}
                  limitRange={firstLimitRange}
                  limitRangePending={limits.isPending}
                  limitRangeError={limits.isError}
                  canWrite={canEditQuota.data !== false}
                  {...(canEditQuota.data !== false ? { onEditProjectQuota: () => setEditingQuota(true) } : {})}
                  {...(canEditQuota.data !== false ? { onEditDefaultQuota: () => setEditingLimits(true) } : {})}
                />
              ) : null}
            </TabsContent>
          </Tabs>
        </div>
      ) : null}

      <MutationAlert error={updateInfo.error} />
      <MutationAlert error={remove.error} />

      {editingInfo ? (
        <EditInfoDialog
          open
          onOpenChange={(open) => !open && !updateInfo.isPending && setEditingInfo(false)}
          resource="namespace-detail"
          name={name}
          alias={project?.alias ?? ''}
          description={project?.description ?? ''}
          // Only the two keys this dialog edits: the patch writes exactly these, and
          // passing the whole annotation map would suggest otherwise.
          annotations={{ [annotationKeys.alias]: project?.alias ?? '', [annotationKeys.description]: project?.description ?? '' }}
          pending={updateInfo.isPending}
          onSubmit={async (annotations) => {
            try {
              await updateInfo.mutateAsync(annotations);
            } catch {
              /* The dialog stays open; the message is rendered by `MutationAlert` above. */
            }
          }}
        />
      ) : null}

      {editingQuota ? (
        <QuotaEditDialog
          open
          namespace={name}
          quota={existingQuota}
          onOpenChange={(open) => {
            if (!open) {
              setEditingQuota(false);
              refresh();
            }
          }}
        />
      ) : null}

      {editingLimits ? (
        <LimitRangeEditDialog
          open
          namespace={name}
          limitRange={firstLimitRange}
          {...(gpuResource ? { gpuResource } : {})}
          rawContainerDefaults={containerDefaultsOf(firstLimitRange)}
          onOpenChange={(open) => !open && setEditingLimits(false)}
          onSaved={refresh}
        />
      ) : null}

      {deleting ? (
        <DeleteDialog
          open
          onOpenChange={(open) => !open && !remove.isPending && setDeleting(false)}
          names={[name]}
          resource="projects"
          noun={t('cluster.projects.title')}
          pending={remove.isPending}
          {...(remove.error ? { error: errorMessage(t, remove.error) } : {})}
          onConfirm={async () => {
            try {
              await remove.mutateAsync();
            } catch {
              /* Stays in the confirmation. */
            }
          }}
        />
      ) : null}
    </AiSurface>
  );
}
