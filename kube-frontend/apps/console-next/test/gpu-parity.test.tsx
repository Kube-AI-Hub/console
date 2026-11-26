import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { GpusPage } from '@/pages/cluster/GpusPage';
import { GpuMonitorPanel } from '@/pages/cluster/GpuMonitorPanel';
import { GpuDetailPage } from '@/pages/cluster/GpuDetailPage';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useParams: () => ({ name: 'GPU-x' }),
}));
const raw = { uuid: 'GPU-x', nodeName: 'gpu02', deviceVendor: 'nvidia', type: 'B200', health: true,
  gpuMemoryUsed: 1024, gpuMemoryTotal: 2048, gpuCoreUsed: 0, gpuCoreTotal: 100, vgpuUsed: 0, vgpuTotal: 0, numa: 0, mode: 'default' };
function mount(element: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider locale="zh">{element}</I18nProvider></QueryClientProvider>);
}
/** The last listing read — what the toolbar controls and the metric tiles both drive. */
const lastListCall = (calls: URL[]) => [...calls].reverse().find((url) => !url.pathname.endsWith('/stats'));
describe('GPU pages', () => {
  it('keeps global statistics while filtering and paginates via shared controls', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); calls.push(url);
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [{ metadata: { name: 'gpu02' } }], totalItems: 1 });
      return url.pathname.endsWith('/stats') ? Response.json({ total: 45, healthy: 40, 'nvidia-B200': 45 }) :
        Response.json({ items: [raw], totalItems: 45 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('page') === '2')).toBe(true));
    /*
     * Every filter now lives on its column header, including the card id: the toolbar
     * search was a second way to say "this one card", and the 显卡 ID column is where
     * that id is shown. Opening each header's chip is part of the interaction.
     */
    await user.click(document.querySelector<HTMLElement>('[data-ai-id="cluster-gpus:filter:model"]')!);
    await user.type(screen.getByRole('textbox', { name: '型号' }), 'B200');
    await user.click(document.querySelector<HTMLElement>('[data-ai-id="cluster-gpus:filter:uuid"]')!);
    await user.type(screen.getByRole('textbox', { name: '显卡 ID' }), 'GPU-x');
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('uuid') === 'GPU-x' && url.searchParams.get('type') === 'B200' && url.searchParams.get('page') === '1')).toBe(true));
    expect(document.querySelector('[data-ai-id="cluster-gpus:health"]')).toHaveAttribute('data-ai-total', '45');
    /*
     * The statistics are global: narrowing the list must not narrow them. `cluster` is scope, not a
     * filter, so it is allowed (and required) on this request; `type`/`uuid`/`page` are what would
     * make the totals lie.
     */
    const statsCalls = calls.filter((url) => url.pathname.endsWith('/stats'));
    expect(statsCalls.length).toBeGreaterThan(0);
    expect(
      statsCalls.every((url) => ['type', 'uuid', 'page', 'limit'].every((key) => !url.searchParams.has(key))),
    ).toBe(true);
    expect(screen.getByText('独占')).toBeInTheDocument();
    // The vendor name appears twice now — once in the table's 厂商 cell, once as the
    // accessible name of the model tile's mark — so assert the cell, not the text.
    expect(document.querySelector('[data-ai-row="GPU-x"] [title="nvidia"]')).not.toBeNull();
  });

  /**
   * The metric tiles are shortcuts for the header filters.
   *
   * Same rule as the node band: a click applies the filter, a second click removes
   * it, and the total clears everything. Health stays a readout — the endpoint can
   * filter by status, but on an all-healthy fleet that entrance would never change
   * the list, so it is not offered.
   */
  it('filters by model from a metric tile, and clears from the total', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); calls.push(url);
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 3, healthy: 3, 'nvidia-B200': 2, 'cambricon-MLU370': 1 })
        : Response.json({ items: [raw], totalItems: 3 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');

    // One tile per vendor-model pair, labelled with both so a mixed fleet is readable.
    const b200 = await screen.findByRole('button', { name: /英伟达 B200/ });
    expect(b200).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(b200);
    await waitFor(() => expect(lastListCall(calls)?.searchParams.get('type')).toBe('B200'));
    expect(b200).toHaveAttribute('aria-pressed', 'true');

    // A second click is the way back.
    await userEvent.click(b200);
    await waitFor(() => expect(lastListCall(calls)?.searchParams.has('type')).toBe(false));
    expect(b200).toHaveAttribute('aria-pressed', 'false');

    // And the total clears whatever is applied. The tile is labelled with the page
    // name (算力卡), which is what the reader sees above the table.
    await userEvent.click(await screen.findByRole('button', { name: /英伟达 B200/ }));
    await waitFor(() => expect(lastListCall(calls)?.searchParams.get('type')).toBe('B200'));
    await userEvent.click(screen.getByRole('button', { name: /^算力卡: 3$/ }));
    await waitFor(() => expect(lastListCall(calls)?.searchParams.has('type')).toBe(false));
  });

  it('keeps the health tile a readout, not a control', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [], totalItems: 0 });
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 3, healthy: 2, 'nvidia-B200': 3 })
        : Response.json({ items: [raw], totalItems: 3 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');

    // No button carries the health name: a control here would filter to the list the
    // reader is already looking at whenever the fleet is fully healthy.
    expect(screen.queryByRole('button', { name: /健康比例/ })).toBeNull();
    expect(document.querySelector('[data-stat-key="health"]')?.tagName).not.toBe('BUTTON');
    // The percentage is what fills the ring, so it sits at the ring's centre; the
    // counts sit under the name, bare, so a four-digit pair still fits.
    expect(document.querySelector('[data-ai-id="cluster-gpus:health-percent"]')).toHaveTextContent('67%');
    expect(document.querySelector('[data-stat-key="health"]')).toHaveTextContent('2 / 3');
    // The words live in the tooltip, which is where a sentence belongs.
    expect(document.querySelector('[data-stat-key="health"]')).not.toHaveTextContent('张健康');
  });

  /**
   * Degraded cards, right beside the total.
   *
   * The stats endpoint reports only `total` and `healthy`, so the degraded count is the
   * subtraction. Clicking filters to `status=unhealthy` — the tile is the number, and a
   * reader who sees "5" wants to see which five.
   */
  it('shows the degraded card count and filters by it on click', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); calls.push(url);
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [], totalItems: 0 });
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 45, healthy: 40, 'nvidia-B200': 45 })
        : Response.json({ items: [raw], totalItems: 45 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');

    const degraded = await screen.findByRole('button', { name: /亚健康显卡/ });
    expect(degraded).toHaveTextContent('5');
    expect(degraded).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(degraded);
    await waitFor(() => expect(lastListCall(calls)?.searchParams.get('status')).toBe('unhealthy'));
    expect(degraded).toHaveAttribute('aria-pressed', 'true');
    // The status header reflects the same filter, so the two cannot disagree.
    expect(document.querySelector('[data-ai-id="cluster-gpus:filter:status"]')).toHaveAttribute('data-active', 'true');

    // A second click is the way back.
    await userEvent.click(degraded);
    await waitFor(() => expect(lastListCall(calls)?.searchParams.has('status')).toBe(false));
    expect(degraded).toHaveAttribute('aria-pressed', 'false');
  });

  it('does not paint a zero degraded count green', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [], totalItems: 0 });
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 8, healthy: 8, 'cambricon-MLU370': 8 })
        : Response.json({ items: [raw], totalItems: 8 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');
    const degraded = document.querySelector('[data-stat-key="unhealthy"]')!;
    // Zero is a fact, not a missing value: the tile still renders, saying 0.
    expect(degraded).toHaveTextContent('0');
    /*
     * Zero is the absence of a problem, not an achievement. A green count in a band whose
     * other tiles are neutral or accent reads as a status verdict about the fleet, which
     * is the health ring's job.
     */
    expect(degraded.className).not.toContain('text-ai-success');
    expect(degraded.className).not.toContain('ai-success');
  });

  /**
   * The percentage has to fit the ring at any fleet size, which is why it — and not
   * the card counts — is what the ring's centre shows. `100%` is four characters; a
   * five-digit pair needed abbreviation to fit the same 40px arc.
   */
  it('shows the percentage in the ring and the counts in the value column, at ten thousand cards', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [], totalItems: 0 });
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 10000, healthy: 9999, 'nvidia-B200': 10000 })
        : Response.json({ items: [raw], totalItems: 10000 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');
    // Four characters, no abbreviation needed at any size.
    expect(document.querySelector('[data-ai-id="cluster-gpus:health-percent"]')).toHaveTextContent('100%');
    // The counts are spelled out in full, where there is room for them — no unit
    // suffix, so `9999 / 10000` stays on one line.
    expect(document.querySelector('[data-stat-key="health"]')).toHaveTextContent('9999 / 10000');
    // And they stay on the attributes for automation.
    expect(document.querySelector('[data-ai-id="cluster-gpus:health"]')).toHaveAttribute('data-ai-total', '10000');
    expect(document.querySelector('[data-ai-id="cluster-gpus:health"]')).toHaveAttribute('data-ai-healthy', '9999');
  });

  /**
   * The node filter is a picker, not a substring box: the reader chooses from the
   * nodes that exist rather than having to know a name first. The vendor filter is
   * searchable for the same reason, and offers what the cluster reports, not only the
   * bundled list.
   */
  it('offers nodes and vendors as searchable pickers', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); calls.push(url);
      if (url.pathname.endsWith('/nodes')) {
        return Response.json({ items: [{ metadata: { name: 'gpu02' } }, { metadata: { name: 'a100-64' } }], totalItems: 2 });
      }
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 2, healthy: 2, 'nvidia-B200': 1, 'kunlunxin-R200': 1 })
        : Response.json({ items: [raw], totalItems: 2 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');

    await userEvent.click(document.querySelector<HTMLElement>('[data-ai-id="cluster-gpus:filter:node"]')!);
    /*
     * Opening the picker shows the first page: an empty box would give no hint that
     * nodes exist or what they are called. Typing then narrows it on the server, so a
     * 10000-node cluster never ships every name to the browser.
     */
    expect(await screen.findByRole('option', { name: 'gpu02' }, { timeout: 5000 })).toBeInTheDocument();
    const searchBox = await screen.findByRole('textbox', { name: '节点' });
    await userEvent.type(searchBox, 'a100');
    expect(await screen.findByRole('option', { name: 'a100-64' }, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'a100-64' }));
    await waitFor(() => expect(lastListCall(calls)?.searchParams.get('nodeName')).toBe('a100-64'));
  });

  it('moved the card id filter to the 显卡 ID header and dropped the label selector', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/nodes')) return Response.json({ items: [], totalItems: 0 });
      return url.pathname.endsWith('/stats')
        ? Response.json({ total: 1, healthy: 1, 'nvidia-B200': 1 })
        : Response.json({ items: [raw], totalItems: 1 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');

    // The id filter lives in the column that shows the id.
    const uuidChip = document.querySelector('[data-ai-id="cluster-gpus:filter:uuid"]');
    expect(uuidChip).not.toBeNull();
    expect(uuidChip!.closest('th')).not.toBeNull();
    // The label selector and the toolbar search are gone.
    expect(document.querySelector('[data-ai-id="cluster-gpus:filter:labels"]')).toBeNull();
    expect(screen.queryByRole('searchbox', { name: '按完整 GPU UUID 搜索' })).toBeNull();
  });
  it('shows real zero utilization and converts monitoring bytes to GiB, not MiB', async () => {
    const at = Math.floor(Date.now() / 1000) - 30;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ results: [
      { metric_name: 'gpu_card_utilisation', data: { result: [{ metric: { node: 'gpu02', uuid: 'GPU-x' }, values: [[at, '0']] }] } },
      { metric_name: 'gpu_card_memory_usage', data: { result: [{ metric: { node: 'gpu02', uuid: 'GPU-x' }, values: [[at, '1073741824']] }] } },
    ] })));
    mount(<GpuMonitorPanel cluster="host" node="gpu02" uuid="GPU-x" />);
    // The panel is the standard chart panel: five titles, one per metric, each with the
    // unit it is drawn in. The plotting itself is covered by ai-kit's chart tests and the
    // browser pass — this stub renders no axis, so asserting a tick would assert the stub.
    expect(await screen.findByText('GPU 显存使用量 (GiB)')).toBeInTheDocument();
    expect(screen.getByText('GPU 利用率 (%)')).toBeInTheDocument();
    // A reported zero is a measurement, not a missing value.
    expect(screen.queryByText('-')).not.toBeInTheDocument();
  });
  it('mirrors the old page: sidebar facts, four tabs in the old order, and a lit topology', async () => {
    /*
     * The migration's contract, in one case. The old console put the card's facts in a
     * left column and four tabs beside it; a later version had the facts inside the first
     * tab, which lost the "always visible" property — a reader comparing two cards had to
     * switch tabs to see the second one's model.
     *
     * The node-level facts (driver, engine, vGPU mode, split count) come from the node
     * read, not the card: a GPU is a device the node reports, not a Kubernetes object.
     */
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.includes('/nodes/gpu02')) return Response.json({
        metadata: { name: 'gpu02' }, spec: {}, status: {
          nodeInfo: { gpuDriverVersion: '535.129', gpuEngineVersion: 'CUDA 12.2', deviceSplitCount: '10' },
          capacity: {}, allocatable: {}, conditions: [],
        },
      });
      if (url.pathname.endsWith('/gpus')) return Response.json({ items: [raw], totalItems: 1 });
      return Response.json({ items: [], totalItems: 0 });
    }));
    mount(<GpuDetailPage cluster="host" />);

    // The four tabs, in the old console's order.
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['运行状态', '监控', '容器组', '事件']);

    // The sidebar is a sibling of the tabs, not a section inside the first one.
    const sidebar = document.querySelector('[data-ai-id="gpu-detail:basic"]')!;
    expect(sidebar).not.toBeNull();
    expect(document.querySelector('[data-ai-id="gpu-detail:overview"]')?.contains(sidebar)).toBe(false);

    // Every fact the old page printed, including the ones that live on the node.
    // 健康状态 is not here on purpose: the badge beside the page title carries it, and
    // two copies of one verdict invite the reader to check whether they disagree.
    for (const label of ['节点', '显卡 ID', '序号', '型号', '厂商', 'NUMA', '模式', '显存总量']) {
      expect(sidebar.textContent).toContain(label);
    }
    expect(sidebar.textContent).not.toContain('健康状态');
    expect(document.querySelector('[data-ai-id="gpu-detail:health"]')?.textContent).toContain('健康');
    await waitFor(() => expect(sidebar.textContent).toContain('535.129'));
    expect(sidebar.textContent).toContain('CUDA 12.2');

    // Three summary tiles and five switchable metric tiles, as the old 运行状态 tab had.
    for (const key of ['core', 'memory', 'vgpu']) {
      expect(document.querySelector(`[data-ai-id="gpu-detail:summary:${key}"]`)).not.toBeNull();
    }
    for (const key of ['utilisation', 'memory', 'allocation', 'power', 'temperature']) {
      expect(document.querySelector(`[data-ai-id="gpu-detail:usage:${key}"]`)).not.toBeNull();
    }
    // The topology matrix, with the card's own device lit.
    expect(document.querySelector('[data-ai-id="gpu-detail:topology"]')).not.toBeNull();
  });
  it('loads associated resources only after their tab is selected', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input)); calls.push(url);
      return Response.json(url.pathname.endsWith('/gpus') ? { items: [raw], totalItems: 1 } : { items: [], totalItems: 0 });
    }));
    mount(<GpuDetailPage cluster="host" />);
    await screen.findByText('独占');
    expect(calls.some((url) => url.pathname.endsWith('/pods'))).toBe(false);
    await userEvent.click(screen.getByRole('tab', { name: '容器组' }));
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('gpuUuid') === 'GPU-x' && url.searchParams.get('nodeName') === 'gpu02')).toBe(true));
  });
});
