import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeDetailPage } from '@/pages/cluster/NodeDetailPage';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ name: 'gpu01' }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

/**
 * 资源总量 sits before 用量, and names resources the way a reader does.
 *
 * Two things were wrong before: the page opened on percentages (how full) with no
 * capacity headline (how big), and the allocation table printed raw API keys
 * (`ephemeral-storage`, `nvidia.com/gpu`) in monospace. The old console leads with
 * the totals and names the rows 临时存储 / GPU 总量.
 *
 * `hugepages-*` is excluded from the totals block only: it is a tuning knob that is
 * near-always zero, and listing it under a "totals" heading implies it is capacity to
 * plan against. The allocation table lists every resource, hugepages included — "not
 * listed" and "listed as zero" are different answers.
 */
const raw = {
  metadata: { name: 'gpu01', resourceVersion: '42', labels: { xpu: 'nvidia-B200' } },
  spec: {},
  status: {
    conditions: [{ type: 'Ready', status: 'True' }],
    capacity: {
      cpu: '128', memory: '2147483648Ki', pods: '300', 'ephemeral-storage': '1073741824Ki',
      'hugepages-1Gi': '0', 'hugepages-2Mi': '0', 'nvidia.com/gpu': '8',
    },
    allocatable: { cpu: '128', memory: '2147483648Ki', pods: '300', 'nvidia.com/gpu': '8' },
    // Requests/limits feed the last two columns; without them those cells are `-`
    // and the unit assertions would pass vacuously.
    allocated: { cpu: '88', memory: '1073741824Ki', pods: '255', 'nvidia.com/gpu': '8' },
    allocatedLimits: { cpu: '272', memory: '2147483648Ki', pods: '255', 'nvidia.com/gpu': '8' },
    nodeInfo: { architecture: 'amd64', operatingSystem: 'linux' },
  },
};

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider locale="zh"><NodeDetailPage cluster="host" /></I18nProvider>
    </QueryClientProvider>,
  );
}

const stub = () => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  // The accelerator table comes from the platform, not from a bundled copy.
  if (url.includes('/configs/gpu/kinds')) return Response.json([
    { resourceName: 'nvidia.com/gpu', displayName: 'GPU - Nvidia/英伟达', resourceType: 'GPU', default: true, memoryUnit: 'Mi' },
    { resourceName: 'cambricon.com/vmlu', displayName: 'vMLU - Cambricon/寒武纪', resourceType: 'MLU',
      memoryUnit: '%', memoryName: 'cambricon.com/mlu.smlu.vmemory', vcoresName: 'cambricon.com/mlu.smlu.vcore' },
  ]);
  return Response.json(raw);
}));

describe('node detail resource totals', () => {
  it('renders the totals block above the usage figures', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    expect(totals).not.toBeNull();
    // Document order is the reading order: capacity first, then utilisation.
    expect(totals.compareDocumentPosition(usage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('names each total the way the old console does', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    // Accelerator rows come from a second request, so the block fills in two steps.
    await waitFor(() => expect(totals).toHaveTextContent('GPU - Nvidia/英伟达'));
    expect(totals).toHaveTextContent('CPU 总量');
    expect(totals).toHaveTextContent('内存总量');
    expect(totals).toHaveTextContent('容器组总量');
    expect(totals).toHaveTextContent('临时存储');
    // Accelerator rows use the platform's own displayName, which is what the old
    // console prints too — not a generic "GPU 总量".
    expect(totals).toHaveTextContent('GPU - Nvidia/英伟达');
    // The raw key must not survive as a label.
    expect(totals.textContent).not.toContain('ephemeral-storage');
    expect(totals.textContent).not.toContain('nvidia.com/gpu');
  });

  it('leaves hugepages out of the totals, with accelerators first', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    await waitFor(() => expect(totals.querySelector('[data-ai-resource="nvidia.com/gpu"]')).not.toBeNull());
    const keys = [...totals.querySelectorAll('[data-ai-resource]')].map((node) => node.getAttribute('data-ai-resource'));
    /*
     * Accelerators first, then the core capacity.
     *
     * On an AI node the card count is what identifies the machine and 128 cores is
     * the context; the old order put the GPU fifth, so the reader scanned past three
     * numbers every node has to reach the one that makes this node different.
     * `hugepages-*` is still absent — it is capacity the page does not total.
     */
    expect(keys).toEqual(['nvidia.com/gpu', 'cpu', 'memory', 'pods', 'ephemeral-storage']);
  });

  it('names the allocation rows, and lists every resource including hugepages', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const table = view.container.querySelector('[data-ai-id="node-detail:capacity"]')!;
    await waitFor(() => expect(table).toHaveTextContent('GPU - Nvidia/英伟达'));
    const keys = [...table.querySelectorAll('[data-ai-resource]')].map((node) => node.getAttribute('data-ai-resource'));
    // The table is the complete accounting: a zero-valued resource must still be
    // findable, so hugepages stays.
    expect(keys).toContain('hugepages-1Gi');
    expect(keys).toContain('hugepages-2Mi');
    expect(table).toHaveTextContent('大页内存 (1Gi)');
    // Same vocabulary as the totals block, so the two sections read as one story.
    expect(table).toHaveTextContent('临时存储');
    expect(table).toHaveTextContent('GPU - Nvidia/英伟达');
    expect(table.textContent).not.toContain('ephemeral-storage');
  });

  /**
   * Card counts carry their unit, like every other row in the table.
   *
   * The old console prints `7 卡 (100%)`. Without it, an accelerator row reads as a
   * bare number between rows that say `Core` and `GiB`, so a reader has to remember
   * which column is which — and the Requests column looked like a different quantity
   * from the capacity column beside it.
   */
  it('labels accelerator counts with their unit in every column', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const table = view.container.querySelector('[data-ai-id="node-detail:capacity"]')!;
    await waitFor(() => expect(table).toHaveTextContent('GPU - Nvidia/英伟达'));
    const row = table.querySelector('[data-ai-resource="nvidia.com/gpu"]')!;
    const cells = [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').trim());

    // capacity, allocatable, requests, limits — all four carry the unit.
    expect(cells[1]).toBe('8 卡');
    expect(cells[2]).toBe('8 卡');
    expect(cells[3]).toBe('8 卡 (100%)');
    expect(cells[4]).toBe('8 卡 (100%)');
  });

  it('labels CPU requests and limits with Core, matching the capacity columns', async () => {
    // The capacity column already said `128 Core`; the requests column said `88.7`,
    // which reads as a different kind of number.
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const table = view.container.querySelector('[data-ai-id="node-detail:capacity"]')!;
    await waitFor(() => expect(table).toHaveTextContent('CPU 总量'));
    const row = table.querySelector('[data-ai-resource="cpu"]')!;
    const cells = [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').trim());

    expect(cells[1]).toBe('128 Core');
    expect(cells[2]).toBe('128 Core');
    expect(cells[3]).toContain('Core');
    expect(cells[4]).toContain('Core');
  });

  it('leaves a plain count unlabelled', async () => {
    // Pods are counted, not measured; a unit there would be noise, and the old
    // console does not add one either.
    stub();
    const view = mount();
    await screen.findByText('amd64');

    const table = view.container.querySelector('[data-ai-id="node-detail:capacity"]')!;
    await waitFor(() => expect(table).toHaveTextContent('容器组总量'));
    const row = table.querySelector('[data-ai-resource="pods"]')!;
    const cells = [...row.querySelectorAll('td')].map((cell) => (cell.textContent ?? '').trim());

    expect(cells[1]).toBe('300');
    expect(cells[3]).not.toContain('卡');
    expect(cells[3]).not.toContain('Core');
  });

  it('keeps an unknown extended resource under its own name', async () => {
    // No catalogue entry means no translation — printing a guessed label would be
    // worse than the API's own identifier.
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      ...raw,
      status: { ...raw.status, capacity: { ...raw.status.capacity, 'example.com/foo': '3' },
        allocatable: { ...raw.status.allocatable, 'example.com/foo': '3' } },
    })));
    const view = mount();
    await screen.findByText('amd64');

    const table = view.container.querySelector('[data-ai-id="node-detail:capacity"]')!;
    expect(table).toHaveTextContent('example.com/foo');
  });
});
