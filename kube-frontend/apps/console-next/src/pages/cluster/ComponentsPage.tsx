import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  clusterApi,
  componentsApi,
  componentStatus,
  type ComponentStatus,
  type ComponentSummary,
} from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import {
  AiSurface,
  Badge,
  Icon,
  ResourceList,
  StatisticsGroup,
  type ListSchema,
  type SortOrder,
  type StatisticItem,
} from '@kube-ai-hub/ui';
import { useColumnVisibility } from '@/components/resource/useColumnVisibility';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatDuration, formatTimestamp } from '@/lib/time';
import { COMPONENT_GROUPS, groupInstalled, groupLabelKey } from './componentGroups';
import { useListRefresh } from '@/components/resource/useListRefresh';

/**
 * 系统组件.
 *
 * The platform's own components and how many of their backends are healthy. The old
 * console opens with a row of **module buttons** — AI管理平台 12 / Kubernetes 6 /
 * 监控 10 / 日志 9 / DevOps 6 — and shows one module's cards at a time; this page keeps
 * that entry point as a statistics band (the shape the project list already uses) and
 * puts the components themselves in one sortable table.
 *
 * The endpoint returns a bare array rather than the usual `{ items }` envelope — see
 * `componentsApi` — which is why this page does not use `resourceApi`.
 */
/** Page sizes the old console offered (`PAGESIZE_OPTION`): 10/20/50/100. */
const PAGE_SIZES = [10, 20, 50, 100] as const;

export interface ComponentsPageProps {
  cluster: string;
  initialType?: string;
}

/** A group's name: a locale key for the platform modules, a literal for the products. */
function groupName(t: ReturnType<typeof useT>, key: string): string {
  const group = COMPONENT_GROUPS.find((entry) => entry.key === key);
  if (!group) return key;
  const labelKey = groupLabelKey(group);
  return labelKey ? t(labelKey) : group.label;
}

export function ComponentsPage({ cluster, initialType = '' }: ComponentsPageProps): React.ReactElement {
  const t = useT();
  const [type, setType] = React.useState(initialType);
  React.useEffect(() => setType(initialType), [initialType, cluster]);
  // Default to health so a broken component is not buried among 49 rows; the sort
  // control then works like everywhere else.
  const list = useResourceListState<'name' | 'createTime' | 'health' | 'uptime'>({ defaultSortBy: 'health', defaultOrder: 'asc', resetOn: [cluster] });
  /* 每页档位 (old console's PAGESIZE_OPTION): the list is client-side, so the slice is here. */
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  const query = useQuery({
    queryKey: ['components', cluster],
    queryFn: ({ signal }) => componentsApi(apiClient).list({ cluster, signal }),
  });

  /*
   * Which optional modules are installed.
   *
   * `status.configz` decides whether a group is offered at all: the old page hid the
   * 服务网格 button when `servicemesh` was off (`ServiceComponents/index.jsx`), and this
   * cluster reports `servicemesh: false`. Reading the cluster object shares the overview
   * page's query key, so the switch costs no extra request there; a failed read leaves
   * the list unknown, and an unknown module is never treated as "not installed".
   */
  const clusterDetail = useQuery({
    queryKey: ['cluster-detail', cluster],
    queryFn: ({ signal }) => clusterApi(apiClient).get({ cluster, signal }),
    staleTime: 60_000,
    retry: false,
  });
  const enabledModules = React.useMemo(
    () => clusterDetail.data?.modules.filter((module) => module.enabled).map((module) => module.key),
    [clusterDetail.data],
  );

  const all = query.data?.items ?? [];
  const groups = React.useMemo(
    () => COMPONENT_GROUPS.filter((group) => groupInstalled(group, enabledModules)),
    [enabledModules],
  );
  const group = groups.find((entry) => entry.key === type);
  const grouped = group ? all.filter((row) => row.namespace === group.namespace) : all;
  const keyword = list.search.trim().toLowerCase();
  const filtered = keyword ? grouped.filter((row) => row.name.toLowerCase().includes(keyword)) : grouped;
  /*
   * Ordered by whatever the sort control says, and the control starts on health so the
   * one broken component is not buried among the rest.
   *
   * `stopped` (no backends) sorts before `warning`: a component with nothing serving it
   * is the more urgent of the two, and the old page's own ordering put the stopped ones
   * first because it rendered the exception count.
   */
  const rows = React.useMemo(() => {
    const items = [...filtered];
    const direction = list.order === 'asc' ? 1 : -1;
    /*
     * 异常 first, then 已停止, then 健康.
     *
     * A stopped component is not a fault: the platform lets a component be down on
     * purpose (`gpu-dcgm-exporter` on a cluster without NVIDIA cards, `hami-scheduler`
     * before the first GPU pod). It therefore sorts **after** 异常 — the reader's first
     * question is "is anything broken", and a deliberately stopped component would
     * otherwise sit above the one that is.
     */
    const rank: Record<ComponentStatus, number> = { warning: 0, stopped: 1, healthy: 2 };
    return items.sort((a, b) => {
      if (list.sortBy === 'health') return (rank[componentStatus(a)] - rank[componentStatus(b)]) * direction || a.name.localeCompare(b.name);
      if (list.sortBy === 'uptime') return a.startedAt.localeCompare(b.startedAt) * direction;
      if (list.sortBy === 'createTime') return a.createdAt.localeCompare(b.createdAt) * direction;
      return a.name.localeCompare(b.name) * direction;
    });
  }, [filtered, list.sortBy, list.order]);
  const total = rows.length;
  const listRefresh = useListRefresh('components', query);

  /*
   * The band: one tile per installed group plus 全部组件.
   *
   * The number is the group's component count, and the tile carries the group's
   * **exception** count — the old page put exactly that number inside each module
   * button. Only `warning` counts: `stopped` is a permitted state, so counting it
   * would mark a healthy module as faulty (`ServiceComponents` → `exceptionCount`
   * increments on `getComponentStatus(...) === 'Warning'` and nothing else).
   */
  const summary: StatisticItem[] = React.useMemo(() => {
    const state: StatisticItem['state'] = query.isPending ? 'loading' : query.isError ? 'error' : 'ready';
    const counts = groups.map((entry) => {
      const members = all.filter((row) => row.namespace === entry.namespace);
      const unhealthy = members.filter((row) => componentStatus(row) === 'warning').length;
      return { group: entry, count: members.length, unhealthy };
    });
    return [
      {
        key: 'all',
        label: t('cluster.overview.allComponents'),
        value: all.length,
        state,
        icon: <Icon name="components" size={40} />,
        onSelect: () => { setType(''); list.setPage(1); },
        selected: !type,
        selectHint: t('cluster.components.filterHint'),
      },
      ...counts.map(({ group: entry, count, unhealthy }): StatisticItem => ({
        key: entry.key,
        /*
         * The unhealthy count rides **in the label**, the way the old page put a count
         * tag inside each module button — not as a second line under the value.
         *
         * `description` renders below the value, which made the two tiles with an
         * exception 75px tall beside 58px neighbours: a band whose members differ in
         * height reads as two different kinds of tile. The label row keeps one line.
         */
        label: (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{groupName(t, entry.key)}</span>
            {unhealthy > 0 ? (
              /*
               * Plain text, not a `Badge`.
               *
               * A pill is 20px tall (`py-0.5` + `leading-4` + border radius), so the
               * two tiles that had one measured 62px against 58px neighbours: a band
               * whose members differ in height reads as two kinds of tile. The count
               * still has to stand out, so it takes the danger colour and stays on the
               * label's own line box.
               */
              <span className="shrink-0 text-[11px] font-medium tabular-nums text-ai-danger"
                data-ai-id={`components:stats:unhealthy:${entry.key}`}>
                {t('cluster.components.unhealthyShort', { count: unhealthy })}
              </span>
            ) : null}
          </span>
        ),
        value: count,
        state,
        icon: <Icon name={groupIcon(entry.key)} size={40} />,
        onSelect: () => { setType(entry.key); list.setPage(1); },
        selected: type === entry.key,
        selectHint: t('cluster.components.filterHint'),
        ...(unhealthy > 0 ? { tone: 'danger' as const, tooltip: t('cluster.components.unhealthyCount', { count: unhealthy }) } : {}),
      })),
    ];
  }, [all, groups, query.isError, query.isPending, t, type]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const schema = React.useMemo<ListSchema<ComponentSummary>>(
    () => ({
      title: t('cluster.components.title'),
      refresh: listRefresh.refresh,
      description: t('cluster.components.description'),
      rowKey: 'name',
      rowAttributes: (row) => ({ 'data-ai-row': row.name }),
      search: { placeholder: t('cluster.searchPlaceholder'), aiId: 'components:search' },
      sortableKeys: ['name', 'health', 'uptime'],
      // Third click of the header cycle returns to the page's default order;
      // a server list must send a sort key, so "off" cannot be absent.
      sortFallback: list.sortFallback,
      sortAiPrefix: 'components',
      sort: { key: list.sortBy, order: list.order },
      columnVisibility: { label: t('node.list.columns'), resetLabel: t('node.list.resetColumns'), aiId: 'components:columns' },
      columns: [
        {
          key: 'name',
          title: t('cluster.column.name'),
          /* Pinned: the row's identity, kept in place while the other columns scroll. */
          width: 260,
          pin: 'start',
          render: (row) => (
            <span className="flex min-w-0 flex-col" {...actionProps(`components:name:${row.name}`)}>
              <Link
                to="/kube-frontend/clusters/$cluster/components/$name"
                params={{ cluster, name: row.name }}
                className="inline-flex min-h-6 items-center truncate font-medium text-ai-link hover:underline"
                data-ai-id={`components:link:${row.name}`}
              >
                {row.name}
              </Link>
              {/*
                * The namespace, not the group's display name: it is what `kubectl get
                * svc -n …` takes, and it is the only field that tells two same-named
                * components on different installs apart.
                */}
              <span className="truncate text-[11px] text-ai-fg-muted" data-ai-id={`components:namespace:${row.name}`}>
                {row.namespace || '-'}
              </span>
            </span>
          ),
        },
        {
          key: 'status',
          hideable: true,
          title: t('cluster.column.status'),
          width: 120,
          render: (row) => {
            const health = componentStatus(row);
            /*
             * 已停止 is **neutral**, not danger.
             *
             * A component may be stopped on purpose (a GPU exporter on a cluster with
             * no GPUs, a scheduler before the first accelerated pod), so painting it
             * red reports a fault that is not there. The old console's indicator used
             * the grey "stopped" tone for it and reserved the warning colour for
             * `Warning`; only the latter counts as an exception.
             */
            return (
              <span data-ai-id={`components:status:${row.name}`} data-ai-status={health}>
                <Badge tone={health === 'healthy' ? 'success' : health === 'warning' ? 'warning' : 'neutral'}>
                  {t(`cluster.components.status.${health}` as 'cluster.components.status.healthy')}
                </Badge>
              </span>
            );
          },
        },
        {
          key: 'health',
          hideable: true,
          title: t('cluster.components.health'),
          width: 130,
          render: (row) => (
            /*
             * Same rule as the status column: no backends is neutral, and only a
             * partial backend count is a fault. `0/0` would read as a broken ratio, so
             * the cell says 无后端 in the neutral tone the status column uses.
             */
            <Badge
              data-ai-id={`components:health:${row.name}`}
              tone={row.total === 0 ? 'neutral' : row.up ? 'success' : 'danger'}
            >
              {row.total === 0 ? t('cluster.components.noBackends') : `${row.healthy}/${row.total}`}
            </Badge>
          ),
        },
        {
          /*
           * 运行时间, the old card's last column.
           *
           * It is a **duration**, not the start time: the old card printed `6 天` for a
           * component that had been up six days, and "how long has this been running"
           * is the question a restart answers. The absolute timestamp is a separate,
           * hideable column rather than a second line here, because the two are read
           * for different purposes (uptime for "is this fresh", timestamp for "when").
           */
          key: 'uptime',
          hideable: true,
          title: t('cluster.components.uptime'),
          width: 130,
          render: (row) => (
            <span className="tabular-nums text-ai-fg-secondary" data-ai-id={`components:uptime:${row.name}`} title={row.startedAt ? formatTimestamp(row.startedAt) : undefined}>
              {row.startedAt ? formatDuration(row.startedAt, t) : '-'}
            </span>
          ),
        },
        {
          key: 'startedAt',
          hideable: true,
          title: t('cluster.components.startedAt'),
          width: 170,
          hideBelow: 'md',
          render: (row) => <span className="tabular-nums text-ai-fg-muted" data-ai-id={`components:started:${row.name}`}>{row.startedAt ? formatTimestamp(row.startedAt) : '-'}</span>,
        },
      ],
      rowActions: [],
      empty: { title: t('cluster.components.emptyTitle'), description: t('cluster.components.emptyDescription') },
      // A group with no components is not "the platform has none": the empty state has
      // to say which question came back empty.
      narrowed: Boolean(type || keyword),
      labels: {
        ...listRefresh.emptyLabels, ...listRefresh.filterLabels,
        selectAll: t('table.selectAll'),
        selectRow: (index) => t('table.selectRow', { index }),
        moreActions: t('table.moreActions'),
        previous: t('table.previous'),
        next: t('table.next'),
        selected: (count) => t('table.selectedCount', { count }),
      },
      pagination: { page: currentPage, pageSize, pageSizeOptions: [...PAGE_SIZES], total },
    }),
    [cluster, list.sortBy, list.order, listRefresh, pageSize, t, total, type, keyword],
  );

  const columnKeys = React.useMemo(() => schema.columns.map((column) => column.key), [schema]);
  const columnVisibility = useColumnVisibility('components', columnKeys);

  const state = query.isPending ? 'loading' : query.isError ? 'error' : rows.length === 0 ? 'empty' : 'ready';

  if (state === 'error') {
    return (
      <AiSurface as="section" aiId="components:surface" state="error" className="min-w-0">
        <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId="components:retry" />
      </AiSurface>
    );
  }

  return (
    <AiSurface as="section" aiId="components:surface" state={state} className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ai-fg">{t('cluster.components.title')}</h1>
          <p className="mt-1 text-xs text-ai-fg-muted">{t('cluster.components.description')}</p>
        </div>
      </header>
      <StatisticsGroup items={summary} unknownLabel={t('cluster.components.unknown')} data-ai-id="components:stats" />
      <ResourceList
        {...(columnVisibility.visibleColumnKeys ? { visibleColumnKeys: columnVisibility.visibleColumnKeys } : {})}
        onVisibleColumnsChange={columnVisibility.setVisibleColumnKeys}
        onRefresh={listRefresh.onRefresh}
        schema={schema}
        rows={pageRows}
        loading={state === 'loading'}

        // Rows stay while a refetch runs, dimmed, so the reader keeps their place
        // and the refresh button's spinner has something to explain.
        refreshing={listRefresh.refreshing}
        searchValue={list.keyword}
        onSearchChange={list.setKeyword}
        onPageChange={setPage}
        onPageSizeChange={(size: number) => {
          setPageSize(size);
          setPage(1);
        }}
        onSortChange={(next: { key: string; order: SortOrder }) => {
          if (next) list.setSort(next);
        }}
      />
    </AiSurface>
  );
}

/** The glyph beside a group's count, matching the overview's component entries. */
function groupIcon(key: string): 'kubeaihub' | 'kubernetes' | 'istio' | 'monitor' | 'log' | 'jenkins' {
  if (key === 'kubernetes') return 'kubernetes';
  if (key === 'istio') return 'istio';
  if (key === 'monitoring') return 'monitor';
  if (key === 'logging') return 'log';
  if (key === 'devops') return 'jenkins';
  return 'kubeaihub';
}
