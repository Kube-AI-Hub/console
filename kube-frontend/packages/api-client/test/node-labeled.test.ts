import { describe, expect, it } from 'vitest';
import { rangeMetricsApi } from '../src/cluster';

/**
 * `nodeLabeled` exists for metric families: one result per GPU card.
 *
 * `cluster({ scope: 'node' })` is the same endpoint but flattens a metric's results
 * into one point list, which turns seven cards' power readings into a sawtooth. The
 * contract here is the opposite: every result stays its own series and keeps the
 * labels that identify it.
 */

interface Call {
  path: string;
  query: Record<string, unknown> | undefined;
}

function clientReturning(results: unknown, calls: Call[]) {
  return {
    request: async (path: string, init?: { query?: Record<string, unknown> }) => {
      calls.push({ path, query: init?.query });
      return { results } as never;
    },
  };
}

function matrix(name: string, samples: Array<{ labels: Record<string, string>; values: Array<[number, string]> }>) {
  return {
    metric_name: name,
    data: { resultType: 'matrix', result: samples.map((sample) => ({ metric: sample.labels, values: sample.values })) },
  };
}

const RANGE = { start: 1_700_000_000_000, end: 1_700_000_060_000, step: '60s' };

describe('rangeMetricsApi.nodeLabeled', () => {
  it('keeps one series per card, with device_index preserved', async () => {
    const calls: Call[] = [];
    const cards = [0, 1, 2].map((index) => ({
      labels: { node: 'gpu02', device_index: String(index), uuid: `GPU-${index}` },
      values: [[1_700_000_000, String(100 + index)] as [number, string]],
    }));
    const api = rangeMetricsApi(clientReturning([matrix('gpu_card_power', cards)], calls) as never);

    const series = await api.nodeLabeled({ cluster: 'agent', node: 'gpu02', metrics: ['gpu_card_power'], ...RANGE });

    // Three cards are three lines, not one array of three points.
    expect(series).toHaveLength(3);
    expect(series.map((entry) => entry.labels['device_index'])).toEqual(['0', '1', '2']);
    expect(series[2]!.points).toEqual([{ at: 1_700_000_000_000, value: 102 }]);
    expect(series.every((entry) => entry.metric === 'gpu_card_power')).toBe(true);
  });

  it('addresses the node in the path and never sends cluster as a query parameter', async () => {
    const calls: Call[] = [];
    const api = rangeMetricsApi(clientReturning([], calls) as never);
    await api.nodeLabeled({ cluster: 'agent', node: 'gpu02', metrics: ['gpu_card_power', 'gpu_card_temperature'], ...RANGE });

    expect(calls[0]!.path).toBe('/kapis/clusters/agent/monitoring.kubesphere.io/v1alpha3/nodes/gpu02');
    expect(calls[0]!.query).toMatchObject({
      metrics_filter: 'gpu_card_power$|gpu_card_temperature$',
      start: 1_700_000_000,
      end: 1_700_000_060,
      step: '60s',
    });
    // The handler reads the cluster from the path only; a query parameter reads the host.
    expect(calls[0]!.query).not.toHaveProperty('cluster');
    // No `gpu_uuid`: every card is wanted here.
    expect(calls[0]!.query).not.toHaveProperty('gpu_uuid');
  });

  it('drops non-finite samples and series with nothing left', async () => {
    const calls: Call[] = [];
    const api = rangeMetricsApi(clientReturning([
      matrix('gpu_card_temperature', [
        { labels: { device_index: '0' }, values: [[1_700_000_000, 'NaN'], [1_700_000_060, '61']] },
        { labels: { device_index: '1' }, values: [[1_700_000_000, 'NaN']] },
      ]),
    ], calls) as never);

    const series = await api.nodeLabeled({ cluster: 'host', node: 'gpu01', metrics: ['gpu_card_temperature'], ...RANGE });

    expect(series).toHaveLength(1);
    expect(series[0]!.labels['device_index']).toBe('0');
    expect(series[0]!.points).toEqual([{ at: 1_700_000_060_000, value: 61 }]);
  });

  it('returns an empty array when the metric is not reported', async () => {
    const api = rangeMetricsApi(clientReturning([{ metric_name: 'node_ib_rx_bytes', data: { result: [] } }], []) as never);
    expect(await api.nodeLabeled({ cluster: 'host', node: 'cpu01', metrics: ['node_ib_rx_bytes'], ...RANGE })).toEqual([]);
  });
});
