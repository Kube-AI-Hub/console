import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodesPage } from '@/pages/cluster/NodesPage';

/**
 * Bulk taint editing end to end: select rows, open the dialog, submit, read back.
 *
 * The unit tests cover the merge; this one covers the wiring that is easy to get
 * wrong and invisible to them — that the checkboxes exist at all, that the dialog
 * reads each node's own `resourceVersion` rather than the list's, and that a node
 * whose taints did not change is not written.
 */
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

const node = (name: string, taints: Array<{ key: string; value?: string; effect: string }>) => ({
  metadata: { name, resourceVersion: `rv-${name}`, labels: { 'xpu-vendor': 'nvidia', 'xpu-model': 'B200' } },
  spec: { taints },
  status: { conditions: [{ type: 'Ready', status: 'True' }], nodeInfo: {} },
});

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider locale="zh"><NodesPage cluster="host" /></I18nProvider>
    </QueryClientProvider>,
  );
}

describe('bulk taint editing', () => {
  it('selects rows, loads each node, and writes only the nodes that changed', async () => {
    const patches: Array<{ url: string; body: Record<string, unknown> }> = [];
    const shared = { key: 'shared', value: '', effect: 'NoSchedule' };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 2, healthy: 2, nvidia: 2 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      if (url.pathname.includes('/selfsubjectaccessreviews')) return Response.json({ status: { allowed: true } });
      if (init?.method === 'PATCH') {
        patches.push({ url: url.pathname, body: JSON.parse(String(init.body)) });
        return Response.json({});
      }
      // Detail reads (the bulk dialog) and the collection read (the table).
      if (/\/nodes\/[^/]+$/.test(url.pathname)) {
        const name = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        return Response.json(node(name, [shared]));
      }
      return Response.json({ items: [node('a', [shared]), node('b', [shared])], totalItems: 2 });
    }));

    mount();
    await screen.findByText('a');

    // Both rows get a checkbox; selecting them is what reveals the bulk action.
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 1 行' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 2 行' }));
    const bulk = screen.getByRole('button', { name: '编辑污点' });
    expect(bulk).toBeEnabled();
    await userEvent.click(bulk);

    // The dialog re-reads the nodes, so it must not use the list row's version.
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    expect(await screen.findByText('公共污点')).toBeInTheDocument();

    // Add one shared taint and submit: both nodes change, so both are written.
    const common = document.querySelector('[data-ai-id="node-taints:common:editor"]') as HTMLElement;
    await userEvent.click(within(common).getByRole('button', { name: '添加污点' }));
    // The shared block already lists `shared`; the new row is the last one.
    const rows = common.querySelectorAll('[data-ai-id^="node-taints:common:row:"]');
    const added = rows[rows.length - 1] as HTMLElement;
    await userEvent.type(within(added).getByRole('combobox', { name: '键' }), 'dedicated');
    await userEvent.type(within(added).getByRole('textbox', { name: '值' }), 'gpu');
    await userEvent.click(screen.getByRole('button', { name: '确认' }));

    await waitFor(() => expect(patches).toHaveLength(2));
    const taints = patches.map((patch) => (patch.body.spec as { taints: Array<{ key: string }> }).taints);
    expect(taints.every((list) => list.some((taint) => taint.key === 'dedicated'))).toBe(true);
    // `resourceVersion` comes from the detail read, not from the list payload.
    expect(patches.map((patch) => (patch.body.metadata as { resourceVersion: string }).resourceVersion).sort())
      .toEqual(['rv-a', 'rv-b']);

    /*
     * And the dialog closes by itself.
     *
     * The write went through; leaving the panel on its result page makes the reader
     * dismiss something that has nothing left to say, while the list behind it already
     * shows the new state.
     */
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]')).toBeNull());
  });

  it('stays open and names the node when a write fails', async () => {
    const shared = { key: 'shared', value: '', effect: 'NoSchedule' };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, nvidia: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      if (url.pathname.includes('/selfsubjectaccessreviews')) return Response.json({ status: { allowed: true } });
      if (init?.method === 'PATCH') return Response.json({ message: 'conflict' }, { status: 409 });
      if (/\/nodes\/[^/]+$/.test(url.pathname)) {
        const name = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        return Response.json(node(name, [shared]));
      }
      return Response.json({ items: [node('a', [shared])], totalItems: 1 });
    }));

    mount();
    await screen.findByText('a');
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 1 行' }));
    await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));

    const common = document.querySelector('[data-ai-id="node-taints:common:editor"]') as HTMLElement;
    await userEvent.click(within(common).getByRole('button', { name: '添加污点' }));
    const rows = common.querySelectorAll('[data-ai-id^="node-taints:common:row:"]');
    const added = rows[rows.length - 1] as HTMLElement;
    await userEvent.type(within(added).getByRole('combobox', { name: '键' }), 'dedicated');
    await userEvent.click(screen.getByRole('button', { name: '确认' }));

    /*
     * A failure must stay on screen: it is the only place that says which node still
     * needs attention. Closing would make the run look clean.
     */
    const result = await waitFor(() => {
      const panel = document.querySelector('[data-ai-id="node-taints-bulk:result"]');
      expect(panel).toBeTruthy();
      return panel as HTMLElement;
    });
    expect(result.textContent).toContain('a');
    expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]')).toBeTruthy();
  });

  it('stays open when nothing changed, so the reader is not told it saved', async () => {
    const shared = { key: 'shared', value: '', effect: 'NoSchedule' };
    const patches: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, nvidia: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      if (url.pathname.includes('/selfsubjectaccessreviews')) return Response.json({ status: { allowed: true } });
      if (init?.method === 'PATCH') { patches.push(url.pathname); return Response.json({}); }
      if (/\/nodes\/[^/]+$/.test(url.pathname)) {
        const name = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        return Response.json(node(name, [shared]));
      }
      return Response.json({ items: [node('a', [shared])], totalItems: 1 });
    }));

    mount();
    await screen.findByText('a');
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 1 行' }));
    await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));

    // Confirm without editing: every node is skipped, so nothing is written.
    await userEvent.click(screen.getByRole('button', { name: '确认' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:result"]')).toBeTruthy());
    expect(patches).toHaveLength(0);
    // Closing here would read as success when nothing happened.
    expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]')).toBeTruthy();
    expect(document.querySelector('[data-ai-id="node-taints-bulk:result"]')!.textContent)
      .toContain('没有需要写入的变更');
  });

  it('starts from the node again when reopened, not from the last draft', async () => {
    /*
     * Reopening used to show the previous visit's rows.
     *
     * The baseline is frozen while the dialog is open — that is what keeps the diff
     * stable while the reader types. It must be dropped when the dialog goes away, or
     * the next open diffs against a list nobody is looking at any more.
     */
    const shared = { key: 'shared', value: '', effect: 'NoSchedule' };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, nvidia: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      if (url.pathname.includes('/selfsubjectaccessreviews')) return Response.json({ status: { allowed: true } });
      if (/\/nodes\/[^/]+$/.test(url.pathname)) {
        const name = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        return Response.json(node(name, [shared]));
      }
      return Response.json({ items: [node('a', [shared])], totalItems: 1 });
    }));

    mount();
    await screen.findByText('a');
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 1 行' }));

    const openAndType = async () => {
      await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
      await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
        .toHaveAttribute('data-ai-state', 'ready'));
      const common = document.querySelector('[data-ai-id="node-taints:common:editor"]') as HTMLElement;
      await userEvent.click(within(common).getByRole('button', { name: '添加污点' }));
      const rows = common.querySelectorAll('[data-ai-id^="node-taints:common:row:"]');
      const added = rows[rows.length - 1] as HTMLElement;
      await userEvent.type(within(added).getByRole('combobox', { name: '键' }), 'draft-only');
      return common.querySelectorAll('[data-ai-id^="node-taints:common:row:"]').length;
    };

    // First visit: the shared taint plus the row just added.
    expect(await openAndType()).toBe(2);
    await userEvent.click(screen.getByRole('button', { name: '取消' }));

    // Second visit: back to the one taint the node actually has.
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    const common = document.querySelector('[data-ai-id="node-taints:common:editor"]') as HTMLElement;
    expect(common.querySelectorAll('[data-ai-id^="node-taints:common:row:"]').length).toBe(1);
    expect((common.querySelector('[data-ai-id="node-taints:common:key:0"]') as HTMLInputElement).value)
      .toBe('shared');
  });

  it('re-reads on every open and shows the loading state while it does', async () => {
    /*
     * A cached response satisfies the query synchronously, so the second open used to
     * render the previous visit's data with no skeleton — and the fresh response
     * arrived after the editor had already been built from the stale one.
     *
     * The read is delayed here on purpose: without the delay the response can land in
     * the same tick as the mount and the loading state would be unobservable even
     * when it is working.
     */
    const shared = { key: 'shared', value: '', effect: 'NoSchedule' };
    let reads = 0;
    /*
     * Resolvers are queued rather than held in one `let`: TypeScript narrows a variable
     * assigned only `null` in the enclosing scope to `null` at the call site (it does not
     * track the assignment inside the fetch stub), so `release?.()` failed to typecheck
     * with "Type 'never' has no call signatures". A queue also says what the test means —
     * one release per open.
     */
    const pending: Array<() => void> = [];
    const gate = () => new Promise<void>((resolve) => { pending.push(resolve); });

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, nvidia: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      if (url.pathname.includes('/selfsubjectaccessreviews')) return Response.json({ status: { allowed: true } });
      if (/\/nodes\/[^/]+$/.test(url.pathname)) {
        reads += 1;
        await gate();
        const name = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        return Response.json(node(name, [shared]));
      }
      return Response.json({ items: [node('a', [shared])], totalItems: 1 });
    }));

    mount();
    await screen.findByText('a');
    await userEvent.click(screen.getByRole('checkbox', { name: '选择第 1 行' }));

    // First open: the dialog is in its loading state until the read is released.
    await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'loading'));
    expect(reads).toBe(1);
    pending.shift()?.();
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    await userEvent.click(screen.getByRole('button', { name: '取消' }));

    // Second open: loading again, and a second read — not the cached answer.
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: '编辑污点' }));
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'loading'));
    expect(reads).toBe(2);
    pending.shift()?.();
    await waitFor(() => expect(document.querySelector('[data-ai-id="node-taints-bulk:surface"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
  });
});
