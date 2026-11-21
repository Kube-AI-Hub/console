import { createFileRoute, redirect } from '@tanstack/react-router';
import type { NodeRankMetric } from '@kube-ai-hub/api-client';

/**
 * `…/clusters/$cluster/node-usage` — a bookmark from before the tab came back.
 *
 * 资源用量排行 is the old console's sixth 集群状态 page, so it belongs to 集群监控 as a tab,
 * not to a sidebar entry of its own. Keeping both meant two navigation entries rendering the
 * same NodeRankingPanel — the constitution's 「一个动作一个入口」, broken by an addition
 * (the tab returned) whose subtraction (the page) never happened.
 *
 * The path stays as a redirect rather than 404: it shipped, people have it in bookmarks and
 * in the docs of the batches that built it.
 *
 * `?metric=` is carried across: the monitor accepts it for the ranking tab, so a link to
 * "the memory ranking" still opens the memory ranking.
 */
export const Route = createFileRoute('/kube-frontend/clusters/$cluster/node-usage/')({
  beforeLoad: ({ params, search }) => {
    const metric = (search as { metric?: NodeRankMetric }).metric;
    throw redirect({
      to: '/kube-frontend/clusters/$cluster/monitor',
      params: { cluster: params.cluster },
      search: metric ? { tab: 'ranking', metric } : { tab: 'ranking' },
      replace: true,
    });
  },
});
