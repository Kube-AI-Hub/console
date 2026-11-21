import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeTrendPanel } from '@/pages/cluster/NodeTrendPanel';
import { NODE_MONITOR_INTERVAL_MS, useNodeMonitorWindow } from '@/pages/cluster/useNodeMonitorWindow';
import type { TimeRange } from '@kube-ai-hub/ui/charts';
import * as React from 'react';

/**
 * The 监控 tab: six groups, nineteen charts, one set of controls.
 *
 * The assertions are about what a reader can see — a group per problem area, the right
 * number of lines in a multi-series plot, an explanation where a metric is missing —
 * and about the refresh contract that is invisible until it is wrong: an auto tick
 * must move the window without veiling, and a click must veil without blanking.
 */

/** Nineteen metrics with one point each, as the backend answers them. */
const NODE_METRICS = [
  'node_gpu_utilisation', 'node_gpu_memory_utilisation', 'node_gpu_allocated', 'node_gpu_allocation_rate',
  'node_cpu_utilisation', 'node_load1', 'node_load5', 'node_load15', 'node_pod_utilisation',
  'node_memory_utilisation',
  'node_disk_size_utilisation', 'node_disk_inode_utilisation', 'node_disk_read_iops', 'node_disk_write_iops',
  'node_disk_read_throughput', 'node_disk_write_throughput',
  'node_net_bytes_transmitted', 'node_net_bytes_received',
  'node_ib_tx_bytes', 'node_ib_rx_bytes', 'node_ib_port_up', 'node_ib_port_total',
  'node_ib_rx_errors', 'node_ib_link_downed', 'node_ib_discards', 'node_ib_vl15_dropped',
  'node_ib_retrans', 'node_ib_out_of_sequence', 'node_ib_slow_restart',
];

const CARD_METRICS = ['gpu_card_power', 'gpu_card_temperature'];

interface Read { path: string; metrics: string[]; start: number; end: number }

function stub(overrides: { omit?: string[]; cards?: number; fail?: boolean; delayMs?: number } = {}) {
  const reads: Read[] = [];
  const omit = new Set(overrides.omit ?? []);
  const cards = overrides.cards ?? 7;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (overrides.fail) return new Response('boom', { status: 500 });
    /*
     * A delay makes a refresh observable. The veil only exists while a read is in
     * flight, so a stub that resolves in the same microtask would settle before any
     * assertion could see it — and a real member-cluster read takes far longer.
     */
    if (overrides.delayMs) await new Promise((resolve) => setTimeout(resolve, overrides.delayMs));
    const metrics = (url.searchParams.get('metrics_filter') ?? '').split('|').filter(Boolean).map((name) => name.slice(0, -1));
    reads.push({ path: url.pathname, metrics, start: Number(url.searchParams.get('start')), end: Number(url.searchParams.get('end')) });
    const at = Number(url.searchParams.get('end'));
    return Response.json({
      results: metrics.filter((name) => !omit.has(name)).map((name) => ({
        metric_name: name,
        data: {
          resultType: 'matrix',
          result: CARD_METRICS.includes(name)
            ? Array.from({ length: cards }, (_, index) => ({
              metric: { node: 'gpu01', device_index: String(index), uuid: `GPU-${index}` },
              values: [[at, String(100 + index)]],
            }))
            : [{ metric: { node: 'gpu01' }, values: [[at, '0.5']] }],
        },
      })),
    });
  }));
  return reads;
}

function mount(element: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider locale="zh">{element}</I18nProvider>
    </QueryClientProvider>,
  );
}

const GROUPS = ['gpu', 'cpu', 'memory', 'disk', 'network', 'rdma'];

beforeEach(() => { vi.unstubAllGlobals(); });
afterEach(() => { vi.useRealTimers(); });

describe('node monitor groups', () => {
  it('asks for every metric in one request per shape', async () => {
    const reads = stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    /*
     * Two reads, not nineteen: one flattened node query for the seventeen
     * single-series metrics and one label-preserving card query for the two families.
     * A request per chart would multiply the load and let two charts disagree about
     * the same instant.
     */
    const nodeRead = reads.find((read) => read.metrics.includes('node_cpu_utilisation'));
    const cardRead = reads.find((read) => read.metrics.includes('gpu_card_power'));
    expect(nodeRead).toBeDefined();
    expect(cardRead).toBeDefined();
    expect([...new Set([...nodeRead!.metrics, ...cardRead!.metrics])].sort())
      .toEqual([...NODE_METRICS, ...CARD_METRICS].sort());
    // The two shapes must not overlap: a metric belongs to exactly one read.
    expect(nodeRead!.metrics.filter((metric) => cardRead!.metrics.includes(metric))).toEqual([]);
  });

  it('renders six groups and nineteen charts', async () => {
    stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    for (const group of GROUPS) {
      expect(view.container.querySelector(`[data-ai-id="node-detail:monitor:group:${group}"]`)).not.toBeNull();
    }
    // One request carries every metric: a request per chart would let two charts
    // disagree about the same instant.
    const panels = view.container.querySelectorAll('[data-ai-id^="node-detail:chart:"][data-ai-id$=":step"]');
    expect(panels).toHaveLength(19);
  });

  it('puts load 1/5/15 on one plot with three legend entries', async () => {
    stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    const load = view.container.querySelector('[data-ai-id="node-detail:chart:load"]') as HTMLElement;
    const legend = load.querySelectorAll('[data-ai-legend]');
    expect(legend).toHaveLength(3);
    expect([...legend].map((entry) => entry.textContent)).toEqual(['1 分钟', '5 分钟', '15 分钟']);
  });

  it('draws one line per GPU card, labelled by index', async () => {
    stub({ cards: 7 });
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    for (const key of ['gpuPower', 'gpuTemperature']) {
      const chart = view.container.querySelector(`[data-ai-id="node-detail:chart:${key}"]`) as HTMLElement;
      const legend = [...chart.querySelectorAll('[data-ai-legend]')].map((entry) => entry.textContent);
      expect(legend).toEqual(['卡 0', '卡 1', '卡 2', '卡 3', '卡 4', '卡 5', '卡 6']);
    }
  });

  it('explains a metric the node does not report instead of drawing zero', async () => {
    stub({ omit: ['node_ib_rx_bytes', 'node_ib_tx_bytes'] });
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    const throughput = view.container.querySelector('[data-ai-id="node-detail:chart:rdmaThroughput"]') as HTMLElement;
    // The plot says so in words; a zero line would claim the fabric is idle. Two
    // nodes carry the sentence — the visible span and the `sr-only` handle an
    // automation addresses — so the query has to accept both.
    expect(within(throughput).getAllByText('本节点未上报该指标').length).toBeGreaterThan(0);
    expect(throughput.querySelector('[data-ai-id="node-detail:chart:rdmaThroughput:empty"]')).not.toBeNull();
  });

  it('shows one error and one retry for the whole tab', async () => {
    stub({ fail: true });
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'error'));
    // Nineteen retry buttons would suggest nineteen independent problems.
    expect(view.container.querySelectorAll('[data-ai-id$=":retry"]')).toHaveLength(1);
    expect(view.container.querySelector('[data-ai-id="node-detail:monitor:retry"]')).not.toBeNull();
  });

  it('asks only for the plotted metric in the drill-down shape', async () => {
    const reads = stub();
    mount(<NodeTrendPanel cluster="host" node="gpu01" gpu metric="memory" />);
    await waitFor(() => expect(reads.length).toBeGreaterThan(0));
    expect(reads[0]!.metrics).toEqual(['node_memory_utilisation']);
    // The drill-down has its own picker-free panel with the usage cards as the control.
    expect(screen.getByText(/内存使用率/)).toBeInTheDocument();
  });
});

describe('node monitor window', () => {
  it('moves the window every thirty seconds without veiling or showing a skeleton', async () => {
    vi.useFakeTimers();
    const reads = stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(reads.length).toBeGreaterThan(0);
    const before = reads.at(-1)!;

    await act(async () => { await vi.advanceTimersByTimeAsync(NODE_MONITOR_INTERVAL_MS); });
    expect(reads.length).toBeGreaterThan(1);
    const after = reads.at(-1)!;
    expect(after.end).toBeGreaterThan(before.end);

    // A veil on each tick would strobe; the tick is not the reader's refresh.
    expect(view.container.querySelectorAll('[data-ai-id$=":refreshing"]')).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-ai-id$=":loading"]')).toHaveLength(0);
  });

  it('keeps the drill-down plot on screen through an auto tick', async () => {
    /*
     * The status tab's single plot, which the usage cards control.
     *
     * A tick changes the query key, so the observer sees a brand-new query — `pending`,
     * even though `placeholderData` handed it the previous curve. Keying the skeleton
     * off `isPending` therefore blanked this plot on every tick. `query.data` is the
     * honest test, and this is the case that separates the two: the plot must stay on
     * screen and animate to its new shape, never collapse into a placeholder.
     */
    vi.useFakeTimers();
    const reads = stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu metric="gpu" />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const panel = () => view.container.querySelector('[data-ai-id="node-detail:trend"]')!;
    expect(panel()).toHaveAttribute('data-ai-state', 'ready');
    const before = reads.length;

    await act(async () => { await vi.advanceTimersByTimeAsync(NODE_MONITOR_INTERVAL_MS); });

    expect(reads.length).toBeGreaterThan(before);
    // Still one plot, still drawing, with no skeleton and no veil.
    expect(view.container.querySelectorAll('[data-ai-id="node-detail:trend"]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-ai-id$=":loading"]')).toHaveLength(0);
    expect(view.container.querySelectorAll('[data-ai-id$=":refreshing"]')).toHaveLength(0);
    expect(panel()).toHaveAttribute('data-ai-state', 'ready');
  });

  it('states this page\'s own cadence, not the cluster monitor\'s', async () => {
    /*
     * `chartPanelLabels` is shared copy worded for the cluster monitor's 5-second
     * timer. This panel ticks every `NODE_MONITOR_INTERVAL_MS` (30s), so reusing the
     * sentence verbatim promised a refresh six times faster than the code delivers —
     * and the label is the only place the interval is stated.
     */
    stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu metric="gpu" />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:trend"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    const toggle = view.container.querySelector('[data-ai-id="node-detail:trend"] button[aria-pressed][aria-label*="自动刷新"]');
    expect(toggle?.getAttribute('aria-label')).toContain('30 秒');
    expect(toggle?.getAttribute('aria-label')).not.toContain('5 秒');
  });

  it('drops the previous metric\'s curve when the host switches metric', async () => {
    /*
     * Switching a usage card changes `selected`, and with an unconditional
     * `placeholderData` the panel would keep drawing the old metric's curve under the
     * new metric's title — a GPU line labelled 内存使用率. The placeholder is now
     * keyed on the metric, so a switch is a genuine first load.
     */
    stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu metric="gpu" />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:trend"]'))
      .toHaveAttribute('data-ai-state', 'ready'));

    view.rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider locale="zh">
          <NodeTrendPanel cluster="host" node="gpu01" gpu metric="memory" />
        </I18nProvider>
      </QueryClientProvider>,
    );

    const panel = view.container.querySelector('[data-ai-id="node-detail:trend"]')!;
    // No curve from the GPU metric survives the switch.
    expect(panel).toHaveAttribute('data-ai-state', 'loading');
    expect(view.container.querySelector('[data-ai-id="node-detail:trend:loading"]')).not.toBeNull();
    expect(view.container.querySelector('[data-ai-id="node-detail:trend:plot"]')).toBeNull();
  });

  it('names the missing metric instead of claiming it is loading', async () => {
    /*
     * A node that reports no GPU counters is not a read in flight. The plot used to
     * print 加载中 for both, so the reader waited for data that was never coming.
     */
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/configs/gpu/kinds')) return Response.json([]);
      // A successful read that carries no series at all.
      return Response.json({ results: [] });
    }));
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu metric="gpu" />);

    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:trend:empty"]')).not.toBeNull());
    const empty = view.container.querySelector('[data-ai-id="node-detail:trend:empty"]')!;
    expect(empty).toHaveTextContent('本节点未上报该指标');
    expect(empty).not.toHaveTextContent('加载中');
  });

  it('veils the plots on a click, keeps the curves, and clears when the read lands', async () => {
    const reads = stub({ delayMs: 120 });
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    const before = reads.length;

    fireEvent.click(view.container.querySelector('[data-ai-id="node-detail:monitor:refresh"]')!);
    // The plot stays; the veil sits on top of it.
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:chart:cpu:refreshing"]')).not.toBeNull());
    expect(view.container.querySelector('[data-ai-id="node-detail:chart:cpu:chart"]')).not.toBeNull();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:chart:cpu:refreshing"]')).toBeNull());
  });

  it('stops the timer when paused and resumes immediately', async () => {
    vi.useFakeTimers();
    const reads = stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const auto = view.container.querySelector('[data-ai-id="node-detail:monitor:auto-refresh"]')!;
    expect(auto).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(auto);
    expect(auto).toHaveAttribute('aria-pressed', 'false');
    const paused = reads.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(NODE_MONITOR_INTERVAL_MS * 2); });
    expect(reads.length).toBe(paused);

    // Resuming reads now rather than waiting out the interval.
    fireEvent.click(auto);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(reads.length).toBeGreaterThan(paused);
  });

  it('keeps auto refresh on for a preset and moves the window with it', async () => {
    const reads = stub();
    const view = mount(<NodeTrendPanel cluster="host" node="gpu01" gpu all />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));

    // A preset is a rolling window, so the timer may keep running and no hint appears.
    fireEvent.click(view.container.querySelector('[data-ai-id="node-detail:monitor:range"]')!);
    fireEvent.click(screen.getByRole('option', { name: '最近 10 分钟' }));
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor:range"]'))
      .toHaveTextContent('最近 10 分钟'));
    expect(view.container.querySelector('[data-ai-id="node-detail:monitor:auto-refresh"]'))
      .toHaveAttribute('aria-pressed', 'true');
    expect(view.container.querySelector('[data-ai-id="node-detail:monitor:auto-fixed-hint"]')).toBeNull();
    // The span the request used follows the selection.
    const last = reads.at(-1)!;
    expect(last.end - last.start).toBe(600);
  });
});

describe('window survives an unmount', () => {
  /*
   * The 监控 tab is unmounted when the reader looks at another tab, so the selection
   * has to live above it. The panel accepts a controlled window for exactly this
   * case; without it a reader who checks 运行状态 and comes back finds the period
   * reset — which is what the browser pass caught.
   */
  it('uses the host-owned selection and reports changes back', async () => {
    stub();
    const seen: string[] = [];
    function Host() {
      const [range, setRange] = React.useState<TimeRange>({ kind: 'relative', key: '10m', ms: 600_000 });
      const [auto, setAuto] = React.useState(true);
      seen.push(range.kind === 'relative' ? range.key : 'custom');
      return <>
        <span data-testid="current">{range.kind === 'relative' ? range.key : 'custom'}</span>
        <NodeTrendPanel cluster="host" node="gpu01" gpu all
          window={{ range, onRangeChange: setRange, auto, onAutoChange: setAuto }} />
      </>;
    }
    const view = mount(<Host />);
    await waitFor(() => expect(view.container.querySelector('[data-ai-id="node-detail:monitor"]'))
      .toHaveAttribute('data-ai-state', 'ready'));
    // The panel follows the host's selection, not a private default.
    expect(view.container.querySelector('[data-ai-id="node-detail:monitor:range"]')).toHaveTextContent('最近 10 分钟');
    fireEvent.click(view.container.querySelector('[data-ai-id="node-detail:monitor:range"]')!);
    fireEvent.click(screen.getByRole('option', { name: '最近 2 小时' }));
    await waitFor(() => expect(view.getByTestId('current')).toHaveTextContent('2h'));
    expect(view.container.querySelector('[data-ai-id="node-detail:monitor:range"]')).toHaveTextContent('最近 2 小时');
  });
});

describe('fixed span', () => {  /*
   * A fixed span ends where it ends. Re-reading it every thirty seconds asks the same
   * question, and moving it would show minutes the reader did not pick — so the timer
   * is disabled and the reason is printed beside the control.
   *
   * Driven through the hook rather than the calendar: a two-month range picker cannot
   * be typed into in jsdom, and the branch under test is the hook's, not the picker's.
   */
  function Host({ range }: { range: TimeRange }) {
    const [current, setCurrent] = React.useState<TimeRange>(range);
    const window = useNodeMonitorWindow({ cluster: 'host', node: 'gpu01', range: current, onRangeChange: setCurrent });
    return <div>
      <span data-testid="auto">{String(window.auto)}</span>
      <span data-testid="available">{String(window.autoAvailable)}</span>
      <button onClick={() => window.setRange({ kind: 'absolute', start: Date.now() - 600_000, end: Date.now() })}>fixed-via-setter</button>
    </div>;
  }

  it('turns the timer off when the selection becomes an absolute span', async () => {
    const view = mount(<Host range={{ kind: 'relative', key: '1h', ms: 3_600_000 }} />);
    expect(view.getByTestId('auto').textContent).toBe('true');
    expect(view.getByTestId('available').textContent).toBe('true');

    await act(async () => { fireEvent.click(view.getByText('fixed-via-setter')); });
    expect(view.getByTestId('available').textContent).toBe('false');
    expect(view.getByTestId('auto').textContent).toBe('false');
  });
});
