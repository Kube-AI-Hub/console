import type { LabeledSeries, MetricSeries } from '@kube-ai-hub/api-client';
import type { LocaleKey, Translate } from '@kube-ai-hub/locales';
import type { TimeSeries } from '@kube-ai-hub/ui/charts';
import { formatBytesPerSecond } from './monitorFormat';

/**
 * The node monitor's chart catalogue and its pure mapping functions.
 *
 * The old console drew eighteen blocks for one node; this page draws nineteen charts
 * in six groups. The count is not the point — the grouping is. A flat grid of nineteen
 * equal cards makes a reader scroll past the four GPU charts they came for to reach
 * them, and a node's story ("is the card busy, is the fabric healthy, is the disk
 * full") is told in groups, not in a list.
 *
 * Everything here is pure so the catalogue, the identity merge and the unit rules can
 * be asserted without mounting a chart. The component renders from these specs; it
 * never invents a metric or a label of its own.
 */

/** The groups, in the order a GPU node's problems are usually investigated. */
export const NODE_MONITOR_GROUPS = ['gpu', 'cpu', 'memory', 'disk', 'network', 'rdma'] as const;

export type NodeMonitorGroup = (typeof NODE_MONITOR_GROUPS)[number];

/** Group headings; the host translates them. */
export const NODE_GROUP_TITLE_KEYS: Record<NodeMonitorGroup, LocaleKey> = {
  gpu: 'cluster.monitor.group.gpu',
  cpu: 'cluster.monitor.group.cpu',
  memory: 'cluster.monitor.group.memory',
  disk: 'cluster.monitor.group.disk',
  network: 'cluster.monitor.group.network',
  rdma: 'cluster.monitor.group.rdma',
};

/**
 * How a chart prints its numbers.
 *
 * A unit is part of the data contract, not decoration: a rate printed as a count, or a
 * 0..1 ratio printed as `0.37%`, still looks like a number and is silently wrong. Every
 * value on this page — axis tick, tooltip, legend — goes through
 * {@link formatNodeMetric}.
 */
export type NodeMetricKind =
  | 'percent'
  | 'ratio'
  | 'count'
  | 'decimal'
  | 'bytesPerSecond'
  | 'iops'
  | 'watts'
  | 'celsius';

/** One line of a chart. `scale` converts a ratio the API reports as 0..1 into a percentage. */
export interface NodeSeriesSpec {
  key: string;
  labelKey: LocaleKey;
  metric: string;
  /** Multiply before formatting; `100` for a 0..1 ratio shown as a percentage. */
  scale?: number;
}

/** One chart: a title, a unit and one or more metric-backed lines. */
export interface NodeChartSpec {
  /** Chart key, e.g. `gpuPower`; the page renders `node-detail:chart:<key>`. */
  key: string;
  group: NodeMonitorGroup;
  titleKey: LocaleKey;
  kind: NodeMetricKind;
  /** Why this chart reads the way it does, printed under the title when it matters. */
  descriptionKey?: LocaleKey;
  /**
   * How the metric's result series become lines.
   *
   * - `single` (default): the API returns one series per node, so one line.
   * - `card`: one series per GPU card, identified by `device_index` (falling back to
   *   `uuid`), so the legend can name the card rather than draw a sawtooth.
   */
  seriesPer?: 'single' | 'card';
  series: readonly NodeSeriesSpec[];
}

/**
 * The nineteen charts of the node monitor.
 *
 * The old console's eighteen blocks are all here; `pods` is the one this page already
 * had and the old one did not, and `gpuAllocated` / `gpuAllocationRate` stay two
 * charts rather than one because they answer different questions (how many cards are
 * reserved vs how full each reserved card is). Metric names are the monitoring
 * backend's; the line's identity is a label in this file, never the array position of
 * the response.
 */
export const NODE_MONITOR_CHARTS: readonly NodeChartSpec[] = [
  // --- GPU ---------------------------------------------------------------
  {
    key: 'gpu',
    group: 'gpu',
    titleKey: 'node.list.gpu',
    kind: 'percent',
    series: [{ key: 'gpu', labelKey: 'node.list.gpu', metric: 'node_gpu_utilisation', scale: 100 }],
  },
  {
    key: 'gpuMemory',
    group: 'gpu',
    titleKey: 'node.list.gpuMemory',
    kind: 'percent',
    series: [{ key: 'gpuMemory', labelKey: 'node.list.gpuMemory', metric: 'node_gpu_memory_utilisation', scale: 100 }],
  },
  {
    key: 'gpuAllocated',
    group: 'gpu',
    titleKey: 'node.trend.gpuAllocated',
    kind: 'decimal',
    descriptionKey: 'node.monitor.gpuAllocatedHint',
    series: [{ key: 'gpuAllocated', labelKey: 'node.trend.gpuAllocated', metric: 'node_gpu_allocated' }],
  },
  {
    key: 'gpuAllocationRate',
    group: 'gpu',
    titleKey: 'node.monitor.gpuAllocationRate',
    kind: 'percent',
    series: [{ key: 'gpuAllocationRate', labelKey: 'node.monitor.gpuAllocationRate', metric: 'node_gpu_allocation_rate', scale: 100 }],
  },
  {
    key: 'gpuPower',
    group: 'gpu',
    titleKey: 'node.monitor.gpuPower',
    kind: 'watts',
    descriptionKey: 'node.monitor.perCardHint',
    seriesPer: 'card',
    series: [{ key: 'gpuPower', labelKey: 'node.monitor.gpuPower', metric: 'gpu_card_power' }],
  },
  {
    key: 'gpuTemperature',
    group: 'gpu',
    titleKey: 'node.monitor.gpuTemperature',
    kind: 'celsius',
    descriptionKey: 'node.monitor.perCardHint',
    seriesPer: 'card',
    series: [{ key: 'gpuTemperature', labelKey: 'node.monitor.gpuTemperature', metric: 'gpu_card_temperature' }],
  },
  // --- CPU and load ------------------------------------------------------
  {
    key: 'cpu',
    group: 'cpu',
    titleKey: 'cluster.column.cpuUsage',
    kind: 'percent',
    series: [{ key: 'cpu', labelKey: 'cluster.column.cpuUsage', metric: 'node_cpu_utilisation', scale: 100 }],
  },
  {
    key: 'load',
    group: 'cpu',
    titleKey: 'node.monitor.load',
    kind: 'decimal',
    descriptionKey: 'node.monitor.loadHint',
    series: [
      { key: 'load1', labelKey: 'node.monitor.load1', metric: 'node_load1' },
      { key: 'load5', labelKey: 'node.monitor.load5', metric: 'node_load5' },
      { key: 'load15', labelKey: 'node.monitor.load15', metric: 'node_load15' },
    ],
  },
  {
    key: 'pods',
    group: 'cpu',
    titleKey: 'cluster.workloads.pods.title',
    kind: 'percent',
    series: [{ key: 'pods', labelKey: 'cluster.workloads.pods.title', metric: 'node_pod_utilisation', scale: 100 }],
  },
  // --- Memory ------------------------------------------------------------
  {
    key: 'memory',
    group: 'memory',
    titleKey: 'cluster.column.memoryUsage',
    kind: 'percent',
    series: [{ key: 'memory', labelKey: 'cluster.column.memoryUsage', metric: 'node_memory_utilisation', scale: 100 }],
  },
  // --- Disk --------------------------------------------------------------
  {
    key: 'disk',
    group: 'disk',
    titleKey: 'node.trend.disk',
    kind: 'percent',
    series: [{ key: 'disk', labelKey: 'node.trend.disk', metric: 'node_disk_size_utilisation', scale: 100 }],
  },
  {
    key: 'diskInode',
    group: 'disk',
    titleKey: 'node.monitor.inode',
    kind: 'percent',
    series: [{ key: 'diskInode', labelKey: 'node.monitor.inode', metric: 'node_disk_inode_utilisation', scale: 100 }],
  },
  {
    key: 'diskIops',
    group: 'disk',
    titleKey: 'node.monitor.iops',
    kind: 'iops',
    series: [
      { key: 'read', labelKey: 'cluster.monitor.series.read', metric: 'node_disk_read_iops' },
      { key: 'write', labelKey: 'cluster.monitor.series.write', metric: 'node_disk_write_iops' },
    ],
  },
  {
    key: 'diskThroughput',
    group: 'disk',
    titleKey: 'node.monitor.diskThroughput',
    kind: 'bytesPerSecond',
    series: [
      { key: 'read', labelKey: 'cluster.monitor.series.read', metric: 'node_disk_read_throughput' },
      { key: 'write', labelKey: 'cluster.monitor.series.write', metric: 'node_disk_write_throughput' },
    ],
  },
  // --- Network -----------------------------------------------------------
  {
    key: 'network',
    group: 'network',
    titleKey: 'node.monitor.networkTraffic',
    kind: 'bytesPerSecond',
    series: [
      { key: 'tx', labelKey: 'cluster.monitor.series.tx', metric: 'node_net_bytes_transmitted' },
      { key: 'rx', labelKey: 'cluster.monitor.series.rx', metric: 'node_net_bytes_received' },
    ],
  },
  // --- RDMA / InfiniBand -------------------------------------------------
  {
    key: 'rdmaThroughput',
    group: 'rdma',
    titleKey: 'node.monitor.rdmaThroughput',
    kind: 'bytesPerSecond',
    descriptionKey: 'node.monitor.rdmaAggregateHint',
    series: [
      { key: 'tx', labelKey: 'cluster.monitor.series.tx', metric: 'node_ib_tx_bytes' },
      { key: 'rx', labelKey: 'cluster.monitor.series.rx', metric: 'node_ib_rx_bytes' },
    ],
  },
  {
    key: 'rdmaPorts',
    group: 'rdma',
    titleKey: 'node.monitor.rdmaPorts',
    kind: 'count',
    /*
     * Both lines are counts of ports on this node, summed from the `node:ib_port_*`
     * recording rules — one series per node, not one per port. The subtitle says so
     * because a reader who expects a line per HCA would read two lines as two ports.
     */
    descriptionKey: 'node.monitor.rdmaAggregateHint',
    series: [
      { key: 'up', labelKey: 'cluster.monitor.series.portUp', metric: 'node_ib_port_up' },
      { key: 'total', labelKey: 'cluster.monitor.series.portTotal', metric: 'node_ib_port_total' },
    ],
  },
  {
    key: 'rdmaErrors',
    group: 'rdma',
    titleKey: 'node.monitor.rdmaErrors',
    kind: 'count',
    descriptionKey: 'node.monitor.rdmaAggregateHint',
    series: [
      { key: 'rxErrors', labelKey: 'cluster.monitor.rdmaRxErrors', metric: 'node_ib_rx_errors' },
      { key: 'linkDowned', labelKey: 'cluster.monitor.rdmaLinkDowned', metric: 'node_ib_link_downed' },
      { key: 'discards', labelKey: 'cluster.monitor.rdmaDiscards', metric: 'node_ib_discards' },
      { key: 'vl15Dropped', labelKey: 'node.monitor.rdmaVl15', metric: 'node_ib_vl15_dropped' },
    ],
  },
  {
    key: 'rdmaCongestion',
    group: 'rdma',
    titleKey: 'node.monitor.rdmaCongestion',
    kind: 'count',
    descriptionKey: 'node.monitor.rdmaAggregateHint',
    series: [
      { key: 'retrans', labelKey: 'cluster.monitor.rdmaRetrans', metric: 'node_ib_retrans' },
      { key: 'outOfSequence', labelKey: 'node.monitor.rdmaOutOfSequence', metric: 'node_ib_out_of_sequence' },
      { key: 'slowRestart', labelKey: 'node.monitor.rdmaSlowRestart', metric: 'node_ib_slow_restart' },
    ],
  },
];

/**
 * Every metric one request must carry.
 *
 * The page asks once for all of them: a request per chart would multiply the load and
 * let two charts disagree about the same instant. Order follows the catalogue so the
 * query key is stable, and duplicates are removed (`read` appears in two charts, and
 * `node_gpu_utilisation` is the same metric in both shapes of the page).
 */
export const NODE_MONITOR_METRICS: readonly string[] = Array.from(
  new Set(NODE_MONITOR_CHARTS.flatMap((chart) => chart.series.map((line) => line.metric))),
);

/**
 * The card-level metrics, which need the label-preserving read.
 *
 * `gpu_card_power` answers one series per card. The flattened `cluster()` read would
 * concatenate seven cards into one line; these are the charts that must keep the
 * identities apart.
 */
export const NODE_CARD_METRICS: readonly string[] = Array.from(
  new Set(NODE_MONITOR_CHARTS.filter((chart) => chart.seriesPer === 'card')
    .flatMap((chart) => chart.series.map((line) => line.metric))),
);

/** The metrics read through the flattened node query (everything but the card family). */
export const NODE_NODE_METRICS: readonly string[] = NODE_MONITOR_METRICS.filter(
  (metric) => !NODE_CARD_METRICS.includes(metric),
);

/** The charts of one group, in catalogue order. */
export function chartsInNodeGroup(group: NodeMonitorGroup): NodeChartSpec[] {
  return NODE_MONITOR_CHARTS.filter((chart) => chart.group === group);
}

/** Series of a flattened range response, keyed by metric name. */
export function seriesByName(series: readonly MetricSeries[]): ReadonlyMap<string, MetricSeries> {
  const map = new Map<string, MetricSeries>();
  for (const entry of series) map.set(entry.name, entry);
  return map;
}

/** Labeled series grouped by metric name, in response order. */
export function labeledByMetric(series: readonly LabeledSeries[]): ReadonlyMap<string, LabeledSeries[]> {
  const map = new Map<string, LabeledSeries[]>();
  for (const entry of series) {
    const list = map.get(entry.metric);
    if (list) list.push(entry);
    else map.set(entry.metric, [entry]);
  }
  return map;
}

/**
 * The identity of one card's series: `device_index`, else `uuid`, else its position.
 *
 * `device_index` is what the GPU exporter publishes and what a reader recognises as
 * "卡 0"; `uuid` is the fallback for a backend that omits the index. Two cards with
 * neither cannot be told apart, and falling back to the array position is honest —
 * the legend will say 卡 1 / 卡 2 rather than pretend the lines are the same one.
 */
export function cardIdentity(series: LabeledSeries, index: number): string {
  const device = series.labels['device_index']?.trim();
  if (device) return device;
  const uuid = series.labels['uuid']?.trim();
  if (uuid) return uuid;
  return String(index + 1);
}

/** A card's legend name: `卡 0` when the identity is a plain index, the uuid otherwise. */
export function cardLabel(identity: string, t: Translate): string {
  return /^\d+$/.test(identity) ? t('node.monitor.card', { index: identity }) : identity;
}

/** One chart with its data merged onto the catalogue. */
export interface NodeChart {
  spec: NodeChartSpec;
  series: TimeSeries[];
  /** At least one line has samples. False renders the "not reported" explanation. */
  hasData: boolean;
}

/**
 * Merge a response onto one catalogue entry.
 *
 * Shared by the grouped tab and the single-chart drill-down on the status tab: the
 * two shapes must read a metric the same way, or the same curve would be drawn as a
 * percentage in one place and as a fraction in the other.
 *
 * A metric the backend did not return is skipped, not drawn as zeros: a missing RDMA
 * series means "this node reports no fabric", and a line at 0 would claim the fabric
 * is idle. A chart whose every line is missing becomes `hasData: false` and renders
 * the "本节点未上报该指标" explanation instead of an empty plot.
 */
export function toNodeChart(
  spec: NodeChartSpec,
  nodeSeries: readonly MetricSeries[],
  cardSeries: readonly LabeledSeries[],
  t: Translate,
): NodeChart {
  const byName = seriesByName(nodeSeries);
  const cards = labeledByMetric(cardSeries);
  const lines: TimeSeries[] = [];

  for (const line of spec.series) {
    const scale = line.scale ?? 1;
    const scaled = (points: { at: number; value: number }[]): { at: number; value: number }[] =>
      scale === 1 ? points : points.map((point) => ({ at: point.at, value: point.value * scale }));

    if (spec.seriesPer === 'card') {
      /*
       * One line per card. The key carries the card's identity so two cards cannot
       * share a line, and the label names the card so the legend is readable without
       * hovering — the old console used the uuid, which is a 40-character wall in a
       * legend row.
       */
      for (const [index, entry] of (cards.get(line.metric) ?? []).entries()) {
        const identity = cardIdentity(entry, index);
        lines.push({
          key: `${line.key}:${identity}`,
          label: cardLabel(identity, t),
          points: scaled(entry.points),
        });
      }
      continue;
    }

    const found = byName.get(line.metric);
    if (!found || found.points.length === 0) continue;
    lines.push({ key: line.key, label: t(line.labelKey), points: scaled(found.points) });
  }

  return { spec, series: lines, hasData: lines.some((line) => line.points.length > 0) };
}

/** Merge a whole response onto the catalogue, in catalogue order. */
export function toNodeCharts(
  nodeSeries: readonly MetricSeries[],
  cardSeries: readonly LabeledSeries[],
  t: Translate,
): NodeChart[] {
  return NODE_MONITOR_CHARTS.map((spec) => toNodeChart(spec, nodeSeries, cardSeries, t));
}

/** Print one node metric with its unit. Shared by the axis, the readout and the legend. */
export function formatNodeMetric(value: number, kind: NodeMetricKind): string {
  if (!Number.isFinite(value)) return '-';
  switch (kind) {
    case 'percent': {
      /*
       * One decimal matters where the axis range is tiny (a GPU at 0–1% draws
       * 1% / 0.5% / 0%, not 1% / 1% / 0%).
       */
      const rounded = Math.round(value * 10) / 10;
      return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
    }
    case 'ratio':
      /*
       * Load is `load / cores`: 1.0 means every core is busy, 2.0 means twice as many
       * runnable tasks as cores. The subtitle says so; the number keeps two decimals
       * because the interesting band on a big machine is narrow.
       */
      return value.toFixed(2);
    case 'count':
      return String(Math.round(value));
    case 'decimal':
      // `gpu_allocated` is a sum of per-card allocation ratios, not a card count.
      return value.toFixed(2);
    case 'bytesPerSecond':
      return `${formatBytesPerSecond(value)}/s`;
    case 'iops':
      return `${Math.round(value)}`;
    case 'watts':
      return `${Math.round(value)} W`;
    case 'celsius':
      return `${Math.round(value)} °C`;
  }
}

/** The chart key prefix every handle on this page shares. */
export const NODE_CHART_AI_PREFIX = 'node-detail:chart';
