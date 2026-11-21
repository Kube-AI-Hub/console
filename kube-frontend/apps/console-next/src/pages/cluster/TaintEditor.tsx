import * as React from 'react';
import type { NodeTaint } from '@kube-ai-hub/api-client';
import { AutoComplete, Button, Icon, Input, Select, Tooltip, cn } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { UNSCHEDULABLE_TAINT, friendlyName } from './nodeLabels';
import { COMMON_TAINT_KEYS, COMMON_TAINT_VALUES, TAINT_EFFECTS, isControllerOwnedTaint, taintId, taintValueText } from './nodeTaints';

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
      /*
       * The help line under the value field, if there is anything true to say.
       *
       * A well-known key wins over the generic translation: it carries an instruction
       * (`uninitialized` needs `true`), which is more useful than restating the value
       * the reader just typed. When the key has no convention, a value with a readable
       * form still gets its line — `true` → 是 is the difference between a flag and a
       * word for someone who does not read taints daily.
       */
      const convention = COMMON_TAINT_VALUES[taint.key.trim()];
      const readableValue = taintValueText(taint.value);
      /*
       * A controller-owned key outranks both other hints: writing it is not a mistake
       * of wording, it is a write that will be reverted, and the reader needs to know
       * which control actually owns the outcome before they submit.
       */
      const controllerOwned = isControllerOwnedTaint(taint.key);
      const valueHint = controllerOwned
        ? taint.key.trim() === UNSCHEDULABLE_TAINT
          ? t('node.taints.ownedByCordon')
          : t('node.taints.ownedByController')
        : convention
          ? (taint.value === convention.value
              ? `${t('node.taints.valueConventional', { value: convention.value })}${readableValue ? `（${readableValue}）` : ''}`
              /* The empty case names both the string to type and what happens without
               * it: "缺少该值控制器不会匹配" alone leaves the reader to guess the value. */
              : `${t('node.taints.valueExpected', { value: convention.value })}${convention.note}`)
          : readableValue
            ? `${t('node.taints.valueReadable', { raw: taint.value, readable: readableValue })}`
            : '';
      const valueHintId = `${aiId}-value-hint-${index}`;
      return <div key={index} className="flex flex-wrap items-start gap-2" data-ai-id={`${aiId}:row:${index}`}
        data-ai-state={controllerOwned ? 'controller-owned' : undefined}>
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
            /* A taint key is a 40-character identifier; clearing it by backspace is the
             * wrong amount of work for "pick another one". Same clear control as the
             * search boxes. */
            clearLabel={t('node.taints.clearKey')} clearAiId={`${aiId}:key:${index}:clear`}
            onClear={() => patch(index, { key: '' })}
            /* The list is wider than the field: the raw key sits on its own line and a
             * 9-character column would wrap every suggestion. */
            contentClassName="w-80 min-w-80"
            filter={filterKey}
            onChange={(key) => patch(index, { key })} />
        </div>
        <div className="min-w-[8rem] flex-1">
          <Input className="w-full" disabled={disabled} value={taint.value}
            aria-label={t('node.taints.value')} placeholder={t('node.taints.valuePlaceholder')}
            {...(valueHint ? { 'aria-describedby': valueHintId } : {})}
            onChange={(event) => patch(index, { value: event.target.value })} />
          {/*
            * The value field's own line of help.
            *
            * Three cases the field alone cannot express: a controller-owned key whose
            * write will be reverted (a warning, not a tip), a well-known key whose
            * value must be a specific string (`uninitialized=true` silently does
            * nothing when the value is missing), and a value with a readable form
            * (`true` → 是). The last is shown under the field rather than replacing
            * what they typed, because the raw string is what gets written to the node.
            */}
          {valueHint ? <p id={valueHintId}
            className={cn('mt-1 text-[11px] leading-4', controllerOwned ? 'text-ai-warning' : 'text-ai-fg-muted')}
            role={controllerOwned ? 'alert' : undefined}
            data-ai-id={`${aiId}:value-hint:${index}`}>
            {valueHint}
          </p> : null}
        </div>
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
