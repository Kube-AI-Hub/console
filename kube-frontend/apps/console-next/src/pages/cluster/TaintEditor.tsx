import * as React from 'react';
import type { NodeTaint } from '@kube-ai-hub/api-client';
import { AutoComplete, Button, Icon, Input, Select, Tooltip } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { friendlyName } from './nodeLabels';
import { COMMON_TAINT_KEYS, TAINT_EFFECTS, taintId } from './nodeTaints';

/**
 * Row editor for a taint list.
 *
 * The detail dialog edits taints as YAML because it is replacing one object's whole
 * array and the reader may want to paste one. Bulk editing is different: the same
 * operation is repeated across nodes, so the control has to make "which row am I
 * changing" obvious and must not require the reader to hand-write YAML N times.
 *
 * Rows are keyed by index, not by `key`+`effect`: a row's identity changes while the
 * reader types its key, and keying by content would remount the input and lose focus
 * on every keystroke.
 */
export function TaintEditor({ value, onChange, disabled, aiId = 'node-taints' }: {
  value: NodeTaint[];
  onChange: (next: NodeTaint[]) => void;
  disabled?: boolean;
  /**
   * Handle prefix, rendered on the editor and each row.
   *
   * The bulk dialog shows one editor per node, so a page-level handle is ambiguous:
   * `[data-ai-id="node-taints:row:0"]` matches once per node. A caller that renders
   * several passes its own prefix, and automation can address one node's list.
   */
  aiId?: string;
}): React.ReactElement {
  const t = useT();
  const effects = TAINT_EFFECTS.map((effect) => ({ value: effect, label: t(`node.taints.effect.${effect}`) }));
  /*
   * `可读名称 (原始 key)` per suggestion, with the raw key kept as the option value so
   * picking one writes exactly that key.
   *
   * A key with no readable name (a future Kubernetes taint) still appears, showing
   * the raw key alone — a suggestion list that silently omits it would be worse than
   * one that shows an unfamiliar string.
   */
  const keyOptions = React.useMemo(() => COMMON_TAINT_KEYS.map((key) => {
    const friendly = friendlyName(key);
    return {
      value: key,
      label: friendly ? <span className="flex flex-col gap-0.5">
        <span className="text-xs text-ai-fg">{friendly}</span>
        <span className="break-all font-ai-mono text-[11px] text-ai-fg-muted">{key}</span>
      </span> : <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary">{key}</span>,
    };
  }), []);
  /*
   * Match the readable name as well as the key.
   *
   * The list shows 「内存压力」 above `node.kubernetes.io/memory-pressure`, so a reader
   * who reads the Chinese and types it must find the entry. The default filter only
   * looks at the value and would answer 「无匹配项」 for a word the list is displaying.
   */
  const filterKey = React.useCallback((option: { value: string }, query: string) =>
    option.value.toLowerCase().includes(query)
    || (friendlyName(option.value) ?? '').toLowerCase().includes(query), []);
  const duplicateIds = React.useMemo(() => {
    const seen = new Map<string, number>();
    for (const taint of value) seen.set(taintId(taint), (seen.get(taintId(taint)) ?? 0) + 1);
    return new Set([...seen.entries()].filter(([, count]) => count > 1).map(([id]) => id));
  }, [value]);

  const patch = (index: number, next: Partial<NodeTaint>) =>
    onChange(value.map((taint, position) => position === index ? { ...taint, ...next } : taint));

  return <div className="flex flex-col gap-2" data-ai-id={`${aiId}:editor`}>
    {value.length === 0 ? <p className="text-xs text-ai-fg-muted">{t('node.taints.none')}</p> : null}
    {value.map((taint, index) => {
      const duplicate = duplicateIds.has(taintId(taint));
      return <div key={index} className="flex flex-wrap items-start gap-2" data-ai-id={`${aiId}:row:${index}`}>
        <div className="min-w-[8rem] flex-1">
          {/*
            * A combobox, not a Select: a taint key is free text (`dedicated`,
            * `example.com/maintenance`), and a select would make the common case
            * untypeable. The list is a shortcut for the keys Kubernetes writes, not a
            * constraint.
            */}
          <AutoComplete value={taint.key} options={keyOptions} {...(disabled === undefined ? {} : { disabled })}
            placeholder={t('node.taints.keyPlaceholder')} aria-label={t('node.taints.key')}
            {...(duplicate ? { 'aria-invalid': true } : {})}
            data-ai-id={`${aiId}:key:${index}`}
            /* The list is wider than the field: the raw key sits on its own line and a
             * 9-character column would wrap every suggestion. */
            contentClassName="w-80 min-w-80"
            filter={filterKey}
            onChange={(key) => patch(index, { key })} />
        </div>
        <Input className="min-w-[8rem] flex-1" disabled={disabled} value={taint.value}
          aria-label={t('node.taints.value')} placeholder={t('node.taints.valuePlaceholder')}
          onChange={(event) => patch(index, { value: event.target.value })} />
        {/*
          * `w-56`, not `w-44`: 「尽量不调度（软性限制）」 is the longest effect label and
          * needs ~190px. At 176px it wrapped to two lines, which made every row of the
          * taint editor taller than the row above it.
          */}
        <div className="w-56 shrink-0">
          <Select value={taint.effect} options={effects} {...(disabled === undefined ? {} : { disabled })}
            aria-label={t('node.taints.effect')} data-ai-id={`${aiId}:effect:${index}`}
            onValueChange={(effect) => patch(index, { effect })} />
        </div>
        <Tooltip content={t('node.taints.remove')}>
          <Button variant="ghost" size="icon" disabled={disabled} aria-label={t('node.taints.remove')}
            onClick={() => onChange(value.filter((_, position) => position !== index))}>
            <Icon name="trash" size={14} />
          </Button>
        </Tooltip>
        {duplicate ? <p role="alert" className="w-full text-xs text-ai-danger">
          {t('node.taints.duplicateRow', { taint: taintId(taint) })}</p> : null}
      </div>;
    })}
    <div>
      <Button variant="secondary" size="sm" disabled={disabled}
        data-ai-id={`${aiId}:add`}
        onClick={() => onChange([...value, { key: '', value: '', effect: 'NoSchedule' }])}>
        <Icon name="add" size={14} className="mr-1" />{t('node.taints.add')}
      </Button>
    </div>
  </div>;
}
