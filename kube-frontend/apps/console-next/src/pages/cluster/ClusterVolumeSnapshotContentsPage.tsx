import * as React from 'react';
import { AiSurface, Badge, ResourceList, type ListSchema, type SortOrder } from '@kube-ai-hub/ui';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { useT } from '@/i18n';
import { formatTimestamp } from '@/lib/time';
import { statusLabel } from '@/lib/status';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { useListRefresh } from '@/components/resource/useListRefresh';
import { useSnapshotCrd, useVolumeSnapshotContents, type VolumeSnapshotContentRow } from './snapshotQueries';

/**
 * 集群级快照内容（VolumeSnapshotContent）.
 *
 * The third tab of 卷快照, and the only one that answers the storage side of "did the
 * snapshot actually get taken": the snapshot object is the API's record, the content
 * object holds the CSI driver's real handle and the restore size. The old console has
 * the same page under 存储 for the same reason — a snapshot stuck at 「就绪」 with no
 * content behind it is a driver problem, not a snapshot problem.
 *
 * Read-only, like the other two tabs: a content object is written by the CSI driver,
 * and a console that edited one would produce a snapshot the driver cannot restore.
 */
export interface ClusterVolumeSnapshotContentsPageProps {
  cluster: string;
}

/** Page sizes the old console offered (`PAGESIZE_OPTION`): 10/20/50/100. */
const PAGE_SIZES = [10, 20, 50, 100] as const;
const PAGE_SIZE = 20;
const AI_ID = 'cluster-snapshot-contents';

type SortKey = 'name' | 'createTime';

export function ClusterVolumeSnapshotContentsPage({
  cluster,
}: ClusterVolumeSnapshotContentsPageProps): React.ReactElement {
  const t = useT();
  const list = useResourceListState<SortKey>({ defaultSortBy: 'createTime', defaultOrder: 'desc', resetOn: [cluster], defaultPageSize: PAGE_SIZE });
  const crd = useSnapshotCrd(cluster);
  const installed = crd.data === true;
  const query = useVolumeSnapshotContents(
    {
      cluster,
      namespace: '',
      page: list.page,
      pageSize: list.pageSize,
      sortBy: list.sortBy,
      order: list.order,
      keyword: list.search,
    },
    installed,
  );

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const state =
    crd.isPending || (installed && query.isPending)
      ? 'loading'
      : crd.isError || query.isError
        ? 'error'
        : rows.length === 0
          ? 'empty'
          : 'ready';

  const retry = () => {
    void crd.refetch();
    if (installed) void query.refetch();
  };
  const listRefresh = useListRefresh('cluster-snapshot-contents', query);

  const schema = React.useMemo<ListSchema<VolumeSnapshotContentRow>>(
    () => ({
      title: t('cluster.snapshotContent.title'),
      refresh: listRefresh.refresh,
      description: t('cluster.snapshotContent.clusterDescription'),
      rowKey: 'name',
      rowAttributes: (row) => ({ 'data-ai-row': row.name }),
      search: { placeholder: t('cluster.searchPlaceholder'), aiId: AI_ID + ':search' },
      sortableKeys: ['name', 'createTime'],
      // Third click of the header cycle returns to the page's default order;
      // a server list must send a sort key, so "off" cannot be absent.
      sortFallback: list.sortFallback,
      sortAiPrefix: AI_ID,
      sort: { key: list.sortBy, order: list.order },
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'cluster-snapshot-contents:columns' },
      columns: [
        {
          key: 'name',
          title: t('storage.column.name'),
          /* Pinned: the row's identity, kept in place while the other columns scroll. */
          width: 260,
          pin: 'start',
          render: (row) => <span className="truncate font-mono text-[11px] font-medium text-ai-fg">{row.name}</span>,
        },
        {
          key: 'snapshotRef',
          hideable: true,
          title: t('cluster.snapshotContent.column.snapshot'),
          width: 240,
          render: (row) => <span className="truncate text-ai-fg-secondary" title={row.snapshotRef}>{row.snapshotRef || '-'}</span>,
        },
        {
          key: 'status',
          hideable: true,
          title: t('storage.column.status'),
          width: 130,
          render: (row) => <Badge tone={contentTone(row.status)}>{statusLabel(t, row.status)}</Badge>,
        },
        {
          key: 'capacity',
          hideable: true,
          title: t('storage.column.capacity'),
          width: 110,
          hideBelow: 'md',
          render: (row) => <span className="tabular-nums text-ai-fg-secondary">{row.capacity || '-'}</span>,
        },
        {
          key: 'snapshotClass',
          hideable: true,
          title: t('storage.field.snapshotClass'),
          width: 190,
          hideBelow: 'xl',
          render: (row) => <span className="truncate font-mono text-[11px] text-ai-fg-muted">{row.snapshotClass || '-'}</span>,
        },
        {
          key: 'deletionPolicy',
          hideable: true,
          title: t('cluster.snapshotContent.column.deletionPolicy'),
          width: 130,
          hideBelow: 'xl',
          render: (row) => <span className="text-ai-fg-secondary">{row.deletionPolicy || '-'}</span>,
        },
        {
          key: 'createTime',
          hideable: true,
          title: t('cluster.column.createdAt'),
          width: 170,
          hideBelow: 'xl',
          render: (row) => <span className="tabular-nums text-ai-fg-muted">{formatTimestamp(row.createdAt)}</span>,
        },
      ],
      empty: {
        title: t('cluster.snapshotContent.emptyTitle'),
        description: t('cluster.snapshotContent.emptyDescription'),
      },
      labels: {
        ...listRefresh.emptyLabels, ...listRefresh.filterLabels,
        selectAll: t('table.selectAll'),
        selectRow: (index) => t('table.selectRow', { index }),
        moreActions: t('table.moreActions'),
        previous: t('table.previous'),
        next: t('table.next'),
        selected: (count) => t('table.selectedCount', { count }),
      },
      pagination: { page: list.page, pageSize: list.pageSize, pageSizeOptions: [...PAGE_SIZES], total },
    }),
    [list, query.isFetching, t, total],
  );

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility('cluster-snapshot-contents', columnKeys);

  if (state === 'error') {
    return (
      <AiSurface as="section" aiId="cluster-snapshot-contents:surface" state="error" className="min-w-0">
        <ResourceErrorPanel error={crd.error ?? query.error} onRetry={retry} retryAiId={AI_ID + ':retry'} />
      </AiSurface>
    );
  }

  /*
   * The CRD is absent, not the data: say so before the list is attempted. An empty
   * table here would read as "no snapshot content exists", which points an operator
   * at the snapshots instead of at the missing snapshot controller.
   */
  if (crd.data === false) {
    return (
      <AiSurface as="section" aiId="cluster-snapshot-contents:surface" state="empty" className="min-w-0">
        <div className="rounded-ai-md border border-ai-line bg-ai-surface-2 p-6" data-ai-id="cluster-snapshot-contents:crd-missing">
          <h2 className="text-sm font-medium text-ai-fg">{t('storage.snapshots.crdMissingTitle')}</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-ai-fg-muted">{t('storage.snapshots.crdMissingDescription')}</p>
          <p className="mt-3 font-mono text-[11px] text-ai-fg-muted">snapshot.storage.k8s.io/v1</p>
        </div>
      </AiSurface>
    );
  }

  return (
    <AiSurface as="section" aiId="cluster-snapshot-contents:surface" state={state} className="min-w-0">
      <ResourceList
        {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
        onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
        schema={schema}
        onRefresh={listRefresh.onRefresh}
        rows={rows}
        loading={state === 'loading'}

        // Rows stay while a refetch runs, dimmed, so the reader keeps their place
        // and the refresh button's spinner has something to explain.
        refreshing={listRefresh.refreshing}
        searchValue={list.keyword}
        onSearchChange={list.setKeyword}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onSortChange={(next: { key: string; order: SortOrder }) => {
          if (next) list.setSort(next);
        }}
      />
    </AiSurface>
  );
}

/** Status → badge tone: only ready content is healthy. Same scale as the snapshot list. */
function contentTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'Ready') return 'success';
  if (status === 'Pending') return 'warning';
  if (status === 'Error') return 'danger';
  return 'neutral';
}
