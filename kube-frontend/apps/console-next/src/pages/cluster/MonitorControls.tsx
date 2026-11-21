import * as React from 'react';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { Button, Icon } from '@kube-ai-hub/ui';
import { TimeRangePicker, rangePresets, type TimeRangePickerLabels } from '@kube-ai-hub/ui/charts';
import { useT } from '@/i18n';
import { chartPanelLabels } from './OverviewResourcePanel';
import type { NodeMonitorWindow } from './useNodeMonitorWindow';

/**
 * The three window controls, in the order every monitoring surface uses.
 *
 * 自动刷新 → 刷新 → 时间范围. The order is not cosmetic: the first two re-read the
 * *current* window and the third changes which window that is, so reading left to right
 * goes from "same question again" to "a different question". Every page that shows a
 * plot uses this one component, so a reader who learns it on the node page can use it on
 * the GPU page without looking.
 *
 * Two shapes, chosen by the caller:
 *
 * - `inline` — the controls sit at the right end of a chart's own title row. Used when
 *   one plot owns its window (`ChartPanel`'s header, and the blocks that wrap it).
 * - `bar` — the controls sit in a row of their own above a group of plots, sticky so a
 *   long page keeps them reachable. Used by the pages whose tabs hold many charts.
 *
 * A fixed span cannot auto-refresh, so the button is disabled rather than absent: an
 * absent control reads as "this page has no auto refresh", while a disabled one with a
 * tooltip says why it cannot run right now.
 */
export interface MonitorControlsProps {
  window: NodeMonitorWindow;
  /** Handle prefix, e.g. `node-detail:monitor`. Child ids derive from it. */
  aiPrefix: string;
  /** `inline` sits in a title row; `bar` is its own sticky row. Defaults to `inline`. */
  layout?: 'inline' | 'bar';
  /**
   * Omit the auto-refresh button.
   *
   * Only for a host that cannot offer one at all (no rolling window to move). A host
   * whose timer is merely paused passes `autoAvailable` through the window instead —
   * that is a state, not a missing capability.
   */
  hideAutoRefresh?: boolean;
  /** Extra class names on the wrapper. */
  className?: string;
}

export function MonitorControls({
  window,
  aiPrefix,
  layout = 'inline',
  hideAutoRefresh = false,
  className,
}: MonitorControlsProps): React.ReactElement {
  const t = useT();
  const labels = React.useMemo(() => chartPanelLabels(t), [t]);
  /*
   * The picker needs the full label set; the shared one already carries the presets,
   * the custom-range copy and the step wording, so this reuses it verbatim. A second
   * copy of these strings is how two pages end up calling the same period by two names.
   */
  const pickerLabels: TimeRangePickerLabels = labels;
  return (
    <div
      className={[
        'flex flex-wrap items-center gap-1.5',
        layout === 'bar'
          ? 'sticky top-0 z-20 -mx-1 rounded-ai-md bg-ai-bg/85 px-1 py-2 backdrop-blur-sm'
          : '',
        className ?? '',
      ].filter(Boolean).join(' ')}
      data-ai-id={`${aiPrefix}:toolbar`}
      role="toolbar"
      aria-label={t('node.monitor.controls')}
    >
      {hideAutoRefresh ? null : (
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
      )}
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
      <TimeRangePicker
        value={window.range}
        onChange={window.setRange}
        presets={rangePresets((key) => t(`cluster.monitor.range.${key}` as 'cluster.monitor.range.1h'))}
        labels={pickerLabels}
        aiId={`${aiPrefix}:range`}
      />
      {/*
        * The explanation sits beside the controls rather than in a tooltip only: a
        * disabled button whose reason is reachable only by hover is a dead end for a
        * reader who cannot use a pointer.
        */}
      {!hideAutoRefresh && !window.autoAvailable ? (
        <span className="text-[11px] text-ai-fg-muted" data-ai-id={`${aiPrefix}:auto-fixed-hint`}>
          {t('node.monitor.autoFixedHint')}
        </span>
      ) : null}
    </div>
  );
}
