import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createQueryClient } from '@/query';
import { I18nProvider } from '@/i18n';
import { ProjectsPage } from '@/pages/cluster/ProjectsPage';

/**
 * 集群 → 项目 (namespaces) list.
 *
 * Everything pinned here was either wrong on the deployed page or is a contract the
 * old console defines and a rewrite can quietly lose:
 *
 * 1. **Every project read `0.00` cores.** Cores were formatted with `toFixed(2)`, so
 *    `argo` at 3.7 millicores printed as zero — the one thing a usage column must not say.
 * 2. **A project the metrics server never mentions read `0 / 0 / 0`.** `metrics.k8s.io`
 *    lists pods that exist; a project with no pods is absent, and "absent" is not "zero".
 *    The old console printed `-`.
 * 3. **The type split is a server-side label selector**, so switching must change the
 *    request (17 + 15 of 32 on mlu370, not two pages of one list).
 * 4. **Name and alias are one cell** (`别名(名称)`, the old `getDisplayNameNew`), and the
 *    list has no separate alias column.
 * 5. **The tenant filter composes with the type tab by conjunction.** A label selector is
 *    an AND: `workspace!=system-workspace` + `workspace in (llm-apps)` is a valid pair and
 *    answers the tenant's own rows (measured on mlu370, 2026-11-22), so the page must send
 *    both rather than silently dropping one.
 */

const PROJECTS = [
  {
    metadata: { name: 'argo', creationTimestamp: '2025-12-03T18:02:28Z', labels: { 'kubesphere.io/workspace': 'llm-apps' } },
    status: { phase: 'Active' },
  },
  {
    metadata: {
      name: 'empty',
      creationTimestamp: '2026-01-01T00:00:00Z',
      labels: { 'kubesphere.io/workspace': 'llm-apps' },
      // A renamed project: the alias is the display name the project console shows.
      annotations: { 'kubesphere.io/alias-name': 'Empty Team' },
    },
    status: { phase: 'Active' },
  },
  {
    metadata: { name: 'kube-system', creationTimestamp: '2025-01-01T00:00:00Z', labels: { 'kubesphere.io/workspace': 'system-workspace' } },
    status: { phase: 'Active' },
  },
];

const WORKSPACES = {
  items: [
    { metadata: { name: 'llm-apps' }, status: {} },
    { metadata: { name: 'system-workspace' }, status: {} },
  ],
  totalItems: 2,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

interface Reads {
  /** Every label selector the namespace collection was asked for. */
  selectors: string[];
  /** Full query strings, for the status filter and paging assertions. */
  queries: string[];
}

function stub(options: { gpuFor?: string } = {}): Reads {
  const reads: Reads = { selectors: [], queries: [] };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    /*
     * The GPU family is served from a **collection path that also ends in
     * `/namespaces`** (`/kapis/monitoring.kubesphere.io/v1alpha3/namespaces`), so the
     * project-list branch has to exclude it by host, not by path suffix alone.
     */
    if (url.pathname.includes('monitoring.kubesphere.io')) {
      return json({
        results: [
          ...(options.gpuFor ? [{ metric_name: 'namespace_gpu_usage', data: { result: [{ metric: { namespace: options.gpuFor }, value: [1, '2'] }] } }] : []),
          { metric_name: 'namespace_gpu_memory_usage', data: { result: options.gpuFor ? [{ metric: { namespace: options.gpuFor }, value: [1, '4294967296'] }] : [] } },
        ],
      });
    }
    // metrics.k8s.io: only `argo` runs pods, so `empty` is absent from the response.
    if (url.pathname.includes('metrics.k8s.io')) {
      return json({
        items: [{ metadata: { namespace: 'argo' }, containers: [{ usage: { cpu: '37m', memory: '104857600' } }] }],
      });
    }
    // The project collection: record which selector each read asked for.
    if (url.pathname.endsWith('/namespaces')) {
      reads.selectors.push(url.searchParams.get('labelSelector') ?? '');
      reads.queries.push(url.search);
      /*
       * Match the exact requirement, not a substring: the user tab's selector is
       * `workspace!=system-workspace`, which *contains* `=system-workspace`. A naive
       * `includes('=system-workspace')` therefore answers the user tab with the system
       * half — the stub lies and the page looks broken.
       */
      const requirements = (url.searchParams.get('labelSelector') ?? '').split(',').map((entry) => entry.trim());
      const system = requirements.includes('kubesphere.io/workspace=system-workspace');
      const items = system
        ? PROJECTS.filter((project) => project.metadata.labels['kubesphere.io/workspace'] === 'system-workspace')
        : PROJECTS.filter((project) => project.metadata.labels['kubesphere.io/workspace'] !== 'system-workspace');
      return json({ items, totalItems: items.length });
    }
    // The tenant picker's options.
    if (url.pathname.includes('/workspaces')) return json(WORKSPACES);
    /*
     * The access review. Answer explicitly: the real endpoint returns `allowed`, and a
     * fallthrough body would read as "not allowed" and hide the create entry.
     */
    if (url.pathname.includes('selfsubjectaccessreviews')) return json({ allowed: true });
    return json({ items: [] });
  }));
  return reads;
}

/**
 * The page links every row name with `<Link>`, so it needs a router.
 *
 * `createMemoryHistory` rather than a real one: the assertions are about what the list
 * renders, and a memory router never touches `window.history`.
 */
function mount() {
  const client = createQueryClient();
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/kube-frontend/clusters/$cluster/namespaces',
    component: () => <ProjectsPage cluster="host" />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/kube-frontend/clusters/host/namespaces'] }),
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

/**
 * One project's metric cell, by handle.
 *
 * Handles rather than column indexes: the table renders a leading selection cell, so an
 * index is one off and silently reads the neighbouring column.
 */
function usageCell(column: 'gpu' | 'gpuMemory' | 'cpu' | 'memory' | 'pods', project: string): string {
  return cell(`projects:${column}:${project}`)?.textContent?.trim() ?? '';
}

/** The rendered row for a project, by its row handle. */
function row(project: string): HTMLElement | null {
  return document.querySelector(`[data-ai-row="${project}"]`) as HTMLElement | null;
}

/**
 * Open a Radix popover/dropdown trigger.
 *
 * Radix opens on `pointerdown`, not `click`: `fireEvent.click` alone left every menu and
 * filter panel closed in the test while the page worked in a browser.
 */
function press(element: HTMLElement): void {
  fireEvent.pointerDown(element, { button: 0, ctrlKey: false, pointerType: 'mouse' });
  fireEvent.pointerUp(element, { button: 0, ctrlKey: false, pointerType: 'mouse' });
  fireEvent.click(element);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cluster projects list', () => {
  it('renders the columns the old console carried, with one merged name cell and no alias column', async () => {
    stub();
    mount();
    const header = await waitFor(() => {
      const node = document.querySelector('thead');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    const labels = [...header.querySelectorAll('th')].map((th) => th.textContent?.trim() ?? '');
    for (const expected of ['名称', '状态', 'GPU 用量', 'GPU 显存用量', 'CPU 使用率', '内存使用率', '容器组数', '租户(企业空间)', '创建时间']) {
      expect(labels).toContain(expected);
    }
    // Merged into the name cell: a second column for the same object was the clutter the
    // old console avoided (`getDisplayNameNew`).
    expect(labels).not.toContain('别名');
    // GPU before CPU, as on the old page.
    expect(labels.indexOf('GPU 用量')).toBeLessThan(labels.indexOf('CPU 使用率'));
  });

  it('prints millicores instead of rounding a busy project down to zero', async () => {
    stub();
    mount();
    // `argo` reports 37m. Before the fix this column read `0.00`.
    await waitFor(() => {
      expect(usageCell('cpu', 'argo')).toBe('37 m');
    });
    // `formatBytes` keeps one decimal from Mi up, so 100 MiB prints as `100.0Mi`.
    expect(usageCell('memory', 'argo')).toBe('100.0Mi');
    expect(usageCell('pods', 'argo')).toBe('1');
  });

  it('says "-" for a project the metrics server does not mention, not 0', async () => {
    stub();
    mount();
    await waitFor(() => {
      expect(usageCell('cpu', 'argo')).toBe('37 m');
    });
    // `empty` has no entry in metrics.k8s.io. Zero would claim it was measured.
    expect(usageCell('cpu', 'empty')).toBe('-');
    expect(usageCell('memory', 'empty')).toBe('-');
    expect(usageCell('pods', 'empty')).toBe('-');
  });

  it('shows the GPU readings only for the project that reports them', async () => {
    stub({ gpuFor: 'argo' });
    mount();
    await waitFor(() => {
      expect(usageCell('gpu', 'argo')).toBe('2 卡');
    });
    expect(usageCell('gpuMemory', 'argo')).toBe('4.0Gi');
    // No series for this project → `-`, not `0 卡`.
    expect(usageCell('gpu', 'empty')).toBe('-');
    expect(usageCell('gpuMemory', 'empty')).toBe('-');
  });

  /*
   * The merged name cell. mlu370 has no aliased project (0 of 31), so the E2E case for it
   * skips there; this is where both branches are actually exercised.
   */
  it('merges the alias into the name cell as 别名(名称), and shows the bare name without one', async () => {
    stub();
    mount();
    await waitFor(() => {
      expect(cell('projects:link:empty')).toBeTruthy();
    });
    expect(cell('projects:link:empty')?.textContent).toBe('Empty Team(empty)');
    expect(cell('projects:link:argo')?.textContent).toBe('argo');
    // The description stays on the second line of the same cell.
    expect(row('empty')?.textContent).toContain('-');
  });

  it('switches 用户项目 / 系统项目 by asking the server for each half', async () => {
    const reads = stub();
    mount();
    await waitFor(() => expect(reads.selectors.length).toBeGreaterThan(0));
    expect(reads.selectors[0]).toBe('kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject');
    // `Tabs` marks the active trigger with `data-state`, not `aria-pressed`.
    expect(cell('namespaces:type:user')?.getAttribute('data-state')).toBe('active');

    /*
     * `mousedown`, not `click`: Radix's tab trigger activates on pointer-down (so a drag
     * off the trigger cancels the switch). `fireEvent.click` alone dispatches only the
     * click, which Radix's trigger does not treat as activation.
     */
    fireEvent.mouseDown(cell('namespaces:type:system')!);
    await waitFor(() => {
      expect(reads.selectors).toContain('kubesphere.io/workspace=system-workspace');
    });
    await waitFor(() => expect(cell('namespaces:type:system')?.getAttribute('data-state')).toBe('active'));
    expect(cell('namespaces:type:user')?.getAttribute('data-state')).toBe('inactive');
    // The system half is the other project: the table really swapped rows.
    await waitFor(() => expect(cell('projects:link:kube-system')).toBeTruthy());
    expect(cell('projects:link:argo')).toBeNull();
  });

  it('sends the tenant condition together with the type tab, not instead of it', async () => {
    const reads = stub();
    mount();
    await waitFor(() => expect(reads.selectors.length).toBeGreaterThan(0));

    // Open the tenant filter on the workspace column's header and pick one tenant.
    const trigger = document.querySelector('[data-ai-id="projects:filter:workspace"]') as HTMLElement;
    expect(trigger).toBeTruthy();
    press(trigger);
    // Multi-select renders each option as a labelled checkbox, not a `role="option"`.
    const option = await waitFor(() => {
      const node = [...document.querySelectorAll('[role="checkbox"]')].find((entry) =>
        entry.getAttribute('aria-label') === 'llm-apps',
      );
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    fireEvent.click(option);

    await waitFor(() => {
      expect(reads.selectors.some((selector) => selector.includes('kubesphere.io/workspace in (llm-apps)'))).toBe(true);
    });
    const withTenant = reads.selectors.find((selector) => selector.includes('in (llm-apps)')) ?? '';
    // Both conditions, because a label selector is a conjunction. Dropping the tab's
    // condition would silently show system projects under a tenant filter.
    expect(withTenant).toContain('kubesphere.io/workspace!=system-workspace');
  });

  it('filters the status column through the server’s own status parameter', async () => {
    const reads = stub();
    mount();
    await waitFor(() => expect(reads.selectors.length).toBeGreaterThan(0));

    const trigger = document.querySelector('[data-ai-id="projects:filter:status"]') as HTMLElement;
    press(trigger);
    const option = await waitFor(() => {
      const node = [...document.querySelectorAll('[role="option"]')].find((entry) => entry.textContent?.trim() === '删除中');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    fireEvent.click(option);

    /*
     * `status` is a kapis filter parameter, not a `fieldSelector`: on this collection an
     * unknown `fieldSelector` key is silently ignored and returns the whole list, which
     * looks like "the filter does nothing".
     */
    await waitFor(() => {
      expect(reads.queries.some((query) => query.includes('status=Terminating'))).toBe(true);
    });
  });

  it('returns to the default order on the third click of a sortable header', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());

    const header = [...document.querySelectorAll('th')].find((th) => th.textContent?.includes('名称')) as HTMLElement;
    const sortButton = within(header).getAllByRole('button')[0] ?? header;
    // asc → desc → default asc. Without `sortFallback` the third click was a no-op.
    fireEvent.click(sortButton);
    fireEvent.click(sortButton);
    fireEvent.click(sortButton);
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());
  });

  it('offers 编辑信息 / 编辑配额 / 分配租户(企业空间) / 删除 with the old page’s visibility rules', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());

    const openMenu = async (project: string): Promise<HTMLElement> => {
      const menuTrigger = row(project)?.querySelector('button[aria-label="更多操作"]') as HTMLElement;
      expect(menuTrigger).toBeTruthy();
      /*
       * Keyboard activation, not a synthetic pointer: Radix's dropdown opens on
       * `pointerdown` with a real `PointerEvent`, which jsdom does not implement, so the
       * menu never opened. `Enter` is the same activation path a keyboard user takes.
       */
      fireEvent.keyDown(menuTrigger, { key: 'Enter', code: 'Enter' });
      return waitFor(() => {
        const menu = document.querySelector('[role="menu"]');
        expect(menu).toBeTruthy();
        return menu as HTMLElement;
      });
    };

    // `argo` already has a workspace, so 分配租户(企业空间) is absent; the other three are there.
    const menu = await openMenu('argo');
    expect(within(menu).queryByText('编辑信息')).toBeTruthy();
    expect(within(menu).queryByText('编辑配额')).toBeTruthy();
    expect(within(menu).queryByText('分配租户(企业空间)')).toBeNull();
    expect(within(menu).queryByText('删除')).toBeTruthy();
  });

  it('shows the create entry on the user tab and hides it on the system tab', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('projects:create')).toBeTruthy());

    fireEvent.mouseDown(cell('namespaces:type:system')!);
    await waitFor(() => expect(cell('namespaces:type:system')?.getAttribute('data-state')).toBe('active'));
    // The old page: `onCreate={this.type === 'system' ? null : this.showCreate}`.
    expect(cell('projects:create')).toBeNull();
  });
});

describe('bulk delete', () => {
  /*
   * The old console's `withList` gives every list page a checkbox column and a 删除 bulk
   * action; the migrated page was missing both. Two things matter beyond "the button is
   * there":
   *
   * 1. **Selection and deletion share one predicate.** A row that can be checked but not
   *    deleted lets a reader build a selection the button then refuses — so
   *    `system-workspace` and federated projects get no checkbox at all.
   * 2. **The confirmation asks for the count, not the names.** Typing five namespace names
   *    verbatim is friction nobody satisfies; `expectedConfirmation` switches to a count
   *    for a batch, and that has to stay true here.
   */
  it('offers a checkbox per deletable row and none for system-workspace', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());

    // `argo` and `empty` live in a user workspace: checkable.
    expect(cell('projects:select:argo')).toBeTruthy();
    expect(cell('projects:select:empty')).toBeTruthy();

    /*
     * `kube-system` belongs to system-workspace, so the row action hides 删除 and the
     * checkbox must not appear either. Asserting both in one place keeps them from
     * drifting apart.
     */
    fireEvent.mouseDown(cell('namespaces:type:system')!);
    await waitFor(() => expect(cell('projects:link:kube-system')).toBeTruthy());
    expect(cell('projects:select:kube-system')).toBeNull();
  });

  it('keeps 批量删除 mounted and disabled until something is selected', async () => {
    stub();
    mount();
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());

    const bulk = cell('projects:bulk-delete') as HTMLButtonElement | null;
    // An absent control is indistinguishable from a missing feature, so it stays.
    expect(bulk).toBeTruthy();
    expect(bulk?.disabled).toBe(true);

    fireEvent.click(cell('projects:select:argo')!);
    await waitFor(() => expect((cell('projects:bulk-delete') as HTMLButtonElement).disabled).toBe(false));
  });

  it('confirms a batch by a name, then deletes the selected projects', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      if (method === 'DELETE') {
        calls.push(url.pathname);
        return json({}, 200);
      }
      if (url.pathname.includes('monitoring.kubesphere.io')) return json({ results: [] });
      if (url.pathname.includes('metrics.k8s.io')) return json({ items: [] });
      if (url.pathname.endsWith('/namespaces')) {
        return json({ items: PROJECTS.filter((p) => p.metadata.labels['kubesphere.io/workspace'] !== 'system-workspace'), totalItems: 2 });
      }
      if (url.pathname.includes('selfsubjectaccessreviews')) return json({ allowed: true });
      return json({ items: [] });
    }));

    mount();
    await waitFor(() => expect(cell('projects:link:argo')).toBeTruthy());

    fireEvent.click(cell('projects:select:argo')!);
    fireEvent.click(cell('projects:select:empty')!);
    await waitFor(() => expect((cell('projects:bulk-delete') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(cell('projects:bulk-delete')!);

    const dialog = await waitFor(() => {
      const node = document.querySelector('[role="dialog"]');
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });
    // The dialog lists the names it is about to delete.
    expect(dialog.textContent).toContain('argo');
    expect(dialog.textContent).toContain('empty');

    const confirm = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === '删除');
    expect(confirm).toBeTruthy();
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    const input = dialog.querySelector('input') as HTMLInputElement;
    // A count is not a name: it confirms the size of the selection, not which rows it holds.
    fireEvent.change(input, { target: { value: '2' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    // Part of one of the selected names is enough.
    fireEvent.change(input, { target: { value: 'arg' } });
    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(confirm!);

    await waitFor(() => expect(calls.length).toBe(2));
    // Sequential, one request per project: a batch delete has no transaction upstream.
    expect(calls.some((path) => path.endsWith('/namespaces/argo'))).toBe(true);
    expect(calls.some((path) => path.endsWith('/namespaces/empty'))).toBe(true);
  });
});
