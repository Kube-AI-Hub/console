import { describe, expect, it } from 'vitest';
import { createClient } from '../src/client';
import { nodeResourcesApi } from '../src/node-resources';
import { nodesWriteApi, toNodeDetail } from '../src/storage';
import { rangeMetricsApi } from '../src/cluster';

describe('node scoped resources and writes', () => {
  it('follows native Pod continuation and filters by nodeName', async () => {
    const calls: URL[] = [];
    const client = createClient({ fetchImpl: (async (input) => {
      calls.push(new URL(String(input)));
      const index = calls.length;
      return Response.json({ items: [{ metadata: { name: `pod-${index}`, namespace: 'default' }, spec: { nodeName: 'gpu01' } }],
        metadata: index === 1 ? { continue: 'next' } : {} });
    }) as typeof fetch });
    const pods = await nodeResourcesApi(client).pods({ cluster: 'member', node: 'gpu01' });
    expect(pods).toHaveLength(2);
    // Measured on A100: `/api/v1/clusters/xc/pods` answers 404 (the core group has no member
    // form), while the kapis proxy accepts the same shape.
    expect(calls[0]?.pathname).toBe('/kapis/clusters/member/resources.kubesphere.io/v1alpha3/pods');
    /*
     * `nodeName`, not `fieldSelector=spec.nodeName=…`.
     *
     * The kapis proxy that serves member clusters ignores `fieldSelector` and answers
     * 200 with an empty list — measured on `agent`: the selector form returned
     * `totalItems: 0` while `nodeName` returned that node's 255 pods. Pinning the
     * parameter here is what stops a future "tidy-up" from reintroducing the silent
     * empty list.
     */
    expect(calls[0]?.searchParams.get('nodeName')).toBe('gpu01');
    expect(calls[0]?.searchParams.get('fieldSelector')).toBeNull();
    expect(calls[1]?.searchParams.get('continue')).toBe('next');
  });
  it('filters events by Node kind and name, and reads the events.k8s.io field names', async () => {
    let url: URL | undefined;
    const client = createClient({ fetchImpl: (async (input) => {
      url = new URL(String(input));
      /*
       * The live payload's shape, measured on the host cluster: `note` carries the
       * text, `deprecatedCount` the repeats, `deprecatedLastTimestamp` the time and
       * `deprecatedSource` the reporter. The first version of the mapper read
       * `message` / `count` / `lastTimestamp` off this object, so every row rendered
       * with an empty message, an empty time and a count of 1.
       */
      return Response.json({ items: [{
        metadata: { name: 'e1' },
        type: 'Warning',
        reason: 'NodeNotReady',
        note: 'kubelet stopped posting node status',
        deprecatedCount: 7,
        deprecatedLastTimestamp: '2026-11-21T12:37:30Z',
        deprecatedSource: { component: 'kubelet', host: 'gpu01' },
      }] });
    }) as typeof fetch });
    expect(await nodeResourcesApi(client).events({ cluster: 'host', node: 'gpu01' })).toEqual([
      expect.objectContaining({
        name: 'e1',
        type: 'Warning',
        reason: 'NodeNotReady',
        message: 'kubelet stopped posting node status',
        source: 'kubelet / gpu01',
        count: 7,
        lastSeen: '2026-11-21T12:37:30Z',
      }),
    ]);
    // `events.k8s.io/v1` names its selectors `regarding.*`; the core group's `involvedObject.*`
    // would be accepted but match nothing, which is worse than an error.
    expect(url?.pathname).toBe('/apis/events.k8s.io/v1/events');
    expect(url?.searchParams.get('fieldSelector')).toBe('regarding.kind=Node,regarding.name=gpu01');
  });
  it('prefers the non-deprecated event fields when the apiserver sends them', async () => {
    // Newer apiservers fill `eventTime` and `series.count`; those win over the
    // deprecated pair, so the column does not regress when the cluster is upgraded.
    const client = createClient({ fetchImpl: (async () => Response.json({ items: [{
      metadata: { name: 'e2' }, type: 'Normal', reason: 'Started', note: 'started',
      eventTime: '2026-11-21T13:00:00Z', series: { count: 3, lastObservedTime: '2026-11-21T13:05:00Z' },
      deprecatedCount: 1, deprecatedLastTimestamp: '2026-11-21T12:00:00Z',
    }] })) as typeof fetch });
    expect(await nodeResourcesApi(client).events({ cluster: 'host', node: 'gpu01' })).toEqual([
      expect.objectContaining({ count: 3, lastSeen: '2026-11-21T13:00:00Z' }),
    ]);
  });
  it('patches only requested metadata and carries cluster and resourceVersion', async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const client = createClient({ fetchImpl: (async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return Response.json({});
    }) as typeof fetch });
    /*
     * `host`: this case is about which fields the patch carries, so it stays on the
     * simplest path. The member form is asserted separately below.
     */
    await nodesWriteApi(client).setUnschedulable({ cluster: 'host', name: 'gpu01', unschedulable: true });
    await nodesWriteApi(client).updateMetadata({ cluster: 'host', name: 'gpu01', resourceVersion: '42',
      labels: { 'test/remove': null, 'test/keep': 'yes' } });
    expect(calls.every((call) => call.url.endsWith('/api/v1/nodes/gpu01'))).toBe(true);
    expect(calls[1]?.body).toEqual({ metadata: { resourceVersion: '42', labels: { 'test/remove': null, 'test/keep': 'yes' } } });
  });
  it('writes a member-cluster node through the core-group member form', async () => {
    /*
     * Measured on mlu370 (2026-11-22): `PATCH /api/clusters/agent/v1/nodes/a100-04` → 200,
     * while `/api/v1/clusters/agent/...` → 404 and the kapis proxy → 405. The earlier
     * refusal was written from the two failing forms, so clearing a taint on a member
     * node failed even though the old console performed the same write.
     */
    const calls: Array<{ url: string; method?: string }> = [];
    const client = createClient({ fetchImpl: (async (input, init) => {
      calls.push({ url: String(input), method: init?.method });
      return Response.json({});
    }) as typeof fetch });
    await nodesWriteApi(client).setUnschedulable({ cluster: 'agent', name: 'a100-04', unschedulable: false });
    expect(calls[0]?.url).toBe('http://localhost/api/clusters/agent/v1/nodes/a100-04');
    expect(calls[0]?.method).toBe('PATCH');
  });
  it('preserves extended capacity and accelerator system fields', () => {
    const detail = toNodeDetail({ metadata: { name: 'gpu01', labels: { xpu: 'nvidia-B200' } },
      status: { capacity: { 'nvidia.com/gpu': '8' }, nodeInfo: { gpuDriverVersion: '595', gpuEngineVersion: 'CUDA 13', architecture: 'amd64' } } });
    expect(detail.xpu).toBe('nvidia-B200');
    expect(detail.capacity['nvidia.com/gpu']).toBe('8');
    expect(detail.nodeInfo.gpuEngineVersion).toBe('CUDA 13');
  });
  it('uses the documented per-node range endpoint', async () => {
    let path = '';
    const client = createClient({ fetchImpl: (async (input) => { path = new URL(String(input)).pathname; return Response.json({ results: [] }); }) as typeof fetch });
    await rangeMetricsApi(client).cluster({ cluster: 'host', scope: 'node', node: 'gpu01', metrics: ['node_cpu_usage'], start: 1000, end: 2000, step: '60s' });
    expect(path).toBe('/kapis/monitoring.kubesphere.io/v1alpha3/nodes/gpu01');
  });
});

/**
 * The 容器组 tab of the node detail used to render three columns (名称 / 项目 / 状态) while
 * the old console's card carried the pod IP, a per-pod CPU/memory reading and an expandable
 * container list. The data was in the response all along — `WorkloadSummary.podIP` and the
 * pod object behind it — so these cases pin the mapping rather than a new read.
 */
describe('node pod rows carry what the container tab shows', () => {
  const pod = {
    metadata: { name: 'api-0', namespace: 'llm-apps', creationTimestamp: '2026-11-21T10:00:00Z' },
    spec: {
      nodeName: 'node-a',
      containers: [
        { name: 'api', image: 'registry/api:1.4', resources: { requests: { cpu: '250m' }, limits: { memory: '2Gi' } } },
        { name: 'sidecar', image: 'registry/envoy:1.30', resources: {} },
      ],
      initContainers: [{ name: 'init-db', image: 'registry/wait:1' }],
    },
    status: {
      phase: 'Running',
      podIP: '10.233.71.9',
      containerStatuses: [
        { name: 'api', ready: true, restartCount: 2 },
        { name: 'sidecar', ready: false, restartCount: 0 },
      ],
    },
  };

  it('keeps the pod IP and adds the container list, init containers first', async () => {
    const client = createClient({ fetchImpl: (async () =>
      Response.json({ items: [pod], metadata: {} })) as typeof fetch });
    const rows = await nodeResourcesApi(client).pods({ cluster: 'host', node: 'node-a' });

    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    // The IP column: present in the summary since the pod list work, never rendered here.
    expect(row.podIP).toBe('10.233.71.9');
    expect(row.containers.map((entry) => entry.name)).toEqual(['init-db', 'api', 'sidecar']);
    expect(row.totalContainers).toBe(3);
    // Only reported containers count as ready; init containers have no status here.
    expect(row.readyContainers).toBe(1);
    expect(row.containers.find((entry) => entry.name === 'api')).toMatchObject({
      image: 'registry/api:1.4', ready: true, restarts: 2,
      cpuRequest: '250m', cpuLimit: '-', memoryRequest: '-', memoryLimit: '2Gi',
    });
    // A container that declares nothing reports '-', not an empty string that reads as zero.
    expect(row.containers.find((entry) => entry.name === 'sidecar')).toMatchObject({
      cpuRequest: '-', memoryRequest: '-', memoryLimit: '-',
    });
  });

  it('reads the node’s pod metrics from nodes/<node>/pods with the cluster in the path', async () => {
    let url: URL | undefined;
    const client = createClient({ fetchImpl: (async (input) => {
      url = new URL(String(input));
      return Response.json({ results: [] });
    }) as typeof fetch });
    await nodeResourcesApi(client).podMetrics({ cluster: 'agent', node: 'node-a' });

    /*
     * Two things break silently here and neither is caught by a type: the cluster must be
     * a path segment (the monitoring handler ignores `?cluster=` and the host answers for
     * a member cluster), and the scope is `nodes/<node>/pods` — the path the old console
     * read for the same card.
     */
    expect(url?.pathname).toBe('/kapis/clusters/agent/monitoring.kubesphere.io/v1alpha3/nodes/node-a/pods');
    expect(url?.searchParams.get('metrics_filter')).toBe('pod_cpu_usage$|pod_memory_usage_wo_cache$');
    expect(url?.searchParams.get('cluster')).toBeNull();
  });

  it('keys usage by namespace/pod and leaves an unreported metric absent', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({
      results: [
        { metric_name: 'pod_cpu_usage', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '0.42'] }] } },
        // Memory missing on purpose: unreported must stay absent so the column renders '-'
        // instead of claiming the pod uses 0 bytes.
        { metric_name: 'pod_cpu_usage', data: { result: [{ metric: { namespace: 'llm-apps' }, value: [1, '9'] }] } },
      ],
    })) as typeof fetch });
    const usage = await nodeResourcesApi(client).podMetrics({ cluster: 'host', node: 'node-a' });

    expect(usage['llm-apps/api-0']).toEqual({ cpu: 0.42 });
    expect(usage['llm-apps/api-0']!.memory).toBeUndefined();
    // A sample with no pod identity must not become a row.
    expect(Object.keys(usage)).toHaveLength(1);
  });
});
