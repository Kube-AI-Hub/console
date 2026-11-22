import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  accessReviewApi,
  annotationKeys,
  namespacesApi,
  projectQuotaApi,
  workspacesApi,
  type NamespaceSummary,
  type ProjectQuota,
} from '@kube-ai-hub/api-client';
import {
  AiSurface,
  ResourceList,
  Tabs,
  TabsContent,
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
import { AssignWorkspaceDialog } from '@/components/projects/AssignWorkspaceDialog';
import { useProjectColumns, useProjectRows } from '@/components/projects/projectColumns';
import { useProjectTypeCounts } from './queries';

/**
 * 集群 → 项目 (namespaces).
 *
 * The old console's `pages/clusters/containers/Projects/index.jsx`, which is a table with
 * a two-tab split (用户项目 / 系统项目), per-column search, sortable name, and three row
 * actions. This page is that, on `ResourceList`.
 *
 * ## The type split is a server selector
 *
 * `user` is `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject` and
 * `system` is `kubesphere.io/workspace=system-workspace`. Filtering in the browser would
 * page the wrong total (the two halves are 17 and 15 of 32 on mlu370), so the selector is
 * part of the query key and switching really re-reads.
 *
 * ## Tenant filter composes with the tab by conjunction
 *
 * The tenant filter also constrains `kubesphere.io/workspace`, which looks like a
 * same-key conflict. It is not: Kubernetes label selectors are a **conjunction**, and
 * the kapis collection honours several requirements on one key — measured on mlu370,
 * `kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject,kubesphere.io/workspace in (llm-apps)`
 * answers the same 7 rows as the tenant condition alone. So both conditions are sent and
 * the tab stays in force; on the system tab a tenant that owns no system project yields
 * an honestly empty list (the empty state says "nothing matches", not "no projects").
 */
export interface ProjectsPageProps {
  cluster: string;
}

/** Page sizes the old console offered (`PAGESIZE_OPTION`): 10/20/50/100. */
const PAGE_SIZE = 10;

type SortKey = 'name' | 'createTime';

type ProjectType = 'user' | 'system';

const USER_SELECTOR = 'kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject';
const SYSTEM_SELECTOR = 'kubesphere.io/workspace=system-workspace';

/**
 * Value for the tenant filter's "unassigned" entry.
 *
 * A namespace with no `kubesphere.io/workspace` label is not "a tenant called __none__";
 * it needs the `!key` existence requirement instead of a value. Kept as a sentinel so the
 * picker can offer it as one row, and translated back into a selector below.
 */
const UNASSIGNED = '__unassigned__';

export function ProjectsPage({ cluster }: ProjectsPageProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const [projectType, setProjectType] = React.useState<ProjectType>('user');
  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const list = useResourceListState<SortKey>({
    defaultSortBy: 'name',
    defaultOrder: 'asc',
    defaultPageSize: PAGE_SIZE,
    /*
     * A selection belongs to what the reader is looking at.
     *
     * `resetOn` clears it. Page / search / sort already do that inside the hook, but the
     * type tab and the filters change the *rows* without touching any of them: checking
     * three projects on 用户项目 and switching to 系统项目 used to keep the three checked,
     * and the bulk delete would then act on names the reader can no longer see.
     */
    resetOn: [cluster, projectType, filters.status, filters.workspace, filters.alias],
  });

  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<NamespaceSummary | null>(null);
  const [assigning, setAssigning] = React.useState<NamespaceSummary | null>(null);
  const [deleting, setDeleting] = React.useState<NamespaceSummary | null>(null);
  const [quotaTarget, setQuotaTarget] = React.useState<{ project: NamespaceSummary; quota: ProjectQuota | undefined } | null>(null);
  /**
   * Projects selected for the bulk delete.
   *
   * Names, because that is what the API takes. Cleared on every successful delete and
   * whenever the visible set changes (`useResourceListState` resets `list.selected` on a
   * page / search / sort change), so a reader can never delete a row they can no longer see.
   */
  const [bulkDeleting, setBulkDeleting] = React.useState<string[] | null>(null);

  // A cluster switch must not carry the previous cluster's tab, filters or open dialogs.
  React.useEffect(() => {
    setProjectType('user');
    setFilters({});
    setCreating(false);
    setEditing(null);
    setAssigning(null);
    setDeleting(null);
    setQuotaTarget(null);
    list.setPage(1);
    list.setKeyword('');
  }, [cluster]);

  /*
   * Which tenant conditions to send.
   *
   * `未分配` cannot be OR-ed with a set of names in one label selector (`in (…)` and
   * `!key` are both requirements, and conjoining them matches nothing). It is therefore
   * exclusive: choosing it drops the named tenants, and choosing a tenant drops it. That
   * is a real restriction of the query language, not a simplification — the alternative
   * is two requests merged client-side, which breaks the server's paging.
   */
  const tenantFilter = React.useMemo(() => {
    const selected = (filters.workspace ?? '').split(',').filter(Boolean);
    if (selected.includes(UNASSIGNED)) return { selector: '!kubesphere.io/workspace', unassigned: true };
    if (!selected.length) return { selector: '', unassigned: false };
    return { selector: `kubesphere.io/workspace in (${selected.join(',')})`, unassigned: false };
  }, [filters.workspace]);

  const typeSelector = projectType === 'system' ? SYSTEM_SELECTOR : USER_SELECTOR;
  const labelSelector = tenantFilter.selector ? `${typeSelector},${tenantFilter.selector}` : typeSelector;

  const query = useQuery({
    queryKey: ['cluster', 'namespaces', cluster, list.page, list.pageSize, list.sortBy, list.order, list.search, labelSelector, filters.status ?? ''],
    queryFn: async ({ signal }) => {
      const result = await namespacesApi(apiClient).list({
        ...toListParams(list, { cluster, namespace: '' }),
        labelSelector,
        /*
         * `status` is a kapis **filter parameter**, not a `fieldSelector`.
         *
         * On this collection an unrecognised `fieldSelector` key is ignored and the whole
         * list comes back, so a status filter written that way looks applied and does
         * nothing. `filters` is the map the api-client forwards verbatim as query keys;
         * `status=Terminating` is honoured (measured: `status=Bogus` answers 0 rows).
         */
        ...(filters.status ? { filters: { status: filters.status } } : {}),
        signal,
      });
      return result;
    },
  });

  const counts = useProjectTypeCounts(cluster);
  const rows = useProjectRows(cluster, (query.data?.items ?? []) as NamespaceSummary[]);
  const total = query.data?.total ?? 0;
  const refresh = useListRefresh('projects', query);

  /*
   * The alias filter is client-side, and only over the current page.
   *
   * The alias lives in an annotation, and the kapis collection has no filter key for
   * annotations — measured: `alias=Empty` answers 0 rows on a cluster where one project
   * carries that alias. Searching the page is the honest version of what can be done
   * here; the name search stays server-side (`keyword` → `name`), which is what pages.
   */
  const aliasQuery = (filters.alias ?? '').trim().toLowerCase();
  const visibleRows = aliasQuery
    ? rows.filter((row) => row.alias.toLowerCase().includes(aliasQuery))
    : rows;

  const canCreate = useQuery({
    queryKey: ['can-create-namespaces', cluster],
    queryFn: ({ signal }) =>
      accessReviewApi(apiClient).allowed({ cluster, verb: 'create', resource: 'namespaces', group: '', signal }),
    staleTime: 60_000,
    retry: false,
  });

  const columns = useProjectColumns({
    aiPrefix: 'projects',
    href: (row) => ({
      to: '/kube-frontend/clusters/$cluster/namespaces/$name',
      params: { cluster, name: row.name },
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
            /*
             * Merge patch, so a cleared field must be sent as `null` (RFC 7386) — a
             * missing key means "leave it". `EditInfoDialog` reports removals by omission
             * because the pages it was written for PUT the whole object; here the patch
             * has to translate that omission into an explicit null.
             */
            annotations: {
              [annotationKeys.alias]: input.annotations[annotationKeys.alias] ?? null,
              [annotationKeys.description]: input.annotations[annotationKeys.description] ?? null,
            },
          },
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
      setEditing(null);
    },
  });

  const remove = useMutation({
    mutationFn: (name: string) => namespacesApi(apiClient).remove({ cluster, namespace: '', names: [name] }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
      setDeleting(null);
    },
  });

  /**
   * Delete several projects.
   *
   * `namespacesApi.remove` already loops sequentially: a batch delete has no transaction
   * upstream, and deleting in parallel makes a partial failure harder to report. The
   * confirmation asks for the **count**, not the names — typing five names verbatim is
   * friction nobody satisfies, which is why `expectedConfirmation` switches to a count.
   */
  const removeMany = useMutation({
    mutationFn: (names: string[]) => namespacesApi(apiClient).remove({ cluster, namespace: '', names }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
      // The rows are gone; keeping the checkboxes would offer a second delete of nothing.
      list.setSelected([]);
      setBulkDeleting(null);
    },
  });

  const workspaces = useQuery({
    queryKey: ['workspaces', cluster, 'project-filter'],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const result = await workspacesApi(apiClient).list({
        cluster, namespace: '', page: 1, pageSize: 200, sortBy: 'name', order: 'asc', signal,
      });
      return result.items;
    },
  });

  /*
   * The filter descriptors are memoised on the data they read.
   *
   * `ResourceList` maps `schema.filters` into column headers and memoises that mapping on
   * the array identity; rebuilt on every render, the header cells (and every column
   * renderer behind them) were thrown away on each keystroke, which is both wasted work
   * and a way to lose focus inside a filter's search box.
   */
  const statusFilter: ListFilter = React.useMemo(() => ({
    key: 'status',
    column: 'status',
    title: t('project.filter.status'),
    allLabel: t('project.filter.all'),
    aiId: 'projects:filter:status',
    options: [
      { value: 'Active', label: t('status.active') },
      { value: 'Terminating', label: t('status.terminating') },
    ],
  }), [t]);

  const workspaceFilter: ListFilter = React.useMemo(() => ({
    key: 'workspace',
    column: 'workspace',
    title: t('project.filter.workspace'),
    allLabel: t('project.filter.all'),
    aiId: 'projects:filter:workspace',
    // Many tenants, and their names are not memorable: typing two letters beats scanning.
    searchable: true,
    multiple: true,
    widthClass: 'w-56',
    emptyText: t('project.filter.noWorkspace'),
    options: [
      ...(workspaces.data ?? []).map((entry) => ({
        value: entry.name,
        label: entry.alias ? `${entry.alias}(${entry.name})` : entry.name,
      })),
      { value: UNASSIGNED, label: t('project.filter.unassigned') },
    ],
  }), [t, workspaces.data]);

  const aliasFilter: ListFilter = React.useMemo(() => ({
    key: 'alias',
    column: 'name',
    title: t('project.filter.alias'),
    type: 'text',
    aiId: 'projects:filter:alias',
    widthClass: 'w-40',
  }), [t]);

  /*
   * Which projects may be deleted — one predicate for both the row action and the
   * checkbox.
   *
   * `system-workspace` holds the platform's own infrastructure (ingress, cert-manager,
   * the gateway namespaces), and a federated namespace is a template the federation
   * control plane owns and would re-create. Both are excluded from the row action **and**
   * from selection, so a reader cannot build a selection the bulk button then refuses.
   */
  const deletable = React.useCallback(
    (row: NamespaceSummary) => row.workspace !== 'system-workspace' && !row.federated,
    [],
  );

  const schema = React.useMemo<ListSchema<NamespaceSummary>>(
    () => ({
      rowKey: 'name',
      rowAttributes: (row) => ({ 'data-ai-row': row.name }),
      search: { placeholder: t('cluster.searchPlaceholder'), aiId: 'projects:search' },
      filters: [statusFilter, workspaceFilter, aliasFilter],
      sortableKeys: ['name', 'createTime'],
      sortAiPrefix: 'projects',
      // Third click of the header cycle returns to the page's default order; a server
      // list must send a sort key, so "off" cannot be absent.
      sortFallback: list.sortFallback,
      sort: { key: list.sortBy, order: list.order },
      columns,
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'projects:columns' },
      refresh: refresh.refresh,
      // Creating a project is the one write on this page. Hidden only on an explicit
      // "false" from the access review — a failed check must not remove a permitted
      // action — and never on the 系统项目 tab, which the old page also did not offer
      // (`onCreate={this.type === 'system' ? null : this.showCreate}`).
      ...(canCreate.data !== false && projectType === 'user'
        ? { primaryAction: { key: 'create', label: t('project.create.title'), aiId: 'projects:create' } }
        : {}),
      rowActions: [
        {
          key: 'editInfo',
          label: t('project.action.editInfo'),
          aiId: 'projects:edit-info',
          // Federated objects are templates the federation control plane owns; editing
          // them here would be overwritten on the next propagate. Old page: `showAction`.
          visible: (row) => !row.federated,
        },
        {
          key: 'quota',
          label: t('project.action.quota'),
          aiId: 'projects:quota',
          visible: (row) => !row.federated,
        },
        {
          key: 'assignWorkspace',
          label: t('project.action.assignWorkspace'),
          aiId: 'projects:assign-workspace',
          // Only an unassigned project can be assigned: once it has a workspace, moving
          // it is a different (and destructive) operation the old console did not offer.
          visible: (row) => !row.workspace && !row.federated,
        },
        {
          key: 'delete',
          label: t('project.action.delete'),
          tone: 'danger',
          aiId: 'projects:delete',
          // `system-workspace` holds the platform's own infrastructure; deleting one of
          // its namespaces takes the cluster's ingress or cert-manager with it.
          visible: deletable,
        },
      ],
      /*
       * Bulk delete, as the old console's `withList` offers on every list page.
       *
       * Selection and the row action share one predicate (`deletable`): a row that can be
       * checked but not deleted is the worst of both — the reader builds a selection, then
       * finds the button refuses it. `isRowSelectable` keeps the undeletable rows out of
       * the checkboxes and out of select-all.
       */
      selection: 'multiple',
      selectAiId: 'projects:select',
      isRowSelectable: deletable,
      actions: [
        { key: 'delete', label: t('project.action.delete'), tone: 'danger', aiId: 'projects:bulk-delete', aiNeeds: ['projects:select'] },
      ],
      empty: {
        title: t('cluster.projects.emptyTitle'),
        description: t('cluster.projects.emptyDescription'),
        // "Nothing matches" and "nothing here" are different answers, and a reader who
        // narrowed by tenant or alias needs the first one.
        noMatchTitle: t('project.empty.noMatchTitle'),
        noMatchDescription: t('project.empty.noMatchDescription'),
      },
      // A real narrowing: any of the three filters can empty the page while the
      // collection has rows. `status` has to be counted too — it was left out, so a
      // status filter that matched nothing rendered the "no projects yet" copy.
      narrowed: Boolean(tenantFilter.selector || aliasQuery || filters.status),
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
    // `columns` and the filters are rebuilt from the queries above; every one of them
    // has to be a dependency or the schema would keep a stale option list.
    [aliasFilter, aliasQuery, canCreate.data, columns, deletable, filters.status, list, projectType, refresh, statusFilter, t, tenantFilter.selector, total, workspaceFilter],
  );

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility('projects', columnKeys);

  const state = query.isPending ? 'loading' : query.isError ? 'error' : visibleRows.length === 0 ? 'empty' : 'ready';

  if (state === 'error') {
    return (
      <AiSurface as="section" aiId="projects:surface" state="error" className="min-w-0">
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="projects:retry" />
      </AiSurface>
    );
  }

  const changeFilters = (next: Record<string, string>): void => {
    setFilters(reconcileTenants(next));
    list.setPage(1);
  };

  return (
    <AiSurface as="section" aiId="projects:surface" state={state} className="min-w-0">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ai-fg">{t('cluster.projects.title')}</h1>
          <p className="mt-1 text-xs text-ai-fg-muted">{t('cluster.projects.description')}</p>
        </div>
      </header>
      {/*
        * `Tabs` from the kit, not two hand-written buttons: the strip already owns the
        * selected state, the roles and the count badge, and a second implementation of
        * one control drifts (this page had one and it was replaced).
        *
        * The panel is mounted once and `forceMount` keeps it alive across switches: the
        * two tabs are the *same* table under a different server filter, so unmounting
        * would drop the search text, the page number and the column choice.
        */}
      <Tabs
        value={projectType}
        onValueChange={(next) => {
          setProjectType(next as ProjectType);
          list.setPage(1);
        }}
        className="mb-3"
        items={[
          { value: 'user', label: t('cluster.projects.userType'), aiId: 'namespaces:type:user', ...(counts.data ? { count: counts.data.user } : {}) },
          { value: 'system', label: t('cluster.projects.systemType'), aiId: 'namespaces:type:system', ...(counts.data ? { count: counts.data.system } : {}) },
        ]}
      >
        <TabsContent value={projectType} forceMount>
          {projectType === 'system' && tenantFilter.selector ? (
            <p className="mb-2 text-xs text-ai-fg-muted" data-ai-id="projects:tenant-system-hint">
              {t('project.filter.systemTenantHint')}
            </p>
          ) : null}
          <ResourceList
            schema={schema}
            rows={visibleRows}
            loading={state === 'loading'}
            refreshing={query.isFetching && !query.isPending}
            filters={filters}
            onFiltersChange={changeFilters}
            searchValue={list.keyword}
            onSearchChange={list.setKeyword}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            onRefresh={refresh.onRefresh}
            onSortChange={(next: { key: string; order: SortOrder }) => list.setSort(next)}
            selectedKeys={list.selected}
            onSelectionChange={list.setSelected}
            onBulkAction={(action, keys) => {
              if (action === 'delete' && keys.length) setBulkDeleting(keys);
            }}
            {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
            onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
            onAction={(action, row) => {
              if (action === 'create') {
                setCreating(true);
                return;
              }
              // The row actions always arrive with a row; the primary action never does.
              const project = row as NamespaceSummary | undefined;
              if (!project) return;
              if (action === 'editInfo') setEditing(project);
              if (action === 'assignWorkspace') setAssigning(project);
              if (action === 'delete') setDeleting(project);
              if (action === 'quota') {
                /*
                 * Read the quota on demand, not with the list: the row does not carry it,
                 * and fetching one ResourceQuota per row would be 10–100 extra requests
                 * for a dialog most readers never open.
                 */
                setQuotaTarget({ project, quota: undefined });
                void projectQuotaApi(apiClient)
                  .list({ cluster, namespace: project.name })
                  .then((quotas) => {
                    setQuotaTarget((current) =>
                      current?.project.name === project.name ? { project, quota: quotas[0] } : current,
                    );
                  })
                  .catch(() => {
                    // A project with no readable quota opens the dialog empty, which is
                    // also how it looks when the quota genuinely does not exist.
                  });
              }
            }}
          />
        </TabsContent>
      </Tabs>
      <MutationAlert error={updateInfo.error} />
      <MutationAlert error={remove.error} />

      <CreateProjectDialog open={creating} cluster={cluster} onOpenChange={setCreating} />
      {editing ? (
        <EditInfoDialog
          open
          onOpenChange={(open) => !open && !updateInfo.isPending && setEditing(null)}
          resource="projects"
          name={editing.name}
          alias={editing.alias}
          description={editing.description}
          // Only the two keys this dialog edits: the patch below writes exactly these,
          // and passing the namespace's whole annotation map would suggest otherwise.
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
      {assigning ? (
        <AssignWorkspaceDialog
          open
          cluster={cluster}
          project={assigning}
          onOpenChange={(open) => !open && setAssigning(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteDialog
          open
          onOpenChange={(open) => !open && !remove.isPending && setDeleting(null)}
          names={[deleting.name]}
          resource="projects"
          noun={t('cluster.projects.title')}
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
      {bulkDeleting ? (
        <DeleteDialog
          open
          onOpenChange={(open) => !open && !removeMany.isPending && setBulkDeleting(null)}
          names={bulkDeleting}
          resource="projects"
          noun={t('cluster.projects.title')}
          pending={removeMany.isPending}
          {...(removeMany.error ? { error: errorMessage(t, removeMany.error) } : {})}
          onConfirm={async () => {
            try {
              await removeMany.mutateAsync(bulkDeleting);
            } catch {
              /* Stays in the confirmation; the selection survives so a retry hits the same rows. */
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

/**
 * Keep `未分配` exclusive.
 *
 * The picker is multi-select, but `!kubesphere.io/workspace` and
 * `kubesphere.io/workspace in (a,b)` are both requirements and cannot be satisfied at
 * once. Whichever the reader touched last wins: adding a named tenant drops the
 * sentinel, choosing the sentinel drops the names. Silently conjoining them would show an
 * empty list for a filter that looks reasonable.
 */
function reconcileTenants(next: Record<string, string>): Record<string, string> {
  const selected = (next.workspace ?? '').split(',').filter(Boolean);
  if (selected.length < 2) return next;
  const last = selected[selected.length - 1];
  if (last === UNASSIGNED) return { ...next, workspace: UNASSIGNED };
  if (selected.includes(UNASSIGNED)) return { ...next, workspace: selected.filter((value) => value !== UNASSIGNED).join(',') };
  return next;
}
