import * as React from 'react';
import { cn } from '../utils/cn';
import { Skeleton } from './Display';
import { Tooltip } from './Feedback';

/**
 * One metric: a mark, a name, a number, and whatever qualifies it.
 *
 * Every summary surface in the product shows the same four things — 资源总量, 用量,
 * 节点统计条, 状态条件, 概览资源卡 — and each had grown its own copy: icon sizes of
 * 22 / 32 / 40px, value sizes of 16 / 18 / 36px, secondary lines sometimes under the
 * value and sometimes only in a tooltip. Four implementations of one idea is how they
 * drift; this is the one they all use.
 *
 * It is deliberately **not** `Card`. `Card` is a container: it has no `dt`/`dd`
 * semantics, no notion of a loading or unreported value, and its `interactive` flag
 * couples `cursor-pointer` with `ai-lift` — right for a card you can open, wrong for a
 * readout that merely explains itself on hover. Those are the three things a metric
 * needs and a container does not.
 */

export type MetricTone = 'neutral' | 'success' | 'warning' | 'danger';
export type MetricState = 'ready' | 'loading' | 'error' | 'unknown';

/**
 * How the tile reacts to the pointer.
 *
 * Separate from `onSelect` on purpose: "can be clicked" and "responds to hover" are
 * independent. A filter tile lifts; a readout tints. Tying them together made a
 * read-only tile advertise a click that does not exist.
 */
export type MetricHover = 'none' | 'tint' | 'lift';

/**
 * Which shape the tile takes.
 *
 * - `tile` — mark, name, one value, optional secondary line. The summary bands.
 * - `figure` — the leading slot holds a chart (a ring, a bar) and the text column
 *   carries two or three lines. The overview's resource cards and readiness block.
 */
export type MetricVariant = 'tile' | 'figure';

export interface MetricCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  /** A qualifier under the value, e.g. `118.1 GiB / 276.4 GiB`. */
  detail?: React.ReactNode;
  /** A third line, e.g. `已分配 7 卡`. */
  allocation?: React.ReactNode;
  /**
   * Named facts laid out as a grid, each `[label, value]`.
   *
   * The overview's resource cards show 已使用 / 已分配 / 总计 as separate labelled
   * figures, the way the old console does. Squeezing them into one `detail` line made
   * the card a sentence to read rather than a row of numbers to compare — and
   * comparing two resources is what the grid of cards is for.
   */
  facts?: Array<{ label: React.ReactNode; value: React.ReactNode; field?: string }>;
  /** The mark in the leading slot. Ignored when `figure` is given. */
  icon?: React.ReactNode;
  /** A chart in the leading slot — a ring or a bar. */
  figure?: React.ReactNode;
  tone?: MetricTone;
  state?: MetricState;
  /** Shown in place of the value when the state is `unknown` or `error`. */
  unknownLabel?: string;
  /** Automation handle for the value itself (`data-ai-field`), e.g. `ratio`. */
  valueField?: string;
  variant?: MetricVariant;
  /** Draws the value larger, for the tile a reader should look at first. */
  emphasis?: boolean;
  /** Makes the tile a button. `aria-pressed` carries `selected`. */
  onSelect?: () => void;
  selected?: boolean;
  /** Tooltip content. Rich nodes are fine; the wrapper handles the palette. */
  tooltip?: React.ReactNode;
  /**
   * A badge or status pill drawn at the end of the label row.
   *
   * The condition cards put 正常 / 异常 here: it qualifies the name, not the number,
   * so it belongs beside the label rather than under the value.
   */
  status?: React.ReactNode;
  /** Hover reaction. Defaults to `tint` for readouts and `lift` for controls. */
  hover?: MetricHover;
  /** Accessible name when the visible label is not enough (icon-only tiles). */
  ariaLabel?: string;
  className?: string;
  /** Stamped on the tile and on the value node, for automation. */
  'data-ai-id'?: string;
  /** Stamped on the tile only, for grouping by resource. */
  'data-stat-key'?: string;
  /**
   * Stamped on the tile as the resource identity.
   *
   * Separate from `data-stat-key` because the two answer different questions: this
   * one is "which resource is this" (the node's capacity key, a stable identity an
   * operator or a test can address), the other is "which statistic" (a tile's slot in
   * a band). Collapsing them would break the automation that already reads
   * `data-ai-resource` on the node pages.
   */
  'data-ai-resource'?: string;
}

/**
 * Whether this tile is inside a `<dl>`.
 *
 * A definition list may only contain `dt`/`dd` (optionally wrapped in `div`), so the
 * label and value elements depend on the host. A context rather than a prop: the
 * caller already said "this is a definition list" by using `StatisticsGroup`, and
 * repeating it on every item is how the two get out of step.
 */
const InDefinitionList = React.createContext(false);

/** The `dt`/`dd` pair inside a group, or `span`s anywhere else. */
function useMetricTags(interactive: boolean): { Label: 'dt' | 'span'; Value: 'dd' | 'span' } {
  const inDefinitionList = React.useContext(InDefinitionList);
  // A `<button>` may only hold phrasing content, so a control always uses `span`s
  // even inside a `dl`; `StatisticsGroup` gives it an `aria-label` instead.
  if (interactive || !inDefinitionList) return { Label: 'span', Value: 'span' };
  return { Label: 'dt', Value: 'dd' };
}

/** Marks the subtree as living inside a definition list. Used by `StatisticsGroup`. */
export const DefinitionListProvider = InDefinitionList.Provider;

const VALUE_TONE: Record<MetricTone, string> = {
  neutral: 'text-ai-fg',
  success: 'text-ai-success',
  warning: 'text-ai-warning',
  danger: 'text-ai-danger',
};

const HOVER_CLASS: Record<MetricHover, string> = {
  none: '',
  tint: 'ai-spotlight transition-colors duration-ai-fast hover:bg-ai-surface-2',
  lift: 'ai-spotlight transition-colors duration-ai-fast hover:bg-ai-surface-2',
};

export function MetricCard({
  label, value, detail, allocation, facts, icon, figure,
  tone = 'neutral', state = 'ready', unknownLabel = '-', valueField, variant = 'tile', emphasis = false,
  onSelect, selected = false, tooltip, status, hover, ariaLabel, className,
  'data-ai-id': aiId, 'data-stat-key': statKey, 'data-ai-resource': resource,
}: MetricCardProps): React.ReactElement {
  const interactive = onSelect !== undefined;
  const { Label, Value } = useMetricTags(interactive);
  const reaction: MetricHover = hover ?? (interactive ? 'lift' : 'tint');

  /*
   * A local ref, not `useSpotlight`'s.
   *
   * The hook types its ref as `RefObject<T | null>`, which this package's React 18
   * typings reject on a JSX `ref`; it only needs the element on pointer move, so the
   * node is held here and handed over through the handler.
   */
  const node = React.useRef<HTMLDivElement>(null);
  const onPointerMove = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const element = node.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    element.style.setProperty('--ai-mx', `${event.clientX - rect.left}px`);
    element.style.setProperty('--ai-my', `${event.clientY - rect.top}px`);
  }, []);

  /*
   * A missing value is a dash, not the word.
   *
   * `unknownLabel` is the tooltip — it says *why* the value is absent ("未上报"), which
   * is what a reader needs when they hover. Printing it as the value would put a word
   * where every other tile has a number and break the column's alignment, and a `0`
   * is a different fact from "not reported", so neither can stand in.
   */
  const rendered = state === 'loading' ? <Skeleton className="h-6 w-12" />
    : state === 'unknown' || state === 'error' ? <span title={unknownLabel}>-</span>
      : value;

  const text = (
    <div className="min-w-0 flex-1">
      <div className={status === undefined ? undefined : 'flex items-center justify-between gap-2'}>
        {/*
          * The selected tile's name lifts to full-strength ink. A tab's active label is
          * the one a reader is meant to be reading; leaving it at `fg-muted` made the
          * chosen card's heading look disabled next to the border that says it is on.
          */}
        <Label className={cn('block min-w-0 truncate text-xs text-ai-fg-muted',
          variant === 'figure' && 'text-[11px]', selected && 'text-ai-fg')}>{label}</Label>
        {status}
      </div>
      <Value
        /*
         * The value is the tile's subject: 20px on a figure tile, 18px on a plain one,
         * and 24px when the host marks it as the one to look at first. The old 16px
         * was smaller than the label above it in every practical comparison — the
         * reader's eye landed on the name instead of the number.
         */
        className={cn('block tabular-nums', variant === 'figure' ? 'mt-1 text-xl' : 'mt-1 text-lg',
          emphasis ? 'text-2xl font-semibold' : 'font-semibold',
          // The selected tile's number takes the accent: it is the figure the chart
          // below is drawing, and the tint alone did not separate it from its
          // neighbours' values.
          selected && tone === 'neutral' ? 'text-ai-accent' : VALUE_TONE[tone])}
        {...(statKey ? { 'data-stat-key': statKey, 'data-ai-state': state } : {})}
        {...(valueField ? { 'data-ai-field': valueField } : {})}>
        {rendered}
      </Value>
      {facts !== undefined && facts.length > 0 ? (
        /*
         * One column per fact, not a fixed two.
         *
         * A three-fact resource (已使用 / 已分配 / 总计) in a two-column grid wrapped
         * the third onto its own row, so GPU showed two figures on one line and a
         * stray 总量 below — which reads as a different layout from the two-fact
         * cards beside it. `auto-fit` with a floor keeps every fact on one row while
         * still wrapping if the card is too narrow to hold them.
         */
        <dl className="mt-1 grid gap-x-3 gap-y-0.5"
          style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
          {facts.map((fact, index) => <div key={fact.field ?? index} className="min-w-0">
            <dt className="truncate text-[10px] text-ai-fg-muted">{fact.label}</dt>
            {/*
              * `field` is the automation handle (`used` / `total` / `allocated`). It is
              * part of the contract the overview's tests and the E2E suite read, so it
              * has to survive the move into a shared component.
              */}
            <dd className="whitespace-nowrap text-[11px] font-medium tabular-nums text-ai-fg-secondary"
              {...(fact.field ? { 'data-ai-field': fact.field } : {})}>{fact.value}</dd>
          </div>)}
        </dl>
      ) : null}
      {detail != null ? <span className="block truncate text-[11px] text-ai-fg-secondary">{detail}</span> : null}
      {allocation != null ? <span className="block truncate text-[11px] text-ai-fg-muted">{allocation}</span> : null}
    </div>
  );

  const body = (
    <>
      {/*
        * One slot for "the leading visual", whatever it is. A 40px vendor mark and a
        * 40px health ring read as two facts of equal weight, which is the point of a
        * summary band; two different slots would let them drift apart.
        */}
      {figure ?? (icon ? <span className="grid size-10 shrink-0 place-items-center text-ai-fg-secondary">{icon}</span> : null)}
      {text}
    </>
  );

  const shell = cn(
    'flex h-full w-full min-w-0 gap-3 rounded-ai-md px-2 py-1',
    /*
     * Centre in both variants. `figure` used to be `items-start`, which was right
     * while the card shrank to its content; now that a grid row stretches every card
     * to the tallest, top-aligned content hangs in a cell with empty space below it.
     */
    'items-center',
    HOVER_CLASS[reaction],
    interactive && 'ai-lift ai-pressable cursor-pointer border text-left',
    /*
     * The default surface lives here, not in the host's `className`: the selected
     * state changes `bg` and `border`, and a host-supplied class at the end of `cn()`
     * silently wins over both — clicking a card left every card looking identical.
     */
    interactive && !selected && 'border-ai-line bg-ai-surface-2',
    interactive && (selected
      /*
       * A tab that is also a card.
       *
       * These tiles choose what the chart below plots, so the selected one has to be
       * unmistakable from across the page — the old `bg-ai-accent/10` over `surface-2`
       * moved the fill by three RGB points (61,73,139 → 58,65,132) and read as no
       * change at all. Three cues now: the accent border, a much denser tint, and an
       * inset top highlight that makes the tile look pressed into the panel.
       *
       * `hover:bg-ai-accent/20` is not decoration: `HOVER_CLASS` carries an
       * unconditional `hover:bg-ai-surface-2`, whose specificity (0,2,0) beats a plain
       * `bg-ai-accent/10` (0,1,0). Hovering the selected tile therefore repainted it
       * with the *unselected* fill — the one moment a reader is most likely to be
       * looking at it.
       */
      ? 'border-ai-accent bg-ai-accent/25 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] hover:bg-ai-accent/30'
      : 'border-transparent'),
    interactive && 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring',
    className,
  );

  /*
   * `aria-label` rather than the text: the value may be a skeleton or a dash, and the
   * name is what the reader is choosing between. Spelling out both keeps the control
   * meaningful in every state.
   */
  const spoken = ariaLabel ?? (state === 'ready' ? `${plainText(label)}: ${plainText(value)}` : plainText(label));

  /*
   * The tile *is* the tooltip trigger, not a fragment inside it.
   *
   * `Tooltip` renders `Trigger asChild`, which merges its props and a ref into the
   * single child it is given. Wrapping a fragment left it with nothing to attach to,
   * so the tooltip never opened — the story looked inert and the node page's total
   * tiles had the same latent bug.
   *
   * Both branches therefore build one element and hand it to `wrap` afterwards, rather
   * than each returning its own tree.
   */
  const tile = interactive
    ? <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={spoken}
      className={shell}
      {...(aiId ? { 'data-ai-id': aiId } : {})}
      {...(statKey ? { 'data-stat-key': statKey, 'data-ai-state': state } : {})}
      {...(resource ? { 'data-ai-resource': resource } : {})}>
      {body}
    </button>
    : <div className={shell}
      {...(aiId ? { 'data-ai-id': aiId } : {})}
      {...(statKey ? { 'data-stat-key': statKey, 'data-ai-state': state } : {})}
      {...(resource ? { 'data-ai-resource': resource } : {})}>
      {body}
    </div>;

  const wrapped = tooltip === undefined ? tile : <MetricTooltip content={tooltip}>{tile}</MetricTooltip>;

  /*
   * The ref sits on a wrapper, not on the tile.
   *
   * `useSpotlight`'s ref typing does not survive being handed to a `<button>` in this
   * package's React 18 typings, and the wrapper is what the overview's resource cards
   * already do — so the two clickable surfaces end up with the same shape.
   */
  /*
   * `h-full w-full` on both layers: a tile inside a grid or flex row must fill its
   * cell, otherwise it shrinks to its text and a band of cards ends up with six
   * different widths and two different heights — which is exactly what the overview's
   * resource grid looked like.
   */
  return <div ref={node} onPointerMove={onPointerMove} className="h-full min-w-0 w-full">{wrapped}</div>;
}

/**
 * The tooltip wrapper for a metric tile.
 *
 * This used to claim it made the palette mistake impossible while forwarding straight
 * to `Tooltip` — a comment that described a guard instead of being one, which is how
 * the same bug shipped a second time. The guard now lives in `Tooltip` itself: its
 * panel re-points the foreground tokens on its own content, and
 * `test/tooltip-contrast.test.tsx` fails on any call site that names one anyway.
 */
function MetricTooltip({ content, children }: { content: React.ReactNode; children: React.ReactNode }): React.ReactElement {
  return <Tooltip content={content}>{children as React.ReactElement}</Tooltip>;
}

/** The readable text of a node, for an accessible name. */
function plainText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  return '';
}
