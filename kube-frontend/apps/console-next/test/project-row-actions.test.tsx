import { fireEvent, render, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createQueryClient } from '@/query';
import { I18nProvider } from '@/i18n';
import { ProjectsPage } from '@/pages/cluster/ProjectsPage';

/**
 * The two row actions that write to the cluster.
 *
 * Both are places where a plausible-looking implementation is a silent regression:
 *
 * - **编辑配额** must not read a quota per row on load, and must hand the project's
 *   existing quota to the dialog (a second ResourceQuota in one namespace silently
 *   tightens every limit).
 * - **分配租户(企业空间)** must write twice. The old console patches the workspace label and
 *   then binds the administrator; writing only the label leaves the project listed under
 *   the workspace while the named account has no access to it.
 */

const PROJECT = {
  metadata: {
    name: 'zz-probe-project',
    creationTimestamp: '2025-12-03T18:02:28Z',
    labels: { 'kubesphere.io/workspace': 'llm-apps', team: 'infra' },
  },
  status: { phase: 'Active' },
};
const UNASSIGNED = {
  metadata: { name: 'zz-unassigned', creationTimestamp: '2025-12-04T18:02:28Z' },
  status: { phase: 'Active' },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

interface Calls {
  method: string;
  path: string;
  body: unknown;
}

function stub(options: { quota?: boolean } = {}): Calls[] {
  const calls: Calls[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname + url.search, body });

    if (url.pathname.includes('/resourcequotas')) {
      // A project with no quota answers an empty list, which is also what an unreadable
      // member-cluster path looks like; both open the dialog empty.
      return json(options.quota ? { items: [{ metadata: { name: 'zz-probe-project-quota' }, spec: { hard: { 'requests.cpu': '2' } } }] } : { items: [] });
    }
    if (url.pathname.includes('/members')) {
      return json({}, 200);
    }
    if (url.pathname.includes('/users/')) {
      return json({ metadata: { name: 'alice' } });
    }
    /*
     * Before the generic `/workspaces` branch: the member collection path also contains
     * `/workspaces/`, and matching the workspace detail first answered it with a workspace
     * object — so the picker had no members.
     */
    if (url.pathname.includes('/workspacemembers')) {
      return json({ items: [{ username: 'alice', roleRef: 'admin' }], totalItems: 1 });
    }
    if (url.pathname.includes('selfsubjectaccessreviews')) return json({ allowed: true });
    if (url.pathname.includes('monitoring.kubesphere.io')) return json({ results: [] });
    if (url.pathname.includes('metrics.k8s.io')) return json({ items: [] });
    if (url.pathname.endsWith('/namespaces')) {
      return json({ items: [PROJECT, UNASSIGNED], totalItems: 2 });
    }
    if (url.pathname.includes('/workspaces')) {
      return json({
        items: [
          { metadata: { name: 'llm-apps' }, status: {} },
          { metadata: { name: 'company2' }, status: {} },
        ],
        totalItems: 2,
      });
    }
    return json({ items: [] });
  }));
  return calls;
}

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

/** Open one row's action menu. Radix opens from the keyboard under jsdom. */
async function openMenu(project: string): Promise<HTMLElement> {
  const row = document.querySelector(`[data-ai-row="${project}"]`) as HTMLElement;
  const trigger = row.querySelector('button[aria-label="更多操作"]') as HTMLElement;
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });
  return waitFor(() => {
    const menu = document.querySelector('[role="menu"]');
    expect(menu).toBeTruthy();
    return menu as HTMLElement;
  });
}

async function clickItem(label: string): Promise<void> {
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((entry) => entry.textContent?.includes(label));
  expect(item).toBeTruthy();
  fireEvent.click(item!);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('quota from the list', () => {
  it('reads the quota only when the action is chosen, and passes it to the dialog', async () => {
    const calls = stub({ quota: true });
    mount();
    await waitFor(() => expect(document.querySelector('[data-ai-row="zz-probe-project"]')).toBeTruthy());

    /*
     * Nothing quota-shaped before the click. A `list` per row on load would be one
     * request per project for a dialog most readers never open.
     */
    expect(calls.some((call) => call.path.includes('/resourcequotas'))).toBe(false);

    await openMenu('zz-probe-project');
    await clickItem('编辑配额');

    await waitFor(() => expect(calls.some((call) => call.path.includes('/resourcequotas'))).toBe(true));
    /*
     * The dialog opens with the project's own quota prefilled. Editing an empty form
     * against an existing quota would replace it with whatever the reader types, and a
     * second ResourceQuota in one namespace silently intersects every limit.
     */
    await waitFor(() => expect(document.getElementById('ai-field-requests_cpu')).toBeTruthy());
    /*
     * The existing quota is the field's **placeholder**, not its value: an empty box means
     * "remove this limit", so prefilling it as a value would make every untouched field
     * look set. `2` here is the stored `requests.cpu`.
     */
    expect((document.getElementById('ai-field-requests_cpu') as HTMLInputElement).placeholder).toBe('2');
  });

  it('opens an empty dialog for a project with no quota', async () => {
    stub({ quota: false });
    mount();
    await waitFor(() => expect(document.querySelector('[data-ai-row="zz-probe-project"]')).toBeTruthy());
    await openMenu('zz-probe-project');
    await clickItem('编辑配额');
    // The dialog exists; "no quota yet" is a real state, not an error to hide behind.
    await waitFor(() => expect(document.getElementById('ai-field-requests_cpu')).toBeTruthy());
    // No stored limit means no placeholder to offer.
    expect((document.getElementById('ai-field-requests_cpu') as HTMLInputElement).placeholder).toBe('');
  });
});

describe('assign workspace', () => {
  it('opens the assign dialog with a workspace picker and an administrator picker', async () => {
    stub();
    mount();
    await waitFor(() => expect(document.querySelector('[data-ai-row="zz-unassigned"]')).toBeTruthy());

    await openMenu('zz-unassigned');
    await clickItem('分配租户(企业空间)');

    /*
     * Both pickers exist, and the administrator one starts disabled until a workspace is
     * chosen — the old modal's second `Select` has no options until
     * `handleWorkspaceChange` has fetched that workspace's members.
     *
     * The two writes themselves are covered where they can be asserted honestly:
     * `packages/api-client/test/access.test.ts` pins the member route and body, and the
     * real interaction runs in the E2E case (Radix's select and the dialog's portal cannot
     * be driven reliably under jsdom: choosing an option there closes the dialog, which is
     * a jsdom artefact, not the browser behaviour).
     */
    await waitFor(() => expect(document.getElementById('ai-field-workspace')).toBeTruthy());
    const userField = document.getElementById('ai-field-username') as HTMLButtonElement;
    expect(userField).toBeTruthy();
    expect(userField.disabled).toBe(true);
    // The workspace list is what the picker offers.
    expect(document.body.textContent).toContain('llm-apps');
  });

  it('offers the action only for a project that has no workspace', async () => {
    stub();
    mount();
    await waitFor(() => expect(document.querySelector('[data-ai-row="zz-probe-project"]')).toBeTruthy());

    // The assigned project: no 分配租户(企业空间) in its menu.
    const assigned = await openMenu('zz-probe-project');
    expect([...assigned.querySelectorAll('[role="menuitem"]')].some((entry) => entry.textContent?.includes('分配租户(企业空间)'))).toBe(false);
    fireEvent.keyDown(document.body, { key: 'Escape' });

    const unassigned = await openMenu('zz-unassigned');
    expect([...unassigned.querySelectorAll('[role="menuitem"]')].some((entry) => entry.textContent?.includes('分配租户(企业空间)'))).toBe(true);
  });
});
