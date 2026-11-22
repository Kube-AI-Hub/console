import { useQuery } from '@tanstack/react-query';
import { nodeListApi, type NodeListParams, type NodeScope, type NodeSummary, type NodeMetricValues } from '@kube-ai-hub/api-client';
import { api } from '@/api';

export function hasPendingMode(node: NodeSummary, now = Date.now()): boolean {
  const desiredTime = Date.parse(node.gpuModeDesired?.timestamp ?? node.gpuModeStatus?.timestamp ?? '');
  if (!Number.isFinite(desiredTime) || now - desiredTime > 300_000) return false;
  return node.gpuModeStatus?.status === 'in_progress' ||
    Boolean(node.gpuModeDesired && (!node.gpuModeStatus || Date.parse(node.gpuModeStatus.timestamp) < desiredTime));
}

export function useNodesList(params: NodeListParams) {
  return useQuery({
    queryKey: ['node-list', params.cluster, params.page, params.pageSize, params.sortBy, params.order,
      params.scope ?? 'regular', params.keyword, params.status, params.role, params.deviceVendors, params.xpuModel, params.labels],
    queryFn: ({ signal }) => nodeListApi(api).list({ ...params, signal }),
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === params.cluster ? previous : undefined,
    refetchInterval: (query) => query.state.data?.items.some((node) => hasPendingMode(node)) ? 3000 : false,
    retry: false,
  });
}

export function useNodesStats(cluster: string, scope: NodeScope = 'regular') {
  const stats = useQuery({ queryKey: ['node-list-stats', cluster, scope], queryFn: ({ signal }) => nodeListApi(api).stats({ cluster, scope, signal }), retry: false });
  /*
   * The control-plane count only exists for the regular list: every edge node is a
   * worker by definition, so the query is skipped rather than answered with a
   * guaranteed zero that a page might render as a real number.
   */
  const controlPlane = useQuery({
    queryKey: ['node-list-control-plane', cluster, scope],
    queryFn: ({ signal }) => nodeListApi(api).controlPlaneCount({ cluster, signal }),
    enabled: scope === 'regular',
    retry: false,
  });
  return { stats, controlPlane };
}

export function useNodesMetrics(cluster: string, names: string[]) {
  return useQuery({
    queryKey: ['node-list-metrics', cluster, names], enabled: names.length > 0, retry: false, staleTime: 30_000,
    queryFn: ({ signal }) => nodeListApi(api).metrics({ cluster, names, signal }),
  });
}

/**
 * NTP offsets for the given nodes.
 *
 * The names come from `useNodesStats` rather than from its own full read: the
 * statistics aggregation already walks every node, and reading them again just to
 * learn the names meant 34 KB per node for ~20 bytes of information.
 */
export function useNodesTime(cluster: string, names: string[]) {
  return useQuery({ queryKey: ['node-list-time', cluster, names], retry: false, staleTime: 30_000,
    enabled: names.length > 0,
    queryFn: ({ signal }) => nodeListApi(api).timeMetrics({ cluster, names, signal }) });
}

/*
 * The role and label filter options are not fetched here.
 *
 * They used to be: two `limit=-1` reads of every node, one per dropdown. A node is
 * ~34 KB (44 labels plus its whole status), so a 10000-node cluster meant 323 MiB of
 * JSON parsed on the main thread to produce two short lists. The server now aggregates
 * them in `GET /nodes/stats`, next to the counts it already computed from the same
 * objects — see `useNodesStats`.
 */

export function timeOffsets(values: Record<string, NodeMetricValues>): Record<string, { offset: number | undefined; synced: boolean | undefined }> {
  const times = Object.values(values).map((entry) => entry.node_time_seconds).filter((value): value is number => value !== undefined && Number.isFinite(value)).sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  const median = times.length === 0 ? undefined : times.length % 2 ? times[middle]! : (times[middle - 1]! + times[middle]!) / 2;
  return Object.fromEntries(Object.entries(values).map(([name, entry]) => [name, {
    offset: median === undefined || entry.node_time_seconds === undefined ? undefined : Math.round(entry.node_time_seconds - median),
    synced: entry.node_timex_sync_status === 1 ? true : entry.node_timex_sync_status === 0 ? false : undefined,
  }]));
}
