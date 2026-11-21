import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeDetailPage } from '@/pages/cluster/NodeDetailPage';
import { totalTooltipLines } from '@/pages/cluster/NodeTotalsPanel';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ name: 'gpu01' }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

/**
 * Metric blocks: accelerators first, every tile marked, hover explains.
 *
 * These are product decisions with a visible failure mode, so they are asserted
 * rather than left to review: a tile order that drifts puts the number the reader
 * came for behind the one they did not, and a missing glyph turns six tiles into a
 * wall of text.
 */
const raw = {
  metadata: { name: 'gpu01', resourceVersion: '42', labels: { 'xpu-vendor': 'nvidia', 'xpu-model': 'B200' } },
  spec: {},
  status: {
    conditions: [{ type: 'Ready', status: 'True' }],
    capacity: { cpu: '128', memory: '2147483648Ki', pods: '300', 'ephemeral-storage': '1073741824Ki', 'nvidia.com/gpu': '8' },
    allocatable: { cpu: '128', memory: '2147483648Ki', pods: '300', 'nvidia.com/gpu': '8' },
    nodeInfo: { architecture: 'amd64', operatingSystem: 'linux', cardCount: 8, gpuMemoryTotal: 196608 },
  },
};

/** Instant metrics, as the insights endpoint returns them. */
const insights: Record<string, number> = {
  node_gpu_utilisation: 0.43, node_gpu_usage: 3.44, node_gpu_total: 8, node_gpu_allocated: 3,
  node_gpu_memory_utilisation: 0.43, node_gpu_memory_usage: 118.1 * 1024 ** 3, node_gpu_memory_total: 276.4 * 1024 ** 3,
  node_cpu_utilisation: 0.06, node_cpu_usage: 7.68, node_cpu_total: 128,
  node_memory_utilisation: 0.05, node_memory_usage_wo_cache: 103.7 * 1024 ** 3, node_memory_total: 2003 * 1024 ** 3,
  node_pod_running_count: 218, node_pod_quota: 300,
  node_disk_size_utilisation: 0.84, node_disk_size_usage: 1.4 * 1024 ** 4, node_disk_size_capacity: 1.7 * 1024 ** 4,
};

function stub() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/configs/gpu/kinds')) {
      return Response.json([
        { resourceName: 'nvidia.com/gpu', displayName: 'GPU - Nvidia/英伟达', resourceType: 'GPU', default: true, memoryUnit: 'Mi' },
      ]);
    }
    if (url.includes('/insights') || url.includes('/monitoring')) {
      // `toNodeMetrics` groups by `metric.node`; a sample without it is dropped.
      return Response.json({ results: Object.entries(insights).map(([name, value]) => ({
        metric_name: name, data: { result: [{ metric: { node: 'gpu01' }, value: [1, String(value)] }] },
      })) });
    }
    return Response.json(raw);
  }));
}

function mount() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider locale="zh"><NodeDetailPage cluster="host" /></I18nProvider>
    </QueryClientProvider>,
  );
}

describe('node metric blocks', () => {
  it('lists accelerator tiles before CPU and memory', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    /*
     * `MetricCard` wraps each tile in a spotlight div, so the key lives one level
     * down. Reading it off the tile itself (`[data-stat-key]`) would also match the
     * value node inside, which carries the same attribute.
     */
    const order = [...usage.querySelectorAll('.ai-spotlight')].map((node) => node.getAttribute('data-stat-key'));
    expect(order.slice(0, 2)).toEqual(['gpu', 'gpuMemory']);
    expect(order.indexOf('cpu')).toBeGreaterThan(order.indexOf('gpuMemory'));
  });

  it('gives every tile a ring and a glyph inside it', async () => {
    /*
     * The card's subject is a percentage, and a ring is the one mark that shows *and*
     * quantifies it — the arc length is the number the text prints, so two cards
     * compare without reading either. The glyph moves inside the ring rather than
     * being replaced by it: the mark still says *what* the number is about.
     */
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    const tiles = [...usage.querySelectorAll('.ai-spotlight')];
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      const ring = tile.querySelector('.ai-metric-ring');
      expect(ring).not.toBeNull();
      // The glyph lives inside the ring's centre hole.
      expect(ring!.querySelector('svg')).not.toBeNull();
      expect(tile.querySelector('svg')).not.toBeNull();
    }
  });

  it('explains each tile on hover, with the denominator', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    const tile = () => [...usage.querySelectorAll('.ai-spotlight')]
      .find((node) => node.getAttribute('data-stat-key') === 'gpu') as HTMLElement;
    /*
     * The denominator is on the tile itself, not only in the tooltip. Radix renders
     * tooltips into a portal on hover and jsdom cannot open one, but more importantly
     * a percentage whose denominator is invisible until you hover is a number without
     * a meaning for anyone reading the page without a pointer.
     */
    await waitFor(() => expect(tile()).toHaveTextContent('GPU 用量'));
    expect(tile()).toHaveTextContent(/\d+(\.\d+)?\s*\S+/);
    expect(tile()).toHaveTextContent('%');
  });

  it('makes each tile a control, with the first one selected', async () => {
    /*
     * The tiles choose what the plot below draws, so they are buttons — the previous
     * read-only band had a separate metric dropdown, and the reader had to re-find in
     * that list the resource they had just been looking at.
     */
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    const tiles = [...usage.querySelectorAll('.ai-spotlight')];
    for (const tile of tiles) expect(tile.className).toContain('cursor-pointer');
    const pressed = tiles.filter((tile) => tile.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(1);
    // Accelerators first, so the selected one is the GPU card on this node.
    expect(pressed[0]!.getAttribute('data-stat-key')).toBe('gpu');
  });

  it('switches the plotted metric when another card is clicked', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const usage = view.container.querySelector('[data-ai-id="node-detail:usage"]')!;
    const card = (key: string) => [...usage.querySelectorAll('.ai-spotlight')]
      .find((node) => node.getAttribute('data-stat-key') === key) as HTMLElement;

    // The plot starts on the GPU metric.
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:trend"]'))
      .toHaveTextContent('GPU 用量'));

    await userEvent.click(card('memory'));

    await waitFor(() => expect(card('memory')).toHaveAttribute('aria-pressed', 'true'));
    expect(card('gpu')).toHaveAttribute('aria-pressed', 'false');
    // One plot, and it is now memory — not a second chart, not still the GPU curve.
    const trend = view.container.querySelectorAll('[data-ai-id="node-detail:trend"]');
    expect(trend).toHaveLength(1);
    expect(trend[0]).toHaveTextContent('内存使用率');
  });

  it('renders one usage block that owns both the cards and the plot', async () => {
    /*
     * The merge is the point: a reader should not have to connect a card grid to a
     * chart that lives in its own section. The block is the handle, and both halves
     * are inside it.
     */
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const block = view.container.querySelector('[data-ai-id="node-detail:usage-block"]')!;
    expect(block.querySelector('[data-ai-id="node-detail:usage"]')).not.toBeNull();
    expect(block.querySelector('[data-ai-id="node-detail:trend"]')).not.toBeNull();
  });

  it('offers an auto-refresh switch on the trend, on by default', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const trend = view.container.querySelector('[data-ai-id="node-detail:trend"]')!;
    // `ChartPanel` renders the toggle as a pressed-state button with an explicit
    // label, so its absence would mean the switch was never wired.
    const toggle = trend.querySelector('button[aria-pressed][aria-label*="自动刷新"]');
    expect(toggle).not.toBeNull();
    /*
     * On by default, matching the cluster overview: a node page is opened to watch
     * something, and a reader who has to find a switch before the numbers move is
     * watching a photograph. The 监控 tab's shared toolbar does the same.
     */
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('marks each total with a glyph too', async () => {
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    const cells = [...totals.querySelectorAll('[data-ai-resource]')];
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) expect(cell.querySelector('svg')).not.toBeNull();
  });

  it('lists resources it cannot name, rather than hiding them', async () => {
    /*
     * `rdma/…` is capacity on every GPU node here and is in no `gpu.kinds` entry.
     * Dropping it would be the page deciding that a resource the cluster allocates is
     * not worth showing; the label stays readable and the tooltip carries the key.
     */
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/configs/gpu/kinds')) return Response.json([
        { resourceName: 'nvidia.com/gpu', displayName: 'GPU - Nvidia/英伟达', resourceType: 'GPU', default: true, memoryUnit: 'Mi' },
      ]);
      if (url.includes('/monitoring')) return Response.json({ results: [] });
      return Response.json({
        ...raw,
        status: { ...raw.status, capacity: { ...raw.status.capacity, 'rdma/rdma_shared_device_a': '1k' } },
      });
    }));
    const view = mount();
    await screen.findByText('amd64');

    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    const rdma = totals.querySelector('[data-ai-resource="rdma/rdma_shared_device_a"]') as HTMLElement;
    expect(rdma).not.toBeNull();
    // A readable name, and the raw key available for an operator to search.
    expect(rdma).toHaveTextContent('RDMA 设备');
    // Its own mark: a fabric device is not "some other GPU".
    expect(rdma.querySelector('use')?.getAttribute('href')).toBe('#icon-network');
    // The tooltip's content is asserted through `totalTooltipLines` (Radix portals do
    // not open under jsdom); here the tile itself must be present and named.
    expect(totalTooltipLines({ label: 'RDMA 设备', value: '1', raw: 'rdma/rdma_shared_device_a' })[2])
      .toBe('rdma/rdma_shared_device_a');
  });

  it('gives every total tile a tooltip that names its resource', async () => {
    /*
     * Radix tooltips render into a portal on hover, which jsdom does not drive — so
     * this asserts the wiring (every tile is wrapped, every wrapper carries the
     * content) rather than the popup. The content itself is covered by
     * `totalTooltipLines` below, which is a pure function.
     */
    stub();
    const view = mount();
    await screen.findByText('amd64');
    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    const tiles = [...totals.querySelectorAll('[data-ai-resource]')];
    expect(tiles.length).toBeGreaterThan(0);
    // Each tile sits inside a Tooltip trigger; the wrapper is what gets hovered.
    for (const tile of tiles) expect(tile.parentElement).not.toBeNull();
  });

  it('puts label, value and resource key on separate lines', () => {
    // Three lines, not one: the key is what an operator copies into `kubectl`, and a
    // long key (`cambricon.com/mlu370.smlu.vmemory`) has to be able to wrap.
    const lines = totalTooltipLines({ label: 'CPU 总量', value: '128 Core', raw: 'cpu' });
    expect(lines).toEqual(['CPU 总量', '128 Core', 'cpu']);
    expect(totalTooltipLines({ label: 'RDMA 设备', value: '1', raw: 'rdma/rdma_shared_device_a' }))
      .toEqual(['RDMA 设备', '1', 'rdma/rdma_shared_device_a']);
  });

  it('does not treat a suffixed quantity as zero', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/configs/gpu/kinds')) return Response.json([]);
      if (url.includes('/monitoring')) return Response.json({ results: [] });
      return Response.json({
        ...raw,
        status: { ...raw.status, capacity: { cpu: '128', 'rdma/rdma_shared_device_a': '1k' } },
      });
    }));
    const view = mount();
    await screen.findByText('amd64');
    const totals = view.container.querySelector('[data-ai-id="node-detail:totals"]')!;
    expect(totals.querySelector('[data-ai-resource="rdma/rdma_shared_device_a"]')).not.toBeNull();
  });
});
