import * as React from 'react';
import type { NodeRankMetric } from '@kube-ai-hub/api-client';
import { NodeRankingPanel } from './NodeRankingPanel';
import type { MonitorTabState } from './monitorTabs';

/**
 * 资源用量排行 — the old console's sixth 集群状态 page, kept as a **tab**.
 *
 * It used to be a sidebar entry of its own (`/node-usage`), so the same ranking had two
 * navigation entries — the constitution's 「一个动作一个入口」, broken by an addition (the
 * tab returned on 11-18) whose subtraction never happened. The entry is gone; the path
 * survives as a redirect into this tab because it shipped and people bookmarked it.
 *
 * `aiIdPrefix` keeps this mount's handles in the monitor's namespace, apart from the
 * overview's `preview` of the same panel — a different surface, not a second page.
 */
export function ClusterRankingTab({
  cluster,
  initialMetric,
  live,
  onStateChange,
}: {
  cluster: string;
  /** The metric to open on, from `?metric=`; the panel defaults to CPU utilisation. */
  initialMetric?: NodeRankMetric;
  /** The header's 自动刷新 switch; the ranking is a current-value read, so it polls. */
  live?: boolean;
  onStateChange?: (state: MonitorTabState) => void;
}): React.ReactElement {
  return (
    <section className="min-w-0" data-ai-id="cluster-monitor:ranking">
      <NodeRankingPanel
        cluster={cluster}
        aiIdPrefix="cluster-monitor:ranking:"
        {...(initialMetric ? { initialMetric } : {})}
        {...(live ? { live } : {})}
        {...(onStateChange ? { onStateChange } : {})}
      />
    </section>
  );
}
