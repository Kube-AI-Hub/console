import * as React from 'react';
import { quantityToNumber, type NodeDetail, type NodeInsightValues } from '@kube-ai-hub/api-client';
import { Icon, type IconName } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { formatBytes } from '@/lib/quantity';
import { NODE_TOTAL_RESOURCES, capacityLabel, formatCapacityValue } from './nodeDetailModel';
import { acceleratorByResource, acceleratorForSubResource } from './acceleratorKinds';
import { useAcceleratorKinds } from './useAcceleratorKinds';

/**
 * The glyph for each core total.
 *
 * Chosen so the mark says what kind of thing the number is — cores, bytes, count —
 * rather than being decorative. A reader scanning for "how much memory" looks for the
 * memory mark, not for a label six tiles into a row.
 */
const TOTAL_ICONS: Record<string, IconName> = {
  cpu: 'cpu',
  memory: 'memory',
  pods: 'pod',
  'ephemeral-storage': 'database',
};

/**
 * Whether a capacity value is present and non-zero.
 *
 * Not `Number(value) > 0`: Kubernetes quantities carry suffixes, and `1k` (which
 * `rdma/rdma_shared_device_a` reports on these nodes) parses to `NaN` — so a naive
 * comparison silently dropped the row from the totals block.
 */
function hasCapacity(value: string | undefined): boolean {
  if (value === undefined || value === '') return false;
  const parsed = quantityToNumber(value);
  return Number.isFinite(parsed) && parsed > 0;
}

/**
 * 资源总量 — the capacity headline, before the per-usage percentages.
 *
 * The old console leads with these numbers and only then shows utilisation; the
 * rebuilt page went straight to percentages, which answers "how full is it" before
 * "how big is it". On a heterogeneous node the second question is the one that
 * identifies the machine: 128 cores and 2 TiB of RAM says more about a box than
 * "6% CPU".
 *
 * Rows come from three places, matching the old console:
 *
 * - **core capacity** from `status.capacity` (CPU, memory, pods, ephemeral storage);
 * - **accelerator totals** from `status.capacity` too, but named and united through
 *   the platform's `gpu.kinds` table — each family spells its sub-resources its own
 *   way, so a raw key list cannot tell a card count from its memory;
 * - **disk total** from monitoring (`node_disk_size_capacity`), because the filesystem
 *   size is a measured fact, not a schedulable resource.
 *
 * Card and GPU-memory totals also come from `nodeInfo.cardCount` /
 * `nodeInfo.gpuMemoryTotal` when the device plugin reports them. Those are the
 * aggregator's own count and are what the old console prints as 卡 / 显存 total.
 */
export function NodeTotalsPanel({ node, usage }: {
  node: NodeDetail;
  /** Instant metrics; `node_disk_size_capacity` feeds the disk total. */
  usage?: NodeInsightValues;
}): React.ReactElement {
  const t = useT();
  const { kinds } = useAcceleratorKinds();

  const core = NODE_TOTAL_RESOURCES
    .filter((key) => key in node.capacity)
    .map((key) => ({ key, label: capacityLabel(key, t, kinds), value: formatCapacityValue(key, node.capacity[key] ?? ''), icon: TOTAL_ICONS[key] ?? 'database', raw: undefined as string | undefined }));

  /*
   * Accelerator rows, in the order the node reports them, each with the unit its kind
   * declares. While `kinds` is loading (or if the read failed) this list is empty and
   * the block shows only the core totals — the accelerator numbers are still in the
   * allocation table, under their own keys.
   */
  const accelerators = Object.keys(node.capacity)
    .filter((key) => acceleratorByResource(kinds, key) !== undefined || acceleratorForSubResource(kinds, key) !== undefined)
    .filter((key) => hasCapacity(node.capacity[key]))
    .map((key) => {
      const sub = acceleratorForSubResource(kinds, key);
      const kind = acceleratorByResource(kinds, key) ?? sub?.kind;
      const memoryUnit = sub?.role === 'memory' ? kind?.memoryUnit : undefined;
      return { key, label: capacityLabel(key, t, kinds), value: formatCapacityValue(key, node.capacity[key] ?? '', memoryUnit),
        // Card counts get the accelerator mark; memory and cores get their own, so a
        // row of accelerator tiles is scannable rather than six identical glyphs.
        icon: (sub?.role === 'memory' ? 'memory' : sub?.role === 'vcores' ? 'cpu' : 'gpu') as IconName,
        raw: undefined as string | undefined };
    });

  /*
   * Everything else the node reports, under its own key.
   *
   * `rdma/rdma_shared_device_a` is capacity on every GPU node here, and it is in no
   * `gpu.kinds` entry — so it is neither a core total nor a known accelerator. The
   * old console still lists it, and dropping it would be the page deciding that a
   * resource the cluster allocates is not worth showing. The label stays the raw key
   * because there is nothing better to call it; the tile's tooltip spells out the
   * key either way, so an operator can search for it.
   */
  const others = Object.keys(node.capacity)
    .filter((key) => !NODE_TOTAL_RESOURCES.includes(key as typeof NODE_TOTAL_RESOURCES[number]))
    .filter((key) => acceleratorByResource(kinds, key) === undefined && acceleratorForSubResource(kinds, key) === undefined)
    /*
     * `hasCapacity` rather than `Number(value) > 0`: quantities are not plain numbers.
     * `rdma/rdma_shared_device_a` is `1k` on these nodes, and `Number('1k')` is `NaN`,
     * so a naive comparison silently dropped the row. `quantityToNumber` understands
     * the suffixes the API actually uses.
     */
    .filter((key) => hasCapacity(node.capacity[key]))
    .map((key) => ({ key,
      // `capacityLabel` owns the RDMA naming too; an unrecognised key stays as-is.
      label: capacityLabel(key, t, kinds),
      value: formatCapacityValue(key, node.capacity[key] ?? ''),
      /*
       * `rdma/…` is a fabric device, not a compute card: its own mark keeps it from
       * reading as "some other GPU". Everything still unknown keeps the neutral
       * computing glyph rather than pretending to a category it does not have.
       */
      icon: (key.startsWith('rdma/') ? 'network' : 'computing') as IconName, raw: key }));

  /*
   * The aggregator's own totals. `cardCount` is the number of physical cards the
   * device plugin sees, which can differ from the sum of per-vendor resource keys;
   * `gpuMemoryTotal` is in MiB. Both are printed by the old console and are the
   * numbers an operator quotes.
   */
  const cardUnit = t('node.list.cards');
  const reported: Array<{ key: string; label: string; value: string; icon: IconName; raw?: string }> = [];
  if (node.nodeInfo.cardCount !== undefined) {
    reported.push({ key: 'cardCount', label: t('node.resource.gpuTotal'), value: `${node.nodeInfo.cardCount} ${cardUnit}`, icon: 'gpu' });
  }
  if (node.nodeInfo.gpuMemoryTotalMiB !== undefined) {
    reported.push({ key: 'gpuMemoryTotal', label: t('node.resource.gpuMemoryTotal'), value: formatBytes(String(node.nodeInfo.gpuMemoryTotalMiB * 1024 ** 2)), icon: 'memory' });
  }
  const diskTotal = usage?.node_disk_size_capacity;
  if (diskTotal !== undefined && diskTotal > 0) {
    reported.push({ key: 'diskTotal', label: t('node.resource.diskTotal'), value: formatBytes(String(diskTotal)), icon: 'storage' });
  }

  return <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:totals">
    <h2 className="mb-3 text-sm font-semibold">{t('node.totals.title')}</h2>
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 xl:grid-cols-6">
      {/*
        * Each cell is a glyph plus label plus value, the same shape the usage tiles
        * use, so the two blocks read as one system rather than two lists. The hover
        * tint and spotlight are what make a dense grid scannable: the pointer picks
        * out one cell at a time instead of the eye fighting six numbers at once.
        */}
      {[...core, ...reported, ...accelerators, ...others].map((entry) => (
        <div key={entry.key}
          className="ai-spotlight flex min-w-0 items-center gap-3 rounded-ai-md px-2 py-1.5 transition-colors duration-ai-fast hover:bg-ai-surface-2"
          /*
           * The tooltip names the resource key whenever it differs from the label.
           *
           * A reader who sees "MLU370 - Cambricon/寒武纪" cannot search the cluster for
           * it; `cambricon.com/mlu370` is what `kubectl` and the allocation table use.
           * For rows whose label *is* the key the suffix would be noise, so it is only
           * added when it carries information.
           */
          title={entry.raw && entry.raw !== entry.label
            ? `${entry.label}: ${entry.value} · ${t('node.totals.resourceKey', { key: entry.raw })}`
            : `${entry.label}: ${entry.value}`}
          data-ai-resource={entry.key}>
          <span className="grid size-7 shrink-0 place-items-center text-ai-fg-secondary">
            <Icon name={entry.icon} size={22} />
          </span>
          <div className="min-w-0">
            <dt className="truncate text-[11px] text-ai-fg-muted">{entry.label}</dt>
            <dd className="mt-0.5 whitespace-nowrap text-lg font-semibold tabular-nums text-ai-fg"
              data-ai-id={`node-detail:total:${entry.key}`}>
              {entry.value}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  </section>;
}
