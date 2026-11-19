import * as React from 'react';
import type { NodeDetail } from '@kube-ai-hub/api-client';
import { Badge, Icon, Tooltip, type IconName } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { formatTimestamp } from '@/lib/time';
import { conditionTone } from './nodeDetailModel';
import { timeOffsets, useNodesTime } from './nodeListQueries';

/**
 * The glyph for each condition, following the old console's `NODE_CONDITION_ICONS`.
 *
 * A condition name is a phrase ("NetworkUnavailable"), and a grid of six of them is a
 * wall of text; the mark is what lets a reader find the one that is not normal. The
 * mapping is kept identical to the old console so the same node looks the same in
 * both, with `Ready` using the template glyph it uses there.
 */
const CONDITION_ICONS: Record<string, IconName> = {
  Ready: 'templet',
  OutOfDisk: 'storage',
  PIDPressure: 'pie-chart',
  MemoryPressure: 'memory',
  DiskPressure: 'storage',
  NetworkUnavailable: 'earth',
  ConfigOK: 'record',
  KubeletReady: 'cluster',
};

export function NodeHealthPanel({ node, cluster }: { node: NodeDetail; cluster: string }): React.ReactElement {
  const t = useT();
  const time = useNodesTime(cluster);
  const clock = timeOffsets(time.data ?? {})[node.name];
  const clockSeconds = time.data?.[node.name]?.node_time_seconds;
  const clockDate = clockSeconds === undefined ? undefined : new Date(clockSeconds * 1000);
  const clockText = clockDate && Number.isFinite(clockDate.getTime()) ? formatTimestamp(clockDate.toISOString()) : '-';
  const keys: Record<string, string> = {
    Ready: 'node.condition.ready', MemoryPressure: 'node.condition.memory',
    DiskPressure: 'node.condition.disk', PIDPressure: 'node.condition.pid', NetworkUnavailable: 'node.condition.network',
  };
  /*
   * What each condition actually measures, in one sentence.
   *
   * A badge saying 正常 does not tell a reader *what* is normal; "the node's remaining
   * memory is above the eviction threshold" does. The wording follows the old
   * console's `NODE_*_DESC` strings.
   */
  const descriptions: Record<string, string> = {
    Ready: t('node.condition.readyDesc'), MemoryPressure: t('node.condition.memoryDesc'),
    DiskPressure: t('node.condition.diskDesc'), PIDPressure: t('node.condition.pidDesc'),
    NetworkUnavailable: t('node.condition.networkDesc'),
  };
  return <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:conditions">
    <h2 className="mb-3 text-sm font-semibold">{t('node.detail.conditions')}</h2>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {node.conditions.map((condition) => {
        const tone = conditionTone(condition);
        const label = keys[condition.type] ? t(keys[condition.type] as never) : condition.type;
        const description = descriptions[condition.type];
        /*
         * The tooltip wraps the whole card, not just the glyph.
         *
         * A condition card reads as one fact — mark, name, status, reason, timestamp —
         * and a reader who wants to know what "内存压力" measures points at the phrase,
         * not at the icon beside it. Restricting the hover target to a 32px square also
         * made the tooltip hard to find: the icon looks decorative, so nothing suggests
         * it is interactive.
         *
         * The cursor stays default: the card is a readout that happens to explain
         * itself, not a control, and `cursor-help` read as "click me" to most people.
         */
        return <Tooltip key={condition.type} content={
          <span className="flex max-w-64 flex-col gap-0.5" data-ai-id={`node-detail:condition-tip:${condition.type}`}>
            <span className="font-medium">{label}</span>
            {description ? <span className="opacity-90">{description}</span> : null}
            <span className="opacity-70">{condition.reason || condition.status}</span>
            <span className="opacity-70">{`${t('node.health.heartbeat')}: ${formatTimestamp(condition.lastHeartbeatTime)}`}</span>
          </span>
        }>
          {/*
            * `items-center` rather than `items-start`: the mark sits against a block of
            * three text lines, and top-aligning it left the icon hanging above the
            * visual centre of the card.
            */}
          <div className="ai-spotlight flex items-center gap-3 rounded-ai-md border border-ai-line p-3 transition-colors duration-ai-fast hover:bg-ai-surface-2"
            data-ai-id={`node-detail:condition:${condition.type}`} data-ai-tone={tone}>
            <span className="grid size-10 shrink-0 place-items-center rounded-ai-sm text-ai-fg-secondary"
              data-ai-id={`node-detail:condition-icon:${condition.type}`}>
              <Icon name={CONDITION_ICONS[condition.type] ?? 'record'} size={32} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium">{label}</span>
                <Badge tone={tone}>{tone === 'neutral' ? condition.status || t('node.list.unknown') : t(tone === 'success' ? 'node.health.normal' : 'node.health.abnormal')}</Badge>
              </div>
              <p className="mt-2 truncate text-[11px] text-ai-fg-secondary">{condition.reason || condition.status}</p>
              <p className="mt-1 text-[10px] text-ai-fg-muted">
                {formatTimestamp(condition.lastTransitionTime)}
              </p>
            </div>
          </div>
        </Tooltip>;
      })}
      <div className="ai-spotlight flex items-start gap-3 rounded-ai-md border border-ai-line p-3 transition-colors duration-ai-fast hover:bg-ai-surface-2" data-ai-id="node-detail:ntp">
        <span className="grid size-10 shrink-0 place-items-center rounded-ai-sm text-ai-fg-secondary">
          <Icon name="clock" size={32} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium">{t('node.list.ntp')}</span>
            <Badge tone={clock?.synced === true ? 'success' : clock?.synced === false ? 'warning' : 'neutral'}>
              {t(clock?.synced === true ? 'node.list.synced' : clock?.synced === false ? 'node.list.notSynced' : 'node.list.unknown')}
            </Badge>
          </div>
          <p className={`mt-2 text-xs tabular-nums ${Math.abs(clock?.offset ?? 0) >= 120 ? 'text-ai-danger' : Math.abs(clock?.offset ?? 0) >= 30 ? 'text-ai-warning' : 'text-ai-fg-secondary'}`}>
            {clock?.offset === undefined ? '-' : `${clock.offset > 0 ? '+' : ''}${clock.offset}s`}
          </p>
          <p className="mt-1 text-[10px] text-ai-fg-secondary">{clockText}</p>
        </div>
      </div>
    </div>
    {clock?.offset !== undefined && Math.abs(clock.offset) >= 120 ?
      <p role="alert" className="mt-3 text-xs text-ai-danger">{t('node.list.timeWarning')}</p> : null}
    {time.isError ? <p className="mt-2 text-xs text-ai-warning">{t('node.list.metricsUnavailable')}</p> : null}
  </section>;
}
