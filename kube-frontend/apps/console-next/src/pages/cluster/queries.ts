import { useQuery } from '@tanstack/react-query';
import { clusterScoped,
  nodesApi,
  quantityToNumber,
  resourceApi,
  namespacesApi,
  usagePercent,
  type NodeSummary,
  type NamespaceSummary,
  type ResourceListParams,
} from '@kube-ai-hub/api-client';
import type { LocaleKey } from '@kube-ai-hub/locales';
import { api } from '@/api';

/** Cluster-console pages this area exposes so far. */
export type ClusterKind = 'nodes' | 'namespaces';

export function clusterKey(kind: ClusterKind, params: Omit<ResourceListParams, 'signal'>) {
  return ['cluster', kind, params.cluster, params.page, params.pageSize, params.sortBy, params.order, params.keyword] as const;
}

/**
 * One list query for both kinds.
 *
 * The branch sits inside the query function, not at the hook level: React needs the
 * same hooks in the same order on every render, so `kind === … ? useA() : useB()`
 * would be a latent rules-of-hooks bug.
 */
/**
 * Node usage, merged onto the node list.
 *
 * `metrics.k8s.io` provides current usage and `nodes` provides capacity; the list shows
 * a percentage of the two. Metrics may be unavailable (no metrics-server) — the caller
 * then renders `-` rather than a zero, which would read as "idle" instead of "unknown".
 */
export function useNodeUsage(cluster = 'host', enabled = true) {
  return useQuery({
    queryKey: ['node-metrics', cluster],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const body = await api.request<{ items?: Array<{ metadata?: { name?: string }; usage?: Record<string, string> }> }>(
        clusterScoped('/apis/metrics.k8s.io/v1beta1', cluster, 'nodes'),
        { signal },
      );
      const out: Record<string, { cpu?: string; memory?: string }> = {};
      for (const item of body?.items ?? []) {
        const name = item.metadata?.name;
        if (!name) continue;
        // Build the entry conditionally: with `exactOptionalPropertyTypes` an explicit
        // `undefined` is not the same as a missing key.
        const entry: { cpu?: string; memory?: string } = {};
        const cpu = item.usage?.['cpu'];
        const memory = item.usage?.['memory'];
        if (cpu !== undefined) entry.cpu = cpu;
        if (memory !== undefined) entry.memory = memory;
        out[name] = entry;
      }
      return out;
    },
  });
}

/**
 * Per-project Pod usage, aggregated from one metrics call.
 *
 * `metrics.k8s.io/pods` returns every pod in the cluster; grouping by namespace gives
 * the project rows without a request per project. The numbers are sums, not
 * percentages: a project has no fixed capacity to divide by.
 */
export interface ProjectUsage {
  /**
   * Distinct from `NamespaceSummary.cpu`, which holds a quota, not a measurement.
   * Reusing the same key made the spread below keep the namespace's own empty value.
   */
  cpuUsed: string;
  memoryUsed: string;
  /**
   * `undefined` while the project is absent from the metrics response.
   *
   * Spelled out rather than left as `number`: with `exactOptionalPropertyTypes` a
   * missing key and an explicit `undefined` are different types, and the merge below
   * produces the latter for a project the metrics server does not mention.
   */
  podCount: number | undefined;
  /**
   * GPU cards and GPU memory, absent when the project reports no series.
   *
   * Absent rather than `'0 卡'`: only one project on mlu370 holds a card, and claiming
   * the other 30 use zero would be a measurement nobody took.
   */
  gpuUsed?: string;
  gpuMemoryUsed?: string;
}

export function useProjectPods(cluster = 'host', enabled = true) {
  return useQuery({
    queryKey: ['project-pods', cluster],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      /*
       * A pod's usage sits under `containers[]`, not at the top level — unlike a node,
       * where `usage` is a sibling of `metadata`. Reading the node shape here returns
       * zeros for every project while the pod count stays correct, which is exactly how
       * this looked before it was fixed.
       */
      const body = await api.request<{
        items?: Array<{ metadata?: { namespace?: string }; containers?: Array<{ usage?: Record<string, string> }> }>;
      }>(clusterScoped('/apis/metrics.k8s.io/v1beta1', cluster, 'pods'), { signal });
      const out: Record<string, { cpuCores: number; memoryBytes: number; podCount: number }> = {};
      for (const item of body?.items ?? []) {
        const namespace = item.metadata?.namespace;
        if (!namespace) continue;
        const entry = out[namespace] ?? { cpuCores: 0, memoryBytes: 0, podCount: 0 };
        for (const container of item.containers ?? []) {
          entry.cpuCores += quantityToNumber(container.usage?.['cpu'] ?? '0');
          entry.memoryBytes += quantityToNumber(container.usage?.['memory'] ?? '0');
        }
        entry.podCount += 1;
        out[namespace] = entry;
      }
      return out;
    },
  });
}

/** Attach aggregated usage to project rows; rows without pods report zeros. */
export function withProjectUsage(
  rows: NamespaceSummary[],
  /**
   * `undefined` until the metrics list has arrived.
   *
   * Without this the rows carried `0` / `0` / `0` before the read finished, which says
   * "this project uses nothing and runs no pods" — a claim the data does not support.
   */
  usage: Record<string, { cpuCores: number; memoryBytes: number; podCount: number }> | undefined,
  /** The reader's word for a CPU core, so the cell reads `0.4 核` and not `0.4`. */
  coreUnit = '核',
): Array<NamespaceSummary & Partial<ProjectUsage>> {
  if (!usage) return rows;
  return rows.map((row) => {
    /*
     * A project absent from the metrics map has **no reported usage**, not zero.
     *
     * `metrics.k8s.io` lists the pods that exist right now; a project with no pods is
     * absent from it entirely. Reporting `0 容器组` for an empty project is right, but
     * reporting `0 核` for a project the metrics server never mentioned is a measurement
     * nobody took — and on mlu370 the two are indistinguishable in this response. The
     * old console printed `-` here (`getLastValue` defaults to `-`, not 0), so `-` is
     * also what a reader of that page expects.
     */
    const entry = usage[row.name];
    if (!entry) return { ...row, cpuUsed: '-', memoryUsed: '-', podCount: undefined };
    return {
      ...row,
      cpuUsed: formatCores(entry.cpuCores, coreUnit),
      memoryUsed: formatBytes(entry.memoryBytes),
      podCount: entry.podCount,
    };
  });
}

/**
 * GPU cards and GPU memory per project.
 *
 * Read from the **collection** path (`/namespaces`), not `/cluster`: the latter answers
 * `results: null` for these metrics, which reads like "no project uses a GPU" while the
 * same node has cards in use (measured on mlu370, 2026-11-22).
 */
export function useProjectGpuUsage(cluster = 'host', enabled = true) {
  return useQuery({
    queryKey: ['project-gpu-usage', cluster],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const body = await api.request<{
        results?: Array<{
          metric_name?: string;
          data?: { result?: Array<{ metric?: Record<string, string>; value?: [number, string] }> };
        }>;
      }>(clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', cluster, 'namespaces'), {
        query: {
          metrics_filter: 'namespace_gpu_usage$|namespace_gpu_memory_usage$',
          last: 'true',
        },
        signal,
      });
      const out: Record<string, { gpu?: number; gpuMemory?: number }> = {};
      for (const result of body?.results ?? []) {
        const metric = result.metric_name;
        if (metric !== 'namespace_gpu_usage' && metric !== 'namespace_gpu_memory_usage') continue;
        for (const sample of result.data?.result ?? []) {
          const namespace = sample.metric?.['namespace'] ?? '';
          if (!namespace) continue;
          const parsed = Number.parseFloat(String(sample.value?.[1] ?? ''));
          if (!Number.isFinite(parsed)) continue;
          const row = (out[namespace] ??= {});
          if (metric === 'namespace_gpu_usage') row.gpu = parsed;
          else row.gpuMemory = parsed;
        }
      }
      return out;
    },
  });
}

/** Attach GPU readings to project rows; an absent series stays absent (rendered `-`). */
export function withProjectGpu(
  rows: Array<NamespaceSummary & Partial<ProjectUsage>>,
  usage: Record<string, { gpu?: number; gpuMemory?: number }> | undefined,
  labels: { cards: string },
): Array<NamespaceSummary & Partial<ProjectUsage>> {
  if (!usage) return rows;
  return rows.map((row) => {
    const entry = usage[row.name];
    return {
      ...row,
      ...(entry?.gpu === undefined ? {} : { gpuUsed: `${Number(entry.gpu.toFixed(2))} ${labels.cards}` }),
      ...(entry?.gpuMemory === undefined ? {} : { gpuMemoryUsed: formatBytes(entry.gpuMemory) }),
    };
  });
}

/**
 * Cores, in the same shape the node pages print: millicores below one core.
 *
 * The list used `toFixed(2)`, so a project idling at 3 millicores printed `0.00` —
 * indistinguishable from "uses nothing", which is the one thing a usage column must not
 * say. Measured on mlu370: `argo` reported 0.0037 cores and `cert-manager` 0.0062, both
 * of which read as zero. `formatCpuCores` in `lib/metrics` is the node side's version of
 * the same rule; this keeps the project column consistent with it.
 */
function formatCores(cores: number, coreUnit: string): string {
  if (cores <= 0) return '0';
  if (cores < 1) return `${Math.round(cores * 1000)} m`;
  return `${cores.toFixed(1)} ${coreUnit}`;
}

/** Binary units, matching how Kubernetes reports memory. */
function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0';
  const units = ['B', 'Ki', 'Mi', 'Gi', 'Ti'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index >= 2 ? 1 : 0)}${units[index]}`;
}

/** Merge usage onto node rows; returns rows untouched when metrics are missing. */
export function withNodeUsage(rows: NodeSummary[], usage: Record<string, { cpu?: string; memory?: string }>): NodeSummary[] {
  return rows.map((row) => {
    const entry = usage[row.name];
    if (!entry) return row;
    const cpuUsage = entry.cpu ?? '';
    const memoryUsage = entry.memory ?? '';
    const cpuPercent = cpuUsage ? usagePercent(cpuUsage, row.cpu) : undefined;
    const memoryPercent = memoryUsage ? usagePercent(memoryUsage, row.memory) : undefined;
    return {
      ...row,
      cpuUsage,
      memoryUsage,
      ...(cpuPercent !== undefined ? { cpuPercent } : {}),
      ...(memoryPercent !== undefined ? { memoryPercent } : {}),
    };
  });
}

export function useClusterList(kind: ClusterKind, params: Omit<ResourceListParams, 'signal'>) {
  return useQuery({
    queryKey: clusterKey(kind, params),
    queryFn: async ({ signal }) => {
      const client = kind === 'nodes' ? nodesApi(api) : namespacesApi(api);
      const result = (await client.list({ ...params, signal })) as unknown as {
        items: Array<NodeSummary | NamespaceSummary>;
        total: number;
      };
      return result;
    },
  });
}

/**
 * How many projects are in each of the two type tabs.
 *
 * Two `limit=1` reads and the server's own `totalItems`, not the visible page: the tabs
 * must say 17 / 15, not 10 / 10. `limit=1` keeps the response to one object per half — a
 * full read of both halves to count them would be the same data the list already has.
 *
 * A failure leaves the counts undefined and the tabs render without a number; a wrong
 * count would be worse than no count, because the tab is also a filter and the number
 * reads as "how many rows you will see".
 */
export function useProjectTypeCounts(cluster: string) {
  return useQuery({
    queryKey: ['project-type-counts', cluster],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const client = namespacesApi(api);
      const [user, system] = await Promise.all([
        client.list({ cluster, namespace: '', page: 1, pageSize: 1, labelSelector: 'kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject', signal }),
        client.list({ cluster, namespace: '', page: 1, pageSize: 1, labelSelector: 'kubesphere.io/workspace=system-workspace', signal }),
      ]);
      return { user: user.total, system: system.total };
    },
  });
}

export interface ClusterDescriptor {
  titleKey: LocaleKey;
  descriptionKey: LocaleKey;
  emptyTitleKey: LocaleKey;
  emptyDescriptionKey: LocaleKey;
}

export const CLUSTER_DESCRIPTORS: Record<ClusterKind, ClusterDescriptor> = {
  nodes: {
    titleKey: 'cluster.nodes.title',
    descriptionKey: 'cluster.nodes.description',
    emptyTitleKey: 'cluster.nodes.emptyTitle',
    emptyDescriptionKey: 'cluster.nodes.emptyDescription',
  },
  namespaces: {
    titleKey: 'cluster.projects.title',
    descriptionKey: 'cluster.projects.description',
    emptyTitleKey: 'cluster.projects.emptyTitle',
    emptyDescriptionKey: 'cluster.projects.emptyDescription',
  },
};

export { resourceApi };
