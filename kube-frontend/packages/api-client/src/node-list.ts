import type { Client } from './client';
import { ApiError } from './errors';
import { clusterScoped } from './paths';
import { toNodeSummary } from './storage';
import type { KubeObject } from './resources';

/**
 * The old console's edge-runtime join endpoint.
 *
 * Not `/api/v1`: joining an edge node is a keadm bootstrap, not a Kubernetes object.
 * ks-apiserver proxies the whole `edgeruntime.kubesphere.io` group to the edge service,
 * and the route is a `GET` whose parameters are the request — the same shape the old
 * console used (`src/stores/edgenode.js`).
 */
const EDGE_JOIN_PATH = '/kapis/edgeruntime.kubesphere.io/v1alpha1/nodes/join';

const NODE_SELECTOR = '!node-role.kubernetes.io/edge';
const EDGE_SELECTOR = 'node-role.kubernetes.io/edge';
// The member-cluster segment goes before the group: see `clusterScoped` in ./paths.
const base = (cluster: string) => clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', cluster, 'nodes');

/**
 * Which half of the node collection a page reads.
 *
 * The two lists are the same kapis collection split by one label, so "edge or not"
 * is a parameter rather than a second endpoint: a server-side `edgeNodes` collection
 * would make "edge" a backend concept when it is only a node label. `regular` is the
 * default so every existing caller keeps the selector it had.
 */
export type NodeScope = 'regular' | 'edge';

const selectorFor = (scope: NodeScope | undefined): string => scope === 'edge' ? EDGE_SELECTOR : NODE_SELECTOR;

export interface NodeListParams {
  cluster: string;
  page: number;
  pageSize: number;
  sortBy: 'name' | 'createTime';
  order: 'asc' | 'desc';
  /** Defaults to `regular`; see `NodeScope`. */
  scope?: NodeScope;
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
  /**
   * Filter options the cluster's nodes imply, aggregated server-side.
   *
   * Built from the same `/stats` read as the counts: the alternative was a
   * `limit=-1` fetch of every node (34 KB each — 323 MiB at 10000 nodes) just to
   * populate two dropdowns. Absent when an older server does not send them, which is
   * why the callers treat `[]` and `undefined` the same.
   */
  roles: Array<{ role: string; count: number }>;
  labels: Array<{ key: string; value: string; count: number }>;
  /** Every node name the counts were computed from, for the per-node metrics reads. */
  names: string[];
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
      const selectors = [selectorFor(params.scope)];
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
    async stats(params: { cluster: string; scope?: NodeScope; signal?: AbortSignal }): Promise<NodeListStats> {
      const body = await client.request<Record<string, unknown>>(`${base(params.cluster)}/stats`, {
        query: { labelSelector: selectorFor(params.scope) }, ...(params.signal ? { signal: params.signal } : {}),
      });
      const numbers = body as Record<string, number>;
      if (!Number.isFinite(numbers.total) || !Number.isFinite(numbers.healthy)) throw new Error('Invalid node statistics');
      /*
       * The vendor counts are flat keys on the same object as the counts (`nvidia: 5`),
       * so the facet arrays are the only non-numeric keys to exclude. Reading the body
       * as `unknown` first is what lets both shapes live in one response without the
       * numeric walk tripping over an array.
       */
      return {
        total: numbers.total!, healthy: numbers.healthy!,
        vendors: Object.entries(numbers)
          .filter(([key, value]) => !['total', 'healthy', 'roles', 'labels'].includes(key) && Number.isFinite(value))
          .map(([vendor, count]) => ({ vendor, count: count as number }))
          .sort((a, b) => a.vendor.localeCompare(b.vendor)),
        roles: Array.isArray(body.roles)
          /*
           * Sorted here, like `vendors`: the endpoint returns the aggregate in whatever
           * order its map iterates, and the dropdown must not reshuffle between
           * refreshes. The page renders these in order, between its fixed `master` and
           * `worker` options.
           */
          ? (body.roles as Array<{ role: string; count: number }>)
            .filter((entry) => entry && typeof entry.role === 'string')
            .sort((a, b) => a.role.localeCompare(b.role))
          : [],
        labels: Array.isArray(body.labels) ? (body.labels as Array<{ key: string; value: string; count: number }>) : [],
        names: Array.isArray(body.names) ? (body.names as string[]) : [],
      };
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
    /*
     * NTP offsets for every node, keyed by the names `/stats` reports.
     *
     * This used to read every node (`limit=-1`) just to learn the names — 34 KB per
     * node to extract ~20 bytes. The names now arrive with the statistics aggregation,
     * which already walks the same objects.
     */
    async timeMetrics(params: { cluster: string; names: string[]; signal?: AbortSignal }) {
      return metrics(params.cluster, params.names, true, params.signal);
    },
  };
}

/** The edge service's answer: a command to run on the new machine, or why it refused. */
export interface EdgeNodeJoinResult {
  /** `Succeeded` / `Failure`, the old console's own success test. */
  status: string;
  /** The keadm command, on success. */
  command: string;
  /** The service's refusal sentence, e.g. `Node name sg in use`. */
  message: string;
}

/**
 * Join an edge node, or validate that the name and IP are free.
 *
 * **Success is the body's `status`, not the HTTP code.** The service answers
 * `{code: 200, status: "Succeeded", data: "<command>"}` for a valid request and
 * `{code: 400, status: "Failure", message: "Node name sg in use"}` for a refused one —
 * measured on B200 2026-11-22. The HTTP status happens to agree today, but the old
 * console read the body (`result.status === 'Failure'`) and this console must not
 * start inferring a different contract from the transport.
 *
 * Calling it with a name and IP already in use is how the old console *validated* the
 * form: the same request creates nothing until the returned command is run on the
 * machine, so a validation call is free of side effects. Verified: after a refused
 * call the node collection still held exactly the one existing edge node.
 */
export function edgeNodesWriteApi(client: Client) {
  return {
    async join(params: {
      cluster?: string;
      name: string;
      ip: string;
      /** Add `node-role.kubernetes.io/edge="":NoSchedule` to the new node. */
      defaultTaint?: boolean;
      signal?: AbortSignal;
    }): Promise<EdgeNodeJoinResult> {
      /*
       * The group is proxied per cluster by ks-apiserver, and the old console always
       * addressed it without a cluster segment. A member cluster is not a supported
       * target for a join (the edge service runs beside the host's cloudcore), so the
       * path stays host-only rather than pretending `clusters/<id>` works there.
       */
      const body = await client.request<{ status?: string; data?: unknown; message?: string }>(EDGE_JOIN_PATH, {
        query: {
          node_name: params.name,
          node_ip: params.ip,
          add_default_taint: params.defaultTaint !== false,
        },
        ...(params.signal ? { signal: params.signal } : {}),
      }).catch((error: unknown) => {
        /*
         * A refusal is an answer, not a transport failure.
         *
         * The service reports "name in use" / "IP in use" as `400` with a body whose
         * `message` is the only place the field is named. Letting the client turn that
         * into a thrown error would make the form show one generic failure for the two
         * cases it can fix inline. Anything that is not a 4xx still throws: a 5xx or a
         * network failure is not the reader's name to change.
         */
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return { status: 'Failure', message: error.message } as { status?: string; data?: unknown; message?: string };
        }
        throw error;
      });
      const status = String(body?.status ?? '');
      return {
        status,
        command: typeof body?.data === 'string' ? body.data : '',
        message: typeof body?.message === 'string' ? body.message : '',
      };
    },
  };
}
