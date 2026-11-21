import * as React from 'react';
import type { NodeDetail } from '@kube-ai-hub/api-client';
import { Icon, Table, Tooltip, type IconName } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { allocationText, allocationValue, capacityLabel, formatCapacityValue, resourceIcon } from './nodeDetailModel';
import { acceleratorByResource, acceleratorForSubResource } from './acceleratorKinds';
import { useAcceleratorKinds } from './useAcceleratorKinds';

export function NodeAllocationPanel({ node }: { node: NodeDetail }): React.ReactElement {
  const t = useT();
  const { kinds } = useAcceleratorKinds();
  const primary = ['cpu', 'memory', 'pods', 'ephemeral-storage'];
  /*
   * Every resource the node reports, including `hugepages-1Gi` / `hugepages-2Mi`.
   *
   * The totals block above leaves hugepages out — it is a headline of scale, and a
   * permanently-zero knob there implies capacity worth planning against. This table
   * is the opposite: it is the complete accounting, and a resource a reader is
   * looking for must be findable here even when its value is `0`. "Not listed" and
   * "listed as zero" are different answers.
   */
  const keys = Array.from(new Set([...primary, ...Object.keys(node.capacity), ...Object.keys(node.allocatable),
    ...Object.keys(node.allocated), ...Object.keys(node.allocatedLimits)]));
  const rows = keys.map((key) => ({ key }));
  /*
   * A unit for the row, derived from what the resource *is* rather than its name.
   *
   * Accelerator memory carries its unit in the installer's metadata (`Mi`, `%`,
   * `*256Mi`); an accelerator's own resource key counts cards. Everything else is
   * formatted by shape in `formatCapacityValue` / `formatQuantity`.
   */
  const cardUnit = t('node.list.cards');
  const unitFor = (key: string): { memoryUnit?: string; cardUnit?: string } => {
    const sub = acceleratorForSubResource(kinds, key);
    // `exactOptionalPropertyTypes` rejects writing an explicit `undefined` into an
    // optional prop, and `memoryUnit` may legitimately be absent on the kind.
    if (sub?.role === 'memory') return sub.kind.memoryUnit ? { memoryUnit: sub.kind.memoryUnit } : {};
    // The kind's own key (`nvidia.com/gpu`) counts cards; its vcores sub-resource does not.
    if (acceleratorByResource(kinds, key)) return { cardUnit };
    return {};
  };
  return <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:capacity">
    <h2 className="mb-3 text-sm font-semibold">{t('node.allocation.title')}</h2>
    <Table rows={rows} rowKey={(row) => row.key} spotlightRows rowAttributes={(row) => ({ 'data-ai-resource': row.key })} columns={[
      { key: 'key', title: t('node.allocation.resource'), width: 200, render: (row) => {
        const label = capacityLabel(row.key, t, kinds);
        const capacity = formatCapacityValue(row.key, node.capacity[row.key] ?? '', unitFor(row.key).memoryUnit, unitFor(row.key).cardUnit);
        return <span className="flex min-w-0 items-center gap-2">
          {/*
            * The mark carries the tooltip, matching the totals block: the same three
            * lines (name, capacity, raw key), because a reader who learned the pattern
            * one block up should not have to learn a second one here.
            *
            * `ai-spotlight` gives the icon a pointer-following highlight on hover, so
            * a wide table still has one element that reacts to the cursor.
            */}
          <Tooltip content={
            <span className="flex flex-col gap-0.5" data-ai-id={`node-detail:allocation-tip:${row.key}`}>
              <span className="font-medium">{label}</span>
              <span className="tabular-nums opacity-90">{capacity}</span>
              <span className="break-all font-ai-mono text-[10px] opacity-70">{row.key}</span>
            </span>
          }>
            <span className="ai-spotlight grid size-6 shrink-0 cursor-help place-items-center rounded-ai-sm text-ai-fg-secondary transition-colors duration-ai-fast hover:text-ai-fg"
              data-ai-id={`node-detail:allocation-icon:${row.key}`}>
              <Icon name={resourceIcon(row.key) as IconName} size={20} />
            </span>
          </Tooltip>
          {label === row.key
            // An extended resource with no catalogue entry keeps its own name; the
            // monospace says "this is the API's identifier", not "this is prose".
            ? <span className="break-all font-mono text-[11px]">{row.key}</span>
            : <span className="truncate text-xs text-ai-fg" title={row.key}>{label}</span>}
        </span>;
      } },
      { key: 'capacity', title: t('node.allocation.capacity'), render: (row) => <span className="whitespace-nowrap text-xs">{formatCapacityValue(row.key, node.capacity[row.key] ?? '', unitFor(row.key).memoryUnit, unitFor(row.key).cardUnit)}</span> },
      { key: 'allocatable', title: t('node.allocation.allocatable'), render: (row) => <span className="whitespace-nowrap text-xs">{formatCapacityValue(row.key, node.allocatable[row.key] ?? '', unitFor(row.key).memoryUnit, unitFor(row.key).cardUnit)}</span> },
      { key: 'requests', title: t('node.allocation.requests'), render: (row) => <span className="whitespace-nowrap text-xs"
        data-ai-id={`node-detail:requests:${row.key}`}>{allocationText(row.key, allocationValue(node, 'requests', row.key), node.allocatable[row.key], unitFor(row.key).cardUnit)}</span> },
      { key: 'limits', title: t('node.allocation.limits'), render: (row) => <span className="whitespace-nowrap text-xs"
        data-ai-id={`node-detail:limits:${row.key}`}>{allocationText(row.key, allocationValue(node, 'limits', row.key), node.allocatable[row.key], unitFor(row.key).cardUnit)}</span> },
    ]} />
    <p className="mt-2 text-[11px] text-ai-fg-muted">{t('node.allocation.hint')}</p>
  </section>;
}
