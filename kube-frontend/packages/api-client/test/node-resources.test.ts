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
      calls.push({ url: String(input), ...(init?.method ? { method: init.method } : {}) });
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

  /*
   * Init containers keep their own status list.
   *
   * Kubernetes reports working containers under `status.containerStatuses` and init
   * containers under `status.initContainerStatuses`. Reading only the first list left
   * every init container `ready: false` with 0 restarts forever — including the ones
   * that had completed successfully, which is most of them on a running pod.
   */
  it('reads init container statuses from initContainerStatuses and counts a completed one as ready', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({ items: [{
      metadata: { name: 'api-0', namespace: 'llm-apps' },
      spec: {
        containers: [{ name: 'api', image: 'registry/api:1.4' }],
        initContainers: [
          { name: 'init-db', image: 'registry/wait:1' },
          { name: 'init-fail', image: 'registry/wait:1' },
        ],
      },
      status: {
        phase: 'Running',
        containerStatuses: [{ name: 'api', ready: true, restartCount: 0 }],
        initContainerStatuses: [
          { name: 'init-db', ready: false, restartCount: 3, state: { terminated: { exitCode: 0, reason: 'Completed' } } },
          { name: 'init-fail', ready: false, restartCount: 1, state: { waiting: { reason: 'CrashLoopBackOff' } } },
        ],
      },
    }], metadata: {} })) as typeof fetch });
    const row = (await nodeResourcesApi(client).pods({ cluster: 'host', node: 'node-a' }))[0]!;

    const initDone = row.containers.find((entry) => entry.name === 'init-db')!;
    expect(initDone).toMatchObject({ init: true, ready: true, restarts: 3 });
    expect(initDone.state).toEqual({ phase: 'terminated', reason: 'Completed', exitCode: 0 });

    // A failed init container is not ready, and its reason is what the reader needs.
    expect(row.containers.find((entry) => entry.name === 'init-fail')).toMatchObject({
      ready: false, state: { phase: 'waiting', reason: 'CrashLoopBackOff' },
    });
    // One ready working container plus the completed init container.
    expect(row.readyContainers).toBe(2);
  });

  /*
   * The container row the old card expanded into carried ports, probes, hooks and the
   * container's own state. All four are on the pod object; none of them reached the
   * dialog before, so the row could not answer "what does this expose" or "why is it
   * restarting".
   */
  it('flattens ports, probes, lifecycle hooks and the container state', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({ items: [{
      metadata: { name: 'web-0', namespace: 'default' },
      spec: {
        containers: [{
          name: 'web',
          image: 'registry/web:2',
          ports: [{ containerPort: 8080, protocol: 'TCP', name: 'http' }, { containerPort: 9090, protocol: 'UDP' }],
          readinessProbe: { httpGet: { path: '/health', port: 8080, scheme: 'HTTP' }, initialDelaySeconds: 5, timeoutSeconds: 2 },
          livenessProbe: { tcpSocket: { port: 8080 } },
          startupProbe: { exec: { command: ['/bin/check', '-v'] } },
          lifecycle: {
            postStart: { exec: { command: ['/bin/init'] } },
            preStop: { httpGet: { path: '/drain', port: 8080 } },
          },
        }],
      },
      status: {
        phase: 'Running',
        containerStatuses: [{
          name: 'web', ready: false, restartCount: 7,
          state: { waiting: { reason: 'CrashLoopBackOff' } },
        }],
      },
    }], metadata: {} })) as typeof fetch });
    const container = (await nodeResourcesApi(client).pods({ cluster: 'host', node: 'node-a' }))[0]!.containers[0]!;

    expect(container.ports).toEqual([
      { containerPort: 8080, protocol: 'TCP', name: 'http' },
      { containerPort: 9090, protocol: 'UDP', name: '' },
    ]);
    // The three handlers, in the old row's own words, and its delay/timeout pair.
    expect(container.probes).toEqual([
      { kind: 'readiness', type: 'httpGet', detail: 'GET /health on port 8080 (HTTP)', initialDelaySeconds: 5, timeoutSeconds: 2 },
      { kind: 'liveness', type: 'tcpSocket', detail: 'Open socket on port 8080 (TCP)', initialDelaySeconds: 0, timeoutSeconds: 0 },
      { kind: 'startup', type: 'exec', detail: '/bin/check -v', initialDelaySeconds: 0, timeoutSeconds: 0 },
    ]);
    expect(container.lifecycle).toEqual([
      { kind: 'postStart', type: 'exec', detail: '/bin/init' },
      { kind: 'preStop', type: 'httpGet', detail: 'GET /drain on port 8080 (HTTP)' },
    ]);
    // The state block is why the row says "restarting": a badge alone cannot.
    expect(container.state).toEqual({ phase: 'waiting', reason: 'CrashLoopBackOff' });
  });

  it('lists every address a multi-NIC pod holds, primary first and without duplicates', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({ items: [{
      metadata: {
        name: 'rdma-0', namespace: 'hpc',
        annotations: {
          'k8s.v1.cni.cncf.io/networks-status': JSON.stringify([
            { name: 'calico', ips: ['10.233.71.9'] },
            { name: 'sriov-net', ips: ['192.168.10.5', 'fd00::5'] },
          ]),
        },
      },
      spec: { nodeName: 'node-a', containers: [{ name: 'app', image: 'registry/app:1' }] },
      status: { phase: 'Running', podIP: '10.233.71.9' },
    }], metadata: {} })) as typeof fetch });
    const row = (await nodeResourcesApi(client).pods({ cluster: 'host', node: 'node-a' }))[0]!;
    // The primary repeats inside the first Multus entry; it must appear once.
    expect(row.podIPs).toEqual(['10.233.71.9', '192.168.10.5', 'fd00::5']);
  });

  it('falls back to the primary address when the Multus annotation cannot be parsed', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({ items: [{
      metadata: { name: 'p', namespace: 'default', annotations: { 'k8s.v1.cni.cncf.io/networks-status': '{not json' } },
      spec: { nodeName: 'node-a', containers: [{ name: 'app', image: 'registry/app:1' }] },
      status: { phase: 'Running', podIP: '10.0.0.7' },
    }], metadata: {} })) as typeof fetch });
    const row = (await nodeResourcesApi(client).pods({ cluster: 'host', node: 'node-a' }))[0]!;
    // A guessed second address would be worse than none; the primary is still true.
    expect(row.podIPs).toEqual(['10.0.0.7']);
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
    /*
     * Four metrics, and an **instant** read.
     *
     * `last=true` is not a detail: with `start`/`end`/`step` the API answers a matrix
     * (`data.result[].values[]`) and this read used to parse `value`, so every row on the
     * 容器组 tab showed `-` while the API had 174 series (measured on mlu370, 2026-11-22).
     * The range parameters are asserted absent so a future "tidy-up" cannot reintroduce
     * the mismatch.
     */
    expect(url?.searchParams.get('metrics_filter'))
      .toBe('pod_cpu_usage$|pod_memory_usage_wo_cache$|pod_gpu_usage$|pod_gpu_memory_usage$');
    expect(url?.searchParams.get('last')).toBe('true');
    expect(url?.searchParams.get('start')).toBeNull();
    expect(url?.searchParams.get('step')).toBeNull();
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

  /*
   * The regression that made this tab look broken: a **matrix** answer.
   *
   * The monitoring API returns `values: [[ts, "v"], …]` for a range query and `value` for
   * an instant one. The first implementation of this read asked for a range and parsed
   * `value`, so every cell rendered `-` against a 200 response with data in it. Both
   * shapes are accepted now, and the last sample of a matrix is the current value.
   */
  it('reads a range matrix answer as well as an instant vector, taking the newest sample', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({
      results: [
        {
          metric_name: 'pod_cpu_usage',
          data: {
            resultType: 'matrix',
            result: [{
              metric: { namespace: 'llm-apps', pod: 'api-0' },
              values: [[100, '0.10'], [160, '0.25'], [220, '0.42']],
            }],
          },
        },
        {
          metric_name: 'pod_gpu_memory_usage',
          data: {
            resultType: 'matrix',
            // A non-finite sample must not become 0 — it is "not reported".
            result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, values: [[220, 'NaN']] }],
          },
        },
      ],
    })) as typeof fetch });
    const usage = await nodeResourcesApi(client).podMetrics({ cluster: 'host', node: 'node-a' });
    expect(usage['llm-apps/api-0']).toEqual({ cpu: 0.42 });
    expect(usage['llm-apps/api-0']!.gpuMemory).toBeUndefined();
  });

  it('reads GPU cards and GPU memory beside CPU and memory', async () => {
    const client = createClient({ fetchImpl: (async () => Response.json({
      results: [
        { metric_name: 'pod_cpu_usage', data: { result: [{ metric: { namespace: 'spaces', pod: 'qwen' }, value: [1, '0.046'] }] } },
        { metric_name: 'pod_memory_usage_wo_cache', data: { result: [{ metric: { namespace: 'spaces', pod: 'qwen' }, value: [1, '3900469248'] }] } },
        { metric_name: 'pod_gpu_usage', data: { result: [{ metric: { namespace: 'spaces', pod: 'qwen' }, value: [1, '0'] }] } },
        { metric_name: 'pod_gpu_memory_usage', data: { result: [{ metric: { namespace: 'spaces', pod: 'qwen' }, value: [1, '12152995840'] }] } },
      ],
    })) as typeof fetch });
    const usage = await nodeResourcesApi(client).podMetrics({ cluster: 'host', node: 'node-a' });
    // A real 0 stays 0: idle is a measurement, not a missing one.
    expect(usage['spaces/qwen']).toEqual({ cpu: 0.046, memory: 3900469248, gpu: 0, gpuMemory: 12152995840 });
  });

  /*
   * Trends are a range read, scoped to the rows on screen.
   *
   * Four metrics for 185 pods over 30 minutes measured 758 KB on mlu370, so the request
   * carries `resources_filter` for the visible page rather than the whole node. Grouping
   * is by `namespace/pod` because a pod name is not unique across projects.
   */
  it('reads per-pod trends for the visible rows and groups them by namespace/pod', async () => {
    let url: URL | undefined;
    const client = createClient({ fetchImpl: (async (input) => {
      url = new URL(String(input));
      return Response.json({
        results: [
          { metric_name: 'pod_cpu_usage', data: { result: [
            { metric: { namespace: 'llm-apps', pod: 'api-0' }, values: [[100, '0.1'], [160, '0.2']] },
            { metric: { namespace: 'argo', pod: 'api-0' }, values: [[160, '0.3']] },
          ] } },
          // A series with no finite sample is absent, never a row of zeros.
          { metric_name: 'pod_gpu_usage', data: { result: [
            { metric: { namespace: 'llm-apps', pod: 'api-0' }, values: [[160, 'NaN']] },
          ] } },
        ],
      });
    }) as typeof fetch });
    const trends = await nodeResourcesApi(client).podTrends({
      cluster: 'agent', node: 'node-a',
      pods: ['llm-apps/api-0', 'argo/api-0'],
      metrics: ['pod_cpu_usage', 'pod_gpu_usage'],
      start: 100_000, end: 220_000, step: '60s',
    });

    expect(url?.pathname).toBe('/kapis/clusters/agent/monitoring.kubesphere.io/v1alpha3/nodes/node-a/pods');
    expect(url?.searchParams.get('metrics_filter')).toBe('pod_cpu_usage$|pod_gpu_usage$');
    expect(url?.searchParams.get('resources_filter')).toBe('api-0$');
    // Epoch milliseconds in, epoch seconds on the wire — the API speaks seconds.
    expect(url?.searchParams.get('start')).toBe('100');
    expect(url?.searchParams.get('end')).toBe('220');
    expect(url?.searchParams.get('step')).toBe('60s');

    expect(trends.map((entry) => `${entry.key}:${entry.metric}`).sort())
      .toEqual(['argo/api-0:pod_cpu_usage', 'llm-apps/api-0:pod_cpu_usage']);
    expect(trends.find((entry) => entry.key === 'llm-apps/api-0')?.points).toEqual([
      { at: 100_000, value: 0.1 }, { at: 160_000, value: 0.2 },
    ]);
  });

  it('skips the trend request when the page has no rows', async () => {
    let called = false;
    const client = createClient({ fetchImpl: (async () => { called = true; return Response.json({ results: [] }); }) as typeof fetch });
    expect(await nodeResourcesApi(client).podTrends({
      cluster: 'host', node: 'node-a', pods: [], metrics: ['pod_cpu_usage'], start: 0, end: 1000, step: '60s',
    })).toEqual([]);
    expect(called).toBe(false);
  });
});
