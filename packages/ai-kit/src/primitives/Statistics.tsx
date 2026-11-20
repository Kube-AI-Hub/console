import * as React from 'react';
import { cn } from '../utils/cn';
import { DefinitionListProvider, MetricCard } from './MetricCard';

export interface StatisticItem {
  key: string;
  label: React.ReactNode;
  value: React.ReactNode;
  description?: React.ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  state?: 'ready' | 'loading' | 'error' | 'unknown';
  /**
   * A glyph drawn beside the value.
   *
   * Optional and additive: a host that has nothing to show (a plain count) omits it
   * and the tile renders exactly as before. It exists so a summary can distinguish
   * *kinds* of thing — one accelerator vendor from another — where a bare number
   * cannot.
   */
  icon?: React.ReactNode;
  /** Draws the value larger, for the tile a reader should look at first. */
  emphasis?: boolean;
  /**
   * Turn the tile into a control.
   *
   * Omitted — which is the default and what every existing caller does — the tile is
   * a plain readout: no pointer cursor, no lift. Given, the tile becomes a `<button>`
   * and picks up the same lift/spotlight/press treatment a clickable card has, because
   * a tile that looks inert but responds to a click is worse than one that does not
   * respond at all.
   */
  onSelect?: () => void;
  /** Whether this tile's filter is currently applied. Only meaningful with `onSelect`. */
  selected?: boolean;
  /** Accessible name and tooltip for the action, e.g. "filter by this". */
  selectHint?: string;
  /**
   * Explanatory hover text, independent of `onSelect`.
   *
   * A readout tile can carry a number that needs a sentence — "43%" means little
   * without "118.1 GiB / 276.4 GiB". This is that sentence. It is deliberately
   * separate from `selectHint`: one explains the measurement, the other explains what
   * a click would do, and a tile may want either, both, or neither.
   */
  tooltip?: string;
  /**
   * Groups tiles visually.
   *
   * Consecutive items sharing a `group` are rendered inside one wrapper, separated
   * from the rest by a divider. This is how the node page keeps "how many nodes in
   * total / control plane / healthy" apart from "how many of each accelerator":
   * they answer different questions, and a flat row of seven tiles made the vendor
   * counts read as more of the same.
   *
   * Items without a group stay in the ungrouped run, so a caller that passes no
   * groups gets exactly the flat row it always had.
   */
  group?: string;
  /** Heading drawn once, at the start of the group. */
  groupLabel?: React.ReactNode;
}

export interface StatisticsGroupProps extends React.HTMLAttributes<HTMLDListElement> {
  items: StatisticItem[];
  unknownLabel: string;
}

/**
 * A band of metrics, as one `<dl>`.
 *
 * The orchestration lives here — grouping, the definition-list wrapper, the unknown
 * label — and every tile is a `MetricCard`. That split is deliberate: the tile has to
 * be usable on its own (the overview's resource cards are not in a `<dl>`), while a
 * summary band has to be one list for a screen reader to read as a set.
 *
 * Items that share a `group` are drawn as a run inside the same `<dl>`, separated
 * from the previous run by a vertical rule. The grouping is a separator, not a
 * nested list or a heading: a heading costs horizontal space the tiles need, and on
 * a seven-tile band it pushed the vendor group onto a second line.
 */
export function StatisticsGroup({ items, unknownLabel, className, ...attributes }: StatisticsGroupProps): React.ReactElement {
  const runs = groupRuns(items);
  return <DefinitionListProvider value>
    <dl className={cn(
      'flex flex-wrap gap-x-8 gap-y-3 rounded-ai-lg border border-ai-line bg-ai-surface-1 px-4 py-3',
      /*
       * `[&>div]:w-auto`: the band decides its members' width, not the tile.
       *
       * Every tile wraps itself in `h-full w-full` so it fills a grid cell on the
       * overview. Here the band is a wrapping flex row, where `width: 100%` is not a
       * fill instruction but a demand for a whole line: three counts stacked 822px
       * wide, and the vendor group shoved onto a row of its own — a 432px-tall band
       * that should have been 154px.
       *
       * Overriding it at the container keeps `MetricCard` unaware of where it is
       * mounted: a tile that filled a grid cell still fills a grid cell, and one
       * placed in a row sizes to its own content.
       */
      '[&>div]:w-auto',
      className)} {...attributes}>
      {runs.map((run, index) => run.group === undefined
        ? run.items.map((item) => <StatisticTile key={item.key} item={item} unknownLabel={unknownLabel} />)
        : <div key={run.group} className={cn('flex flex-wrap items-center gap-x-8 gap-y-3',
          /*
           * The same width override as the `<dl>`, for the tiles inside this run.
           *
           * A grouped run is a flex row of its own, so its members need the rule too
           * — without it each vendor tile claimed the full 370px of the run and the
           * three stacked vertically inside a 403px column.
           */
          '[&>div]:w-auto',
          // A rule between runs, never before the first one.
          index > 0 && 'border-l border-ai-line pl-8')}
          data-stat-group={run.group}
          /*
           * The label is the group's accessible name, not visible text. Sighted
           * readers get the separation from the rule and from the glyphs being a
           * different kind of thing; a heading would spend ~100px of a row that has
           * none to spare.
           */
          {...(run.items[0]?.groupLabel ? { 'aria-label': String(run.items[0].groupLabel) } : {})}>
          {run.items.map((item) => <StatisticTile key={item.key} item={item} unknownLabel={unknownLabel} />)}
        </div>)}
    </dl>
  </DefinitionListProvider>;
}

/**
 * Consecutive items with the same `group`, in order.
 *
 * Consecutive rather than "all items with this group": the caller decides the order,
 * and merging non-adjacent runs would move a tile away from where it was placed.
 */
function groupRuns(items: StatisticItem[]): Array<{ group?: string; items: StatisticItem[] }> {
  const runs: Array<{ group?: string; items: StatisticItem[] }> = [];
  for (const item of items) {
    const last = runs[runs.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else runs.push({ group: item.group, items: [item] });
  }
  return runs;
}

/** One item of the band, as a `MetricCard` that knows it lives in a `<dl>`. */
function StatisticTile({ item, unknownLabel }: { item: StatisticItem; unknownLabel: string }): React.ReactElement {
  return <MetricCard
    label={item.label}
    value={item.value}
    {...(item.description === undefined ? {} : { detail: item.description })}
    {...(item.icon === undefined ? {} : { icon: item.icon })}
    {...(item.tone === undefined ? {} : { tone: item.tone })}
    {...(item.state === undefined ? {} : { state: item.state })}
    {...(item.emphasis === undefined ? {} : { emphasis: item.emphasis })}
    {...(item.onSelect === undefined ? {} : { onSelect: item.onSelect })}
    {...(item.selected === undefined ? {} : { selected: item.selected })}
    // `selectHint` explains the action; `tooltip` explains the number. The tooltip
    // wins when both are set, because it is the one describing what is on screen.
    {...(item.tooltip ?? item.selectHint ? { tooltip: item.tooltip ?? item.selectHint } : {})}
    unknownLabel={unknownLabel}
    data-stat-key={item.key}
  />;
}

export interface MetricCellProps extends React.HTMLAttributes<HTMLSpanElement> {
  value: React.ReactNode;
  detail?: React.ReactNode;
  allocation?: React.ReactNode;
  tone?: 'neutral' | 'warning' | 'danger';
}

/**
 * Dense metric presentation for a table cell.
 *
 * Not `MetricCard`: a cell has no mark, no hover reaction of its own (the row owns
 * that), and must stay inline so the table keeps its row height. Same three-line
 * shape, smaller type.
 */
export function MetricCell({ value, detail, allocation, tone = 'neutral', className, ...attributes }: MetricCellProps): React.ReactElement {
  return <span className={cn('flex min-w-0 flex-col gap-0.5 tabular-nums', className)} {...attributes}>
    <span className={cn('text-xs font-medium', tone === 'danger' ? 'text-ai-danger' : tone === 'warning' ? 'text-ai-warning' : 'text-ai-fg')}>{value}</span>
    {detail != null ? <span className="whitespace-nowrap text-[11px] text-ai-fg-secondary">{detail}</span> : null}
    {allocation != null ? <span className="whitespace-nowrap text-[11px] text-ai-fg-muted">{allocation}</span> : null}
  </span>;
}
