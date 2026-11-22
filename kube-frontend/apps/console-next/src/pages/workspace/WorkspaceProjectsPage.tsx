import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  accessReviewApi,
  annotationKeys,
  namespacesApi,
  projectQuotaApi,
  workspaceDetailApi,
  type NamespaceSummary,
  type ProjectQuota,
} from '@kube-ai-hub/api-client';
import {
  AiSurface,
  ResourceList,
  type ListFilter,
  type ListSchema,
  type SortOrder,
} from '@kube-ai-hub/ui';
import { api as apiClient } from '@/api';
import { useT } from '@/i18n';
import { useResourceListState, toListParams } from '@/components/resource/useResourceListState';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { useListRefresh } from '@/components/resource/useListRefresh';
import { MutationAlert, ResourceErrorPanel, errorMessage } from '@/components/resource/ResourceErrorPanel';
import { DeleteDialog } from '@/components/resource/DeleteDialog';
import { EditInfoDialog } from '@/components/resource/EditInfoDialog';
import { QuotaEditDialog } from '@/pages/settings/QuotaEditDialog';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';
import { useProjectColumns, useProjectRows } from '@/components/projects/projectColumns';

/**
 * 租户(企业空间) → 项目.
 *
 * The old console's `pages/workspaces/containers/Projects/index.jsx`: the same table as
 * the cluster page, scoped to one workspace, with three row actions. This page used to be
 * a five-column read of `workspaceDetailApi.projects` with `limit=-1` — no paging, no
 * sorting, no search, no actions — which is why it was the thin one of the two.
 *
 * ## Why it now reads `namespacesApi` instead of `workspaceDetailApi.projects`
 *
 * `workspaceDetailApi.projects` is `limit=-1`: it walks every project of the workspace in
 * one response, so the page could not page, sort or search on the server. Measured on
 * mlu370 (2026-11-22):
 * `labelSelector=kubesphere.io/workspace=llm-apps&page=1&limit=10&sortBy=name&ascending=true`
 * answers `totalItems: 7` with the 7 rows sorted. The old method stays where it is —
 * 成员详情's "可访问项目" list still uses it and does not want paging.
 *
 * ## The cluster segment
 *
 * A project console URL is `<workspace>/clusters/<cluster>/projects/<ns>`. The workspace
 * names its clusters in `spec.placement.clusters`; the first is used, `host` when the
 * placement is empty (a federated workspace lists them, a plain one does not).
 */
export interface WorkspaceProjectsPageProps {
  workspace: string;
}

const PAGE_SIZE = 10;

type SortKey = 'name' | 'createTime';

export function WorkspaceProjectsPage({ workspace }: WorkspaceProjectsPageProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const list = useResourceListState<SortKey>({
    defaultSortBy: 'name',
    defaultOrder: 'asc',
    defaultPageSize: PAGE_SIZE,
    resetOn: [workspace],
  });

  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<NamespaceSummary | null>(null);
  const [deleting, setDeleting] = React.useState<NamespaceSummary | null>(null);
  const [quotaTarget, setQuotaTarget] = React.useState<{ project: NamespaceSummary; quota: ProjectQuota | undefined } | null>(null);

  React.useEffect(() => {
    setFilters({});
    setCreating(false);
    setEditing(null);
    setDeleting(null);
    setQuotaTarget(null);
    list.setPage(1);
    list.setKeyword('');
  }, [workspace]);

  const detail = useQuery({
    queryKey: ['workspace-detail', workspace],
    queryFn: ({ signal }) => workspaceDetailApi(apiClient).get({ name: workspace, signal }),
  });
  const cluster = detail.data?.clusters[0] || 'host';

  const labelSelector = `kubesphere.io/workspace=${workspace}`;
  const query = useQuery({
    queryKey: ['workspace-projects', workspace, cluster, list.page, list.pageSize, list.sortBy, list.order, list.search],
    queryFn: async ({ signal }) => {
      const result = await namespacesApi(apiClient).list({
        ...toListParams(list, { cluster, namespace: '' }),
        labelSelector,
        signal,
      });
      return result;
    },
  });

  const rows = useProjectRows(cluster, (query.data?.items ?? []) as NamespaceSummary[]);
  const total = query.data?.total ?? 0;
  const refresh = useListRefresh('workspace-projects', query);

  /*
   * The alias filter is client-side over the page, for the same reason as on the cluster
   * page: the alias is an annotation and the kapis collection has no key for it
   * (`alias=…` answers 0 rows — measured).
   */
  const aliasQuery = (filters.alias ?? '').trim().toLowerCase();
  const visibleRows = aliasQuery ? rows.filter((row) => row.alias.toLowerCase().includes(aliasQuery)) : rows;

  const canCreate = useQuery({
    queryKey: ['can-create-namespaces', cluster],
    queryFn: ({ signal }) =>
      accessReviewApi(apiClient).allowed({ cluster, verb: 'create', resource: 'namespaces', group: '', signal }),
    staleTime: 60_000,
    retry: false,
  });

  const columns = useProjectColumns({
    aiPrefix: 'workspace-projects',
    href: (row) => ({
      to: '/kube-frontend/$workspace/clusters/$cluster/projects/$namespace/overview',
      params: { workspace, cluster, namespace: row.name },
    }),
  });

  const updateInfo = useMutation({
    mutationFn: (input: { project: NamespaceSummary; annotations: Record<string, string> }) =>
      namespacesApi(apiClient).patch({
        cluster,
        namespace: '',
        name: input.project.name,
        body: {
          metadata: {
            // Merge patch: a cleared field must be `null` (RFC 7386); a missing key means
            // "leave it", so omission cannot remove an alias.
            annotations: {
              [annotationKeys.alias]: input.annotations[annotationKeys.alias] ?? null,
              [annotationKeys.description]: input.annotations[annotationKeys.description] ?? null,
            },
          },
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      setEditing(null);
    },
  });

  const remove = useMutation({
    mutationFn: (name: string) => namespacesApi(apiClient).remove({ cluster, namespace: '', names: [name] }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      void queryClient.invalidateQueries({ queryKey: ['workspace-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      setDeleting(null);
    },
  });

  const statusFilter: ListFilter = React.useMemo(() => ({
    key: 'status',
    column: 'status',
    title: t('project.filter.status'),
    allLabel: t('project.filter.all'),
    aiId: 'workspace-projects:filter:status',
    options: [
      { value: 'Active', label: t('status.active') },
      { value: 'Terminating', label: t('status.terminating') },
    ],
  }), [t]);

  const aliasFilter: ListFilter = React.useMemo(() => ({
    key: 'alias',
    column: 'name',
    title: t('project.filter.alias'),
    type: 'text',
    aiId: 'workspace-projects:filter:alias',
    widthClass: 'w-40',
  }), [t]);

  const schema = React.useMemo<ListSchema<NamespaceSummary>>(
    () => ({
      rowKey: 'name',
      rowAttributes: (row) => ({ 'data-ai-row': row.name }),
      search: { placeholder: t('cluster.searchPlaceholder'), aiId: 'workspace-projects:search' },
      filters: [statusFilter, aliasFilter],
      sortableKeys: ['name', 'createTime'],
      sortAiPrefix: 'workspace-projects',
      sortFallback: list.sortFallback,
      sort: { key: list.sortBy, order: list.order },
      columns,
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'workspace-projects:columns' },
      refresh: refresh.refresh,
      // Pre-filled with this workspace: the old page's `project.create` receives it and
      // writes the label, which is what puts the new project in this list at all.
      ...(canCreate.data !== false
        ? { primaryAction: { key: 'create', label: t('project.create.title'), aiId: 'workspace-projects:create' } }
        : {}),
      rowActions: [
        { key: 'editInfo', label: t('project.action.editInfo'), aiId: 'workspace-projects:edit-info', visible: (row) => !row.federated },
        { key: 'quota', label: t('project.action.quota'), aiId: 'workspace-projects:quota', visible: (row) => !row.federated },
        {
          key: 'delete',
          label: t('project.action.delete'),
          tone: 'danger',
          aiId: 'workspace-projects:delete',
          visible: (row) => row.workspace !== 'system-workspace' && !row.federated,
        },
      ],
      empty: {
        title: t('workspace.projects.empty'),
        description: t('workspace.projects.emptyDescription'),
        noMatchTitle: t('project.empty.noMatchTitle'),
        noMatchDescription: t('project.empty.noMatchDescription'),
      },
      narrowed: Boolean(aliasQuery || filters.status),
      pagination: { page: list.page, pageSize: list.pageSize, total, pageSizeOptions: [10, 20, 50, 100] },
      labels: {
        ...refresh.emptyLabels,
        ...refresh.filterLabels,
        selectAll: t('table.selectAll'),
        selectRow: (index) => t('table.selectRow', { index }),
        moreActions: t('table.moreActions'),
        previous: t('table.previous'),
        next: t('table.next'),
        selected: (count) => t('table.selectedCount', { count }),
        pageSize: t('table.pageSize'),
        pageSizeSuffix: t('table.pageSizeSuffix'),
        clearSearch: t('common.clearSearch'),
      },
    }),
    [aliasFilter, aliasQuery, canCreate.data, columns, filters.status, list, refresh, statusFilter, t, total],
  );

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility('workspace-projects', columnKeys);

  const state = query.isPending ? 'loading' : query.isError ? 'error' : visibleRows.length === 0 ? 'empty' : 'ready';

  if (state === 'error') {
    return (
      <AiSurface as="section" aiId="workspace-projects:surface" state="error" className="min-w-0">
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="workspace-projects:retry" />
      </AiSurface>
    );
  }

  return (
    <AiSurface as="section" aiId="workspace-projects:surface" state={state} className="min-w-0">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ai-fg">{t('workspace.projects.title')}</h1>
          <p className="mt-1 text-xs text-ai-fg-muted">{t('workspace.projects.description')}</p>
        </div>
      </header>
      <ResourceList
        schema={schema}
        rows={visibleRows}
        loading={state === 'loading'}
        refreshing={query.isFetching && !query.isPending}
        filters={filters}
        onFiltersChange={(next) => {
          setFilters(next);
          list.setPage(1);
        }}
        searchValue={list.keyword}
        onSearchChange={list.setKeyword}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onRefresh={refresh.onRefresh}
        onSortChange={(next: { key: string; order: SortOrder }) => list.setSort(next)}
        {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
        onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
        onAction={(action, row) => {
          if (action === 'create') {
            setCreating(true);
            return;
          }
          const project = row as NamespaceSummary | undefined;
          if (!project) return;
          if (action === 'editInfo') setEditing(project);
          if (action === 'delete') setDeleting(project);
          if (action === 'quota') {
            // Read on demand: the row carries no quota, and one request per row for a
            // dialog most readers never open is a cost with no benefit.
            setQuotaTarget({ project, quota: undefined });
            void projectQuotaApi(apiClient)
              .list({ cluster, namespace: project.name })
              .then((quotas) => {
                setQuotaTarget((current) =>
                  current?.project.name === project.name ? { project, quota: quotas[0] } : current,
                );
              })
              .catch(() => {
                /* No readable quota opens the dialog empty, which is also a real state. */
              });
          }
        }}
      />
      <MutationAlert error={updateInfo.error} />
      <MutationAlert error={remove.error} />

      <CreateProjectDialog
        open={creating}
        cluster={cluster}
        workspace={workspace}
        onOpenChange={setCreating}
      />
      {editing ? (
        <EditInfoDialog
          open
          onOpenChange={(open) => !open && !updateInfo.isPending && setEditing(null)}
          resource="workspace-projects"
          name={editing.name}
          alias={editing.alias}
          description={editing.description}
          annotations={{ [annotationKeys.alias]: editing.alias, [annotationKeys.description]: editing.description }}
          pending={updateInfo.isPending}
          onSubmit={async (annotations) => {
            try {
              await updateInfo.mutateAsync({ project: editing, annotations });
            } catch {
              /* The dialog stays open; the message is rendered by `MutationAlert` above. */
            }
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteDialog
          open
          onOpenChange={(open) => !open && !remove.isPending && setDeleting(null)}
          names={[deleting.name]}
          resource="workspace-projects"
          noun={t('workspace.projects.title')}
          pending={remove.isPending}
          {...(remove.error ? { error: errorMessage(t, remove.error) } : {})}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(deleting.name);
            } catch {
              /* Stays in the confirmation. */
            }
          }}
        />
      ) : null}
      {quotaTarget ? (
        <QuotaEditDialog
          open
          namespace={quotaTarget.project.name}
          quota={quotaTarget.quota}
          onOpenChange={(open) => !open && setQuotaTarget(null)}
        />
      ) : null}
    </AiSurface>
  );
}
