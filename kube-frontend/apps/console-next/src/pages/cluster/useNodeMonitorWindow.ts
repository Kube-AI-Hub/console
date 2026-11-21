import * as React from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { resolveRange, presetRange, type TimeRange } from '@kube-ai-hub/ui/charts';

/**
 * How often the node monitor moves its window forward.
 *
 * Thirty seconds, matching the cluster overview rather than the five seconds of
 * 集群监控. The node page asks for nineteen metrics in one request against a member
 * cluster reached through the agent; on mlu370 that read ranged from 0.1s to several
 * seconds. A five-second timer would stack reads on a slow link and re-download a
 * window that gained at most a third of a sample.
 */
export const NODE_MONITOR_INTERVAL_MS = 30_000;

/** The identity of the read a window describes: what the query key is built from. */
export interface NodeMonitorSpan {
  start: number;
  end: number;
  step: string;
  /** Bumped by every tick and every reader action; part of the query key. */
  tick: number;
}

export interface NodeMonitorWindow {
  /** The selection the reader made; the picker shows this, not the resolved span. */
  range: TimeRange;
  setRange: (next: TimeRange) => void;
  /** The absolute span the current request uses. */
  resolved: NodeMonitorSpan;
  /** Whether the timer is running. */
  auto: boolean;
  setAuto: (next: boolean) => void;
  /**
   * Whether auto refresh can run at all.
   *
   * A fixed span ends where it ends: re-reading it every thirty seconds asks the same
   * question and gets the same answer, and moving it would show minutes the reader did
   * not pick. So a custom range disables the timer rather than silently ignoring it.
   */
  autoAvailable: boolean;
  /** A **reader-initiated** refresh is in flight: the veil is drawn only for this. */
  manual: boolean;
  /** Start a reader-initiated refresh. */
  refresh: () => void;
}

/**
 * The node monitor's one window control.
 *
 * Nineteen charts with nineteen pickers is nineteen answers to "which period"; the
 * page owns one selection and every chart reads through it.
 *
 * The query key includes `resolved.tick`, so every tick and every reader action is a
 * new read rather than a `refetch()` racing a state update: a `refetch()` issued
 * before React applied the new window would read the *previous* span, and the new span
 * would then fetch again. One key, one request, and `placeholderData` on the query
 * keeps the previous curves on screen while it lands.
 *
 * Whether a read is in flight is read from the query cache rather than passed in: the
 * caller cannot hand the hook a flag that depends on the query the hook feeds.
 */
export function useNodeMonitorWindow(options: {
  cluster: string;
  node: string;
  /**
   * The selection, when the host owns it.
   *
   * The 监控 tab is unmounted when the reader looks at another tab, so a selection
   * held here would reset on every round trip. The host passes its own state in that
   * case; the drill-down on the status tab omits it and gets a local one.
   */
  range?: TimeRange;
  onRangeChange?: (next: TimeRange) => void;
  auto?: boolean;
  onAutoChange?: (next: boolean) => void;
  /**
   * The query-key prefix whose in-flight state this window watches.
   *
   * The hook needs to know whether a read is running to decide two things: whether to
   * skip a timer beat, and whether a reader's click should draw the veil. It used to
   * hard-code `node-trend`, which meant any other page reusing it — the GPU card's two
   * monitoring panels — never saw its own reads and therefore never veiled on refresh.
   */
  queryKeyPrefix?: string;
}): NodeMonitorWindow {
  const { cluster, node, range: controlledRange, onRangeChange, auto: controlledAuto, onAutoChange } = options;
  const [localRange, setLocalRange] = React.useState<TimeRange>(() => presetRange('1h'));
  const [localAuto, setLocalAuto] = React.useState(true);
  const range = controlledRange ?? localRange;
  const auto = controlledAuto ?? localAuto;
  const [visible, setVisible] = React.useState(() => document.visibilityState !== 'hidden');
  const [tick, setTick] = React.useState(() => Date.now());
  const [manualRequested, setManualRequested] = React.useState(false);

  const autoAvailable = range.kind === 'relative';

  /*
   * Any node-trend read for this node, whatever its shape or metric.
   *
   * The timer only needs "is something already running"; it does not care which
   * chart asked. The predicate matches the prefix the panel's keys share.
   */
  const fetching = useIsFetching({
    predicate: (query) => query.queryKey[0] === (options.queryKeyPrefix ?? 'node-trend')
      && query.queryKey[1] === cluster && query.queryKey[2] === node,
  }) > 0;
  /*
   * The interval closes over the render it was created in, so the flag is read
   * through a ref: putting `fetching` in the effect's dependencies would restart the
   * timer on every request and let a tick fire right after each settle.
   */
  const busy = React.useRef(fetching);
  busy.current = fetching;

  /*
   * Whether the veil is drawn.
   *
   * Two conditions, not one: the reader asked (a click set the intent) **and** a read
   * is actually in flight. Keying it on the intent alone left the veil up whenever the
   * fetch finished before React observed it start — a fast cache hit drew a spinner
   * over a plot that was already current. The intent is cleared as soon as the flag
   * settles, so a later auto tick cannot re-veil on a stale click.
   */
  const manual = manualRequested && fetching;

  /*
   * Clear the intent when the read settles.
   *
   * Keyed on the flag rather than on a promise: the panel starts the read by changing
   * the key, so "done" is only observable as the flag flipping back.
   */
  React.useEffect(() => {
    if (!fetching) setManualRequested(false);
  }, [fetching]);
  /*
   * A ceiling for the case the flag never flips — an aborted read whose replacement
   * fails before the first byte. Without it a veil could stay on for ever.
   */
  React.useEffect(() => {
    if (!manualRequested) return undefined;
    const timer = globalThis.setTimeout(() => setManualRequested(false), 8_000);
    return () => globalThis.clearTimeout(timer);
  }, [manualRequested]);

  const setRange = React.useCallback((next: TimeRange) => {
    setLocalRange(next);
    onRangeChange?.(next);
    setTick(Date.now());
  }, [onRangeChange]);

  const setAuto = React.useCallback((next: boolean) => {
    setLocalAuto(next);
    onAutoChange?.(next);
    // Resuming is a reader action: read now rather than waiting out the interval.
    if (next) setTick(Date.now());
  }, [onAutoChange]);

  const refresh = React.useCallback(() => {
    setManualRequested(true);
    setTick(Date.now());
  }, []);

  /*
   * A fixed span disables the timer. Turning it off here — rather than only disabling
   * the button — keeps the state honest: switching back to a rolling preset must not
   * resume a timer the reader never re-enabled.
   */
  React.useEffect(() => {
    if (autoAvailable) return;
    setLocalAuto(false);
    onAutoChange?.(false);
  }, [autoAvailable, onAutoChange]);

  /*
   * Pause while the tab is hidden, and catch up on return.
   *
   * A background tab polling a member cluster's Prometheus is pure cost; the reader is
   * looking at another page. Returning is the moment they want current data, so it
   * re-reads immediately instead of waiting out the rest of the interval.
   */
  React.useEffect(() => {
    const changed = (): void => {
      const next = document.visibilityState !== 'hidden';
      setVisible(next);
      if (next && auto && autoAvailable) setTick(Date.now());
    };
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, [auto, autoAvailable]);

  React.useEffect(() => {
    if (!auto || !visible || !autoAvailable) return undefined;
    const timer = globalThis.setInterval(() => {
      // Skip a tick while the previous read is still in flight: a new key would abort
      // it and start over, which on a slow link means it never finishes.
      if (busy.current) return;
      setTick(Date.now());
    }, NODE_MONITOR_INTERVAL_MS);
    return () => globalThis.clearInterval(timer);
  }, [auto, visible, autoAvailable]);

  /*
   * Re-resolve the rolling window on every tick.
   *
   * `resolveRange` reads the clock; without `tick` in the dependency list the window
   * would be pinned to the instant the page mounted and every tick would re-query the
   * same frozen minutes. A fixed span is unaffected by design.
   */
  const resolved = React.useMemo(() => {
    const span = resolveRange(range);
    return { start: span.start, end: span.end, step: span.step, tick };
  }, [range, tick]);

  return { range, setRange, resolved, auto, setAuto, autoAvailable, manual, refresh };
}
