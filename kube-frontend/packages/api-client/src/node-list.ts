import type { Client } from './client';
import { clusterScoped } from './paths';
import { toNodeSummary } from './storage';
import type { KubeObject } from './resources';

const NODE_SELECTOR = '!node-role.kubernetes.io/edge';
// The member-cluster segment goes before the group: see `clusterScoped` in ./paths.
const base = (cluster: string) => clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', cluster, 'nodes');

export interface NodeListParams {
  cluster: string;
  page: number;
  pageSize: number;
  sortBy: 'name' | 'createTime';
  order: 'asc' | 'desc';
  keyword?: string;
  status?: string;
  role?: string;
  deviceVendors?: string[];
  xpuModel?: string;
  /**
   * Label pairs to narrow by, e.g. `['vgpu=off', 'vgpu=on', 'pool=a']`.
   *
   * A list rather than a ready-made selector so the OR/AND rule lives in one place
   * (`labelSelectorFor`) instead of in whichever page happens to build the string.
   */
  labels?: string[];
  signal?: AbortSignal;
}

/**
 * Turn selected label pairs into a Kubernetes selector.
 *
 * **Same key OR, different keys AND.** Picking `vgpu=off` and `vgpu=on` means "either
 * vGPU state" — an operator comparing two pools — while adding `pool=a` narrows to
 * pool a. Written as `key in (v1,v2)` for the same-key groups: repeating `key=v1,key=v2`
 * is an AND and can never match, which is the mistake this function exists to prevent.
 *
 * A key whose value is empty is a bare presence check (`key`), not `key=`, because the
 * latter is only valid for a label that really has an empty value.
 */
export function labelSelectorFor(pairs: ReadonlyArray<string>): string {
  const byKey = new Map<string, string[]>();
  for (const pair of pairs) {
    const raw = pair.trim();
    if (!raw) continue;
    const index = raw.indexOf('=');
    const key = index === -1 ? raw : raw.slice(0, index);
    const value = index === -1 ? '' : raw.slice(index + 1);
    const values = byKey.get(key) ?? [];
    if (!values.includes(value)) values.push(value);
    byKey.set(key, values);
  }
  const terms: string[] = [];
  for (const [key, values] of byKey) {
    // One value, and it is the empty string: the label only has to be present.
    if (values.length === 1 && values[0] === '') terms.push(key);
    else terms.push(`${key} in (${values.map((value) => value).join(',')})`);
  }
  return terms.join(',');
}

export interface NodeListStats {
  total: number;
  healthy: number;
  vendors: Array<{ vendor: string; count: number }>;
}

export const NODE_LIST_METRICS = [
  'node_gpu_utilisation', 'node_gpu_usage', 'node_gpu_total', 'node_gpu_allocated',
  'node_gpu_memory_utilisation', 'node_gpu_memory_usage', 'node_gpu_memory_total',
  'node_cpu_utilisation', 'node_cpu_usage', 'node_cpu_total',
  'node_memory_utilisation', 'node_memory_usage_wo_cache', 'node_memory_total',
  'node_pod_running_count', 'node_pod_quota',
] as const;

export type NodeMetricValues = Partial<Record<(typeof NODE_LIST_METRICS)[number] | 'node_time_seconds' | 'node_timex_sync_status', number>>;

/** Keep zero samples, discard missing/invalid samples, and never merge different nodes. */
export function toNodeMetrics(body: { results?: Array<{
  metric_name?: string; data?: { result?: Array<{ metric?: Record<string, string>; value?: [number, string] }> };
}> }): Record<string, NodeMetricValues> {
  const out: Record<string, NodeMetricValues> = {};
  for (const result of body.results ?? []) {
    if (!result.metric_name) continue;
    for (const sample of result.data?.result ?? []) {
      const node = sample.metric?.['node'];
      const raw = sample.value?.[1];
      if (!node || raw === undefined || raw.trim() === '') continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      (out[node] ??= {})[result.metric_name as keyof NodeMetricValues] = value;
    }
  }
  return out;
}

export function nodeListApi(client: Client) {
  async function metrics(cluster: string, names: string[], time: boolean, signal?: AbortSignal) {
    if (names.length === 0) return {};
    const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const body = await client.request<Parameters<typeof toNodeMetrics>[0]>(
      // Cluster in the path: a query parameter is ignored by the monitoring handler, which
      // would return the host cluster's nodes for a member cluster's page.
      clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', cluster, 'nodes'),
      {
        query: {
          limit: -1, last: true,
          metrics_filter: (time ? ['node_time_seconds', 'node_timex_sync_status'] : NODE_LIST_METRICS).map((metric) => `${metric}$`).join('|'),
          resources_filter: `^(?:${escaped.join('|')})$`,
        },
        ...(signal ? { signal } : {}),
      });
    return toNodeMetrics(body ?? {});
  }
  return {
    async list(params: NodeListParams) {
      const selectors = [NODE_SELECTOR];
      if (params.role === 'worker') selectors.push('!node-role.kubernetes.io/control-plane', '!node-role.kubernetes.io/master');
      const labels = params.labels?.length ? labelSelectorFor(params.labels) : '';
      if (labels) selectors.push(labels);
      const body = await client.request<{ items?: KubeObject[]; totalItems?: number; total_count?: number }>(base(params.cluster), {
        query: {
          page: params.page, limit: params.pageSize, sortBy: params.sortBy, ascending: params.order === 'asc',
          labelSelector: selectors.join(','),
          ...(params.keyword ? { name: params.keyword } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.role === 'master' ? { role: 'master' } : {}),
          ...(params.deviceVendors?.length ? { deviceVendor: params.deviceVendors.join(',') } : {}),
          ...(params.xpuModel ? { xpuModel: params.xpuModel } : {}),
        },
        ...(params.signal ? { signal: params.signal } : {}),
      });
      return { items: (body.items ?? []).map(toNodeSummary), total: Number(body.totalItems ?? body.total_count ?? 0) };
    },
    async get(params: { cluster: string; name: string; signal?: AbortSignal }) {
      const body = await client.request<KubeObject>(`${base(params.cluster)}/${encodeURIComponent(params.name)}`, {
        ...(params.signal ? { signal: params.signal } : {}),
      });
      return toNodeSummary(body);
    },
    async stats(params: { cluster: string; signal?: AbortSignal }): Promise<NodeListStats> {
      const body = await client.request<Record<string, number>>(`${base(params.cluster)}/stats`, {
        query: { labelSelector: NODE_SELECTOR }, ...(params.signal ? { signal: params.signal } : {}),
      });
      if (!Number.isFinite(body.total) || !Number.isFinite(body.healthy)) throw new Error('Invalid node statistics');
      return { total: body.total!, healthy: body.healthy!,
        vendors: Object.entries(body).filter(([key, value]) => !['total', 'healthy'].includes(key) && Number.isFinite(value))
          .map(([vendor, count]) => ({ vendor, count })).sort((a, b) => a.vendor.localeCompare(b.vendor)) };
    },
    async controlPlaneCount(params: { cluster: string; signal?: AbortSignal }): Promise<number> {
      const body = await client.request<{ totalItems?: number }>(base(params.cluster), {
        query: { role: 'master', labelSelector: NODE_SELECTOR, limit: 1, page: 1 },
        ...(params.signal ? { signal: params.signal } : {}),
      });
      if (!Number.isFinite(body.totalItems)) throw new Error('Invalid control-plane count');
      return body.totalItems!;
    },
    metrics: (params: { cluster: string; names: string[]; signal?: AbortSignal }) => metrics(params.cluster, params.names, false, params.signal),
    /**
     * Every role the cluster actually uses, with how many nodes carry it.
     *
     * The filter offers these rather than a hard-coded list: a cluster administrator
     * can label nodes with any role, and a filter that only knows the four roles this
     * console ships would leave their nodes unreachable from the dropdown.
     *
     * One `limit=-1` read, the same shape `timeMetrics` already makes — the API has
     * no role aggregate, and the alternative (a request per candidate role) is worse
     * on every count.
     */
    async roles(params: { cluster: string; signal?: AbortSignal }): Promise<Array<{ role: string; count: number }>> {
      const body = await client.request<{ items?: KubeObject[] }>(base(params.cluster), {
        query: { limit: -1, labelSelector: NODE_SELECTOR }, ...(params.signal ? { signal: params.signal } : {}),
      });
      const counts = new Map<string, number>();
      for (const item of body.items ?? []) {
        const labels = (item.metadata?.labels ?? {}) as Record<string, string>;
        for (const key of Object.keys(labels)) {
          if (!key.startsWith('node-role.kubernetes.io/')) continue;
          const role = key.slice('node-role.kubernetes.io/'.length);
          /*
           * Two exclusions, both because the filter already covers them:
           *
           * - `worker` is the default role and is an explicit filter value meaning
           *   "not control-plane", so counting the label would offer two ways to ask
           *   the same question.
           * - `control-plane` (and its pre-1.20 alias `master`) is what the `master`
           *   filter matches. Listing it separately put 「控制平面节点」and「控制平面」
           *   side by side, filtering identically.
           */
          if (!role || role === 'worker' || role === 'control-plane' || role === 'master') continue;
          counts.set(role, (counts.get(role) ?? 0) + 1);
        }
      }
      return [...counts.entries()].map(([role, count]) => ({ role, count })).sort((a, b) => a.role.localeCompare(b.role));
    },
    /**
     * The filter options a cluster's nodes imply: its roles and its label pairs.
     *
     * One `limit=-1` read for both. `roles()` already paid that cost on its own, and
     * the label filter needs the same rows — issuing two full reads of the same
     * collection to build one toolbar is the kind of waste that only shows up on a
     * cluster with hundreds of nodes.
     *
     * Labels are returned **unfiltered**: which of them are worth offering is a
     * display decision (`isClassificationLabel`), and the API layer has no business
     * knowing that `nvidia.com/gpu.product` is a driver fact rather than an
     * operator's classification.
     */
    async facets(params: { cluster: string; signal?: AbortSignal }): Promise<{
      roles: Array<{ role: string; count: number }>;
      labels: Array<{ key: string; value: string; count: number }>;
    }> {
      const body = await client.request<{ items?: KubeObject[] }>(base(params.cluster), {
        query: { limit: -1, labelSelector: NODE_SELECTOR }, ...(params.signal ? { signal: params.signal } : {}),
      });
      const roles = new Map<string, number>();
      const labels = new Map<string, { key: string; value: string; count: number }>();
      for (const item of body.items ?? []) {
        const nodeLabels = (item.metadata?.labels ?? {}) as Record<string, string>;
        for (const [key, value] of Object.entries(nodeLabels)) {
          if (key.startsWith('node-role.kubernetes.io/')) {
            const role = key.slice('node-role.kubernetes.io/'.length);
            if (!role || role === 'worker' || role === 'control-plane' || role === 'master') continue;
            roles.set(role, (roles.get(role) ?? 0) + 1);
            continue;
          }
          const pair = `${key}=${value}`;
          const entry = labels.get(pair);
          if (entry) entry.count += 1;
          else labels.set(pair, { key, value, count: 1 });
        }
      }
      return {
        roles: [...roles.entries()].map(([role, count]) => ({ role, count })).sort((a, b) => a.role.localeCompare(b.role)),
        labels: [...labels.values()].sort((a, b) => a.key.localeCompare(b.key) || a.value.localeCompare(b.value)),
      };
    },
    async timeMetrics(params: { cluster: string; signal?: AbortSignal }) {
      const body = await client.request<{ items?: KubeObject[] }>(base(params.cluster), {
        query: { limit: -1, labelSelector: NODE_SELECTOR }, ...(params.signal ? { signal: params.signal } : {}),
      });
      const names = (body.items ?? []).map((item) => String(item.metadata?.name ?? '')).filter(Boolean);
      return metrics(params.cluster, names, true, params.signal);
    },
  };
}
