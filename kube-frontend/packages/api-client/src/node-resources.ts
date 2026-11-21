import type { Client } from './client';
import { clusterScoped, corePath } from './paths';
import { toWorkloadSummary, type WorkloadSummary } from './workloads';
import { podContainersOf, type PodLike } from './pods';
import type { KubeObject } from './resources';

/**
 * One container of a pod, flattened for the node detail's 容器组 tab.
 *
 * The old console's node detail showed each pod as a card that could expand into its
 * containers (`components/Cards/Pods/Item.jsx` → `Cards/Containers/Item`), and the
 * container row carried exactly these fields. Keeping the same set is the point: the
 * reader who used that card is looking for "which container is restarting, with which
 * image, asking for how much".
 */
export interface NodePodContainer {
  name: string;
  /** `-` when the pod has not been scheduled far enough to report an image. */
  image: string;
  /** `status.containerStatuses[].ready`; false for a container that never started. */
  ready: boolean;
  /** Restart count, 0 when the status has not been reported yet. */
  restarts: number;
  /** Init containers are listed first and marked, as the old card did. */
  init: boolean;
  cpuRequest: string;
  cpuLimit: string;
  memoryRequest: string;
  memoryLimit: string;
}

/**
 * A pod row for the node detail tab: the shared summary **plus** what the tab shows.
 *
 * `WorkloadSummary` already carries `podIP` / `node` / `statusReason` (see
 * `podPlacement`), so the IP column is a rendering omission rather than a missing read.
 * Containers are the one thing the summary drops, because every other consumer of the
 * type lists pods and never opens them.
 */
export interface NodePodRow extends WorkloadSummary {
  containers: NodePodContainer[];
  /** `n` in the old card's `n/m` container counter. */
  readyContainers: number;
  totalContainers: number;
}

/** Current CPU/memory of one pod, as the monitoring API reports it. */
export interface NodePodUsage {
  /** Average CPU over the sampled window, in cores. */
  cpu?: number;
  /** Average memory over the sampled window, in bytes. */
  memory?: number;
}

function containersOf(pod: KubeObject): { containers: NodePodContainer[]; ready: number } {
  const status = ((pod as PodLike).status ?? {}) as Record<string, unknown>;
  const statuses = Array.isArray(status['containerStatuses'])
    ? (status['containerStatuses'] as Array<Record<string, unknown>>)
    : [];
  const readyByName = new Map<string, Record<string, unknown>>();
  for (const entry of statuses) readyByName.set(String(entry['name'] ?? ''), entry);

  let ready = 0;
  const containers = podContainersOf(pod as PodLike).map(({ container, init }) => {
    const name = String(container['name'] ?? '');
    const state = readyByName.get(name) ?? {};
    const resources = (container['resources'] ?? {}) as Record<string, Record<string, string>>;
    const requests = resources['requests'] ?? {};
    const limits = resources['limits'] ?? {};
    const isReady = state['ready'] === true;
    if (isReady) ready += 1;
    return {
      name,
      image: String(container['image'] ?? '') || '-',
      ready: isReady,
      restarts: Number(state['restartCount'] ?? 0) || 0,
      init,
      cpuRequest: String(requests['cpu'] ?? '') || '-',
      cpuLimit: String(limits['cpu'] ?? '') || '-',
      memoryRequest: String(requests['memory'] ?? '') || '-',
      memoryLimit: String(limits['memory'] ?? '') || '-',
    };
  });
  return { containers, ready };
}

/**
 * Read the collection that honours `spec.nodeName` / `involvedObject` field selectors.
 *
 * On the host cluster that is the core group (`/api/v1/...`). The core group has no member-cluster
 * form -- `/api/v1/clusters/xc/pods` answers 404 -- so a member read goes through the kapis
 * resources proxy, which accepts the same shape and the same field selector (`corePath`).
 */
export function nodeResourcesApi(client: Client) {
  const path = (cluster: string, resource: string) => corePath(cluster, resource);
  return {
    async pods(params: { cluster: string; node: string; signal?: AbortSignal }): Promise<NodePodRow[]> {
      const pods: KubeObject[] = [];
      let continuation = '';
      do {
        const body = await client.request<{ items?: KubeObject[]; metadata?: { continue?: string } }>(path(params.cluster, 'pods'), {
          /*
           * `nodeName`, not `fieldSelector=spec.nodeName=…`.
           *
           * Both work on the host's core group, but the kapis proxy that serves member
           * clusters **ignores** `fieldSelector` and answers 200 with an empty list —
           * measured on `agent`: `?fieldSelector=spec.nodeName=x` returned
           * `totalItems: 0` while `?nodeName=x` returned that node's pods. A silent
           * empty list is the worst shape of this bug: the tab says "this node has no
           * pods" about a node that has dozens.
           *
           * `nodeName` is honoured by both paths, so one form covers host and member.
           */
          query: { nodeName: params.node, limit: 500, ...(continuation ? { continue: continuation } : {}) },
          ...(params.signal ? { signal: params.signal } : {}),
        });
        pods.push(...(body.items ?? []));
        continuation = body.metadata?.continue ?? '';
      } while (continuation);
      return pods.map((pod) => {
        const { containers, ready } = containersOf(pod);
        return {
          ...toWorkloadSummary('pods', pod),
          containers,
          readyContainers: ready,
          totalContainers: containers.length,
        };
      });
    },

    /**
     * CPU and memory of every pod on one node, keyed `namespace/pod`.
     *
     * The path is `nodes/<node>/pods` on the monitoring group, which is what the old
     * console read for the same card (`stores/monitoring/pod.js` `getApi` builds
     * `…/nodes/<nodeName>/pods`). The cluster segment stays in the **path** rather than
     * a `?cluster=` parameter: the monitoring handler reads the cluster from the path
     * parameter only, and a member cluster would otherwise be answered by the host
     * (constitution C6, measured 2026-11-17).
     *
     * The window is a single 60s bucket ending now: a list column wants "how busy is it
     * right now", not a trend, and asking for a range would download every point of it.
     * A missing series means *unreported*, which the caller must render as `-` — never
     * as 0, because "idle" and "not collected" are different facts.
     */
    async podMetrics(params: { cluster: string; node: string; signal?: AbortSignal }): Promise<Record<string, NodePodUsage>> {
      const end = Math.floor(Date.now() / 1000);
      const body = await client.request<{
        results?: Array<{
          metric_name?: string;
          data?: { result?: Array<{ metric?: Record<string, string>; value?: [number, string] }> };
        }>;
      }>(clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', params.cluster, `nodes/${encodeURIComponent(params.node)}/pods`), {
        query: {
          metrics_filter: 'pod_cpu_usage$|pod_memory_usage_wo_cache$',
          start: end - 60,
          end,
          step: '60s',
        },
        ...(params.signal ? { signal: params.signal } : {}),
      });

      const usage: Record<string, NodePodUsage> = {};
      for (const result of body?.results ?? []) {
        const metric = result.metric_name;
        if (metric !== 'pod_cpu_usage' && metric !== 'pod_memory_usage_wo_cache') continue;
        for (const sample of result.data?.result ?? []) {
          const labels = sample.metric ?? {};
          const namespace = labels['namespace'] ?? '';
          const pod = labels['pod'] ?? '';
          if (!namespace || !pod) continue;
          const parsed = Number.parseFloat(String(sample.value?.[1] ?? ''));
          if (!Number.isFinite(parsed)) continue;
          const key = `${namespace}/${pod}`;
          const row = (usage[key] ??= {});
          if (metric === 'pod_cpu_usage') row.cpu = parsed;
          else row.memory = parsed;
        }
      }
      return usage;
    },

    async events(params: { cluster: string; node: string; signal?: AbortSignal }) {
      /*
       * Events come from the `events.k8s.io/v1` group, not the core group.
       *
       * Measured on A100: `/api/v1/clusters/xc/events` answers 404 and the kapis resources proxy does
       * not serve `events` at all (`/kapis/resources.kubesphere.io/v1alpha3/events` is 404 on the host
       * too), while `/apis/clusters/xc/events.k8s.io/v1/events` answers 200. That group is also
       * served on the host, so one path works for both clusters.
       *
       * Its field selectors are named `regarding.*` rather than the core group's
       * `involvedObject.*`; sending the old names would return an empty list instead of an error.
       */
      const body = await client.request<{ items?: Array<Record<string, unknown>> }>(
        clusterScoped('/apis/events.k8s.io/v1', params.cluster, 'events'), {
        query: { fieldSelector: `regarding.kind=Node,regarding.name=${params.node}` },
        ...(params.signal ? { signal: params.signal } : {}),
      });
      /*
       * `events.k8s.io/v1` names its fields differently from the core group, and the
       * first version of this mapper read the core names off the new shape — every
       * row came out with an empty message, an empty time and a count of 1, which
       * reads as "the events have no detail" rather than "we looked in the wrong
       * place". Measured on the live API: the payload carries `note` (not `message`),
       * `deprecatedCount` (not `count`), `deprecatedLastTimestamp` (not
       * `lastTimestamp`) and `deprecatedSource`.
       *
       * `eventTime` and `series` are the *new* fields and win when present; the
       * deprecated ones are what this apiserver actually fills in.
       */
      return (body.items ?? []).map((event) => {
        const source = (event['deprecatedSource'] ?? {}) as Record<string, unknown>;
        const series = (event['series'] ?? {}) as Record<string, unknown>;
        return {
          name: String((event.metadata as Record<string, unknown> | undefined)?.name ?? ''),
          type: String(event['type'] ?? ''),
          reason: String(event['reason'] ?? ''),
          message: String(event['note'] ?? event['message'] ?? ''),
          /* `component` + `host` is the old console's 来源 column. */
          source: [source['component'], source['host']].filter(Boolean).map(String).join(' / '),
          count: Number(series['count'] ?? event['deprecatedCount'] ?? event['count'] ?? 1) || 1,
          lastSeen: String(event['eventTime'] ?? series['lastObservedTime']
            ?? event['deprecatedLastTimestamp'] ?? event['lastTimestamp'] ?? ''),
          /*
           * When the event first fired. The old console's 事件年龄 column reads
           * "3 分钟前（近 5 小时发生 7 次）", and the span in the brackets is
           * `firstTimestamp → now` — without this there is no way to say how long the
           * repeats have been going on.
           */
          firstSeen: String(event['deprecatedFirstTimestamp'] ?? event['firstTimestamp'] ?? ''),
        };
      }).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
    },
  };
}
