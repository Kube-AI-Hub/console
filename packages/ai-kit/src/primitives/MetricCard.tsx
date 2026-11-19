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
  /** The mark in the leading slot. Ignored when `figure` is given. */
  icon?: React.ReactNode;
  /** A chart in the leading slot — a ring or a bar. */
  figure?: React.ReactNode;
  tone?: MetricTone;
  state?: MetricState;
  /** Shown in place of the value when the state is `unknown` or `error`. */
  unknownLabel?: string;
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
  label, value, detail, allocation, icon, figure,
  tone = 'neutral', state = 'ready', unknownLabel = '-', variant = 'tile', emphasis = false,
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
        <Label className={cn('block min-w-0 truncate text-xs text-ai-fg-muted', variant === 'figure' && 'text-[11px]')}>{label}</Label>
        {status}
      </div>
      <Value
        className={cn('block tabular-nums', variant === 'figure' ? 'mt-1 text-base' : 'mt-1 text-lg',
          emphasis ? 'text-2xl font-semibold' : 'font-semibold', VALUE_TONE[tone])}
        {...(statKey ? { 'data-stat-key': statKey, 'data-ai-state': state } : {})}>
        {rendered}
      </Value>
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
    'flex min-w-0 gap-3 rounded-ai-md px-2 py-1',
    variant === 'figure' ? 'items-start' : 'items-center',
    HOVER_CLASS[reaction],
    interactive && 'ai-lift ai-pressable cursor-pointer border text-left',
    interactive && (selected ? 'border-ai-accent bg-ai-accent/5' : 'border-transparent'),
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
  return <div ref={node} onPointerMove={onPointerMove} className="min-w-0">{wrapped}</div>;
}

/**
 * The tooltip wrapper, with the palette rule baked in.
 *
 * `Tooltip` paints `bg-ai-fg` with `text-ai-bg` — an inverted panel. Content that
 * names a `text-ai-fg-*` colour inside it is foreground ink on a foreground
 * background, which is invisible; two separate surfaces made that mistake. Wrapping
 * here means a host cannot make it again: it passes content, not colours.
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
