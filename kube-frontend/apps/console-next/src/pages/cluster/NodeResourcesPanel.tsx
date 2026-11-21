import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { nodeResourcesApi, type NodePodContainer, type NodePodRow, type NodePodUsage } from '@kube-ai-hub/api-client';
import { ResourceList, Badge, Button, type ListSchema } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { useResourceListState } from '@/components/resource/useResourceListState';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatAge, formatDuration, formatTimestamp } from '@/lib/time';
import { eventReasonText, eventTypeLabel, statusLabel } from '@/lib/status';
import { formatCpuCores, formatMetricBytes } from '@/lib/metrics';
import { useClusterProjectIndex } from './useClusterProjectIndex';
import { useClusterReady } from './useClusterReady';
import { NotReadyBody } from './ClusterNotReadyPanel';
import { NodePodContainersDialog } from './NodePodContainersDialog';

type NodeEvent = Awaited<ReturnType<ReturnType<typeof nodeResourcesApi>['events']>>[number];
type Row = NodePodRow | NodeEvent;

/**
 * The node detail's 容器组 and 事件 tabs.
 *
 * 容器组 is the one list the old console rendered as **cards** rather than a table
 * (`components/Cards/Pods`), and the card carried four things a plain name/status table
 * loses: the pod IP, a container counter, a per-pod CPU/memory reading, and an expandable
 * container list. 2026-11-21 the tab was found rendering only 名称 / 项目 / 状态 — the
 * data was already in the response (`WorkloadSummary.podIP`, and the pod object behind
 * it), so this is a rendering gap rather than a missing read.
 *
 * Column order follows the card's reading order: 名称 → 项目 → 状态 → IP → CPU → 内存 →
 * 容器. 项目 stays because a node runs pods from several projects, and it is what the tab
 * had before the fix.
 */
export function NodeResourcesPanel({ cluster, node, kind }: { cluster: string; node: string; kind: 'pods' | 'events' }): React.ReactElement {
  const t = useT();
  const workspaceOf = useClusterProjectIndex(cluster);
  const readiness = useClusterReady(cluster);
  const list = useResourceListState<'name'>({ defaultSortBy: 'name', resetOn: [cluster, node, kind] });
  const [containersFor, setContainersFor] = React.useState<NodePodRow | null>(null);

  const query = useQuery<Row[]>({
    queryKey: ['node-resources', cluster, node, kind],
    /*
     * Not gated on readiness: a disabled query sits in `isPending` forever, which
     * renders as a table that is still loading rather than as an answer. Letting it
     * run costs one request and lets the response speak — a not-ready cluster answers
     * 500 with "cluster x is not ready", which the error panel shows with a retry,
     * while a member cluster that answers 200-with-empty is caught by the notice
     * above. Both are visible; neither is a silent spinner.
     */
    queryFn: ({ signal }) => kind === 'pods' ? nodeResourcesApi(api).pods({ cluster, node, signal }) : nodeResourcesApi(api).events({ cluster, node, signal }),
  });

  /*
   * CPU/内存 are a **second** read, and its failure must not take the list down: a
   * cluster without a monitoring backend still has pods, and hiding them because a
   * metric is missing would be the "read failed looks like nothing" mistake in reverse.
   * `undefined` therefore means "unreported" and renders `-`; only a real 0 is printed
   * as 0. Nothing is polled: this is a current-value read on a list that refreshes on
   * demand.
   */
  const metrics = useQuery<Record<string, NodePodUsage>>({
    queryKey: ['node-pod-metrics', cluster, node],
    queryFn: ({ signal }) => nodeResourcesApi(api).podMetrics({ cluster, node, signal }),
    enabled: kind === 'pods',
    staleTime: 30_000,
    retry: false,
  });

  const filtered = (query.data ?? []).filter((row) =>
    JSON.stringify(row).toLowerCase().includes(list.search.toLowerCase()));

  const usageOf = (row: NodePodRow): NodePodUsage | undefined =>
    metrics.data?.[`${row.namespace}/${row.name}`];

  const podColumns: ListSchema<Row>['columns'] = [
    { key: 'name', title: t('cluster.column.name'), render: (row) => {
      const pod = row as NodePodRow;
      const workspace = workspaceOf.get(pod.namespace) ?? 'public';
      return <a className="text-ai-link hover:underline"
        href={`/kube-frontend/${encodeURIComponent(workspace)}/clusters/${encodeURIComponent(cluster)}/projects/${encodeURIComponent(pod.namespace)}/pods/${encodeURIComponent(pod.name)}`}>{pod.name}</a>;
    } },
    { key: 'namespace', title: t('cluster.workloads.column.project') },
    {
      key: 'status',
      title: t('cluster.column.status'),
      render: (row) => {
        const pod = row as NodePodRow;
        return (
          <span className="flex min-w-0 flex-col gap-0.5">
            <Badge>{statusLabel(t, pod.status)}</Badge>
            {/* The old card printed the kubectl reason under the name; without it a
                waiting pod and a waiting-because-the-image-is-wrong pod look the same. */}
            {pod.statusReason ? (
              <span className="text-[11px] text-ai-fg-muted" data-ai-id="node-pods:status-reason">{pod.statusReason}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'podIP',
      title: t('workloads.field.podIP'),
      render: (row) => (
        <span className="font-mono text-[11px] tabular-nums text-ai-fg-secondary" data-ai-id="node-pods:pod-ip">
          {(row as NodePodRow).podIP || '-'}
        </span>
      ),
    },
    {
      key: 'cpu',
      title: t('cluster.column.cpu'),
      render: (row) => {
        const usage = usageOf(row as NodePodRow);
        // `-` for unreported, never 0: "idle" and "not collected" are different facts.
        const text = usage?.cpu === undefined ? '-' : formatCpuCores(usage.cpu, t('cluster.resourceMonitor.cores'));
        return <span className="tabular-nums text-ai-fg-secondary" data-ai-id="node-pods:cpu">{text}</span>;
      },
    },
    {
      key: 'memory',
      title: t('cluster.column.memory'),
      render: (row) => {
        const usage = usageOf(row as NodePodRow);
        const text = usage?.memory === undefined ? '-' : formatMetricBytes(usage.memory);
        return <span className="tabular-nums text-ai-fg-secondary" data-ai-id="node-pods:memory">{text}</span>;
      },
    },
    {
      key: 'containers',
      title: t('workloads.editSettings.container'),
      render: (row) => {
        const pod = row as NodePodRow;
        // A pod whose status has not been reported yet has no container statuses; the
        // counter would read 0/0, so say so instead of rendering a meaningless ratio.
        if (pod.totalContainers === 0) return <span className="text-ai-fg-muted">-</span>;
        return (
          <Button
            variant="ghost"
            size="sm"
            {...actionPropsFor(pod.name)}
            onClick={() => setContainersFor(pod)}
          >
            <span className="tabular-nums">{pod.readyContainers}/{pod.totalContainers}</span>
          </Button>
        );
      },
    },
  ];

  const schema: ListSchema<Row> = {
    title: t(kind === 'pods' ? 'cluster.workloads.pods.title' : 'node.detail.events'), description: '',
    rowKey: (row) => 'namespace' in row ? `${row.namespace}/${row.name}` : row.name,
    rowAttributes: (row) => ({ 'data-ai-row': row.name }),
    search: { placeholder: t('cluster.searchPlaceholder'), aiId: `node-${kind}:search` },
    refresh: { label: t('common.refresh'), aiId: `node-${kind}:refresh`, busy: query.isFetching },
    columns: kind === 'pods' ? podColumns : [
      /*
       * The old console's event card, column for column: 类型 / 原因 / 来源 / 消息,
       * plus one time column that carries both facts.
       *
       * 事件年龄 became 已发生时间 at the reader's request, and the repeat count moved
       * into the same cell rather than keeping a column of its own: an event's time and
       * "how many times" are read together ("3 分钟前 × 3"), and a separate 次数 column
       * spent a whole column on a number that is usually 1.
       */
      { key: 'type', title: t('cluster.column.status'), render: (row) => {
        // `Warning` is the only type that needs attention; `Normal` is the default.
        const type = (row as NodeEvent).type || '-';
        return <Badge tone={type === 'Warning' ? 'warning' : 'success'}>{eventTypeLabel(t, type)}</Badge>;
      } },
      { key: 'reason', title: t('node.event.reason'), render: (row) => {
        const reason = (row as NodeEvent).reason || '-';
        const readable = eventReasonText(t, reason);
        /*
         * Both spellings, not one.
         *
         * The sentence is what a reader can act on; the raw token is what they will
         * search for and what `kubectl describe` prints, so hiding it behind a tooltip
         * would break the comparison they are about to make. Two lines in one cell is
         * the cheapest way to keep both.
         *
         * An unknown reason shows only itself: a guessed sentence is worse than a
         * token the reader can look up.
         */
        if (!readable) return <span className="font-ai-mono text-[11px] text-ai-fg-secondary">{reason}</span>;
        return <span className="flex flex-col gap-0.5">
          <span className="text-ai-fg">{readable}</span>
          <span className="font-ai-mono text-[11px] text-ai-fg-muted">{reason}</span>
        </span>;
      } },
      { key: 'lastSeen', title: t('node.event.lastSeen'), render: (row) => {
        const event = row as NodeEvent;
        /*
         * The old console's `EventsMapper` shape, reproduced: one line when the event
         * fired once, two when it repeats —
         *
         *   3 分钟前
         *   3 分钟前（近 5 小时发生 7 次）
         *
         * The first line is "how long ago", the bracket is "over what span, how many
         * times". Reading them together is why the count belongs in this cell and not
         * in a column of its own: `× 7` beside a timestamp says nothing about whether
         * the seven happened in a minute or a week.
         *
         * `title` carries the absolute time of the last occurrence — the relative
         * wording is easier to scan, but "when exactly" still has to be reachable.
         */
        const last = formatAge(event.lastSeen, t);
        const span = event.count > 1
          ? formatDuration(event.firstSeen, t)
          : '';
        return <span className="flex flex-col" title={formatTimestamp(event.lastSeen)}>
          <span className="whitespace-nowrap">
            {event.count === 1 ? last
              : event.count === 2 ? t('node.event.ageTwice' as never, { lastTime: last, duration: span })
                : t('node.event.ageRepeated' as never, { lastTime: last, count: event.count, duration: span })}
          </span>
        </span>;
      } },
      { key: 'source', title: t('node.event.source'), render: (row) => {
        const source = (row as NodeEvent).source;
        return <span className="block max-w-56 truncate" title={source}>{source || '-'}</span>;
      } },
      { key: 'message', title: t('node.event.message') },
    ],
    empty: { title: t('common.empty'), description: t('node.resources.empty') },
    labels: { selectAll: t('table.selectAll'), selectRow: (index) => t('table.selectRow', { index }),
      moreActions: t('table.moreActions'), previous: t('table.previous'), next: t('table.next'),
      selected: (count) => t('table.selectedCount', { count }), pageSize: t('table.pageSize'), pageSizeSuffix: t('table.pageSizeSuffix'),
      // Without this the search box falls back to ai-kit's built-in wording, which
      // does not follow the language switcher. Named after the search target, like the
      // node list's "清除按名称或 IP 搜索", so the two read as one family.
      clearSearch: t('node.filter.clear', { title: t('cluster.searchPlaceholder') }) },
    pagination: { page: list.page, pageSize: list.pageSize, total: filtered.length, pageSizeOptions: [20, 50, 100] },
  };

  const containers: NodePodContainer[] = containersFor?.containers ?? [];

  return <div data-ai-id={`node-detail:${kind}`}>
    {readiness.notReady ? (
      /*
       * The same panel the cluster layout shows, not a second wording: this page keeps
       * its own header and tabs, so it does not get the layout's early return, but the
       * situation is identical. An empty table here would claim this node has no
       * resources — a fact nobody checked while the cluster is down.
       */
      <NotReadyBody cluster={cluster} notReady message={readiness.message} showOverviewLink={false} />
    ) : query.isError ? <ResourceErrorPanel error={query.error} onRetry={() => void query.refetch()} retryAiId={`node-${kind}:retry`} /> :
      <>
        {/* The metrics read is its own failure: the rows are still true, so the table
            stays and only the two derived columns say why they are empty. */}
        {kind === 'pods' && metrics.isError ? (
          <p className="mb-2 text-xs text-ai-fg-muted" data-ai-id="node-pods:metrics-unavailable">
            {t('node.pods.metricsUnavailable')}
          </p>
        ) : null}
        <ResourceList schema={schema} rows={filtered.slice((list.page - 1) * list.pageSize, list.page * list.pageSize)}
          loading={query.isPending} searchValue={list.keyword} onSearchChange={list.setKeyword}
          refreshing={query.isFetching && !query.isPending}
          onPageChange={list.setPage} onPageSizeChange={list.setPageSize} onRefresh={() => void query.refetch()} />
      </>}
    <NodePodContainersDialog
      open={containersFor !== null}
      onOpenChange={(open) => { if (!open) setContainersFor(null); }}
      podName={containersFor?.name ?? ''}
      containers={containers}
    />
  </div>;
}

/** Stable agent/test handle for the container counter, one per row. */
function actionPropsFor(podName: string): { 'data-ai-id': string } {
  return { 'data-ai-id': `node-pods:containers:${podName}` };
}
