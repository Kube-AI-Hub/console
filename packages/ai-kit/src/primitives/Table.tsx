import * as React from 'react';
import { cn } from '../utils/cn';
import { Tooltip } from './Feedback';
import { Icon } from './Icon/Icon';
import { RefreshVeil } from './RefreshVeil';

export type SortOrder = 'asc' | 'desc';

export interface TableColumn<T> {
  key: string;
  title: React.ReactNode;
  width?: number | string;
  align?: 'left' | 'center' | 'right';
  /** Extra classes for the header and body cells (responsive hiding). */
  className?: string;
  /**
   * Explain the column's unit or how the value is derived.
   *
   * Rendered as an info affordance beside the title. Column headers are one or two
   * words by necessity ("GPU usage"), and the difference between "allocated by the
   * scheduler" and "measured on the card" does not fit in a header — but it is the
   * difference that makes a number misread. A `title` attribute would only appear on
   * hover after a delay and is unreachable by keyboard; this is a real control.
   */
  hint?: React.ReactNode;
  /**
   * Accessible name for the hint control, when `hint` is not a plain string.
   *
   * A multi-line hint cannot be its own name — the button would be announced as
   * "information" with no indication of what it explains.
   */
  hintLabel?: string;
  /**
   * Keep this column visible while the table scrolls horizontally.
   *
   * `start` pins to the left edge, `end` to the right. The pinned column is the
   * reader's anchor — the row's identity on the left, its actions on the right — so
   * it must stay put when the middle columns scroll past.
   *
   * Only the first `start` and the last `end` are honoured; offsets are not
   * accumulated, because a pinned column's rendered width does not reliably match
   * its declared `width` and a stale offset drifts. Give a pinned column an explicit
   * `width`, or it jumps as content changes.
   */
  pin?: 'start' | 'end';
  /**
   * Filter control rendered beside the header title.
   *
   * A column's own filter belongs at the column: clicking the header is how a reader
   * says "narrow this field", and it leaves the toolbar for controls that are not a
   * field — the row search, the project scope, a time range. Supplied by the schema
   * layer, which owns the filter's value and options.
   */
  filter?: React.ReactNode;
  /**
   * Hide this column below the `sm` breakpoint.
   *
   * A wide table on a phone is better served by dropping the columns that carry
   * supporting detail than by making the user scroll sideways past the primary
   * one. The value is still reachable through the expanded row.
   */
  hideOnMobile?: boolean;
  render?: (row: T, index: number) => React.ReactNode;
  /**
   * Make the header clickable and cycle asc → desc → none.
   *
   * The table does not sort rows itself: the schema layer owns the data and may
   * sort server-side, so it only reports the requested order.
   */
  sortable?: boolean;
  /**
   * Handle for the sort control, rendered as `data-ai-id`.
   *
   * Sorting happens server-side, so an automation has no other way to press the
   * header: the button carries no stable text (the label is the column title and
   * changes with locale) and no column index is survivable once a column is
   * inserted. Without it the "sort by X" step is unaddressable.
   */
  sortAiId?: string;
}

/**
 * Left offsets for pinned-start columns.
 *
 * Tailwind only emits classes it can see as literals, so the four possible leading
 * widths are spelled out instead of interpolated. They come from the fixed widths of
 * the two built-in leading columns in this file: the disclosure column is `w-8`
 * (32px), the selection column `w-10` (40px).
 *
 * Offsets are only ever computed from those literals. A business column's rendered
 * width does not reliably equal its declared `width`, so accumulating offsets from it
 * would drift — which is why only one business column pins per side.
 */
const PIN_LEFT: Record<number, string> = {
  0: 'left-0',
  32: 'left-8',
  40: 'left-10',
  72: 'left-[72px]',
};

/**
 * Sticky classes for a pinned column.
 *
 * A pinned cell must paint an opaque background or the columns scrolling underneath
 * show through it, and it must sit above them (z-index) or the text overlaps. The
 * `end` column also gets an inset shadow in place of a border: the table uses
 * `border-collapse`, where a cell's border scrolls away with the cell instead of
 * staying at the edge, so the shadow is what draws the seam.
 *
 * The two sides are deliberately not equal in weight. The start column carries the
 * row's identity — the name a reader scans and the link they click — so it keeps the
 * raised surface (`--ai-surface-1`). The end column is a row of actions, and giving it
 * the same surface made the eye land on the ellipsis as often as on the name.
 *
 * It sits one step *down* the surface scale (`--ai-surface-2`) rather than on the page
 * background. `--ai-bg` was the first attempt and it read as a gap in the table: on the
 * light theme it is `#f9fbfd` against a `#ffffff` row, and in the header it is near
 * white against `--ai-th-bg` `#d9e9f5`, so the pinned column looked like a strip that
 * had been cut out. `--ai-surface-2` is a real surface in both themes — it is the
 * token the hover row uses — so the column reads as secondary rather than missing.
 *
 * The header keeps whatever the other headers use. It was being painted with the page
 * background too, which is what produced the pale strip in the light theme; a header
 * cell only has to match its neighbours, not its own column's body cells.
 *
 * The shadow colour is a token rather than black, so it is visible on the light theme
 * instead of only on the dark one.
 */
function pinClasses(pin: TableColumn<unknown>['pin'], background: string, left = 0, isHeader = false): string {
  if (!pin) return '';
  /*
   * Three-step weight scale, not two: the identity column reads as most present, the
   * action column next, and the scrolling columns stay on the page background. The
   * tokens are per-theme because the scale inverts — on a dark page "more present" is
   * lighter, on a light page it is darker — so `--ai-surface-1/-2` could not serve
   * both (on white, the surface ramp made the pinned start column the lightest thing
   * in the table).
   *
   * The header keeps the surface it was given: a header cell has to match its
   * neighbours across the row, and painting it with the body's weight would put a
   * differently-coloured cell in the middle of the header strip.
   */
  return cn(
    'sticky z-20',
    isHeader ? background : pin === 'start' ? 'bg-ai-pin-start' : 'bg-ai-pin-end',
    pin === 'start'
      ? PIN_LEFT[left] ?? 'left-0'
      : 'right-0 shadow-[inset_-8px_0_8px_-8px_rgb(var(--ai-line))]',
  );
}

export interface TableSortState {
  key: string;
  order: SortOrder;
}

export interface TableProps<T> {
  columns: Array<TableColumn<T>>;
  rows: T[];
  rowKey: (row: T, index: number) => string;
  /** Renders a leading checkbox column when provided. */
  selection?: {
    selectedKeys: string[];
    onChange: (keys: string[]) => void;
    /**
     * Whether this row may be selected.
     *
     * Returning false omits the checkbox (an empty cell keeps the column) and
     * keeps the row out of select-all. A disabled checkbox that cannot succeed
     * is a trap.
     */
    isRowSelectable?: (row: T) => boolean;
    /**
     * Accessible names for the checkboxes.
     *
     * `row` receives the 1-based position so a host can say "Select row 2" in its
     * own language instead of leaving a Chinese label in an English page.
     */
    labels?: { selectAll?: string; row?: (index: number) => string };
    /**
     * Handle for a row's checkbox, rendered as `<aiId>:<row key>`.
     *
     * Selection drives the bulk actions, so an automation has to reach a specific
     * row's checkbox by name. Settling for "the nth checkbox" breaks the moment a
     * column or a row is inserted.
     */
    aiId?: string;
  };
  loading?: boolean;
  /**
   * A refetch is in flight while rows are still on screen.
   *
   * Different from `loading`: that one replaces the rows with skeletons because
   * there is nothing to show yet. A refresh already has rows, and swapping them for
   * skeletons makes the table blink — the reader loses their place and cannot tell
   * whether the data changed. The rows stay, dimmed, with a spinner in the corner.
   */
  refreshing?: boolean;
  /**
   * Text in the refresh veil's pill.
   *
   * ai-kit has no locales, so the default below is Chinese and would stay Chinese on an
   * English page. The host supplies its own word through `ResourceList`'s `labels`.
   */
  refreshingLabel?: string;
  /** Shown when `rows` is empty and not loading. */
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  /**
   * Extra attributes for each `<tr>`.
   *
   * The frontend publishes a stable handle per record (`data-ai-row`) so an agent
   * can target a row without parsing its cells.
   */
  rowAttributes?: (row: T) => Record<string, string>;
  className?: string;
  /** Current sort, when the host owns the order. */
  sorter?: TableSortState;
  /**
   * What the header cycle returns to when a column is turned off.
   *
   * A server-paginated list always sends a sort key, so "off" cannot mean "no
   * parameter" — it means "back to the order the page starts with". Without this the
   * cycle has nowhere to land and the third click looks like nothing happened.
   */
  sortFallback?: TableSortState;
  /**
   * Strengthen the hover state of every row.
   *
   * Off by default: a dense data table with hundreds of rows should stay quiet, and
   * the plain `hover:bg` it already has is enough feedback there. A short table that
   * is read one row at a time — the node's resource allocation, where each row is a
   * distinct fact — benefits from an accent bar as well.
   *
   * Deliberately **not** `.ai-spotlight`: that class sets `position: relative`, and a
   * positioned `<tr>` breaks `table-layout: auto` — the header and body columns stop
   * lining up and every body cell shifts one column right. The bar is an inset shadow
   * on the first cell, which cannot affect layout.
   */
  spotlightRows?: boolean;
  /** Called with the next sort. */
  onSortChange?: (sorter: TableSortState) => void;
  /**
   * Expanded-row renderer. When present, each row gains a disclosure button and
   * the returned node renders in a full-width row beneath it.
   */
  expandedRow?: (row: T) => React.ReactNode;
  /**
   * Open a row's detail by hovering it.
   *
   * Removed from the node detail's 容器组 tab on 2026-11-22: a hover that opens a row
   * moves every row below it, so the pointer ends up over a different row than the one
   * it entered, and the preview flickers down the table. It also fought the click — the
   * pointer is necessarily on the row when a click lands, so "hover opened it, click
   * closed it" made the gesture look broken. Kept as an opt-in capability for a host
   * whose detail row does not shift the rows below it; no current page passes it.
   *
   * Off by default; requires `expandedRow`.
   */
  expandOnHover?: boolean;
  /**
   * Make the whole row the click target for its expansion.
   *
   * The disclosure control remains (keyboard, screen readers, and as the visual cue
   * that the row opens). Clicks on a link or a button inside the row are left alone,
   * so a name link or a row action still does what it looks like it does.
   */
  rowClickable?: boolean;
  /** Handle prefix for the disclosure controls, rendered as `<prefix>:<row key>`. */
  expandAiPrefix?: string;
}

/**
 * Presentational table.
 *
 * Deliberately not a data-grid: filtering and pagination belong to the schema
 * layer, which owns that state. Sorting is exposed only as a request (`sorter` +
 * `onSortChange`) so the same table serves client- and server-sorted data, and
 * row expansion is a rendering concern the host controls by supplying a renderer.
 *
 * Rows are plain `<tr>` elements, so the host can style them and tests can
 * query by role without a wrapper abstraction.
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  selection,
  loading = false,
  refreshing = false,
  refreshingLabel,
  empty,
  onRowClick,
  rowAttributes,
  spotlightRows = false,
  className,
  sorter,
  sortFallback,
  onSortChange,
  expandedRow,
  expandOnHover = false,
  rowClickable = false,
  expandAiPrefix,
}: TableProps<T>): React.ReactElement {
  const allKeys = rows.map((row, index) => rowKey(row, index));
  const selected = new Set(selection?.selectedKeys ?? []);
  const selectableKeys = selection
    ? rows.filter((row) => selection.isRowSelectable?.(row) ?? true).map((row, index) => rowKey(row, index))
    : [];
  const allSelected = selectableKeys.length > 0 && selectableKeys.every((key) => selected.has(key));
  const [expandedKeys, setExpandedKeys] = React.useState<Set<string>>(new Set());

  const toggleAll = () => {
    if (!selection) return;
    if (allSelected) {
      selection.onChange(selection.selectedKeys.filter((key) => !selectableKeys.includes(key)));
    } else {
      selection.onChange([...new Set([...selection.selectedKeys, ...selectableKeys])]);
    }
  };

  const toggleOne = (key: string) => {
    if (!selection) return;
    selection.onChange(
      selected.has(key) ? selection.selectedKeys.filter((item) => item !== key) : [...selection.selectedKeys, key],
    );
  };

  /*
   * Three states: ascending -> descending -> back to the default order.
   *
   * The middle version stopped at two because a "no sort" step looked like a dead
   * control: every consumer sorts server-side and always sends a key, so reporting
   * `undefined` left them with nothing to send and the third click did nothing
   * visible. The third state exists, it just is not `undefined` — turning the column
   * off returns `sortFallback`, the order the page starts with.
   *
   * The fallback is only a distinct step when it differs from where the column
   * already is. A host whose default is `desc` on this very column would otherwise
   * have its first click ask for `desc` again: same value, no re-render, no request,
   * and the header reads as broken. When the fallback *is* the current state, the
   * cycle is just asc <-> desc.
   */
  const cycleSort = (key: string) => {
    if (!onSortChange) return;
    if (sorter?.key !== key) {
      onSortChange({ key, order: 'asc' });
      return;
    }
    if (sorter.order === 'asc') {
      onSortChange({ key, order: 'desc' });
      return;
    }
    const fallback = sortFallback ?? { key, order: 'asc' as const };
    // Asking for the state we are already in is a no-op the reader reads as a
    // dead control; advance to ascending instead.
    onSortChange(fallback.order === sorter.order && fallback.key === key ? { key, order: 'asc' } : fallback);
  };

  const toggleExpanded = (key: string) => {
    setExpandedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  /*
   * The hover preview, when the host opts in (`expandOnHover`).
   *
   * `hoverKey` remembers which row the hover opened, so a pointer leaving a row that the
   * reader expanded by clicking does not close it. A click on a hover-opened row keeps it
   * open (the pointer is necessarily still on the row when the click lands, so toggling
   * would close the row just clicked); a click on an open row that is not hover-owned
   * closes it, which is the ordinary toggle.
   *
   * No page passes `expandOnHover` today: the node detail's 容器组 tab tried it and
   * dropped it, because an expanding row moves the rows below the pointer.
   */
  const [hoverKey, setHoverKey] = React.useState<string | null>(null);
  const openRow = (key: string) => {
    setHoverKey(key);
    setExpandedKeys(new Set([key]));
  };
  const closeHovered = (key: string) => {
    if (hoverKey !== key) return;
    setHoverKey(null);
    setExpandedKeys((expanded) => {
      const next = new Set(expanded);
      next.delete(key);
      return next;
    });
  };
  /** A click on the row: promote a hover preview, otherwise toggle. */
  const clickRow = (key: string) => {
    if (hoverKey === key) {
      // Already open because the pointer is here; the click pins it.
      setHoverKey(null);
      return;
    }
    setHoverKey(null);
    toggleExpanded(key);
  };

  // One leading column for selection, one for the disclosure control. Both are
  // accounted for in the colspan of the empty and expanded rows.
  const leadingColumns = (selection ? 1 : 0) + (expandedRow ? 1 : 0);
  const columnCount = columns.length + leadingColumns;

  /*
   * Left offsets for the leading columns, in the order they render.
   *
   * Both are pinned: they are the row's identity controls, and a reader who has
   * scrolled to the far right of a wide table must still be able to select a row.
   * Their widths are literals in this file, so the offsets are constants rather than
   * measurements.
   */
  const disclosureLeft = 0;
  const selectionLeft = expandedRow ? 32 : 0;
  /** Where the first business column starts once the leading columns are pinned. */
  const firstColumnLeft = (expandedRow ? 32 : 0) + (selection ? 40 : 0);

  const sortIcon = (key: string) => {
    if (sorter?.key !== key) return <SortIcon direction="none" />;
    return <SortIcon direction={sorter.order} />;
  };

  return (
    <div
      className={cn(
        // `overscroll-x-contain` stops a horizontal swipe at the table edge from
        // triggering the browser's back gesture on mobile.
        'overflow-x-auto overscroll-x-contain rounded-ai-md border border-ai-line',
        // Positioning context for the refresh veil below.
        refreshing && 'relative',
        className,
      )}
      {...(refreshing ? { 'aria-busy': true, 'data-refreshing': 'true' } : {})}
    >
      {/*
        * `w-max` + `min-w-full` rather than `w-full`.
        *
        * `w-full` caps the table at the container's width, and with `table-layout: auto`
        * the browser then shrinks every column below its declared `width` — an eight
        * column node table squeezed 150px columns down to 129px and read as truncated
        * text rather than as a table that scrolls. `w-max` lets the table take the width
        * its columns ask for; `min-w-full` keeps a narrow table filling the container
        * so short lists do not collapse to the left.
        *
        * `overflow-visible` is load-bearing, not decoration. A `border-collapse` table
        * establishes a containing block for its sticky cells, so when something
        * upstream sets `overflow: hidden` on the table — Storybook's docs canvas does —
        * a pinned column positions against the table's own box and scrolls away with
        * it. The app never sets it, which is why the same component looked pinned on
        * the node list and unpinned in the docs.
        */}
      <table className="w-max min-w-full overflow-visible border-collapse text-sm text-ai-fg-secondary">
        {/*
         * No header when there is nothing to head. The old console renders an empty
         * card in that case, and a header row above "no data" reads as a table that
         * failed to load its rows rather than as a list that is legitimately empty.
         * Kept while loading: the skeleton rows sit under it, so removing it there
         * would make the table jump when data arrives.
         *
         * The exception is a header that carries a filter. Those are controls, and
         * dropping them when a filter matches nothing leaves the reader able to see
         * that they narrowed the list but not what they narrowed it by — the only way
         * back is the page-level "clear all", which is a bigger hammer than changing
         * one column.
         */}
        {loading || rows.length > 0 || columns.some((column) => column.filter) ? (
        <thead>
          <tr className="border-b border-ai-line bg-ai-th-bg">
            {expandedRow ? <th scope="col" className={cn('w-8 px-2 py-2', pinClasses('start', 'bg-ai-th-bg', disclosureLeft), 'z-30')} aria-label="展开" /> : null}
            {selection ? (
              <th scope="col" className={cn('w-10 px-3 py-2 text-ai-fg-muted', pinClasses('start', 'bg-ai-th-bg', selectionLeft), 'z-30')}>
                {/*
                 * The label supplies a 44px tap area on phones while the box
                 * itself stays 14px, so density on desktop is unchanged but a
                 * thumb can hit it. Below 44px, tapping selects the wrong row.
                 */}
                <label className="grid size-11 cursor-pointer place-items-center sm:size-auto">
                  <input
                    type="checkbox"
                    aria-label={selection.labels?.selectAll ?? '全选'}
                    checked={allSelected}
                    onChange={toggleAll}
                    className="size-3.5 shrink-0 accent-[rgb(var(--ai-accent))]"
                  />
                </label>
              </th>
            ) : null}
            {columns.map((column) => {
              const active = sorter?.key === column.key;
              const ariaSort = column.sortable
                ? active
                  ? sorter.order === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
                : undefined;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={ariaSort}
                  style={{ width: column.width }}
                  className={cn(
                    'whitespace-nowrap px-3 py-2 text-[11px] font-medium text-ai-fg-muted',
                    column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : 'text-left',
                    column.hideOnMobile && 'hidden sm:table-cell',
                    column.className,
                    // The header is above the pinned body cells so a scrolling column
                    // never paints over the heading.
                    column.pin ? cn(pinClasses(column.pin, 'bg-ai-th-bg', firstColumnLeft, true), 'z-30') : '',
                  )}
                >
                  {/*
                    * The title and the hint are siblings, not nested buttons.
                    *
                    * `sortable` puts the title inside a `<button>`; the hint needs its
                    * own control. Wrapping one in the other is invalid HTML and makes
                    * the click target ambiguous, so the pair is a flex row: the sort
                    * button covers the label, the hint button sits beside it.
                    */}
                  <span className="inline-flex items-center gap-1">
                    {column.sortable ? (
                      <button
                        type="button"
                        {...(column.sortAiId ? { 'data-ai-id': column.sortAiId } : {})}
                        onClick={() => cycleSort(column.key)}
                        className={cn(
                          /*
                           * The header cell is only as tall as its text, which leaves the
                           * sort control under the 44px touch minimum. Filling the cell's
                           * height on a touch viewport (`pointer-coarse`) gives a thumb a
                           * target without changing the row height on desktop.
                           *
                           * `cursor-pointer` is not inherited from the `<button>`: the
                           * browser's default for a button is `default`, so a sortable
                           * header looked like plain text until the pointer was already on
                           * it.
                           */
                          'inline-flex min-h-11 cursor-pointer items-center gap-1 transition-colors duration-ai-fast hover:text-ai-fg sm:min-h-0',
                          active && 'text-ai-accent',
                        )}
                      >
                        {column.title}
                        {sortIcon(column.key)}
                      </button>
                    ) : (
                      column.title
                    )}
                    {column.hint ? (
                      <Tooltip content={column.hint}>
                        {/*
                         * A button rather than a span with `title`: a tooltip that only
                         * appears on hover is unreachable by keyboard and by touch, and
                         * the hint is the only place the unit is written down.
                         */}
                        <button
                          type="button"
                          aria-label={column.hintLabel ?? (typeof column.hint === 'string' ? column.hint : undefined)}
                          /* 24px box (WCAG 2.5.8 floor): at size-4 (16px) the header hint was the
                             smallest pointer target on every list and failed the mobile sweep. */
                          className="grid size-6 cursor-pointer place-items-center rounded-full text-ai-fg-muted transition-colors duration-ai-fast hover:text-ai-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring"
                          // Without this the click also lands on the header's sort
                          // button in browsers that route the event up the tree.
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Icon name="information" size={12} />
                        </button>
                      </Tooltip>
                    ) : null}
                    {column.filter ? <span className="inline-flex">{column.filter}</span> : null}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        ) : null}
        <tbody>
          {loading ? (
            Array.from({ length: 3 }, (_, index) => (
              <tr key={`skeleton-${index}`} className="border-b border-ai-line last:border-b-0">
                {leadingColumns > 0
                  ? Array.from({ length: leadingColumns }, (_, cell) => (
                    <td key={cell} className={cn('px-3 py-2.5', pinClasses('start', 'bg-ai-surface-1', cell === 0 ? disclosureLeft : selectionLeft))} />
                  ))
                  : null}
                {columns.map((column) => (
                  <td key={column.key} className={cn('px-3 py-2.5', column.hideOnMobile && 'hidden sm:table-cell',
                    pinClasses(column.pin, 'bg-ai-surface-1', firstColumnLeft))}>
                    <div className="h-3 w-full animate-pulse rounded-ai-sm bg-ai-surface-3" />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columnCount} className="px-3 py-10 text-center text-xs text-ai-fg-muted">
                {empty ?? '暂无数据'}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => {
              const key = allKeys[index] ?? String(index);
              const isSelected = selected.has(key);
              const isExpanded = expandedKeys.has(key);
              return (
                <React.Fragment key={key}>
                  <tr
                    data-selected={isSelected ? 'true' : undefined}
                    data-expanded={expandedRow ? (isExpanded ? 'true' : 'false') : undefined}
                    onClick={(event) => {
                      if (onRowClick) { onRowClick(row); return; }
                      /*
                       * A row that opens its detail is the friendlier target, but a
                       * click on a link or a button inside it must keep doing what it
                       * looks like it does — the pod name, the IP's tooltip trigger,
                       * a row action. Those stop here; everything else toggles.
                       */
                      if (!expandedRow || !rowClickable) return;
                      const target = event.target as HTMLElement | null;
                      if (target?.closest('a, button, input, select, textarea, [role="button"], [role="link"]')) return;
                      clickRow(key);
                    }}
                    onMouseEnter={expandOnHover ? () => openRow(key) : undefined}
                    onMouseLeave={expandOnHover ? () => closeHovered(key) : undefined}
                    {...(rowAttributes ? rowAttributes(row) : {})}
                    className={cn(
                      'border-b border-ai-line transition-colors duration-ai-fast',
                      !isExpanded && 'last:border-b-0',
                      'hover:bg-ai-surface-2',
                      /*
                       * `spotlightRows` strengthens the hover state for short tables.
                       *
                       * Deliberately **not** `.ai-spotlight`: that class sets
                       * `position: relative`, and a positioned `<tr>` breaks
                       * `table-layout: auto` — the header and body columns stop lining
                       * up and every body cell shifts one column right. The first cell
                       * gets a left inset shadow instead, which needs no positioning
                       * context and cannot affect column widths.
                       */
                      spotlightRows && '[&>td:first-child]:shadow-[inset_2px_0_0_0_transparent] [&>td:first-child]:transition-shadow [&>td:first-child]:duration-ai-fast hover:[&>td:first-child]:shadow-[inset_2px_0_0_0_rgb(var(--ai-accent))]',
                      (onRowClick || (expandedRow && rowClickable)) && 'cursor-pointer',
                      isSelected && 'bg-ai-accent/5',
                      // An open row keeps the tinted surface while the pointer is
                      // elsewhere, so the reader can tell which row the detail belongs to.
                      isExpanded && 'bg-ai-surface-2',
                    )}
                  >
                    {expandedRow ? (
                      <td className={cn('px-2 py-2.5', pinClasses('start', 'bg-ai-surface-1', disclosureLeft))} onClick={(event) => event.stopPropagation()}>
                        <button
                          type="button"
                          aria-label={isExpanded ? '收起' : '展开'}
                          aria-expanded={isExpanded}
                          {...(expandAiPrefix ? { 'data-ai-id': `${expandAiPrefix}:${key}` } : {})}
                          onClick={() => toggleExpanded(key)}                          className="grid size-5 cursor-pointer place-items-center rounded-ai-sm text-ai-fg-muted transition-colors duration-ai-fast hover:bg-ai-surface-3 hover:text-ai-fg"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className={cn('size-3 transition-transform duration-ai-fast', isExpanded && 'rotate-90')}
                          >
                            <path d="m9 18 6-6-6-6" />
                          </svg>
                        </button>
                      </td>
                    ) : null}
                    {selection ? (
                      <td className={cn('px-3 py-2.5', pinClasses('start', 'bg-ai-surface-1', selectionLeft))} onClick={(event) => event.stopPropagation()}>
                        {selection.isRowSelectable?.(row) ?? true ? (
                          <label className="grid size-11 cursor-pointer place-items-center sm:size-auto">
                            <input
                              type="checkbox"
                              {...(selection.aiId ? { 'data-ai-id': `${selection.aiId}:${key}` } : {})}
                              aria-label={selection.labels?.row?.(index + 1) ?? `选择第 ${index + 1} 行`}
                              checked={isSelected}
                              onChange={() => toggleOne(key)}
                              className="size-3.5 shrink-0 accent-[rgb(var(--ai-accent))]"
                            />
                          </label>
                        ) : null}
                      </td>
                    ) : null}
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          'px-3 py-2.5 text-xs text-ai-fg-secondary',
                          column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : 'text-left',
                          column.hideOnMobile && 'hidden sm:table-cell',
                          column.className,
                          pinClasses(column.pin, 'bg-ai-surface-1', firstColumnLeft),
                        )}
                      >
                        {column.render ? column.render(row, index) : null}
                      </td>
                    ))}
                  </tr>
                  {expandedRow && isExpanded ? (
                    <tr className="border-b border-ai-line bg-ai-surface-2/40 last:border-b-0">
                      <td colSpan={columnCount} className="px-4 py-3">
                        {expandedRow(row)}
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
      {/*
        * Refresh veil: the rows stay readable and in place, dimmed just enough to
        * show they are being replaced, with a spinner that says the wait is active.
        * A skeleton screen here would blink the table and lose the reader's place.
        *
        * The veil itself is the shared `RefreshVeil`, so the chart panels and every
        * table look identical while refreshing — one implementation rather than two
        * copies that drift on tint, radius and z-index.
        */}
      {refreshing ? (
        <RefreshVeil aiId="table:refreshing" {...(refreshingLabel ? { label: refreshingLabel } : {})} />
      ) : null}
    </div>
  );
}

function SortIcon({ direction }: { direction: SortOrder | 'none' }): React.ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-2.5"
      data-direction={direction}
    >
      {direction === 'none' ? (
        <path d="m8 9 4-4 4 4M8 15l4 4 4-4" opacity="0.45" />
      ) : direction === 'asc' ? (
        <path d="m8 14 4-4 4 4" />
      ) : (
        <path d="m8 10 4 4 4-4" />
      )}
    </svg>
  );
}
