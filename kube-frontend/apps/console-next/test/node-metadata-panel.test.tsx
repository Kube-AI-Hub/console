import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { toNodeDetail } from '@kube-ai-hub/api-client';
import { I18nProvider } from '@/i18n';
import { NodeMetadataPanel } from '@/pages/cluster/NodeMetadataPanel';

/**
 * The metadata tab.
 *
 * Three things make a node with forty labels readable, and each is easy to lose in a
 * refactor: search matches keys *and* values (not just keys), a key Kubernetes writes
 * keeps its raw spelling beside the friendly name, and annotations stay read-only —
 * they are where controllers record what they did, and a hand edit puts the node out
 * of step with the component that wrote the value.
 *
 * Labels also carry two in-place actions — edit the value, delete the row — while
 * *adding* stays in the dialog. Adding means choosing a key, and the key is the field
 * that has to be unique; the dialog can suggest keys and refuse a duplicate, a row
 * editor on the page would silently overwrite instead.
 */
const NODE = {
  metadata: {
    name: 'gpu01',
    resourceVersion: '42',
    labels: {
      'kubernetes.io/hostname': 'gpu01',
      'node-role.kubernetes.io/control-plane': '',
      'feature.node.kubernetes.io/pci-10de.present': 'true',
      'example.com/pool': 'training',
    },
    annotations: {
      'nvidia.com/cuda.runtime-version.full': '13.2',
      'example.com/note': 'hand written',
    },
  },
  spec: { taints: [
    { key: 'dedicated', value: 'gpu', effect: 'NoSchedule' },
    { key: 'maintenance', value: '', effect: 'NoExecute' },
    { key: 'node.kubernetes.io/memory-pressure', value: '', effect: 'NoSchedule' },
  ] },
  status: {},
};

function mount(node = toNodeDetail(NODE)) {
  return render(<I18nProvider locale="zh"><NodeMetadataPanel cluster="host" node={node}
    onEditLabels={vi.fn()} onEditTaints={vi.fn()} /></I18nProvider>);
}

/**
 * The same panel with a write path, returning the PATCH bodies it sent.
 *
 * The row actions only appear when the panel can actually save — a control whose write
 * goes nowhere is worse than no control — so the editable cases need `onSaved`.
 *
 * `GET` answers the node with a *newer* version than the page rendered (`99`, not the
 * `42` the panel was mounted with). Every edit re-reads before writing, and the version
 * it must use is the read one: kubelet bumps the version on every status write, so the
 * one the page loaded is stale and a patch with it is refused as a conflict.
 */
const FRESH_VERSION = '99';
function mountEditable() {
  const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      return Response.json({ ...NODE, metadata: { ...NODE.metadata, resourceVersion: FRESH_VERSION } });
    }
    writes.push({ url: String(input), body: JSON.parse(String(init?.body ?? '{}')) });
    return Response.json({});
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider locale="zh"><NodeMetadataPanel cluster="host" node={toNodeDetail(NODE)}
      onEditLabels={vi.fn()} onEditTaints={vi.fn()} onSaved={vi.fn()} /></I18nProvider>
  </QueryClientProvider>);
  return writes;
}

describe('node metadata panel', () => {
  it('shows all three sections', () => {
    mount();
    expect(screen.getByText('标签')).toBeInTheDocument();
    expect(screen.getByText('污点')).toBeInTheDocument();
    expect(screen.getByText('注解')).toBeInTheDocument();
  });

  it('names a well-known key and keeps the raw key beside it', () => {
    mount();
    // The friendly name is what the reader scans for; the raw key is what they paste
    // into kubectl, so both have to be present.
    const row = document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')!;
    expect(row).toHaveTextContent('控制平面节点');
    expect(row).toHaveTextContent('node-role.kubernetes.io/control-plane');
  });

  it('leaves an unknown key verbatim rather than inventing a name', () => {
    // `example.com/pool` is the user's own label; a made-up Chinese name would be
    // unrecognisable to the person who wrote it.
    mount();
    const row = document.querySelector('[data-ai-row="example.com/pool"]')!;
    expect(row).toHaveTextContent('example.com/pool');
  });

  it('formats flag values as words, not as =true or a dangling equals', () => {
    mount();
    const on = document.querySelector('[data-ai-row="feature.node.kubernetes.io/pci-10de.present"]')!;
    expect(on).toHaveTextContent('是');
    // An empty value on a role label means "yes, this role".
    const role = document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')!;
    expect(role).toHaveTextContent('（空）');
  });

  it('searches keys, values and friendly names', async () => {
    mount();
    const search = screen.getByRole('searchbox', { name: '搜索标签' });

    // By key fragment.
    await userEvent.type(search, 'hostname');
    expect(document.querySelector('[data-ai-row="kubernetes.io/hostname"]')).not.toBeNull();
    expect(document.querySelector('[data-ai-row="example.com/pool"]')).toBeNull();

    // By value, which a key-only search would miss.
    await userEvent.clear(search);
    await userEvent.type(search, 'training');
    expect(document.querySelector('[data-ai-row="example.com/pool"]')).not.toBeNull();

    // By friendly name, which is how someone looks for the role label.
    await userEvent.clear(search);
    await userEvent.type(search, '控制平面');
    expect(document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')).not.toBeNull();
  });

  it('says nothing matched instead of showing an empty list', async () => {
    mount();
    await userEvent.type(screen.getByRole('searchbox', { name: '搜索标签' }), 'zzz-nothing');
    expect(screen.getByText(/没有匹配/)).toBeInTheDocument();
  });

  it('renders the taint effect in the agreed wording', () => {
    mount();
    // 「不执行」 would be the dangerous literal reading of NoExecute; the agreed label
    // names the two things it does instead. Scoped to the taint table: the two named
    // taints both carry an effect, so a page-wide query would match more than once.
    const table = document.querySelector('[data-ai-id="node-metadata:taints:list"]')!;
    expect(within(table as HTMLElement).getAllByText('拒绝调度（仅限新 Pod）').length).toBeGreaterThan(0);
    expect(within(table as HTMLElement).getByText('禁止运行并驱逐')).toBeInTheDocument();
  });

  it('names a well-known taint key and keeps the raw key beside it', () => {
    mount();
    // Same rule as the label rows: the readable name is what the reader scans for,
    // the raw key is what they paste into kubectl.
    const row = document.querySelector('[data-ai-row="node.kubernetes.io/memory-pressure=:NoSchedule"]')!;
    expect(row).toHaveTextContent('内存压力');
    expect(row).toHaveTextContent('node.kubernetes.io/memory-pressure');
  });

  it('leaves an unknown taint key verbatim', () => {
    mount();
    // `dedicated` is the operator's own taint; a made-up Chinese name would be
    // unrecognisable to the person who added it.
    const row = document.querySelector('[data-ai-row="dedicated=gpu:NoSchedule"]')!;
    expect(row).toHaveTextContent('dedicated');
    expect(row.querySelector('.font-ai-mono')).toHaveTextContent('dedicated');
  });

  it('puts the search box on the title line, after the name', () => {
    mount();
    const section = document.querySelector('[data-ai-id="node-metadata:labels"]')!;
    const search = section.querySelector('[data-ai-id="node-metadata:labels:search"]')!;
    const header = section.querySelector('header')!;
    // On the title's own line: `actions` is right-aligned, so a search box there reads
    // in the opposite direction from every list page's toolbar.
    expect(header.contains(search)).toBe(true);
    // Count and the edit entry stay in the header's right corner.
    expect(header.querySelector('[data-ai-id="node-detail:edit-labels"]')).not.toBeNull();
    // Left of the actions: the title block is `flex-1`, so search starts before them.
    const heading = header.querySelector('h2')!;
    expect(search.getBoundingClientRect().x).toBeGreaterThanOrEqual(heading.getBoundingClientRect().x);
  });

  it('keeps annotations read-only', () => {
    mount();
    const section = document.querySelector('[data-ai-id="node-metadata:annotations"]')!;
    // No edit entry: an annotation edit can put the node out of step with the
    // controller that wrote it, and nothing on this page says which one to re-run.
    expect(section.querySelector('button[data-ai-id*="edit"]')).toBeNull();
    expect(screen.getByText('CUDA 运行时版本')).toBeInTheDocument();
  });

  it('offers edit entries for labels and taints only', () => {
    mount();
    expect(document.querySelector('[data-ai-id="node-detail:edit-labels"]')).not.toBeNull();
    expect(document.querySelector('[data-ai-id="node-detail:edit-taints"]')).not.toBeNull();
  });

  it('keeps the label rows read-only when the panel is given no way to save', () => {
    // The default mount passes no `onSaved`: a read-only host (a test, a preview) must
    // not render controls whose write would go nowhere.
    mount();
    expect(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')).toBeNull();
    expect(document.querySelector('[data-ai-id="node-metadata:labels:delete:example.com/pool"]')).toBeNull();
  });

  it('opens the value dialog from the row, leaving the table still', async () => {
    mountEditable();
    const row = document.querySelector('[data-ai-row="example.com/pool"]')!;
    // Edit is a click on the row's 编辑, not an always-on input: forty live fields would
    // read as a form to fill in rather than a list to browse.
    expect(row.querySelector('input')).toBeNull();
    await userEvent.click(row.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);

    // A dialog, not an inline field: the inline editor pushed every row below it down
    // while the reader typed, so the row being edited slid out from under the pointer.
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('example.com/pool');
    // The row itself is unchanged: still no field, and the delete button is still there.
    expect(row.querySelector('input')).toBeNull();
    expect(row.querySelector('[data-ai-id="node-metadata:labels:delete:example.com/pool"]')).not.toBeNull();
  });

  it('writes one label in the dialog, carrying the node version', async () => {
    const writes = mountEditable();
    await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
    const dialog = await screen.findByRole('dialog');
    const field = within(dialog).getByRole('combobox');
    await userEvent.clear(field);
    await userEvent.type(field, 'inference');
    await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));

    await waitFor(() => expect(writes.length).toBe(1));
    // One label in the patch, and the version the dialog re-read — not the `42` the
    // page was mounted with: kubelet bumps it on every status write, and a patch with
    // the stale one is refused as a conflict.
    expect(writes[0]?.body).toEqual({ metadata: { resourceVersion: FRESH_VERSION, labels: { 'example.com/pool': 'inference' } } });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('suggests the flag spellings in the value dialog', async () => {
    mountEditable();
    await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox'));
    // `on`/`off` and `true`/`false` are the same idea spelled two ways depending on
    // which component wrote the label; the wrong spelling is written successfully and
    // then silently never matches. The list is portalled outside the dialog, so it is
    // queried on the document rather than within the dialog element.
    for (const option of ['true', 'false', 'on', 'off']) {
      expect(await screen.findByRole('option', { name: new RegExp(option) })).toBeInTheDocument();
    }
  });

  it('refuses an invalid value without writing, and cancels without writing', async () => {
    const writes = mountEditable();
    await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
    let dialog = await screen.findByRole('dialog');
    let field = within(dialog).getByRole('combobox');
    await userEvent.clear(field);
    await userEvent.type(field, 'not valid!');
    await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    // Caught locally: the API would answer 422 naming no field.
    expect(await within(dialog).findByText(/不是合法的标签值/)).toBeInTheDocument();
    expect(writes.length).toBe(0);

    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(writes.length).toBe(0);

    // Reopening starts from the node's value, not from what was discarded.
    await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
    dialog = await screen.findByRole('dialog');
    field = within(dialog).getByRole('combobox');
    expect(field).toHaveValue('training');
  });

  it('does not write when the value is saved unchanged', async () => {
    const writes = mountEditable();
    await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    // A PATCH would bump resourceVersion for a write that changes nothing.
    expect(writes.length).toBe(0);
  });

  it('deletes a label only after a confirmation that names the pair', async () => {
    const writes = mountEditable();
    const row = document.querySelector('[data-ai-row="example.com/pool"]')!;
    await userEvent.click(row.querySelector('[data-ai-id="node-metadata:labels:delete:example.com/pool"]')!);

    const dialog = await screen.findByRole('dialog');
    // `key=value`, so the reader confirms the row they meant and not the one above it.
    expect(dialog).toHaveTextContent('example.com/pool=training');
    await userEvent.click(within(dialog).getByRole('button', { name: '删除' }));

    await waitFor(() => expect(writes.length).toBe(1));
    // `null`, not omission: the patch is merged server-side, so leaving the key out
    // means "keep it". The version is the one the confirmation re-read.
    expect(writes[0]?.body).toEqual({ metadata: { resourceVersion: FRESH_VERSION, labels: { 'example.com/pool': null } } });
  });

  it('cancelling the delete writes nothing', async () => {
    const writes = mountEditable();
    const row = document.querySelector('[data-ai-row="example.com/pool"]')!;
    await userEvent.click(row.querySelector('[data-ai-id="node-metadata:labels:delete:example.com/pool"]')!);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(writes.length).toBe(0);
  });

  it('re-reads the node every time an edit dialog opens', async () => {
    const reads: string[] = [];
    const writes: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        reads.push(String(input));
        return Response.json({ ...NODE, metadata: { ...NODE.metadata, resourceVersion: String(100 + reads.length) } });
      }
      writes.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return Response.json({});
    }));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider locale="zh"><NodeMetadataPanel cluster="host" node={toNodeDetail(NODE)}
        onEditLabels={vi.fn()} onEditTaints={vi.fn()} onSaved={vi.fn()} /></I18nProvider>
    </QueryClientProvider>);

    const open = async () => {
      await userEvent.click(document.querySelector('[data-ai-id="node-metadata:labels:value:edit:example.com/pool"]')!);
      const dialog = await screen.findByRole('dialog');
      // The form appears only after the read: editing before it lands would submit the
      // version the page loaded, which is exactly the conflict this prevents.
      return within(dialog).findByRole('combobox');
    };
    let field = await open();
    await userEvent.clear(field);
    await userEvent.type(field, 'first');
    await userEvent.click(within(document.querySelector('[data-ai-id="node-metadata:value:dialog"]')!.closest('[role="dialog"]') as HTMLElement)
      .getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    field = await open();
    await userEvent.clear(field);
    await userEvent.type(field, 'second');
    await userEvent.click(within(document.querySelector('[data-ai-id="node-metadata:value:dialog"]')!.closest('[role="dialog"]') as HTMLElement)
      .getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // One read per open, not one per mount of the panel — and each write carries the
    // version from its own open's read.
    expect(reads.length).toBe(2);
    expect((writes[0]?.metadata as { resourceVersion?: string })?.resourceVersion).toBe('101');
    expect((writes[1]?.metadata as { resourceVersion?: string })?.resourceVersion).toBe('102');
  });
});
