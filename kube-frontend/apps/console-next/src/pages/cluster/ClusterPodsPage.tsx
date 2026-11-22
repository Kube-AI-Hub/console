import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  POD_STATUS_FILTER_VALUES,
  POD_STATUS_ORDER,
  workloadsApi,
  type PodCondition,
  type PodStatusType,
  type ResourceLine,
  type ResourceListResult,
  type WorkloadDetail,
  type WorkloadSummary,
} from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import type { Translate } from '@kube-ai-hub/locales';
import {
  AiSurface,
  Badge,
  Icon,
  ResourceList,
  StatisticsGroup,
  Tooltip,
  type ListSchema,
  type SortOrder,
  type StatisticItem,
} from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { useProjectFilter } from '@/components/projects/useProjects';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { useListRefresh } from '@/components/resource/useListRefresh';
import { DeleteDialog } from '@/components/resource/DeleteDialog';
import { LoadingDialog } from '@/components/resource/LoadingDialog';
import { MutationAlert, ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { YamlDialog } from '@/components/resource/YamlDialog';
import { toYaml } from '@/components/resource/yaml';
import { formatTimestamp } from '@/lib/time';
import { statusLabel } from '@/lib/status';
import { acceleratorByResource, acceleratorForSubResource, type AcceleratorKind } from './acceleratorKinds';
import { useAcceleratorKinds } from './useAcceleratorKinds';
import { clusterProjectRowId, projectObjectUrl, useClusterProjectIndex } from './useClusterProjectIndex';

/**
 * 集群级容器组（跨项目）.
 *
 * The old console lists pods across the whole cluster from the cluster navigation, with a
 * PROJECT column: the question there is "what is running anywhere", not "what is in this
 * project". The project console cannot answer it — a project page is scoped by definition.
 *
 * Three things this page owes the reader, and each of them was missing or half-done before:
 *
 * - **The status band.** The node page opens on a summary band, and the first question about a
 *   cluster-wide pod list is the same one: how many are running, and is anything stuck. The four
 *   tiles are the same four states the status filter sends to the server, so clicking a tile and
 *   picking the same word in the dropdown produce the same rows.
 * - **The columns the old list had.** 状态 / 节点 / 容器组 IP / 资源上限 / 资源预留 / 创建时间, plus
 *   the project column this page exists for. The two resource columns are aggregated from the
 *   pod's own containers — an empty pair is a very different pod from one sized at 1 核 / 1Gi.
 * - **Row actions.** The old cluster list offers 编辑 YAML and 删除 per row. A cluster list has no
 *   namespace of its own, so every write addresses the row's *own* namespace; writing with the
 *   page's empty namespace produces a path with no `namespaces/<ns>` segment and a 404.
 *
 * The row's project column is also the key to the detail link: the project console lives under a
 * workspace, which a pod does not carry, so the namespaces are read once and indexed by name.
 */
export interface ClusterPodsPageProps {
  cluster: string;
}

/** Page sizes the old console offered (`PAGESIZE_OPTION`): 10/20/50/100. */
const PAGE_SIZES = [10, 20, 50, 100] as const;

const AI_ID = 'cluster-pods';

type Dialog =
  | { kind: 'none' }
  | { kind: 'loading'; subject: string }
  | { kind: 'editYaml'; detail: WorkloadDetail }
  | { kind: 'delete'; rows: WorkloadSummary[] };

export function ClusterPodsPage({ cluster }: ClusterPodsPageProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const list = useResourceListState<'name' | 'createTime'>({ defaultSortBy: 'createTime', defaultOrder: 'desc', resetOn: [cluster] });
  /*
   * 状态筛选: the old cluster pods list had the same four kubectl-style states as the
   * project one (`PODS_STATUS`), and the kapis pods getter filters on exactly those
   * values. Without it, 'which pods anywhere are stuck' — the question this page exists
   * to answer — could only be answered by paging through the whole cluster.
   */
  const [statusFilter, setStatusFilter] = React.useState<PodStatusType | ''>('');
  /*
   * 项目筛选: the old cluster pods list has a 全部项目 picker in its toolbar.
   *
   * It is a *scope*, not a field of a row, so it stays in the toolbar while the status
   * filter hangs on the status column's header. An empty value is the cross-project read;
   * a chosen project narrows the request through the namespace segment, which is what the
   * server-side read expects (there is no query parameter for it).
   */
  const [projectFilter, setProjectFilter] = React.useState('');
  const [dialog, setDialog] = React.useState<Dialog>({ kind: 'none' });
  React.useEffect(() => {
    setStatusFilter('');
    setProjectFilter('');
    setDialog({ kind: 'none' });
  }, [cluster]);

  const query = useQuery<ResourceListResult<WorkloadSummary>>({
    queryKey: [AI_ID, cluster, projectFilter, list.page, list.pageSize, list.sortBy, list.order, list.search, statusFilter],
    // Retain rows while changing list conditions, never across clusters.
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === cluster ? previous : undefined,
    queryFn: ({ signal }) =>
      workloadsApi(apiClient, 'pods').list({
        cluster,
        /*
         * Empty namespace is the cross-project read; a chosen project narrows it. The
         * cluster segment stays in the path either way, so a member cluster lists its
         * own objects.
         */
        namespace: projectFilter,
        page: list.page,
        pageSize: list.pageSize,
        sortBy: list.sortBy,
        order: list.order,
        keyword: list.search,
        // The getter's own vocabulary (`Waiting|Running|Completed|Error`), not the
        // label and not this client's three-state `status`: an unknown value matches
        // nothing, which would show an empty list instead of an error.
        ...(statusFilter ? { filters: { status: POD_STATUS_FILTER_VALUES[statusFilter] } } : {}),
        signal,
      }),
  });
  const listRefresh = useListRefresh(AI_ID, query);

  /*
   * The band's four counts.
   *
   * A second, independent read: its failure must not take the list down, and its latency
   * must not delay the rows. Each state is one `limit=1` page whose `totalItems` is the
   * count — four bounded reads instead of a `limit=-1` sweep of every pod in the cluster
   * (100+ MiB on a large cluster, all parsed on the main thread). Measured on mlu370:
   * 0.25–0.49 s for all four on `host`, 2.5–7.8 s on the member cluster `agent`.
   *
   * It follows the project scope, because the tiles must describe the list under them: a
   * band that kept counting the whole cluster while the table shows one project would be
   * a number the reader cannot reconcile.
   */
  const counts = useQuery({
    queryKey: [AI_ID + '-counts', cluster, projectFilter],
    queryFn: ({ signal }) => workloadsApi(apiClient, 'pods').statusCounts({ cluster, namespace: projectFilter, signal }),
    staleTime: 30_000,
    retry: false,
  });

  // Namespace → workspace, so a row can link into its own project console.
  const workspaceOf = useClusterProjectIndex(cluster);
  const projectFilterControl = useProjectFilter({
    cluster,
    title: t('cluster.workloads.filter.projectLabel'),
    allLabel: t('cluster.workloads.filter.project'),
    aiId: `${AI_ID}:filter:project`,
  });

  /*
   * Row writes. Every one of them addresses the row's own namespace: the page's list has
   * no namespace of its own (that is the whole point of the cross-project read), and a
   * write built from it would go to `/kapis/.../pods/<name>` — a collection path with no
   * name — which the API answers 404/405 rather than explaining.
   */
  const update = useMutation({
    mutationFn: (input: { namespace: string; body: Record<string, unknown> }) =>
      workloadsApi(apiClient, 'pods').update({ cluster, namespace: input.namespace, body: input.body as never }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [AI_ID] });
      void queryClient.invalidateQueries({ queryKey: [AI_ID + '-counts'] });
    },
  });
  const remove = useMutation({
    mutationFn: (input: { namespace: string; names: string[] }) =>
      workloadsApi(apiClient, 'pods').remove({ cluster, namespace: input.namespace, names: input.names }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [AI_ID] });
      void queryClient.invalidateQueries({ queryKey: [AI_ID + '-counts'] });
      /*
       * The kapis list is served from an informer cache, and that cache lags a delete by
       * about a second (measured on mlu370, 2026-11-22: the object answers 404 from
       * `/api/v1` immediately, while the kapis page still lists it at +0 s and +0.5 s and
       * drops it at +1 s). Invalidating once therefore re-reads *stale* rows and the row
       * the reader just deleted stays on screen — which reads as "the delete did not
       * work", even though it did.
       *
       * Two more reads cover the window without polling forever: one shortly after the
       * cache turns over, one as a safety net. They are cheap (`limit=20`) and only run
       * after a write.
       */
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: [AI_ID] });
        void queryClient.invalidateQueries({ queryKey: [AI_ID + '-counts'] });
      }, 1_200);
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: [AI_ID] });
        void queryClient.invalidateQueries({ queryKey: [AI_ID + '-counts'] });
      }, 3_000);
    },
  });
  const openYaml = React.useCallback(
    async (row: WorkloadSummary) => {
      setDialog({ kind: 'loading', subject: row.name });
      try {
        const detail = await workloadsApi(apiClient, 'pods').get({ cluster, namespace: row.namespace, name: row.name });
        setDialog({ kind: 'editYaml', detail });
      } catch {
        setDialog({ kind: 'none' });
      }
    },
    [cluster],
  );

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const state = query.isPending ? 'loading' : query.isError ? 'error' : rows.length === 0 ? 'empty' : 'ready';

  /*
   * The band.
   *
   * One tile per state, in the old console's order (等待中 → 运行中 → 已完成 → 错误), each
   * a toggle on the same filter the dropdown sets. A tile is a *count*, so a failed
   * state renders `-` rather than 0: "no completed pods" and "we could not count them"
   * are different answers, and 0 would claim the first.
   *
   * The total is not a fifth tile: the pager already states `共 N 条`, and a tile that
   * restates it would be the second place to look for the same number.
   */
  const countState = counts.isPending ? 'loading' : counts.isError ? 'error' : 'ready';
  const band: StatisticItem[] = POD_STATUS_ORDER.map((status) => {
    const value = counts.data?.[status];
    const selected = statusFilter === status;
    return {
      key: status,
      label: podStatusText(t, status),
      value: value === undefined ? '-' : value,
      state: countState,
      tone: status === 'error' ? 'danger' : status === 'waiting' ? 'warning' : status === 'running' ? 'success' : 'neutral',
      icon: <Icon name={POD_STATUS_ICONS[status]} size={40} />,
      onSelect: () => {
        setStatusFilter(selected ? '' : status);
        list.setPage(1);
      },
      selected,
      selectHint: t('cluster.pods.stats.filterHint'),
    };
  });

  const schema = React.useMemo<ListSchema<WorkloadSummary>>(
    () => ({
      title: t('cluster.workloads.pods.title'),
      description: t('cluster.workloads.pods.description'),
      // Project + name: `kube-root-ca.crt`-style duplicates across projects are the
      // normal case on a cluster-wide list.
      rowKey: (row) => clusterProjectRowId(row),
      rowAttributes: (row) => ({ 'data-ai-row': row.name }),
      search: { placeholder: t('cluster.searchPlaceholder'), aiId: AI_ID + ':search' },
      /*
       * The project picker is a scope, not a field of a row, so it stays in the toolbar;
       * the status filter hangs on the status column's header, like the node list's
       * per-field filters. The band is the coarse version of the same status choice, and
       * both write the same state.
       */
      filters: [projectFilterControl, statusFilterControl(t)],
      refresh: listRefresh.refresh,
      sortableKeys: ['name', 'createTime'],
      // Third click of the header cycle returns to the page's default order;
      // a server list must send a sort key, so "off" cannot be absent.
      sortFallback: list.sortFallback,
      sortAiPrefix: AI_ID,
      sort: { key: list.sortBy, order: list.order },
      // Only the identity column is permanent; every other column can be hidden.
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: AI_ID + ':columns' },
      columns: [
        {
          key: 'name',
          title: t('cluster.column.name'),
          /* Pinned: the row's identity, kept in place while the other columns scroll. */
          width: 220,
          pin: 'start',
          render: (row) => {
            const workspace = workspaceOf.get(row.namespace) ?? 'public';
            return (
              <span className="flex min-w-0 flex-col">
                <a
                  href={projectObjectUrl({
                    cluster,
                    workspace,
                    namespace: row.namespace,
                    page: 'pods',
                    name: row.name,
                  })}
                  className="truncate font-medium text-ai-link hover:underline"
                  title={row.name}
                  {...actionProps(`${AI_ID}:name:${row.name}`)}
                >
                  {row.name}
                </a>
                {/* The kubectl reason under the name, as the old list printed it: a
                    waiting pod and a waiting-because-the-image-is-wrong pod read the
                    same without it. Dropped when it only repeats the phase. */}
                {row.statusReason ? (
                  <span className="truncate text-[11px] text-ai-fg-muted" data-ai-id={`${AI_ID}:reason:${row.name}`} title={row.statusReason}>
                    {row.statusReason}
                  </span>
                ) : null}
              </span>
            );
          },
        },
        {
          key: 'namespace',
          hideable: true,
          title: t('cluster.workloads.column.project'),
          width: 170,
          hideBelow: 'md',
          render: (row) => <span className="truncate text-ai-fg-secondary">{row.namespace || '-'}</span>,
        },
        {
          key: 'status',
          hideable: true,
          title: t('cluster.column.status'),
          width: 120,
          hint: t('workloads.hint.status.pod'),
          hintLabel: t('cluster.column.status'),
          /*
           * The badge shows the four-state classification, which is what the filter
           * compares. `status` (the client's three-state `running|waiting|terminated`)
           * would print 「已终止」 on a row that the 「已完成」 filter selects, and the
           * reader would conclude the filter is broken.
           *
           * A waiting badge carries an information control: the old list's status cell is
           * a `StatusReason`, and its tooltip is the pod's own condition list — the
           * answer to 「为什么还没就绪」 that the phase alone cannot give.
           */
          render: (row) => (
            <span className="flex min-w-0 flex-col items-start gap-0.5">
              <span className="flex min-w-0 items-center gap-1">
                <Badge tone={statusTone(row.statusType)} data-ai-id={`${AI_ID}:status:${row.name}`}>
                  {podStatusText(t, row.statusType)}
                </Badge>
                {row.statusType === 'waiting' && (row.podConditions?.length ?? 0) > 0 ? (
                  <PodConditionsTip conditions={row.podConditions ?? []} name={row.name} />
                ) : null}
              </span>
            </span>
          ),
        },
        {
          key: 'node',
          hideable: true,
          title: t('workloads.field.node'),
          width: 170,
          hideBelow: 'lg',
          /*
           * Two lines, the old cell's shape: the node name (a link into that node's
           * page) and its IP underneath. The IP is what tells two same-prefixed nodes
           * apart in a conversation about a specific pod.
           */
          render: (row) =>
            row.node ? (
              <a
                href={`/kube-frontend/clusters/${encodeURIComponent(cluster)}/nodes/${encodeURIComponent(row.node)}`}
                className="flex min-w-0 flex-col text-ai-link hover:underline"
                data-ai-id={`${AI_ID}:node:${row.name}`}
                title={row.nodeIP ? `${row.node} (${row.nodeIP})` : row.node}
              >
                <span className="truncate">{row.node}</span>
                {row.nodeIP ? <span className="truncate font-mono text-[11px] text-ai-fg-muted">{row.nodeIP}</span> : null}
              </a>
            ) : (
              <span className="text-ai-fg-muted">-</span>
            ),
        },
        {
          key: 'podIP',
          hideable: true,
          title: t('workloads.field.podIP'),
          width: 130,
          hideBelow: 'xl',
          render: (row) => <span className="truncate font-mono text-[11px] text-ai-fg-muted">{row.podIP || '-'}</span>,
        },
        {
          key: 'limits',
          hideable: true,
          title: t('workloads.field.limits'),
          width: 170,
          hideBelow: 'xl',
          hint: t('cluster.pods.hint.limits'),
          hintLabel: t('workloads.field.limits'),
          render: (row) => <ResourceCell lines={row.limits} name={row.name} kind="limits" />,
        },
        {
          key: 'requests',
          hideable: true,
          title: t('workloads.field.requests'),
          width: 170,
          hideBelow: 'xl',
          hint: t('cluster.pods.hint.requests'),
          hintLabel: t('workloads.field.requests'),
          render: (row) => <ResourceCell lines={row.requests} name={row.name} kind="requests" />,
        },
        {
          key: 'createTime',
          hideable: true,
          title: t('cluster.column.createdAt'),
          width: 160,
          hideBelow: 'xl',
          render: (row) => <span className="tabular-nums text-ai-fg-muted">{formatTimestamp(row.createdAt)}</span>,
        },
      ],
      /*
       * Selection exists for one operation: 批量删除.
       *
       * The old cluster list offers a bulk delete on every selected row, and it is a
       * real need here — a crashed rollout leaves a dozen pods to clear at once. The
       * confirmation is the shared typed-name dialog, which asks for the names rather
       * than a count.
       */
      selection: 'multiple',
      selectAiId: `${AI_ID}:select`,
      actions: [
        {
          key: 'bulk-delete',
          label: t('cluster.workloads.action.bulkDelete'),
          tone: 'danger' as const,
          aiId: `${AI_ID}:bulk-delete`,
          aiNeeds: [`${AI_ID}:row-select`],
        },
      ],
      /*
       * Row actions, in the old console's order: 编辑 YAML then 删除.
       *
       * A pod's spec is mostly immutable, so the old list does not offer 编辑信息 — only
       * the YAML editor (which can still change labels, annotations and the image) and
       * delete. Both are omitted on a federated pod: it is a projection of the control
       * plane, and editing or deleting it here is silently reverted.
       */
      rowActions: [
        { key: 'editYaml', label: t('resource.action.editYaml'), visible: (row) => !row.federated },
        { key: 'delete', label: t('common.delete'), tone: 'danger' as const, visible: (row) => !row.federated },
      ],
      empty: { title: t('cluster.workloads.pods.empty'), description: t('cluster.workloads.emptyDescription') },
      // A narrowed list says "nothing matches"; the band's own filter counts as narrowing,
      // because the reader picked it and needs a way back. A project scope alone does not:
      // an empty project is a real, different answer.
      narrowed: Boolean(list.search) || Boolean(statusFilter),
      labels: {
        ...listRefresh.emptyLabels, ...listRefresh.filterLabels,
        selectAll: t('table.selectAll'),
        selectRow: (index) => t('table.selectRow', { index }),
        moreActions: t('table.moreActions'),
        previous: t('table.previous'),
        next: t('table.next'),
        selected: (count) => t('table.selectedCount', { count }),
        range: (from, to, count) => t('table.range', { from, to, total: count }),
        goToPage: t('table.goToPage'),
        jumpTo: t('table.jumpTo'),
        pageSize: t('table.pageSize'),
        pageSizeSuffix: t('table.pageSizeSuffix'),
      },
      pagination: { page: list.page, pageSize: list.pageSize, pageSizeOptions: [...PAGE_SIZES], total },
    }),
    [cluster, list, listRefresh, projectFilterControl, statusFilter, t, total, workspaceOf],
  );

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility(AI_ID, columnKeys);

  if (state === 'error') {
    return (
      <AiSurface as="section" aiId={`${AI_ID}:surface`} state="error" className="min-w-0">
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId={`${AI_ID}:retry`} />
      </AiSurface>
    );
  }

  return (
    <AiSurface as="section" aiId={`${AI_ID}:surface`} state={state} aria-busy={query.isFetching} className="flex min-w-0 flex-col gap-4">
      {/*
       * The page's own heading, like the node list's.
       *
       * `ResourceList` draws its title at `text-base` under a page that already has an
       * `h1`; two headings of nearly the same weight made the reader wonder which one
       * named the page. The list keeps only its description.
       */}
      <header className="flex min-w-0 flex-col gap-1">
        <h1 className="text-lg font-semibold text-ai-fg">{t('cluster.workloads.pods.title')}</h1>
        <p className="text-xs text-ai-fg-muted">{t('cluster.workloads.pods.description')}</p>
      </header>

      <StatisticsGroup items={band} unknownLabel={t('node.list.unknown')} data-ai-id={`${AI_ID}:stats`} />
      {counts.isError ? (
        <div className="text-xs">
          <ResourceErrorPanel error={counts.error} onRetry={() => void counts.refetch()} retryAiId={`${AI_ID}:stats-retry`} />
        </div>
      ) : null}

      <ResourceList
        schema={{ ...schema, title: undefined, description: undefined }}
        rows={rows}
        {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
        onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
        loading={state === 'loading'}
        // Rows stay while a refetch runs, dimmed, so the reader keeps their place.
        refreshing={listRefresh.refreshing}
        searchValue={list.keyword}
        onSearchChange={list.setKeyword}
        onRefresh={listRefresh.onRefresh}
        filters={{ project: projectFilter, status: statusFilter }}
        onFiltersChange={(next) => {
          setProjectFilter(next['project'] ?? '');
          const value = next['status'] ?? '';
          setStatusFilter((POD_STATUS_ORDER as readonly string[]).includes(value) ? (value as PodStatusType) : '');
          list.setPage(1);
        }}
        selectedKeys={list.selected}
        onSelectionChange={list.setSelected}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onSortChange={(next: { key: string; order: SortOrder }) => {
          if (next) list.setSort(next);
        }}
        onAction={(action, row) => {
          if (!row) return;
          if (action === 'delete') return setDialog({ kind: 'delete', rows: [row] });
          if (action === 'editYaml') void openYaml(row);
        }}
        onBulkAction={(action, keys) => {
          if (action !== 'bulk-delete' || keys.length === 0) return;
          // The selection holds row keys (`ns/name`), so the rows themselves are the only
          // way back to each object's own namespace.
          setDialog({ kind: 'delete', rows: rows.filter((row) => keys.includes(clusterProjectRowId(row))) });
        }}
      />

      <MutationAlert error={update.error ?? remove.error} />

      {dialog.kind === 'loading' ? (
        <LoadingDialog open subject={dialog.subject} size="xl" title={t('resource.action.editYaml')} />
      ) : null}

      {dialog.kind === 'editYaml' ? (
        <YamlDialog
          open
          onOpenChange={(open) => !open && setDialog({ kind: 'none' })}
          initialYaml={toYaml(dialog.detail.raw)}
          lockName={dialog.detail.name}
          title={t('resource.action.editYaml')}
          submitLabel={t('common.confirm')}
          pending={update.isPending}
          onSubmit={async (object) => {
            await update.mutateAsync({ namespace: dialog.detail.namespace, body: object });
            setDialog({ kind: 'none' });
          }}
        />
      ) : null}

      {dialog.kind === 'delete' ? (
        <DeleteDialog
          open
          onOpenChange={(open) => !open && setDialog({ kind: 'none' })}
          names={dialog.rows.map((row) => row.name)}
          resource="pods"
          noun={t('cluster.workloads.pods.title')}
          pending={remove.isPending}
          onConfirm={async () => {
            /*
             * Grouped by project: one delete call per namespace, so a partial failure is
             * visible against the project that failed instead of being collapsed into one
             * opaque error. A cluster-wide delete has no single endpoint.
             */
            const byNamespace = new Map<string, string[]>();
            for (const row of dialog.rows) {
              const names = byNamespace.get(row.namespace) ?? [];
              names.push(row.name);
              byNamespace.set(row.namespace, names);
            }
            for (const [namespace, names] of byNamespace) {
              await remove.mutateAsync({ namespace, names });
            }
            list.setSelected([]);
            setDialog({ kind: 'none' });
          }}
        />
      ) : null}
    </AiSurface>
  );
}

/**
 * 资源上限 / 资源预留 的单元格.
 *
 * The old list printed one line per resource with its unit (`CPU：1 核`, `内存：1Gi`) and
 * `-` when no container declared anything of that kind. The lines come from
 * `podResourceLines`, so this cell and the pod detail page cannot disagree about the
 * arithmetic or the units.
 *
 * Each line carries its own handle: the column is one fact per row, but a reader (or an
 * automation) checking "is this pod sized at all" wants the specific resource, and a
 * cell-level handle cannot say which line it got.
 */
function ResourceCell({ lines, name, kind }: { lines: ResourceLine[] | undefined; name: string; kind: 'limits' | 'requests' }): React.ReactElement {
  const t = useT();
  const { kinds, loading } = useAcceleratorKinds();
  if (!lines || lines.length === 0) return <span className="text-ai-fg-muted">-</span>;
  /*
   * While the accelerator table is loading, an accelerator line renders a skeleton rather
   * than its raw key.
   *
   * The table is a separate read, and it resolves slower than the pod list; printing
   * `cambricon.com/mlu370: 2` for that moment and then swapping it for
   * 「MLU370 - Cambricon/寒武纪: 2 卡」 is a visible flip between two different answers for
   * the same cell. CPU and memory do not depend on the table, so they render immediately.
   */
  const unresolved = loading && lines.some((line) => (line.key ?? '').includes('/'));
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {lines.map((line) => {
        const key = line.key ?? line.resource;
        const isAccelerator = key.includes('/');
        if (isAccelerator && loading) {
          return <span key={key} className="h-3.5 w-24 animate-pulse rounded-ai-sm bg-ai-surface-3" aria-hidden="true" />;
        }
        return (
          <span
            key={key}
            className="truncate text-[11px] tabular-nums text-ai-fg-secondary"
            title={resourceLineTitle(line, kinds)}
            data-ai-id={`${AI_ID}:${kind}:${name}:${key}`}
          >
            {resourceLineText(line, t, kinds)}
          </span>
        );
      })}
      {unresolved && loading ? <span className="sr-only">{t('common.loading')}</span> : null}
    </span>
  );
}

/**
 * One resource line, unit included.
 *
 * The value alone (`CPU: 1`) leaves the reader guessing whether 1 means one core or one
 * milli-core, which is the exact ambiguity the old console avoided by printing 核/卡.
 * Memory and extended resources carry their unit inside the value already (`1Gi`, `2`),
 * so only CPU and accelerators need one appended.
 *
 * **Accelerators are resolved through the cluster's own `gpu.kinds`.** A raw key is not
 * readable (`cambricon.com/mlu370`), and the flattened form is not either (`mlu370: 2`
 * does not say "two cards"). The table also carries each kind's `memoryName` /
 * `vcoresName` and the memory unit, which is how a sub-resource like
 * `cambricon.com/mlu.smlu.vmemory` is reported as that card's memory instead of as a
 * second, unexplained number.
 */
function resourceLineText(line: ResourceLine, t: Translate, kinds: readonly AcceleratorKind[]): string {
  const key = line.key ?? line.resource;
  const kind = acceleratorByResource(kinds, key);
  if (kind) return `${shortKindName(kind)}: ${line.value} ${t('node.list.cards')}`;
  const sub = acceleratorForSubResource(kinds, key);
  if (sub) {
    // `%` is a share of the card (Cambricon's smlu memory), not a size — printing it with
    // 卡 or Gi would be a unit the API never claimed.
    const unit = sub.role === 'vcores' ? '%' : sub.kind.memoryUnit === '%' ? '%' : '';
    return `${shortKindName(sub.kind)} ${sub.role === 'memory' ? t('cluster.column.memory') : t('cluster.pods.vcores')}: ${line.value}${unit ? ` ${unit}` : ''}`;
  }
  if (key === 'cpu') return `${t('cluster.column.cpu')}: ${line.value} ${t('node.list.cores')}`;
  if (key === 'memory') return `${t('cluster.column.memory')}: ${line.value}`;
  // A vendor-prefixed key the cluster has no entry for: keep the whole key rather than a
  // truncated tail, because the prefix is the only part that says whose resource it is.
  return `${key.includes('/') ? key : displayResourceName(key)}: ${line.value}`;
}

/**
 * A card kind's short name, for a 140px table cell: the model alone, e.g. `MLU370`.
 *
 * The platform's `displayName` is `MLU370 - Cambricon/寒武纪` — a full sentence that the
 * node page can afford and a table cell cannot: at 140px it truncated to `MLU370 - Camb…`,
 * which reads like a broken string. Appending the vendor as 「型号（厂商）」 does not fit
 * either — `MLU370（寒武纪）: 2 卡` is longer than the value it qualifies.
 *
 * So the cell keeps the model and drops the vendor. That is a deliberate trade, not an
 * oversight: the resource column is narrow, and one card appears once per row, so the model
 * is enough to tell cards apart there. The vendor and the full `displayName` go in the
 * cell's `title`, where a reader who needs to know whose card it is can hover.
 *
 * `displayName` is `"<model> - <vendor>"`; a name without the separator is used whole.
 */
function shortKindName(kind: AcceleratorKind): string {
  return kind.displayName.split(' - ')[0] || kind.displayName;
}

/**
 * The full name for a resource line's `title`.
 *
 * The cell is shortened, so the tooltip is where the untruncated `displayName` (and the raw
 * resource key, which is what an operator pastes into a manifest) has to survive — this is
 * the only place the vendor is still spelled out.
 */
function resourceLineTitle(line: ResourceLine, kinds: readonly AcceleratorKind[]): string {
  const key = line.key ?? line.resource;
  const kind = acceleratorByResource(kinds, key) ?? acceleratorForSubResource(kinds, key)?.kind;
  return kind ? `${kind.displayName} (${key}): ${line.value}` : `${key}: ${line.value}`;
}

/**
 * The last segment of a resource key, for a key the cluster's table does not know.
 *
 * Only used as a fallback: an unknown vendor key keeps its full form in the cell, because
 * the prefix is the part that says whose resource it is. This helper exists so the
 * non-vendor spelling (`ephemeral-storage`) still reads as one short word.
 */
function displayResourceName(resource: string): string {
  const slash = resource.lastIndexOf('/');
  return slash >= 0 ? resource.slice(slash + 1) : resource;
}

/**
 * The pod's condition list, behind the status badge's information control.
 *
 * The old list's status cell is `StatusReason`: the badge, an information icon, and a
 * tooltip listing every condition with its verdict, reason and message. Without it a
 * 「等待中」 badge is the start of a question — "waiting for what" — and the answer lives
 * in `status.conditions`, which the list response already carries.
 *
 * Conditions come straight from `podConditions`, so this tooltip and the detail page's
 * 状态信息 cards read the same objects in the same order.
 */
function PodConditionsTip({ conditions, name }: { conditions: PodCondition[]; name: string }): React.ReactElement {
  const t = useT();
  return (
    <Tooltip
      content={
        <span className="flex flex-col gap-1.5" data-ai-id={`${AI_ID}:conditions-tip:${name}`}>
          <span className="font-medium">{t('workloads.pod.statusInfo')}</span>
          {conditions.map((condition) => {
            const met = condition.status === 'True';
            return (
              <span
                key={condition.type}
                className="flex flex-col gap-0.5 border-t border-current/25 pt-1.5 first:border-t-0 first:pt-0"
                data-ai-row={condition.type}
              >
                <span className="flex items-center gap-1">
                  <Icon name={met ? 'success' : 'exclamation'} size={12} />
                  {t(`workloads.pod.condition.${condition.type}` as never) || condition.type}
                </span>
                {condition.reason ? (
                  <span className="break-all opacity-75">{t('workloads.pod.conditionReason', { value: condition.reason })}</span>
                ) : null}
                {condition.message ? (
                  <span className="break-all opacity-75">{t('workloads.pod.conditionMessage', { value: condition.message })}</span>
                ) : null}
              </span>
            );
          })}
        </span>
      }
    >
      <span data-ai-id={`${AI_ID}:conditions:${name}`} className="cursor-help text-ai-fg-muted">
        <Icon name="information" size={12} />
      </span>
    </Tooltip>
  );
}

/**
 * A four-state value as a label.
 *
 * Goes through the shared `statusLabel` table rather than a local map: that table already
 * carries all four (`running` / `waiting` / `completed` / `error`), and a second copy here
 * is how the same state ends up reading 「运行中」 on one page and `running` on another
 * (guide pitfall 52).
 */
function podStatusText(t: Translate, status: PodStatusType | undefined): string {
  return status ? statusLabel(t as never, status) : '-';
}

/** Badge tone per four-state value, so 错误 is not painted like 运行中. */
function statusTone(status: PodStatusType | undefined): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'running') return 'success';
  if (status === 'waiting') return 'warning';
  if (status === 'error') return 'danger';
  return 'neutral';
}

/** One glyph per state, so the band is scannable without reading four words. */
const POD_STATUS_ICONS: Record<PodStatusType, 'clock' | 'pod' | 'success' | 'error'> = {
  waiting: 'clock',
  running: 'pod',
  completed: 'success',
  error: 'error',
};

/**
 * The status filter, attached to the status column's header.
 *
 * Built as a function rather than a hook so it can live beside the schema it feeds: it
 * needs nothing but `t`, and the option values are this client's four-state vocabulary —
 * the same table `statusCounts` sends to the server.
 */
function statusFilterControl(
  t: Translate,
): { key: string; column: string; title: string; allLabel: string; options: Array<{ value: string; label: string }>; aiId: string } {
  return {
    key: 'status',
    column: 'status',
    title: t('workloads.filter.statusLabel'),
    allLabel: t('workloads.filter.status'),
    // Ordered like the band, so the two controls read as one vocabulary.
    options: POD_STATUS_ORDER.map((status) => ({ value: status, label: podStatusText(t, status) })),
    aiId: AI_ID + ':filter:status',
  };
}
