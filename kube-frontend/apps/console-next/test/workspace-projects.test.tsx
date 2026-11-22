import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createQueryClient } from '@/query';
import { I18nProvider } from '@/i18n';
import { WorkspaceProjectsPage } from '@/pages/workspace/WorkspaceProjectsPage';

/**
 * 租户(企业空间) → 项目.
 *
 * This page used to be the thin one: five columns, no metrics, `limit=-1`, no paging, no
 * actions. It is now the cluster page's table scoped to one workspace, and these cases
 * pin the differences that matter:
 *
 * 1. **It pages on the server.** `limit=-1` would answer the whole workspace in one
 *    response, so the pager and the sort could not work at all.
 * 2. **The workspace is part of the query**, not a client filter: a project without the
 *    label is not in this workspace, and filtering in the browser would page the wrong
 *    total.
 * 3. **The name cell links with the router**, not `<a href>`: a plain anchor reloads the
 *    whole console on a click that should be a navigation.
 * 4. **Creating from here pre-fills the workspace label.** The old page passes `workspace`
 *    to `project.create`; without the label the new project would not appear in this list.
 */

const PROJECTS = [
  { metadata: { name: 'argo', creationTimestamp: '2025-12-03T18:02:28Z', labels: { 'kubesphere.io/workspace': 'llm-apps' } }, status: { phase: 'Active' } },
  {
    metadata: {
      name: 'hello',
      creationTimestamp: '2026-01-01T00:00:00Z',
      labels: { 'kubesphere.io/workspace': 'llm-apps' },
      annotations: { 'kubesphere.io/alias-name': 'Hello Team' },
    },
    status: { phase: 'Active' },
  },
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

interface Reads {
  /** Every namespace-collection query string, for the paging/sorting assertions. */
  queries: string[];
}

function stub(): Reads {
  const reads: Reads = { queries: [] };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    // The workspace detail names the cluster the project console URL needs.
    if (url.pathname.includes('/kapis/tenant.kubesphere.io/v1alpha2/workspaces/llm-apps')) {
      return json({ metadata: { name: 'llm-apps' }, spec: { placement: { clusters: [{ name: 'host' }] } } });
    }
    if (url.pathname.includes('monitoring.kubesphere.io')) {
      return json({ results: [{ metric_name: 'namespace_gpu_usage', data: { result: [{ metric: { namespace: 'argo' }, value: [1, '1'] }] } }] });
    }
    if (url.pathname.includes('metrics.k8s.io')) {
      return json({ items: [{ metadata: { namespace: 'argo' }, containers: [{ usage: { cpu: '500m', memory: '209715200' } }] }] });
    }
    if (url.pathname.endsWith('/namespaces')) {
      reads.queries.push(url.search);
      return json({ items: PROJECTS, totalItems: 7 });
    }
    if (url.pathname.includes('selfsubjectaccessreviews')) return json({ allowed: true });
    return json({ items: [] });
  }));
  return reads;
}

function mount() {
  const client = createQueryClient();
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/kube-frontend/workspaces/$workspace/projects',
    component: () => <WorkspaceProjectsPage workspace="llm-apps" />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/kube-frontend/workspaces/llm-apps/projects'] }),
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('workspace projects list', () => {
  it('renders the same columns as the cluster page, with one merged name cell', async () => {
    stub();
    mount();
    const header = await waitFor(() => {
      const node = document.querySelector('thead');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    const labels = [...header.querySelectorAll('th')].map((th) => th.textContent?.trim() ?? '');
    for (const expected of ['名称', '状态', 'GPU 用量', 'GPU 显存用量', 'CPU 使用率', '内存使用率', '容器组数', '创建时间']) {
      expect(labels).toContain(expected);
    }
    expect(labels).not.toContain('别名');
    // The old workspace page showed 8 columns; this is that set, minus the split alias.
    await waitFor(() => expect(cell('workspace-projects:link:hello')).toBeTruthy());
    expect(cell('workspace-projects:link:hello')?.textContent).toBe('Hello Team(hello)');
    expect(cell('workspace-projects:link:argo')?.textContent).toBe('argo');
  });

  it('pages and sorts on the server, scoped to this workspace', async () => {
    const reads = stub();
    mount();
    await waitFor(() => expect(reads.queries.length).toBeGreaterThan(0));

    const first = new URLSearchParams(reads.queries[0] ?? '');
    // The workspace is a label selector, not a client filter: paging the whole cluster
    // and hiding rows would make the pager lie about the total.
    expect(first.get('labelSelector')).toBe('kubesphere.io/workspace=llm-apps');
    // A real page and limit, not `-1`: the old `limit=-1` is why this page had no pager.
    expect(first.get('page')).toBe('1');
    expect(first.get('limit')).toBe('10');
    expect(first.get('sortBy')).toBe('name');
    expect(first.get('ascending')).toBe('true');

    // The total comes from the server, so the pager can show it.
    await waitFor(() => expect(document.body.textContent).toContain('7'));
  });

  it('searches by name on the server', async () => {
    const reads = stub();
    mount();
    await waitFor(() => expect(reads.queries.length).toBeGreaterThan(0));

    const search = cell('workspace-projects:search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'argo' } });
    await waitFor(() => {
      expect(reads.queries.some((query) => query.includes('name=argo'))).toBe(true);
    });
  });

  it('links the name with the router rather than reloading the page', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('workspace-projects:link:argo')).toBeTruthy());
    const link = cell('workspace-projects:link:argo') as HTMLAnchorElement;
    /*
     * `Link` renders an `<a>` but intercepts the click; the distinguishing mark is the
     * href carrying the full project-console path (workspace + cluster + project). A bare
     * `<a href>` would reload the console and lose the SPA session state.
     */
    expect(link.getAttribute('href')).toBe('/kube-frontend/llm-apps/clusters/host/projects/argo/overview');
  });

  it('offers 编辑信息 / 编辑配额 / 删除, and no 分配租户(企业空间)', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('workspace-projects:link:argo')).toBeTruthy());

    const row = document.querySelector('[data-ai-row="argo"]') as HTMLElement;
    const trigger = row.querySelector('button[aria-label="更多操作"]') as HTMLElement;
    // Radix's dropdown opens from the keyboard in jsdom; see the cluster test's note.
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });
    const menu = await waitFor(() => {
      const node = document.querySelector('[role="menu"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    expect(within(menu).queryByText('编辑信息')).toBeTruthy();
    expect(within(menu).queryByText('编辑配额')).toBeTruthy();
    expect(within(menu).queryByText('删除')).toBeTruthy();
    /*
     * 分配租户(企业空间) is a cluster-page action: a project reached from a workspace already
     * has that workspace's label, so the action's own `visible` rule hides it here. The
     * workspace page does not declare it at all.
     */
    expect(within(menu).queryByText('分配租户(企业空间)')).toBeNull();
  });

  it('creates a project with this workspace already labelled', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      // The duplicate-name check reads the object; 404 is "the name is free".
      if (url.pathname === '/kube-frontend/api/v1/namespaces/demo') {
        return json({ kind: 'Status', reason: 'NotFound' }, 404);
      }
      if (init?.method === 'POST' && url.pathname.endsWith('/namespaces')) {
        bodies.push(init.body ? JSON.parse(String(init.body)) : undefined);
        return json({ metadata: { name: 'demo' } }, 201);
      }
      if (url.pathname.includes('/kapis/tenant.kubesphere.io/v1alpha2/workspaces/llm-apps')) {
        return json({ metadata: { name: 'llm-apps' }, spec: { placement: { clusters: [{ name: 'host' }] } } });
      }
      if (url.pathname.includes('monitoring.kubesphere.io')) return json({ results: [] });
      if (url.pathname.includes('metrics.k8s.io')) return json({ items: [] });
      if (url.pathname.endsWith('/namespaces')) return json({ items: PROJECTS, totalItems: 2 });
      if (url.pathname.includes('selfsubjectaccessreviews')) return json({ allowed: true });
      return json({ items: [] });
    }));

    mount();
    await waitFor(() => expect(cell('workspace-projects:create')).toBeTruthy());
    fireEvent.click(cell('workspace-projects:create')!);

    const nameInput = await waitFor(() => {
      // `ResourceForm` gives each field `ai-field-<key>` as its id.
      const node = document.getElementById('ai-field-name') as HTMLInputElement | null;
      expect(node).toBeTruthy();
      return node as HTMLInputElement;
    });
    fireEvent.change(nameInput, { target: { value: 'demo' } });
    const submit = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '创建');
    expect(submit).toBeTruthy();
    fireEvent.click(submit!);

    await waitFor(() => expect(bodies.length).toBe(1));
    /*
     * The label is what makes the new project belong here. The old page passes `workspace`
     * to `project.create` for exactly this reason; without it the project lands in 用户项目
     * and this list never shows it.
     */
    expect((bodies[0] as { metadata: { labels?: Record<string, string> } }).metadata.labels).toEqual({
      'kubesphere.io/workspace': 'llm-apps',
    });
  });
});
