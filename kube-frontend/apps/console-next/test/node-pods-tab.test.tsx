import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeResourcesPanel } from '@/pages/cluster/NodeResourcesPanel';

/**
 * The 容器组 tab of the node detail.
 *
 * It used to render three columns (名称 / 项目 / 状态) while the old console's card carried
 * the pod IP, a per-pod CPU/memory reading and an expandable container list — the data was
 * in the response all along, the tab just never mapped it. These assertions are the ones a
 * reader would make: the IP matches the object, an unreported metric is "-" and not 0, and
 * the container counter opens a list of that pod's containers.
 *
 * They are also the guard against the failure mode that produced the bug: a list that
 * looks finished with the three generic columns and passes every gate.
 */

const POD = {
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

interface Reads { pods: number; metrics: number }

function stub(options: { metricsFail?: boolean; memoryMissing?: boolean } = {}): Reads {
  const reads: Reads = { pods: 0, metrics: 0 };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith('/pods') && url.searchParams.has('nodeName')) {
      reads.pods += 1;
      return Response.json({ items: [POD], metadata: {} });
    }
    if (url.pathname.includes('/monitoring.kubesphere.io/v1alpha3/nodes/')) {
      reads.metrics += 1;
      if (options.metricsFail) return new Response('no monitoring backend', { status: 503 });
      return Response.json({
        results: [
          { metric_name: 'pod_cpu_usage', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '0.42'] }] } },
          ...(options.memoryMissing
            ? []
            : [{ metric_name: 'pod_memory_usage_wo_cache', data: { result: [{ metric: { namespace: 'llm-apps', pod: 'api-0' }, value: [1, '268435456'] }] } }]),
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('node detail 容器组 tab', () => {
  it('renders the seven columns the old card carried, keeping 项目 and 状态', async () => {
    stub();
    renderPanel();
    const header = await waitFor(() => {
      const row = document.querySelector('[data-ai-id="node-detail:pods"] thead');
      expect(row).toBeTruthy();
      return row as HTMLElement;
    });
    const labels = [...header.querySelectorAll('th')].map((cell) => cell.textContent?.trim() ?? '');
    for (const expected of ['名称', '项目', '状态', '容器组 IP', 'CPU', '内存', '容器']) {
      expect(labels).toContain(expected);
    }
    // 项目 stays before the new IP column: the tab's own columns keep their order.
    expect(labels.indexOf('项目')).toBeLessThan(labels.indexOf('容器组 IP'));
  });

  it('shows the object’s pod IP and the monitoring values', async () => {
    stub();
    renderPanel();
    const ip = await waitFor(() => {
      const cell = document.querySelector('[data-ai-id="node-pods:pod-ip"]');
      expect(cell).toBeTruthy();
      return cell as HTMLElement;
    });
    expect(ip.textContent?.trim()).toBe('10.233.71.9');
    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="node-pods:cpu"]')?.textContent?.trim()).toBe('420 m');
      expect(document.querySelector('[data-ai-id="node-pods:memory"]')?.textContent?.trim()).toBe('256.00 MiB');
    });
  });

  it('renders "-" rather than 0 when a metric is not reported', async () => {
    stub({ memoryMissing: true });
    renderPanel();
    await waitFor(() => {
      expect(document.querySelector('[data-ai-id="node-pods:cpu"]')?.textContent?.trim()).toBe('420 m');
    });
    // The absent series must not become "0 B": unreported and idle are different facts.
    expect(document.querySelector('[data-ai-id="node-pods:memory"]')?.textContent?.trim()).toBe('-');
  });

  it('keeps the rows when monitoring fails, and says why the two columns are empty', async () => {
    stub({ metricsFail: true });
    renderPanel();
    const notice = await waitFor(() => {
      const node = document.querySelector('[data-ai-id="node-pods:metrics-unavailable"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    expect(notice.textContent).toContain('监控不可用');
    // The pod row itself is still true: a monitoring outage must not hide the list.
    expect(document.querySelector('[data-ai-id="node-pods:pod-ip"]')?.textContent?.trim()).toBe('10.233.71.9');
    expect(document.querySelector('[data-ai-id="node-pods:cpu"]')?.textContent?.trim()).toBe('-');
  });

  it('opens the container list from the counter, init containers first', async () => {
    stub();
    renderPanel();
    const counter = await waitFor(() => {
      const node = document.querySelector('[data-ai-id="node-pods:containers:api-0"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    // One of three containers is ready (init containers report no status).
    expect(counter.textContent?.trim()).toBe('1/3');
    fireEvent.click(counter);
    const dialog = await waitFor(() => {
      const node = document.querySelector('[data-ai-id="node-pods:containers:dialog"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    const rows = [...dialog.querySelectorAll('[data-ai-row]')].map((row) => row.getAttribute('data-ai-row'));
    expect(rows).toEqual(['init-db', 'api', 'sidecar']);
    expect(within(dialog).getByText('registry/api:1.4')).toBeTruthy();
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
    const search = await waitFor(() => {
      const node = document.querySelector('[data-ai-id="node-pods:search"]');
      expect(node).toBeTruthy();
      return node as HTMLInputElement;
    });
    fireEvent.change(search, { target: { value: 'api' } });
    const clear = await waitFor(() => {
      const node = document.querySelector('[data-ai-id="node-pods:search:clear"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    // The accessible name is the translated sentence, not ai-kit's built-in wording.
    expect(clear.getAttribute('aria-label')).toBe('清除按名称搜索');
    fireEvent.click(clear);
    expect((document.querySelector('[data-ai-id="node-pods:search"]') as HTMLInputElement).value).toBe('');
    expect(document.querySelector('[data-ai-id="node-pods:search:clear"]')).toBeNull();
  });
});
