import type { Client } from './client';
import { clusterScoped, corePath } from './paths';
import { collectionPath, type KubeObject } from './resources';
import { labelSelectorOf } from './storage';
import { toWorkloadSummary, type WorkloadSummary } from './workloads';
import { podContainersOf, type PodLike } from './pods';
import type { MetricSeries } from './cluster';

/**
 * One port a container declares (`spec.containers[].ports[]`).
 *
 * The old console's container row printed `containerPort/protocol`, joined with commas
 * for several ports, and labelled the column 端口. Kept as structured data rather than
 * a pre-joined string so the dialog can name a port (`name`) when it has one.
 */
export interface NodePodContainerPort {
  containerPort: number;
  protocol: string;
  name: string;
}

/**
 * One probe (readiness / liveness / startup), flattened for display.
 *
 * The old container row put all three behind a 探针 tag whose tooltip listed the
 * handler (`GET /health on port 8080 (HTTP)`) plus the delay and timeout. Same facts,
 * same order: the handler first because that is what the reader compares against the
 * container's own config.
 */
export interface NodePodProbe {
  kind: 'readiness' | 'liveness' | 'startup';
  /** `httpGet` / `tcpSocket` / `exec`, or an empty string for a handler we do not know. */
  type: string;
  /** `GET /health on port 8080 (HTTP)` / `Open socket on port 9000 (TCP)` / `exec: cmd args`. */
  detail: string;
  initialDelaySeconds: number;
  timeoutSeconds: number;
}

/** A lifecycle hook (postStart / preStop), flattened the same way a probe is. */
export interface NodePodLifecycle {
  kind: 'postStart' | 'preStop';
  type: string;
  detail: string;
}

/** What one container is doing right now, in Kubernetes' own vocabulary. */
export interface NodePodContainerState {
  /** `running` / `waiting` / `terminated`, or an empty string when nothing was reported. */
  phase: string;
  /** The state's own reason (`CrashLoopBackOff`, `Completed`, …); empty when absent. */
  reason: string;
  /** `terminated.exitCode`, or `undefined` for a container that is not terminated. */
  exitCode?: number | undefined;
}

/**
 * One container of a pod, flattened for the node detail's 容器组 tab.
 *
 * The old console's node detail showed each pod as a card that could expand into its
 * containers (`components/Cards/Pods/Item.jsx` → `Cards/Containers/Item`), and the
 * container row carried exactly these fields: image, readiness, restart count, the
 * four requests/limits, ports, and the probe / lifecycle tags. Keeping the same set is
 * the point: the reader who used that card is looking for "which container is
 * restarting, with which image, asking for how much, and what is it exposing".
 */
export interface NodePodContainer {
  name: string;
  /** `-` when the pod has not been scheduled far enough to report an image. */
  image: string;
  /** `status.containerStatuses[].ready` (init: the status terminated with exit code 0). */
  ready: boolean;
  /** Restart count, 0 when the status has not been reported yet. */
  restarts: number;
  /** Init containers are listed first and marked, as the old card did. */
  init: boolean;
  cpuRequest: string;
  cpuLimit: string;
  memoryRequest: string;
  memoryLimit: string;
  ports: NodePodContainerPort[];
  probes: NodePodProbe[];
  lifecycle: NodePodLifecycle[];
  state: NodePodContainerState;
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
  /**
   * Every IP the pod holds, primary first.
   *
   * A pod on a multi-NIC network (Macvlan / SR-IOV / Kube-OVN) has one IP per
   * attachment, and the old card showed the primary with a `+N` badge whose tooltip
   * listed the rest from `k8s.v1.cni.cncf.io/networks-status`. An unparseable
   * annotation yields just the primary: a guessed address is worse than none.
   */
  podIPs: string[];
}

/**
 * Current CPU/memory/GPU of one pod, as the monitoring API reports it.
 *
 * `undefined` means **not reported**, which the caller renders as `-`; it never means
 * zero. "Idle" and "not collected" are different facts, and a GPU node with no
 * `pod_gpu_usage` series is the common case rather than an idle card.
 */
export interface NodePodUsage {
  /** CPU in cores, as the API reports it (a fraction below one core). */
  cpu?: number;
  /** Memory in bytes. */
  memory?: number;
  /** GPU cards in use (may be fractional on a shared card). */
  gpu?: number;
  /** GPU memory in bytes. */
  gpuMemory?: number;
}

/** One pod's trend for one metric, keyed by the pod's identity. */
export interface NodePodTrend {
  /** `namespace/pod`, the same key `podMetrics` uses. */
  key: string;
  /** Metric name as requested. */
  metric: string;
  points: MetricSeries['points'];
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A container's declared ports, in declaration order. */
function portsOf(container: JsonObject): NodePodContainerPort[] {
  return asArray(container['ports']).map((entry) => {
    const port = asObject(entry) ?? {};
    return {
      containerPort: Number(port['containerPort'] ?? 0) || 0,
      protocol: String(port['protocol'] ?? 'TCP'),
      name: String(port['name'] ?? ''),
    };
  }).filter((port) => port.containerPort > 0);
}

/**
 * One probe handler, in the old console's own words.
 *
 * `probeType` / `probeDetail` are the two strings `Cards/Containers/Item.jsx` built
 * (`HTTP_REQUEST`, `GET ${path} on port ${port} (${scheme})`, …). Reproduced because
 * they are what the tooltip said, and the numbers beside them (delay / timeout) only
 * mean something next to the handler.
 */
function probeOf(kind: NodePodProbe['kind'], raw: unknown): NodePodProbe | undefined {
  const probe = asObject(raw);
  if (!probe) return undefined;
  const detail = handlerDetail(probe);
  if (!detail) return undefined;
  return {
    kind,
    type: detail.type,
    detail: detail.text,
    initialDelaySeconds: Number(probe['initialDelaySeconds'] ?? 0) || 0,
    timeoutSeconds: Number(probe['timeoutSeconds'] ?? 0) || 0,
  };
}

/** The handler part shared by probes and lifecycle hooks. */
function handlerDetail(handler: JsonObject): { type: string; text: string } | undefined {
  const http = asObject(handler['httpGet']);
  if (http) {
    const scheme = String(http['scheme'] ?? 'HTTP');
    return { type: 'httpGet', text: `GET ${String(http['path'] ?? '/')} on port ${String(http['port'] ?? '')} (${scheme})` };
  }
  const tcp = asObject(handler['tcpSocket']);
  if (tcp) return { type: 'tcpSocket', text: `Open socket on port ${String(tcp['port'] ?? '')} (TCP)` };
  const exec = asObject(handler['exec']);
  if (exec) {
    const command = asArray(exec['command']).map(String).join(' ');
    return command ? { type: 'exec', text: command } : undefined;
  }
  return undefined;
}

function probesOf(container: JsonObject): NodePodProbe[] {
  const out: NodePodProbe[] = [];
  for (const [kind, field] of [['readiness', 'readinessProbe'], ['liveness', 'livenessProbe'], ['startup', 'startupProbe']] as const) {
    const probe = probeOf(kind, container[field]);
    if (probe) out.push(probe);
  }
  return out;
}

function lifecycleOf(container: JsonObject): NodePodLifecycle[] {
  const lifecycle = asObject(container['lifecycle']);
  if (!lifecycle) return [];
  const out: NodePodLifecycle[] = [];
  for (const kind of ['postStart', 'preStop'] as const) {
    const hook = asObject(lifecycle[kind]);
    if (!hook) continue;
    const detail = handlerDetail(hook);
    if (detail) out.push({ kind, type: detail.type, detail: detail.text });
  }
  return out;
}

/**
 * The state block of one container status.
 *
 * Kubernetes reports exactly one of `running` / `waiting` / `terminated`, and the
 * reason lives inside it. A container whose status has not arrived has none of them,
 * which is `''` — not `waiting`, because "we have not been told" and "it is waiting"
 * are different answers.
 */
function stateOf(status: JsonObject | undefined): NodePodContainerState {
  if (!status) return { phase: '', reason: '' };
  const state = asObject(status['state']);
  if (!state) return { phase: '', reason: '' };
  for (const phase of ['running', 'waiting', 'terminated'] as const) {
    const block = asObject(state[phase]);
    if (!block) continue;
    return phase === 'terminated'
      ? { phase, reason: String(block['reason'] ?? ''), exitCode: Number(block['exitCode'] ?? 0) || 0 }
      : { phase, reason: String(block['reason'] ?? '') };
  }
  return { phase: '', reason: '' };
}

/**
 * Container rows: working containers and init containers, statuses matched by name.
 *
 * Init containers read `status.initContainerStatuses`, not `containerStatuses` — the
 * two lists are separate, and reading only the latter made every init container report
 * `ready: false` with zero restarts forever, even after it had completed successfully.
 * An init container is "ready" when it terminated with exit code 0, which is what
 * Kubernetes itself means by a completed init container.
 */
function containersOf(pod: KubeObject): { containers: NodePodContainer[]; ready: number } {
  const status = ((pod as PodLike).status ?? {}) as Record<string, unknown>;
  const byName = (list: unknown): Map<string, JsonObject> => {
    const map = new Map<string, JsonObject>();
    for (const entry of asArray(list)) {
      const item = asObject(entry) ?? {};
      map.set(String(item['name'] ?? ''), item);
    }
    return map;
  };
  const running = byName(status['containerStatuses']);
  const init = byName(status['initContainerStatuses']);

  let ready = 0;
  const containers = podContainersOf(pod as PodLike).map(({ container, init: isInit }) => {
    const name = String(container['name'] ?? '');
    const entry = (isInit ? init : running).get(name);
    const resources = (container['resources'] ?? {}) as Record<string, Record<string, string>>;
    const requests = resources['requests'] ?? {};
    const limits = resources['limits'] ?? {};
    const state = stateOf(entry);
    /*
     * An init container is done when it terminated with exit code 0. Its own
     * `status.ready` is always false, so the old `containerStatuses`-only read made
     * every completed init container report 未就绪 forever.
     */
    const isReady = isInit
      ? state.phase === 'terminated' && state.exitCode === 0
      : entry?.['ready'] === true;
    if (isReady) ready += 1;
    return {
      name,
      image: String(container['image'] ?? '') || '-',
      ready: isReady,
      restarts: Number(entry?.['restartCount'] ?? 0) || 0,
      init: isInit,
      cpuRequest: String(requests['cpu'] ?? '') || '-',
      cpuLimit: String(limits['cpu'] ?? '') || '-',
      memoryRequest: String(requests['memory'] ?? '') || '-',
      memoryLimit: String(limits['memory'] ?? '') || '-',
      ports: portsOf(container),
      probes: probesOf(container),
      lifecycle: lifecycleOf(container),
      state,
    };
  });
  return { containers, ready };
}

/**
 * Every IP of the pod, primary first.
 *
 * `networksStatus` is the Multus annotation (`k8s.v1.cni.cncf.io/networks-status`): a
 * JSON array whose entries carry `ips[]`. The primary `status.podIP` is prepended so
 * the first address is always the one Kubernetes routes to, and duplicates are
 * dropped — Multus usually repeats the primary inside the first entry.
 */
function podIPsOf(pod: KubeObject): string[] {
  const status = ((pod as PodLike).status ?? {}) as Record<string, unknown>;
  const primary = String(status['podIP'] ?? '');
  const raw = pod.metadata?.annotations?.['k8s.v1.cni.cncf.io/networks-status'] ?? '';
  let extra: string[] = [];
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      extra = asArray(parsed).flatMap((entry) => asArray((asObject(entry) ?? {})['ips']).map(String));
    } catch {
      // An annotation we cannot parse is not evidence of a second address; the
      // primary is still true, so it is all this row claims.
      extra = [];
    }
  }
  const all = [primary, ...extra].filter(Boolean);
  return [...new Set(all)];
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

  /**
   * Current values of the four per-pod metrics, one request.
   *
   * `last=true` asks for an **instant vector**; a `start`/`end`/`step` triple asks for a
   * **range matrix**. The first version of this read sent the range parameters but
   * parsed `sample.value` — the vector field — so every row came out with no CPU and no
   * memory while the API was answering 174 series with data (measured on mlu370,
   * 2026-11-22). Both shapes are accepted here because the deployment has answered
   * both, and reading the wrong one is invisible: `-` looks like "not collected".
   *
   * The instant read is also the honest shape for a list column: a current value wants
   * one sample, and a 30-minute range for 185 pods is 758 KB against 166 KB for the
   * vector. Trends are a separate, explicit read (`podTrends`).
   */
  async function podMetrics(params: { cluster: string; node: string; signal?: AbortSignal }): Promise<Record<string, NodePodUsage>> {
    const body = await client.request<{
      results?: Array<{
        metric_name?: string;
        data?: {
          resultType?: string;
          result?: Array<{
            metric?: Record<string, string>;
            /** Instant vector sample: `[epochSeconds, "value"]`. */
            value?: [number, string];
            /** Range matrix samples: `[[epochSeconds, "value"], …]`. */
            values?: Array<[number, string]>;
          }>;
        };
      }>;
    }>(clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', params.cluster, `nodes/${encodeURIComponent(params.node)}/pods`), {
      query: {
        metrics_filter: 'pod_cpu_usage$|pod_memory_usage_wo_cache$|pod_gpu_usage$|pod_gpu_memory_usage$',
        last: 'true',
      },
      ...(params.signal ? { signal: params.signal } : {}),
    });

    const usage: Record<string, NodePodUsage> = {};
    for (const result of body?.results ?? []) {
      const metric = result.metric_name;
      if (metric !== 'pod_cpu_usage' && metric !== 'pod_memory_usage_wo_cache'
        && metric !== 'pod_gpu_usage' && metric !== 'pod_gpu_memory_usage') continue;
      for (const sample of result.data?.result ?? []) {
        const labels = sample.metric ?? {};
        const namespace = labels['namespace'] ?? '';
        const pod = labels['pod'] ?? '';
        if (!namespace || !pod) continue;
        const parsed = sampleValue(sample);
        if (parsed === undefined) continue;
        const key = `${namespace}/${pod}`;
        const row = (usage[key] ??= {});
        if (metric === 'pod_cpu_usage') row.cpu = parsed;
        else if (metric === 'pod_memory_usage_wo_cache') row.memory = parsed;
        else if (metric === 'pod_gpu_usage') row.gpu = parsed;
        else row.gpuMemory = parsed;
      }
    }
    return usage;
  }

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
          podIPs: podIPsOf(pod),
        };
      });
    },

    podMetrics,

    /**
     * CPU / memory / GPU trends of the pods **currently on this page**.
     *
     * One range read for the whole table rather than one per row: four metrics for
     * 185 pods over 30 minutes is ~760 KB, so per-row reads would be 185 requests for
     * the same bytes. `resources_filter` narrows it to the visible page, which keeps a
     * 20-row page at a fraction of that.
     *
     * The window is the caller's: the tab owns one range control, so every sparkline in
     * the table shares an axis. A metric with no series for a pod is simply absent from
     * the result — the row then draws no curve, never a zero line.
     */
    async podTrends(params: {
      cluster: string;
      node: string;
      /** `namespace/pod` keys to read; an empty list skips the request. */
      pods: readonly string[];
      metrics: readonly string[];
      /** Epoch milliseconds. */
      start: number;
      end: number;
      /** Prometheus duration, e.g. `60s`. */
      step: string;
      signal?: AbortSignal;
    }): Promise<NodePodTrend[]> {
      if (params.pods.length === 0 || params.metrics.length === 0) return [];
      const names = [...new Set(params.pods.map((key) => key.slice(key.indexOf('/') + 1)))];
      const body = await client.request<{
        results?: Array<{
          metric_name?: string;
          data?: { result?: Array<{ metric?: Record<string, string>; values?: Array<[number, string]> }> };
        }>;
      }>(clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', params.cluster, `nodes/${encodeURIComponent(params.node)}/pods`), {
        query: {
          metrics_filter: params.metrics.map((metric) => `${metric}$`).join('|'),
          resources_filter: `${names.join('|')}$`,
          start: Math.round(params.start / 1000),
          end: Math.round(params.end / 1000),
          step: params.step,
        },
        ...(params.signal ? { signal: params.signal } : {}),
      });

      const out: NodePodTrend[] = [];
      for (const result of body?.results ?? []) {
        const metric = result.metric_name;
        if (!metric) continue;
        for (const sample of result.data?.result ?? []) {
          const labels = sample.metric ?? {};
          const namespace = labels['namespace'] ?? '';
          const pod = labels['pod'] ?? '';
          if (!namespace || !pod) continue;
          const points = (sample.values ?? [])
            .map(([at, value]) => ({ at: at * 1000, value: Number.parseFloat(value) }))
            .filter((point) => Number.isFinite(point.value))
            .sort((a, b) => a.at - b.at);
          if (points.length === 0) continue;
          out.push({ key: `${namespace}/${pod}`, metric, points });
        }
      }
      return out;
    },

    /**
     * The pods behind a **label selector** inside one namespace.
     *
     * This is how a platform component's backends are found: the components endpoint
     * carries the backing Service's `spec.selector` as `label`, and that is the relation
     * the backend counted when it filled `totalBackends`. Matching by pod name prefix
     * instead found nothing for 20 of 47 components on mlu370 (`ks-minio-svc` →
     * `ks-minio-0`, `mc-agent` → `tower-…`) and claimed a sibling component's pods for
     * `devops-jenkins-agent`.
     *
     * `labelSelector` is honoured on the kapis proxy for member clusters as well
     * (measured: `clusters/agent/…/namespaces/kube-system/pods?labelSelector=k8s-app=kube-dns`
     * → 200 with two pods), so one path serves both scopes.
     */
    async podsBySelector(params: {
      cluster: string;
      namespace: string;
      /** `{k:v}` pairs; an empty selector is refused rather than listing the namespace. */
      selector: Record<string, string>;
      signal?: AbortSignal;
    }): Promise<NodePodRow[]> {
      const selector = labelSelectorOf(params.selector);
      /*
       * An empty selector matches *everything* in Kubernetes' own semantics, so listing
       * the namespace would look like "this component has 40 backends". The caller shows
       * "no backends" instead; refusing here keeps that decision in one place.
       */
      if (!selector) return [];
      const body = await client.request<{ items?: KubeObject[] }>(
        collectionPath(params.cluster, params.namespace, 'pods'),
        { query: { labelSelector: selector, limit: -1 }, ...(params.signal ? { signal: params.signal } : {}) },
      );
      return (body.items ?? []).map((pod) => {
        const { containers, ready } = containersOf(pod);
        return {
          ...toWorkloadSummary('pods', pod),
          containers,
          readyContainers: ready,
          totalContainers: containers.length,
          podIPs: podIPsOf(pod),
        };
      });
    },

    /**
     * Every pod of one namespace, as the pod table needs them.
     *
     * The namespace form of `pods`, and the read behind the project detail's 容器组 tab.
     * It goes through the kapis collection (`collectionPath`) rather than the core group
     * so a member cluster works with the same call — the same reason `podsBySelector`
     * does.
     *
     * `limit=-1` asks for the whole namespace in one response. That is deliberate here
     * and not for a node: a project's pod count is bounded by its quota (tens, not
     * hundreds), and the tab pages **in the browser** because the monitoring read for the
     * sparklines has to know the visible page anyway. Paging server-side would make the
     * two disagree about which rows are on screen.
     */

    /**
     * Current values of the four readings for pods in one namespace.
     *
     * The node-scoped read (`podMetrics`) is `/nodes/<node>/pods`; a component's backends
     * are scattered across nodes, so this goes through the namespace-scoped form.
     * `resources_filter` narrows it to the pods on screen — the same four metrics for a
     * whole monitoring namespace would be a needlessly large response.
     *
     * The result is keyed by **pod name alone**: there is one project in scope, and the
     * pod table accepts either key shape.
     */
    async namespacePodMetrics(params: {
      cluster: string;
      namespace: string;
      /** Pod names to read; an empty list skips the request. */
      pods: readonly string[];
      signal?: AbortSignal;
    }): Promise<Record<string, NodePodUsage>> {
      if (params.pods.length === 0) return {};
      const body = await client.request<{ results?: MetricResults }>(
        clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', params.cluster, `namespaces/${encodeURIComponent(params.namespace)}/pods`), {
        query: {
          metrics_filter: 'pod_cpu_usage$|pod_memory_usage_wo_cache$|pod_gpu_usage$|pod_gpu_memory_usage$',
          /*
           * `$` anchors each name; without it `web` also matches `web-canary`.
           *
           * Only the pod name survives the `/`: the table passes `namespace/pod` keys
           * (its identity shape), and sending `ns/pod` would match nothing.
           */
          resources_filter: `${[...new Set(params.pods.map((pod) => pod.slice(pod.indexOf('/') + 1)))].join('|')}$`,
          last: 'true',
        },
        ...(params.signal ? { signal: params.signal } : {}),
      });
      return usageOfResults(body?.results, 'name');
    },

    /** The same four readings over a window, for the pods on the current page. */
    async namespacePodTrends(params: {
      cluster: string;
      namespace: string;
      pods: readonly string[];
      metrics: readonly string[];
      start: number;
      end: number;
      step: string;
      signal?: AbortSignal;
    }): Promise<NodePodTrend[]> {
      if (params.pods.length === 0 || params.metrics.length === 0) return [];
      const body = await client.request<{ results?: MetricResults }>(
        clusterScoped('/kapis/monitoring.kubesphere.io/v1alpha3', params.cluster, `namespaces/${encodeURIComponent(params.namespace)}/pods`), {
        query: {
          metrics_filter: params.metrics.map((metric) => `${metric}$`).join('|'),
          resources_filter: `${[...new Set(params.pods.map((pod) => pod.slice(pod.indexOf('/') + 1)))].join('|')}$`,
          start: Math.round(params.start / 1000),
          end: Math.round(params.end / 1000),
          step: params.step,
        },
        ...(params.signal ? { signal: params.signal } : {}),
      });
      return trendsOfResults(body?.results, 'name');
    },
    async namespacePods(params: { cluster: string; namespace: string; signal?: AbortSignal }): Promise<NodePodRow[]> {
      const body = await client.request<{ items?: KubeObject[] }>(
        collectionPath(params.cluster, params.namespace, 'pods'),
        { query: { limit: -1 }, ...(params.signal ? { signal: params.signal } : {}) },
      );
      return (body.items ?? []).map((pod) => {
        const { containers, ready } = containersOf(pod);
        return {
          ...toWorkloadSummary('pods', pod),
          containers,
          readyContainers: ready,
          totalContainers: containers.length,
          podIPs: podIPsOf(pod),
        };
      });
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

/**
 * The numeric value of one sample, whichever shape the API answered with.
 *
 * A `last=true` read gives `value: [ts, "0.42"]`; a range read gives
 * `values: [[ts, "0.42"], …]` and no `value`. Reading only one of the two is how the
 * 容器组 tab showed `-` for every row while the API had 174 series (2026-11-22).
 * A non-finite value stays `undefined` so the column can say "not reported".
 */
function sampleValue(sample: { value?: [number, string]; values?: Array<[number, string]> }): number | undefined {
  const raw = sample.value?.[1] ?? sample.values?.at(-1)?.[1];
  if (raw === undefined) return undefined;
  const parsed = Number.parseFloat(String(raw));
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The four pod metrics this client reads, in the order the console shows them. */
export const POD_METRIC_NAMES = [
  'pod_cpu_usage',
  'pod_memory_usage_wo_cache',
  'pod_gpu_usage',
  'pod_gpu_memory_usage',
] as const;

type MetricResults = Array<{
  metric_name?: string;
  data?: {
    result?: Array<{
      metric?: Record<string, string>;
      value?: [number, string];
      values?: Array<[number, string]>;
    }>;
  };
}>;

/**
 * `namespace/pod` → the four readings.
 *
 * Shared by the node-scoped and namespace-scoped reads: the two endpoints answer the
 * same payload, and two copies of this loop had already started to drift (one read the
 * instant field, the other the range field).
 *
 * `key` decides the result's identity: the node-scoped read must use `namespace/pod`
 * (a node runs pods from several projects and pod names are not unique across them),
 * the namespace-scoped read uses `name` (one project in scope). Getting this wrong
 * silently merges two projects' same-named pods into one row.
 */
function usageOfResults(
  results: MetricResults | undefined,
  key: 'qualified' | 'name' = 'qualified',
): Record<string, NodePodUsage> {
  const usage: Record<string, NodePodUsage> = {};
  for (const result of results ?? []) {
    const metric = result.metric_name;
    if (metric === undefined || !(POD_METRIC_NAMES as readonly string[]).includes(metric)) continue;
    for (const sample of result.data?.result ?? []) {
      const labels = sample.metric ?? {};
      const namespace = labels['namespace'] ?? '';
      const pod = labels['pod'] ?? '';
      if (!namespace || !pod) continue;
      const parsed = sampleValue(sample);
      if (parsed === undefined) continue;
      const row = (usage[key === 'qualified' ? `${namespace}/${pod}` : pod] ??= {});
      if (metric === 'pod_cpu_usage') row.cpu = parsed;
      else if (metric === 'pod_memory_usage_wo_cache') row.memory = parsed;
      else if (metric === 'pod_gpu_usage') row.gpu = parsed;
      else row.gpuMemory = parsed;
    }
  }
  return usage;
}

/** `namespace/pod` + metric → one curve. Shared for the same reason as `usageOfResults`. */
function trendsOfResults(
  results: MetricResults | undefined,
  key: 'qualified' | 'name' = 'qualified',
): NodePodTrend[] {
  const out: NodePodTrend[] = [];
  for (const result of results ?? []) {
    const metric = result.metric_name;
    if (!metric) continue;
    for (const sample of result.data?.result ?? []) {
      const labels = sample.metric ?? {};
      const namespace = labels['namespace'] ?? '';
      const pod = labels['pod'] ?? '';
      if (!namespace || !pod) continue;
      const points = (sample.values ?? [])
        .map(([at, value]) => ({ at: at * 1000, value: Number.parseFloat(value) }))
        .filter((point) => Number.isFinite(point.value))
        .sort((a, b) => a.at - b.at);
      if (points.length === 0) continue;
      out.push({ key: key === 'qualified' ? `${namespace}/${pod}` : pod, metric, points });
    }
  }
  return out;
}
