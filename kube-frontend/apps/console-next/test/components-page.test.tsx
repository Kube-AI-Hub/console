import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createQueryClient } from '@/query';
import { I18nProvider } from '@/i18n';
import { ComponentsPage } from '@/pages/cluster/ComponentsPage';
import { ComponentDetailPage } from '@/pages/cluster/ComponentDetailPage';

/**
 * 系统组件列表与详情（2026-11-22）.
 *
 * The assertions are the facts a reader would check, not "a cell exists":
 *
 * - the status column has **three** values, because 已停止 (no backends) and 异常
 *   (some backends down) are different answers;
 * - 运行时间 is a duration and 启动时间 is a timestamp — the old card printed the
 *   former, this page printed the latter, and losing either loses a question;
 * - the detail page finds a component's backends by its **Service selector**, which is
 *   the only way to reach the 20 of 47 components whose pods do not share their name.
 */

const COMPONENTS = [
  // A component whose pod does not share its name: the prefix rule found nothing.
  { name: 'ks-minio-svc', namespace: 'kubesphere-system', label: { app: 'minio', release: 'ks-minio' }, startedAt: '2026-11-16T10:42:13Z', totalBackends: 1, healthyBackends: 1 },
  // A stopped one: no backends at all.
  { name: 'gpu-dcgm-exporter', namespace: 'kubesphere-monitoring-system', label: { 'app.kubernetes.io/name': 'dcgm-exporter' }, startedAt: '2025-12-21T23:03:40Z', totalBackends: 0, healthyBackends: 0 },
  // A degraded one: two of three backends.
  { name: 'tower', namespace: 'kubesphere-system', label: { app: 'tower' }, startedAt: '2026-03-20T03:02:38Z', totalBackends: 3, healthyBackends: 2 },
];

function stub(): { selectors: string[] } {
  const selectors: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith('/components')) return Response.json(COMPONENTS);
    if (url.pathname.endsWith('/clusters/host')) {
      return Response.json({
        metadata: { name: 'host' },
        spec: {},
        status: { conditions: [{ type: 'Ready', status: 'True' }], configz: { monitoring: true, logging: true, devops: true, servicemesh: false } },
      });
    }
    if (url.pathname.endsWith('/pods')) {
      selectors.push(url.searchParams.get('labelSelector') ?? '');
      return Response.json({
        items: [{
          metadata: { name: 'ks-minio-0', namespace: 'kubesphere-system', creationTimestamp: '2026-11-16T10:42:13Z' },
          spec: { nodeName: 'node-a', containers: [{ name: 'minio', image: 'registry/minio:1' }] },
          status: { phase: 'Running', podIP: '10.233.64.17', containerStatuses: [{ name: 'minio', ready: true, restartCount: 0, state: { running: {} } }] },
        }],
        metadata: {},
      });
    }
    if (url.pathname.includes('/monitoring.kubesphere.io/')) return Response.json({ results: [] });
    return Response.json({ items: [] });
  }));
  return { selectors };
}

function mount(element: React.ReactElement, path: string) {
  const client = createQueryClient();
  const rootRoute = createRootRoute();
  const listRoute = createRoute({ getParentRoute: () => rootRoute, path: '/kube-frontend/clusters/$cluster/components', component: () => element });
  const detailRoute = createRoute({ getParentRoute: () => rootRoute, path: '/kube-frontend/clusters/$cluster/components/$name', component: () => element });
  const router = createRouter({
    routeTree: rootRoute.addChildren([listRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale="zh">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const cell = (handle: string): HTMLElement | null =>
  document.querySelector(`[data-ai-id="${handle}"]`) as HTMLElement | null;

describe('系统组件列表', () => {
  it('shows three distinct statuses, not one badge for two different failures', async () => {
    stub();
    mount(<ComponentsPage cluster="host" />, '/kube-frontend/clusters/host/components');
    await screen.findByText('ks-minio-svc');

    await waitFor(() => {
      // No backends: 已停止.
      expect(cell('components:status:gpu-dcgm-exporter')?.textContent?.trim()).toBe('已停止');
      // Two of three: 异常.
      expect(cell('components:status:tower')?.textContent?.trim()).toBe('异常');
      // All up: 健康.
      expect(cell('components:status:ks-minio-svc')?.textContent?.trim()).toBe('健康');
    });
  });

  it('carries both a duration and a timestamp, because they answer different questions', async () => {
    stub();
    mount(<ComponentsPage cluster="host" />, '/kube-frontend/clusters/host/components');
    await screen.findByText('ks-minio-svc');

    await waitFor(() => {
      // The old card printed 运行时间 (`6 天`); the first version of this page replaced
      // it with the start time and lost "how long has this been up".
      expect(cell('components:uptime:ks-minio-svc')?.textContent).toMatch(/天|小时|分钟/);
      expect(cell('components:started:ks-minio-svc')?.textContent?.trim()).toBe('2026-11-16 18:42:13');
    });
  });

  it('counts only 异常 as an exception, because 已停止 is a permitted state', async () => {
    stub();
    mount(<ComponentsPage cluster="host" />, '/kube-frontend/clusters/host/components');
    await screen.findByText('ks-minio-svc');

    await waitFor(() => {
      // The fixture's 监控 group holds one **stopped** component (gpu-dcgm-exporter,
      // 0/0). The old page's `exceptionCount` counts `Warning` only, so a module whose
      // only problem is a deliberately stopped component must show no exception badge.
      expect(cell('components:stats:unhealthy:monitoring')).toBeNull();
      // 平台 has one genuinely degraded component (tower, 2/3) — that one does count.
      expect(cell('components:stats:unhealthy:kubeaihub')?.textContent).toContain('1');
      expect(cell('components:stats:unhealthy:kubernetes')).toBeNull();
    });
    // 服务网格 is off in configz, so its tile is not offered at all — the old page hid
    // the button for the same reason.
    expect(document.querySelector('[data-stat-key="istio"]')).toBeNull();
  });

  it('paints 已停止 neutral and sorts it after 异常', async () => {
    stub();
    mount(<ComponentsPage cluster="host" />, '/kube-frontend/clusters/host/components');
    await screen.findByText('ks-minio-svc');

    await waitFor(() => {
      const stopped = cell('components:status:gpu-dcgm-exporter');
      const degraded = cell('components:status:tower');
      // 已停止 is not a fault: the badge is neutral (grey), not danger.
      expect(stopped?.querySelector('[class*="danger"]')).toBeNull();
      expect(degraded?.querySelector('[class*="warning"]')).not.toBeNull();
      // And it sorts after the degraded one: "is anything broken" comes first.
      const rows = [...document.querySelectorAll('[data-ai-row]')].map((row) => row.getAttribute('data-ai-row'));
      expect(rows.indexOf('tower')).toBeLessThan(rows.indexOf('gpu-dcgm-exporter'));
    });
  });
});

describe('系统组件详情', () => {
  it('finds the backends through the Service selector, not the component name', async () => {
    const reads = stub();
    mount(<ComponentDetailPage />, '/kube-frontend/clusters/host/components/ks-minio-svc');

    // The pod is `ks-minio-0`, which does not start with `ks-minio-svc-`.
    await waitFor(() => expect(document.querySelector('[data-ai-row="ks-minio-0"]')).toBeTruthy(), { timeout: 5000 });
    // The selector that found it is the component's own `label`, sorted.
    expect(reads.selectors).toContain('app=minio,release=ks-minio');
    // And the page says so, so a reader can see why this pod belongs to this component.
    expect(cell('component-detail:selector')?.textContent).toContain('app=minio,release=ks-minio');
  });

  it('shows the pod IP, container counter and the four readings', async () => {
    stub();
    mount(<ComponentDetailPage />, '/kube-frontend/clusters/host/components/ks-minio-svc');
    await waitFor(() => expect(document.querySelector('[data-ai-row="ks-minio-0"]')).toBeTruthy(), { timeout: 5000 });

    expect(cell('component-pods:pod-ip')?.textContent?.trim()).toBe('10.233.64.17');
    expect(cell('component-pods:containers:ks-minio-0')?.textContent?.trim()).toBe('1/1');
    // No monitoring series in this fixture: `-`, never 0.
    expect(cell('component-pods:cpu')?.textContent?.trim()).toBe('-');
  });

  it('says a component does not exist rather than rendering an empty page', async () => {
    stub();
    mount(<ComponentDetailPage />, '/kube-frontend/clusters/host/components/not-a-component');
    await waitFor(() => expect(cell('component-detail:not-found')).toBeTruthy());
  });
});
