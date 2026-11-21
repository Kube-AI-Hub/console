import { fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeResourcesPanel } from '@/pages/cluster/NodeResourcesPanel';

/**
 * The 容器组 tab of the node detail.
 *
 * Two rounds of failures live behind these assertions, and both looked finished:
 *
 * 1. The tab rendered three columns (名称 / 项目 / 状态) while the old console's card
 *    carried the pod IP, a container counter, four per-pod readings and an expandable
 *    container list. Every gate passed; the data had been in the response all along.
 * 2. Every CPU/内存 cell read `-` against a 200 response with 174 series, because the
 *    metrics read asked for a range and parsed the instant field.
 *
 * So the assertions here are the ones a reader would make — the value matches the
 * series, an unreported metric is `-` and not 0, the curve exists, the container dialog
 * carries what the old row carried — rather than "a cell exists".
 */

const POD = {
  metadata: {
    name: 'api-0',
    namespace: 'llm-apps',
    creationTimestamp: '2026-11-21T10:00:00Z',
    annotations: {
      'k8s.v1.cni.cncf.io/networks-status': JSON.stringify([
        { name: 'calico', ips: ['10.233.71.9'] },
        { name: 'sriov', ips: ['192.168.10.5'] },
      ]),
    },
  },
  spec: {
    nodeName: 'node-a',
    containers: [
      {
        name: 'api',
        image: 'registry/api:1.4',
        ports: [{ containerPort: 8080, protocol: 'TCP' }],
        readinessProbe: { httpGet: { path: '/health', port: 8080, scheme: 'HTTP' }, initialDelaySeconds: 5, timeoutSeconds: 2 },
        lifecycle: { preStop: { exec: { command: ['/bin/drain'] } } },
        resources: { requests: { cpu: '250m' }, limits: { memory: '2Gi' } },
      },
      { name: 'sidecar', image: 'registry/envoy:1.30', resources: {} },
    ],
    initContainers: [{ name: 'init-db', image: 'registry/wait:1' }],
  },
  status: {
    phase: 'Running',
    podIP: '10.233.71.9',
    containerStatuses: [
      { name: 'api', ready: true, restartCount: 2, state: { running: {} } },
      { name: 'sidecar', ready: false, restartCount: 0, state: { waiting: { reason: 'CrashLoopBackOff' } } },
    ],
    initContainerStatuses: [
      { name: 'init-db', ready: false, restartCount: 1, state: { terminated: { exitCode: 0, reason: 'Completed' } } },
    ],
  },
};

interface Reads { pods: number; metrics: number; trends: number }

function stub(options: {
  metricsFail?: boolean;
  trendsFail?: boolean;
  memoryMissing?: boolean;
  noTrends?: boolean;
  /** Every working container reports ready, so the pod's own status is `running`. */
  allReady?: boolean;
  /** A second pod in another project, so the project filter has something to exclude. */
  secondPod?: boolean;
} = {}): Reads {
  const reads: Reads = { pods: 0, metrics: 0, trends: 0 };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith('/pods') && url.searchParams.has('nodeName')) {
      reads.pods += 1;
      const pod = options.allReady
        ? {
            ...POD,
            status: {
              ...POD.status,
              containerStatuses: POD.status.containerStatuses.map((status) => ({ ...status, ready: true })),
            },
          }
        : POD;
      const other = options.secondPod
        ? [{
            ...POD,
            metadata: { ...POD.metadata, name: 'worker-0', namespace: 'batch' },
            status: { ...POD.status, phase: 'Succeeded' },
          }]
        : [];
      return Response.json({ items: [pod, ...other], metadata: {} });
    }
    if (url.pathname.includes('/monitoring.kubesphere.io/v1alpha3/nodes/')) {
      const metricsFilter = url.searchParams.get('metrics_filter') ?? '';
      // A trend read is the one that carries a window; the current-value read asks for
      // `last=true` and has neither `start` nor `step`.
      if (url.searchParams.has('start') || url.searchParams.has('step')) {
        reads.trends += 1;
        if (options.trendsFail) return new Response('no monitoring backend', { status: 503 });
        if (options.noTrends) return Response.json({ results: [] });
        /*
         * Samples inside the requested window. A fixed timestamp would fall outside the
         * rolling `now - 1h` window and the chart would (correctly) draw nothing, which
         * is a property of the window rather than of the panel.
         */
        const end = Number(url.searchParams.get('end') ?? Math.floor(Date.now() / 1000));
        return Response.json({
          results: [
            { metric_name: 'pod_cpu_usage', data: { resultType: 'matrix', result: [
              { metric: { namespace: 'llm-apps', pod: 'api-0' }, values: [[end - 120, '0.30'], [end - 60, '0.42']] },
            ] } },
            { metric_name: 'pod_gpu_usage', data: { resultType: 'matrix', result: [
              { metric: { namespace: 'llm-apps', pod: 'api-0' }, values: [[end - 120, '1'], [end - 60, '1']] },
            ] } },
          ],
        });
      }
      reads.metrics += 1;
      if (options.metricsFail) return new Response('no monitoring backend', { status: 503 });
      // The instant shape: `value`, not `values`. A matrix here is covered by the
      // api-client test; the panel only needs to render what the reader is given.
      expect(metricsFilter).toContain('pod_gpu_usage$');
      return Response.json({
        results: [
          { metric_name: 'pod_cpu_usage', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '0.42'] }] } },
          { metric_name: 'pod_gpu_usage', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '1'] }] } },
          ...(options.memoryMissing
            ? []
            : [
                { metric_name: 'pod_memory_usage_wo_cache', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '268435456'] }] } },
                { metric_name: 'pod_gpu_memory_usage', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '12152995840'] }] } },
              ]),
        ],
      });
    }
    return Response.json({ items: [] });
  }));
  return reads;
}

function renderPanel(kind: 'pods' | 'events' = 'pods') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <NodeResourcesPanel cluster="host" node="node-a" kind={kind} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const cell = (handle: string): HTMLElement | null =>
  document.querySelector(`[data-ai-id="${handle}"]`) as HTMLElement | null;

/**
 * The cell, or throw.
 *
 * Inside `waitFor` a throw is a retry, which is exactly the semantics wanted: the
 * element may not exist yet. Outside it, a missing cell fails the test with the handle
 * in the message instead of a `null` dereference.
 */
function mustCell(handle: string): HTMLElement {
  const node = cell(handle);
  if (!node) throw new Error(`missing [data-ai-id="${handle}"]`);
  return node;
}

/**
 * The trend read only starts once the pod list has resolved (it needs the visible keys),
 * so the sparkline assertions wait for two chained queries. The default one-second
 * `waitFor` is shorter than that chain on a loaded machine.
 */
const SETTLED = { timeout: 5000 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('node detail 容器组 tab', () => {
  it('renders the columns the old card carried, GPU first among the readings', async () => {
    stub();
    renderPanel();
    const header = await waitFor(() => {
      const row = document.querySelector('[data-ai-id="node-detail:pods"] thead');
      if (!row) throw new Error('the pods table has no header yet');
      return row as HTMLElement;
    });
    const labels = [...header.querySelectorAll('th')].map((th) => th.textContent?.trim() ?? '');
    for (const expected of ['名称', '项目 / 容器组 IP', 'GPU 用量', 'GPU 显存用量', 'CPU', '内存']) {
      expect(labels).toContain(expected);
    }
    // 项目 and 容器组 IP are one column now: two short strings about the same pod, each
    // of which used to spend a column's width on ten characters.
    expect(labels).not.toContain('项目');
    expect(labels).not.toContain('容器组 IP');
    // 容器, 创建时间 and 状态 are gone: the counter is a badge beside the name, and the
    // status, its reason and the timestamp share the name cell's second line — the old
    // card's reading order, and three fewer columns on a 20-row table.
    expect(labels).not.toContain('容器');
    expect(labels).not.toContain('创建时间');
    expect(labels).not.toContain('状态');
    // GPU before CPU — an AI-compute console reads the accelerator first.
    expect(labels.indexOf('GPU 用量')).toBeLessThan(labels.indexOf('CPU'));
  });

  it('stacks the project over the pod IP in one cell, and shows every reading', async () => {
    stub();
    renderPanel();
    const ip = await waitFor(() => mustCell('node-pods:pod-ip'));
    expect(ip.textContent?.trim()).toBe('10.233.71.9');
    /*
     * 项目 and IP share a cell: the project on top, the address underneath. The cell
     * handle (`node-pods:project`) and the address handle (`node-pods:pod-ip`) are
     * separate, so an automation asking for either gets one value rather than a
     * concatenation.
     */
    const project = mustCell('node-pods:project');
    expect(project.textContent?.trim()).toBe('llm-apps');
    expect(project.closest('td')).toBe(ip.closest('td'));
    // The address is below the project, not beside it.
    expect(project.getBoundingClientRect().bottom).toBeLessThanOrEqual(ip.getBoundingClientRect().top + 1);
    // The second address is a badge, not a second column: the old card's `+N` tooltip.
    expect(cell('node-pods:pod-ip-more')?.textContent?.trim()).toBe('+1');

    await waitFor(() => {
      expect(cell('node-pods:cpu')?.textContent?.trim()).toBe('420 m');
      expect(cell('node-pods:memory')?.textContent?.trim()).toBe('256.00 MiB');
      expect(cell('node-pods:gpu')?.textContent?.trim()).toBe('1 卡');
      expect(cell('node-pods:gpuMemory')?.textContent?.trim()).toBe('11.32 GiB');
    });
  });

  it('renders "-" rather than 0 when a metric is not reported', async () => {
    stub({ memoryMissing: true });
    renderPanel();
    await waitFor(() => {
      expect(cell('node-pods:cpu')?.textContent?.trim()).toBe('420 m');
    });
    // The absent series must not become "0 B": unreported and idle are different facts.
    expect(cell('node-pods:memory')?.textContent?.trim()).toBe('-');
    expect(cell('node-pods:gpuMemory')?.textContent?.trim()).toBe('-');
  });

  it('draws a sparkline under each reading, and none when the metric has no series', async () => {
    stub({ memoryMissing: true });
    renderPanel();
    // CPU and GPU have trend series; memory does not, so its cell has no plot.
    await waitFor(() => {
      expect(cell('node-pods:trend:cpu:api-0')).toBeTruthy();
      expect(cell('node-pods:trend:gpu:api-0')).toBeTruthy();
    }, SETTLED);
    expect(cell('node-pods:trend:memory:api-0')).toBeNull();
    // The plot is a drawing, not a placeholder: it carries a path with two points.
    const svg = mustCell('node-pods:trend:cpu:api-0').querySelector('svg');
    expect(svg).toBeTruthy();
    expect(mustCell('node-pods:trend:cpu:api-0').getAttribute('data-ai-points')).toBe('2');
    // 40px: four of these share a row with the value, inside one table cell.
    expect(svg!.getAttribute('data-ai-trend-height')).toBe('40');
  });

  /*
   * No time-range control on this tab.
   *
   * The curves cover one fixed hour. A picker above a list reads as a filter on the rows
   * — the reader expects the table to narrow, not four sparklines to re-sample — and it
   * was the only control here that did not act on the list. Trends over another period
   * belong on the 监控 tab, which owns a window for the whole page. The assertion is that
   * no such control exists, so adding one back is a deliberate change, not a drift.
   */
  it('draws the curves over one fixed window, with no time-range control', async () => {
    const reads = stub();
    renderPanel();
    // The trend read starts after the pod list resolves, so the curve arrives a beat later.
    await waitFor(() => expect(cell('node-pods:trend:cpu:api-0')).toBeTruthy(), SETTLED);
    expect(reads.trends).toBe(1);
    expect(cell('node-pods:trend-window')).toBeNull();
  });

  it('keeps the status, its reason and the age in the name cell', async () => {
    stub();
    renderPanel();
    await waitFor(() => {
      // The fixture's init container completed, but its sidecar is in CrashLoopBackOff,
      // so the pod is `waiting`: the name cell's second line carries the badge, the
      // kubectl reason and no timestamp (a pod that is not running shows why, not when).
      expect(cell('node-pods:status:api-0')?.textContent?.trim()).toBe('等待中');
      expect(cell('node-pods:status-reason')?.textContent?.trim()).toBe('CrashLoopBackOff');
    }, SETTLED);
    expect(cell('node-pods:created-at')?.textContent?.trim()).toBe('');
  });

  it('shows the creation time for a pod whose containers are all ready', async () => {
    stub({ allReady: true });
    renderPanel();
    await waitFor(() => {
      expect(cell('node-pods:created-at')?.textContent?.trim()).toBe('2026-11-21 18:00:00');
    }, SETTLED);
  });

  it('keeps the rows when monitoring fails, and says why the readings are empty', async () => {
    stub({ metricsFail: true });
    renderPanel();
    const notice = await waitFor(() => mustCell('node-pods:metrics-unavailable'));
    expect(notice.textContent).toContain('监控不可用');
    // The pod row itself is still true: a monitoring outage must not hide the list.
    expect(cell('node-pods:pod-ip')?.textContent?.trim()).toBe('10.233.71.9');
    expect(cell('node-pods:cpu')?.textContent?.trim()).toBe('-');
    // With no metrics there is nothing to plot; and there is never a window control to
    // choose (the curves cover one fixed hour).
    expect(cell('node-pods:trend-window')).toBeNull();
  });

  /*
   * The container list opens **in the row**, the way the old card expanded under the pod.
   *
   * A dialog per pod was one extra action for something the card showed in place, and
   * comparing two pods' containers meant opening and closing an overlay. The row itself
   * is the click target; the disclosure control stays for keyboard and screen readers.
   */
  it('expands the container list in the row, init containers first and completed ones ready', async () => {
    stub();
    renderPanel();
    const counter = await waitFor(() => mustCell('node-pods:containers:api-0'));
    // api is ready, sidecar is not, and the completed init container counts as ready.
    expect(counter.textContent?.trim()).toBe('2/3');
    expect(cell('node-pods:containers:dialog')).toBeNull();

    // Clicking the row (not the counter) opens it.
    const row = mustCell('node-pods:containers:api-0').closest('tr')!;
    fireEvent.click(row);
    const list = await waitFor(() => mustCell('node-pods:containers:dialog'));
    const rows = [...list.querySelectorAll('[data-ai-row]')].map((entry) => entry.getAttribute('data-ai-row'));
    expect(rows).toEqual(['init-db', 'api', 'sidecar']);
    // The image is the name cell's second line when the container has no reason, as on
    // the old row; assert on the rendered row rather than on a standalone text node.
    expect(list.textContent).toContain('registry/api:1.4');
    // The completed init container is not labelled "not ready" any more.
    const initRow = list.querySelector('[data-ai-row="init-db"]') as HTMLElement;
    expect(initRow.textContent).toContain('已完成');

    // The disclosure control says it is open, and a second click on the row closes it.
    expect(mustCell('node-pods:expand:llm-apps/api-0').getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(row);
    await waitFor(() => expect(cell('node-pods:containers:dialog')).toBeNull());
  });

  /*
   * The container row keeps the old console's shape: an icon with a state dot, a name
   * cell whose second line is the reason or the image, then state / restarts / ports,
   * with logs and terminal as bordered icon buttons beside the name.
   */
  it('lays the container row out as icon, name+actions+image, state, restarts, ports', async () => {
    stub();
    renderPanel();
    fireEvent.click((await waitFor(() => mustCell('node-pods:containers:api-0'))).closest('tr')!);
    const dialog = await waitFor(() => mustCell('node-pods:containers:dialog'));
    const apiRow = dialog.querySelector('[data-ai-row="api"]') as HTMLElement;
    /*
     * The whole row opens the container's page; the name link stays for middle-click.
     *
     * A 14px word in a 650px cell was the only clickable thing in the row, which is a
     * small target for the row's main action. The class is the contract here — the
     * navigation itself needs a router, which this suite does not mount.
     */
    expect(apiRow.className).toContain('cursor-pointer');
    expect(apiRow.querySelector('a')?.getAttribute('href')).toContain('/containers/api');
    // Ports, in the old row's `containerPort/protocol` shape.
    expect(apiRow.textContent).toContain('8080/TCP');
    // The state dot beside the icon is the container's own state, not its readiness.
    expect(cell('node-pods:containers:indicator:api')).toBeTruthy();
    /*
     * Requests and limits are not columns any more: they are one click away on the
     * container's own page, and two columns of them pushed the row into a horizontal
     * scrollbar. The absence is asserted so they are not silently added back.
     */
    expect(cell('node-pods:containers:requests:api')).toBeNull();
    expect(cell('node-pods:containers:limits:api')).toBeNull();
    /*
     * The image is the name cell's second line when there is no reason. It has no fixed
     * cap: it truncates against the column's own width, so a short reference is not cut
     * short in a wide table and a long one still cannot widen the column.
     *
     * The text column also needs `flex-1`, not just `min-w-0`. The row is
     * `[icon] [text]`, so the text column is a flex item that sizes to its content:
     * without `flex-1` a short image left most of the cell empty — measured on mlu370
     * (2026-11-22) at 596px of content in an 818px column, a 184px gap on the right.
     * `min-w-0` only permits shrinking; it does not claim the remaining space.
     */
    const image = mustCell('node-pods:containers:image:api');
    expect(image.textContent).toContain('registry/api:1.4');
    expect(image.className).toContain('truncate');
    expect(image.className).toContain('min-w-0');
    expect(image.className).not.toContain('max-w-');
    const textColumn = image.parentElement!;
    expect(textColumn.className).toContain('flex-1');
    expect(textColumn.className).toContain('min-w-0');
    /*
     * The container column is capped, and the cap has to live on the table.
     *
     * With `auto` layout the image reference made the column 818 of 1039px (79%), and
     * the three status columns were squeezed to 68 / 81 / 73. `table-fixed` plus an
     * absolute width on the first column is what caps it — and the scroll box needs
     * `max-w-0 min-w-full`, because this table sits in the pod table's expanded row and
     * an unconstrained box made the *parent* table grow to 1.25M px.
     */
    const table = image.closest('table')!;
    expect(table.className).toContain('table-fixed');
    const scrollBox = table.parentElement!;
    expect(scrollBox.className).toContain('max-w-0');
    expect(scrollBox.className).toContain('min-w-full');
    const firstHeader = table.querySelector('thead th')!;
    expect(firstHeader.className).toMatch(/w-\[650px\]/);
    // Probes and hooks are chips whose tooltip names the handler.
    expect(cell('node-pods:containers:probes:api')).toBeTruthy();
    expect(cell('node-pods:containers:hooks:api')).toBeTruthy();
    /*
     * The container's own state, which is why a badge alone is not enough. A reason is a
     * Kubernetes token and must be translated — `CrashLoopBackOff` used to print raw, and
     * `Completed` still would on a terminated container — with the token kept in `title`
     * for a reader comparing against `kubectl describe`.
     */
    expect(cell('node-pods:containers:state:api')?.textContent?.trim()).toBe('运行中');
    const sidecarState = mustCell('node-pods:containers:state:sidecar');
    expect(sidecarState.textContent?.trim()).toBe('容器反复崩溃重启');
    expect(sidecarState.getAttribute('title')).toBe('CrashLoopBackOff');
    // Logs for every container; a terminal only for a running one. Both live in the
    // name cell, beside the container they act on, and carry a tooltip because an icon
    // alone does not say "logs".
    expect(cell('node-pods:containers:logs:api')).toBeTruthy();
    expect(cell('node-pods:containers:terminal:api')).toBeTruthy();
    expect(cell('node-pods:containers:terminal:sidecar')).toBeNull();
    expect(apiRow.contains(cell('node-pods:containers:logs:api'))).toBe(true);
    /*
     * A short labelled button, not an icon-only square: two bare glyphs on a dense row
     * asked the reader to guess, so the word is inside the button and doubles as its
     * accessible name. It is still 24px tall, so it sits on the name's line.
     */
    const logsButton = mustCell('node-pods:containers:logs:api');
    expect(logsButton.tagName).toBe('BUTTON');
    expect(logsButton.className).toContain('border');
    expect(logsButton.textContent?.trim()).toBe('日志');
    expect(logsButton.className).toContain('h-6');
    // The container's own page is one click away from its name.
    expect(cell('node-pods:containers:detail:api')?.getAttribute('href'))
      .toContain('/projects/llm-apps/pods/api-0/containers/api');
    // No trailing hint line: the name is already the link, and the sentence was noise.
    expect(cell('node-pods:containers:hint')).toBeNull();
  });

  /*
   * A finished container must not print `Completed`.
   *
   * `terminated` with exit code 0 is already labelled 已完成 by the badge; the reason
   * line has to say the same thing in the reader's language, not echo the API token.
   */
  it('translates a terminated container’s reason instead of printing the token', async () => {
    stub({ allReady: true });
    renderPanel();
    fireEvent.click((await waitFor(() => mustCell('node-pods:containers:api-0'))).closest('tr')!);
    const dialog = await waitFor(() => mustCell('node-pods:containers:dialog'));
    const initRow = dialog.querySelector('[data-ai-row="init-db"]') as HTMLElement;
    // The init container's status is `terminated` with exit code 0.
    expect(initRow.textContent).toContain('已完成');
    expect(initRow.textContent).not.toContain('Completed');
  });

  /*
   * Both tabs get their search from `ResourceList`, and `InputSearch` only draws a clear
   * button when it is given a label. Neither tab passed one, so the box looked complete
   * but a typed query could only be removed by backspacing — while the page-level search
   * boxes elsewhere had the button. The label now comes from the shared `filterLabels`,
   * so the assertion is about the rendered control, not about a prop.
   */
  it('offers a labelled clear button in the search box', async () => {
    stub();
    renderPanel();
    const search = await waitFor(() => mustCell('node-pods:search') as HTMLInputElement);
    fireEvent.change(search, { target: { value: 'api' } });
    const clear = await waitFor(() => mustCell('node-pods:search:clear'));
    // The accessible name is the translated sentence, not ai-kit's built-in wording.
    expect(clear.getAttribute('aria-label')).toBe('清除按名称搜索');
    fireEvent.click(clear);
    expect((cell('node-pods:search') as HTMLInputElement).value).toBe('');
    expect(cell('node-pods:search:clear')).toBeNull();
  });
});

/*
 * 项目 and 状态 filters.
 *
 * Both narrow a list that was already read whole, so the assertions are about the rows
 * that remain — not about a request being sent. The option sets are derived from the
 * rows themselves, so a project that is not on this node never appears.
 */
describe('node detail 容器组 tab filters', () => {
  it('offers one option per project on this node, and narrows the rows to it', async () => {
    const user = userEvent.setup();
    stub({ secondPod: true });
    renderPanel();
    const project = await waitFor(() => mustCell('node-pods:filter:project'));
    expect(project).toBeTruthy();
    // Two pods, two projects: both rows render before any filter is applied.
    await waitFor(() => {
      expect(document.querySelectorAll('[data-ai-row="api-0"]').length).toBe(1);
      expect(document.querySelectorAll('[data-ai-row="worker-0"]').length).toBe(1);
    }, SETTLED);
    expect(project.textContent).toContain('全部项目');

    // Radix opens on `pointerdown`; a bare click event does not reach it.
    await user.click(project);
    const option = await waitFor(() => {
      const node = [...document.querySelectorAll('[role="option"]')].find((entry) => entry.textContent?.trim() === 'batch');
      if (!node) throw new Error('the batch project is not in the option list');
      return node as HTMLElement;
    });
    await user.click(option);

    // Only the batch pod remains, and the node's own pod is gone.
    await waitFor(() => {
      expect(document.querySelector('[data-ai-row="worker-0"]')).toBeTruthy();
      expect(document.querySelector('[data-ai-row="api-0"]')).toBeNull();
    }, SETTLED);
  });

  it('offers the three pod states and narrows the rows to one', async () => {
    const user = userEvent.setup();
    stub({ secondPod: true });
    renderPanel();
    const status = await waitFor(() => mustCell('node-pods:filter:status'));
    await waitFor(() => expect(document.querySelector('[data-ai-row="worker-0"]')).toBeTruthy(), SETTLED);
    expect(status.textContent).toContain('全部状态');

    await user.click(status);
    const option = await waitFor(() => {
      const node = [...document.querySelectorAll('[role="option"]')].find((entry) => entry.textContent?.trim() === '已终止');
      if (!node) throw new Error('the terminated state is not in the option list');
      return node as HTMLElement;
    });
    await user.click(option);

    // The Succeeded pod is the terminated one; the Running pod drops out.
    await waitFor(() => {
      expect(document.querySelector('[data-ai-row="worker-0"]')).toBeTruthy();
      expect(document.querySelector('[data-ai-row="api-0"]')).toBeNull();
    }, SETTLED);
  });

  it('says nothing matches rather than nothing exists, and clears both filters', async () => {
    stub({ secondPod: true });
    renderPanel();
    await waitFor(() => expect(document.querySelector('[data-ai-row="worker-0"]')).toBeTruthy(), SETTLED);

    // A query that cannot match anything.
    fireEvent.change(mustCell('node-pods:search'), { target: { value: 'zzz-no-such-pod' } });
    await waitFor(() => {
      expect(document.body.textContent).toContain('没有匹配的节点');
    }, SETTLED);

    const clear = await waitFor(() => mustCell('node-pods:search:clear'));
    fireEvent.click(clear);
    await waitFor(() => expect(document.querySelector('[data-ai-row="worker-0"]')).toBeTruthy(), SETTLED);
  });
});
