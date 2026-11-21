import * as React from 'react';
import { MonitorControls } from './MonitorControls';
import type { NodeMonitorWindow } from './useNodeMonitorWindow';

/**
 * The node monitor's one set of controls, as a sticky bar above its charts.
 *
 * Kept as a named wrapper rather than deleted: the two tabs that hold many plots want
 * the bar shape and nothing else, and naming it here says so at the call site. The
 * buttons themselves live in `MonitorControls`, so a page with a single plot gets the
 * same three controls in the same order without a second implementation.
 *
 * `sticky` is deliberate: nineteen charts are taller than any viewport, and a reader
 * who scrolls to the RDMA group must still be able to stop the window from moving.
 */
export function NodeMonitorToolbar({ window, aiPrefix }: {
  window: NodeMonitorWindow;
  /** Handle prefix, e.g. `node-detail:monitor`. Child ids derive from it. */
  aiPrefix: string;
}): React.ReactElement {
  return <MonitorControls window={window} aiPrefix={aiPrefix} layout="bar" />;
}
