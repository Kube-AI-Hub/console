import * as React from 'react';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { Button, Icon } from '@kube-ai-hub/ui';
import { TimeRangePicker, rangePresets, type TimeRangePickerLabels } from '@kube-ai-hub/ui/charts';
import { useT } from '@/i18n';
import { chartPanelLabels } from './OverviewResourcePanel';
import type { NodeMonitorWindow } from './useNodeMonitorWindow';

/**
 * The node monitor's one set of controls.
 *
 * Nineteen charts do not get nineteen window pickers and nineteen refresh buttons: the
 * page owns one selection, and the toolbar is where it lives. The alternative — what
 * the panel used to do with seven charts — gave every plot its own period, so a reader
 * comparing GPU power against load had to check that two pickers agreed.
 *
 * The shape follows the cluster overview's header, because these are the same two
 * actions: a period, a pause/resume for the timer, and a 刷新. The label is the verb —
 * 暂停 while running, 继续 while paused — so a click is never a guess.
 *
 * `sticky` is deliberate: nineteen charts are taller than any viewport, and a reader
 * who scrolls to the RDMA group must still be able to stop the window from moving.
 */
export function NodeMonitorToolbar({ window, aiPrefix }: {
  window: NodeMonitorWindow;
  /** Handle prefix, e.g. `node-detail:monitor`. Child ids derive from it. */
  aiPrefix: string;
}): React.ReactElement {
  const t = useT();
  const labels = React.useMemo(() => chartPanelLabels(t), [t]);

  /*
   * The picker needs the full label set; the shared one already carries the presets,
   * the custom-range copy and the step wording, so this only adds nothing — it reuses
   * it verbatim. A second copy of these strings is how two pages end up calling the
   * same period by two names.
   */
  const pickerLabels: TimeRangePickerLabels = labels;

  return (
    <div
      className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-1.5 rounded-ai-md bg-ai-bg/85 px-1 py-2 backdrop-blur-sm"
      data-ai-id={`${aiPrefix}:toolbar`}
      role="toolbar"
      aria-label={t('node.monitor.controls')}
    >
      <TimeRangePicker
        value={window.range}
        onChange={window.setRange}
        presets={rangePresets((key) => t(`cluster.monitor.range.${key}` as 'cluster.monitor.range.1h'))}
        labels={pickerLabels}
        aiId={`${aiPrefix}:range`}
      />
      {/*
        * A fixed span cannot auto-refresh, so the button is disabled rather than
        * absent: an absent control reads as "this page has no auto refresh", while a
        * disabled one with a tooltip says why it cannot run right now.
        */}
      <Button
        size="sm"
        variant="ghost"
        disabled={!window.autoAvailable}
        aria-pressed={window.auto}
        aria-label={t(window.auto ? 'node.monitor.autoPauseLabel' : 'node.monitor.autoResumeLabel')}
        title={window.autoAvailable
          ? t(window.auto ? 'node.monitor.autoPauseLabel' : 'node.monitor.autoResumeLabel')
          : t('node.monitor.autoFixedHint')}
        {...actionProps(`${aiPrefix}:auto-refresh`)}
        onClick={() => window.setAuto(!window.auto)}
      >
        <Icon name={window.auto ? 'pause' : 'start'} />
        {t(window.auto ? 'cluster.monitor.autoPause' : 'cluster.monitor.autoResume')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        loading={window.manual}
        aria-label={labels.refresh}
        title={labels.refresh}
        {...actionProps(`${aiPrefix}:refresh`)}
        onClick={window.refresh}
      >
        {!window.manual ? <Icon name="refresh" /> : null}
        {labels.refresh}
      </Button>
      {/*
        * The explanation sits beside the controls rather than in a tooltip only: a
        * disabled button whose reason is reachable only by hover is a dead end for a
        * reader who cannot use a pointer.
        */}
      {window.autoAvailable ? null : (
        <span className="text-[11px] text-ai-fg-muted" data-ai-id={`${aiPrefix}:auto-fixed-hint`}>
          {t('node.monitor.autoFixedHint')}
        </span>
      )}
    </div>
  );
}
