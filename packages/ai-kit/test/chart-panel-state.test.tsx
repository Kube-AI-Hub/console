import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChartPanel } from '../src/charts/ChartPanel';
import type { ChartPanelLabels } from '../src/charts/ChartPanel';
import { presetRange } from '../src/charts/timeRange';

/**
 * The four load/refresh rules, in one place.
 *
 * They used to live in five hosts, and three of those mapped `isFetching` to
 * `refreshing` — which veils the plot on every auto-refresh tick. The panel now takes
 * raw signals and decides, so these cases are the contract every surface inherits:
 *
 * 1. first load → skeleton, no axes
 * 2. reader's refresh → previous curve kept, veil on top
 * 3. auto refresh → curve animates, no veil and no skeleton
 * 4. empty → the sentence names *which* kind of empty
 */
const LABELS: ChartPanelLabels = {
  placeholder: '最近 1 小时',
  presets: '选择时间范围',
  custom: '自定义时间范围',
  rangePlaceholder: '选择起止时间',
  step: '采样间隔',
  stepHint: '采样间隔会随所选范围自动调整。',
  stepOptions: [],
  cancel: '取消',
  confirm: '确定',
  invalid: '请选择完整的起止时间。',
  refresh: '刷新',
  error: '读取失败',
  retry: '重试',
  loading: '加载中',
  refreshing: '更新中…',
  notReported: '本节点未上报该指标',
  noSamples: '当前时间窗没有有效采样',
  autoPause: '暂停',
  autoResume: '继续',
  autoPauseLabel: '暂停自动刷新',
  autoResumeLabel: '继续自动刷新',
};

const POINTS = [
  { at: 1_700_000_000_000, value: 10 },
  { at: 1_700_000_060_000, value: 20 },
];

const base = {
  aiId: 'test:chart',
  title: '测试指标',
  range: presetRange('1h'),
  onRangeChange: () => undefined,
  labels: LABELS,
} as const;

const withPoints = [{ key: 'a', label: 'A', points: POINTS }];
const withoutPoints = [{ key: 'a', label: 'A', points: [] }];

describe('ChartPanel state from raw signals', () => {
  it('shows a skeleton on the first load and draws no axes', () => {
    const view = render(<ChartPanel {...base} series={withoutPoints} pending />);
    const panel = view.container.querySelector('[data-ai-id="test:chart"]')!;
    expect(panel).toHaveAttribute('data-ai-state', 'loading');
    expect(view.container.querySelector('[data-ai-id="test:chart:loading"]')).not.toBeNull();
    // The plot is not mounted at all: a skeleton in the flow above an empty axis box
    // made the panel 468px tall instead of 220.
    expect(view.container.querySelector('[data-ai-id="test:chart:plot"]')).toBeNull();
  });

  it('keeps the previous curve and veils it for a reader refresh', () => {
    const view = render(<ChartPanel {...base} series={withPoints} fetching manualRefresh />);
    const panel = view.container.querySelector('[data-ai-id="test:chart"]')!;
    expect(panel).toHaveAttribute('data-ai-state', 'refreshing');
    expect(panel).toHaveAttribute('aria-busy', 'true');
    // The curve stays; the veil sits over it.
    expect(view.container.querySelector('[data-ai-id="test:chart:plot"]')).not.toBeNull();
    expect(view.container.querySelector('[data-ai-id="test:chart:refreshing"]')).not.toBeNull();
  });

  it('lets an auto refresh animate the curve with no veil and no skeleton', () => {
    /*
     * `fetching` without `manualRefresh` is the clock's tick. It must produce no
     * visual state change at all — that is the whole rule, and mapping `fetching` to
     * `refreshing` is the mistake it exists to prevent.
     */
    const view = render(<ChartPanel {...base} series={withPoints} fetching />);
    const panel = view.container.querySelector('[data-ai-id="test:chart"]')!;
    expect(panel).toHaveAttribute('data-ai-state', 'ready');
    expect(view.container.querySelector('[data-ai-id="test:chart:refreshing"]')).toBeNull();
    expect(view.container.querySelector('[data-ai-id="test:chart:loading"]')).toBeNull();
    expect(view.container.querySelector('[data-ai-id="test:chart:plot"]')).not.toBeNull();
  });

  it('shows the error branch when the read failed', () => {
    const view = render(<ChartPanel {...base} series={withoutPoints} error onRetry={() => undefined} />);
    expect(view.container.querySelector('[data-ai-id="test:chart"]')).toHaveAttribute('data-ai-state', 'error');
    expect(view.container.querySelector('[data-ai-id="test:chart:error"]')).not.toBeNull();
  });

  it('still honours an explicit state, for stories', () => {
    const view = render(<ChartPanel {...base} series={withoutPoints} state="loading" />);
    expect(view.container.querySelector('[data-ai-id="test:chart"]')).toHaveAttribute('data-ai-state', 'loading');
  });

  it('derives `empty` when the read finished and no series carries a point', () => {
    /*
     * The panel is the element an automation addresses, and it used to report `ready`
     * while the plot underneath drew "no data" — a host that wrote its own
     * `data-ai-state` to correct that overwrote the whole attribute, so a first load
     * said `empty` with a skeleton still on screen.
     */
    const view = render(<ChartPanel {...base} series={withoutPoints} />);
    expect(view.container.querySelector('[data-ai-id="test:chart"]')).toHaveAttribute('data-ai-state', 'empty');
    expect(view.container.querySelector('[data-ai-id="test:chart:empty"]')).not.toBeNull();
  });

  it('stays `loading` while pending even when the series already has no points', () => {
    // `pending` wins: "nothing has arrived" and "the answer was empty" are different
    // facts, and only the first should draw a skeleton.
    const view = render(<ChartPanel {...base} series={withoutPoints} pending />);
    const panel = view.container.querySelector('[data-ai-id="test:chart"]')!;
    expect(panel).toHaveAttribute('data-ai-state', 'loading');
    expect(view.container.querySelector('[data-ai-id="test:chart:empty"]')).toBeNull();
    expect(view.container.querySelector('[data-ai-id="test:chart:loading"]')).not.toBeNull();
  });

  it('stays `ready` while an auto-refresh runs, and veils only a manual one', () => {
    /*
     * The two halves of the refresh rule, asserted together so they cannot drift:
     * a clock tick (`fetching` alone) must leave the panel `ready` with no veil, and a
     * reader's click (`manualRefresh`) must be the only thing that draws one.
     */
    const auto = render(<ChartPanel {...base} series={withPoints} fetching />);
    expect(auto.container.querySelector('[data-ai-id="test:chart"]')).toHaveAttribute('data-ai-state', 'ready');
    expect(auto.container.querySelector('[data-ai-id="test:chart:refreshing"]')).toBeNull();
    expect(auto.container.querySelector('[data-ai-id="test:chart:loading"]')).toBeNull();
    expect(auto.container.querySelector('[data-ai-id="test:chart:plot"]')).not.toBeNull();

    const manual = render(<ChartPanel {...base} series={withPoints} fetching manualRefresh />);
    expect(manual.container.querySelector('[data-ai-id="test:chart"]')).toHaveAttribute('data-ai-state', 'refreshing');
    expect(manual.container.querySelector('[data-ai-id="test:chart:refreshing"]')).not.toBeNull();
    // The previous curve is still mounted behind the veil.
    expect(manual.container.querySelector('[data-ai-id="test:chart:plot"]')).not.toBeNull();
  });

  it('reserves a legend row in the skeleton only when the chart will draw one', () => {
    /*
     * `TimeSeriesChart` omits the legend for a single series (the panel's heading
     * already names that line). A skeleton that always reserved a legend row made the
     * panel shrink by a row when data landed, which is the same "panel jumps" defect
     * the fixed plot height exists to prevent.
     */
    const one = render(<ChartPanel {...base} series={withoutPoints} pending />);
    expect(one.container.querySelector('[data-ai-id="test:chart:loading"] [data-ai-legend-placeholder]')).toBeNull();

    const two = render(
      <ChartPanel
        {...base}
        series={[
          { key: 'a', label: 'A', points: POINTS },
          { key: 'b', label: 'B', points: POINTS },
        ]}
        pending
      />,
    );
    expect(two.container.querySelector('[data-ai-id="test:chart:loading"] [data-ai-legend-placeholder]')).not.toBeNull();
  });
});

describe('ChartPanel empty states', () => {
  it('says the metric is not reported when the read returned no series at all', () => {
    /*
     * The defect this pins: `emptyText` used to fall back to `labels.loading`, so a
     * node that reports no RDMA counters showed 加载中 forever and the reader waited
     * for data that was never coming.
     */
    const view = render(<ChartPanel {...base} series={[]} />);
    const empty = view.container.querySelector('[data-ai-id="test:chart:empty"]')!;
    expect(empty).toHaveTextContent('本节点未上报该指标');
    expect(empty).not.toHaveTextContent('加载中');
    expect(empty).not.toHaveTextContent('当前时间窗没有有效采样');
  });

  it('says the window holds no sample when the series exists but is empty', () => {
    /*
     * A different fact with a different next step: the metric *is* reported, this
     * window just has nothing in it, so the reader should widen the period rather than
     * stop looking. Collapsing the two into one sentence sent them to the wrong fix.
     */
    const view = render(<ChartPanel {...base} series={withoutPoints} />);
    const empty = view.container.querySelector('[data-ai-id="test:chart:empty"]')!;
    expect(empty).toHaveTextContent('当前时间窗没有有效采样');
    expect(empty).not.toHaveTextContent('本节点未上报该指标');
  });

  it('lets the host name the reason when it knows better', () => {
    // No series at all: the host's own sentence replaces the default 未上报 wording.
    const view = render(<ChartPanel {...base} series={[]} notReportedText="该 GPU 未上报" />);
    expect(view.container.querySelector('[data-ai-id="test:chart:empty"]')).toHaveTextContent('该 GPU 未上报');
  });

  it('does not draw an empty marker while a line has points', () => {
    const view = render(<ChartPanel {...base} series={withPoints} />);
    expect(view.container.querySelector('[data-ai-id="test:chart:empty"]')).toBeNull();
  });
});
