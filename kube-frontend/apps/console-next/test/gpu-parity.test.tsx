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
      return url.pathname.endsWith('/stats') ? Response.json({ total: 45, healthy: 40, 'nvidia-B200': 45 }) :
        Response.json({ items: [raw], totalItems: 45 });
    }));
    mount(<GpusPage cluster="host" />);
    await screen.findByText('GPU-x');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('page') === '2')).toBe(true));
    /*
     * The model filter now lives in the 型号 column header, so the field's own filter
     * sits where the field is. Opening the header's filter chip is part of the
     * interaction a reader performs; the toolbar keeps only the UUID search.
     */
    await user.click(document.querySelector<HTMLElement>('[data-ai-id="cluster-gpus:filter:model"]')!);
    await user.type(screen.getByRole('textbox', { name: '型号' }), 'B200');
    await user.type(screen.getByRole('searchbox', { name: '按完整 GPU UUID 搜索' }), 'GPU-x');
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

    // And the total clears whatever is applied.
    await userEvent.click(await screen.findByRole('button', { name: /英伟达 B200/ }));
    await waitFor(() => expect(lastListCall(calls)?.searchParams.get('type')).toBe('B200'));
    await userEvent.click(screen.getByRole('button', { name: /^显卡: 3$/ }));
    await waitFor(() => expect(lastListCall(calls)?.searchParams.has('type')).toBe(false));
  });

  it('keeps the health tile a readout, not a control', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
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
    // The counts live inside the ring, the percentage in the value column.
    expect(document.querySelector('[data-ai-id="cluster-gpus:health-ratio"]')).toHaveTextContent('2/3');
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
