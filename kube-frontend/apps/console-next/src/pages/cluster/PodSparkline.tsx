import * as React from 'react';
import { TrendChart } from '@kube-ai-hub/ui';
import type { SeriesPoint } from '@kube-ai-hub/api-client';

/**
 * One row's trend, inside a table cell.
 *
 * The old console's pod card drew four 40px area charts under each reading
 * (`components/Cards/Pods/Item.jsx` → `TinyArea`), and the reading plus its curve is
 * the thing that made the card useful: a single number says a pod uses 0.4 cores, the
 * curve says whether that is a spike or a plateau.
 *
 * Two rules this wrapper exists to hold:
 *
 * 1. **No samples draws nothing.** The value cell beside it already says `-`; an empty
 *    plot would add a second, differently-worded way to say the same thing, and a flat
 *    line at zero would claim the pod was idle.
 * 2. **No axes, no readout.** A cell is 40px tall and ~140px wide; axes there would be
 *    unreadable, and the window is stated once by the tab's own control.
 */
export interface PodSparklineProps {
  /** Epoch milliseconds, matching `TrendChart`. */
  start: number;
  end: number;
  points: SeriesPoint[];
  /** Accessible name; the column header alone does not name the pod. */
  label: string;
  /** Stable handle, rendered as `data-ai-id`. */
  aiId: string;
}

export function PodSparkline({ start, end, points, label, aiId }: PodSparklineProps): React.ReactElement | null {
  // A series that exists but has no finite sample is "not reported", not "zero".
  if (points.length === 0) return null;
  return <TrendChart
    points={points}
    start={start}
    end={end}
    label={label}
    emptyText="-"
    height={40}
    area
    showAxes={false}
    className="mt-0.5 w-full text-ai-accent/70"
    data-ai-id={aiId}
  />;
}
