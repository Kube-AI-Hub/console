import * as React from 'react';
import { AutoComplete, Button, Icon, Tooltip, cn } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import { COMMON_LABEL_VALUES, flagSuggestionText, friendlyName, COMMON_LABEL_KEYS } from './nodeLabels';

/**
 * Row editor for a node's label list.
 *
 * The same shape as `TaintEditor`, deliberately: both edit a map-shaped field of one
 * node, both are reached from the same metadata tab, and a reader who has edited
 * taints should not have to learn a second row layout. Key and value split the row
 * evenly — a label's value is as long as its key often enough (`nvidia.com/gpu.product`
 * / `NVIDIA-A100-SXM4-80GB`) that giving the key a fixed narrow column just pushes the
 * value into wrapping.
 *
 * Rows are keyed by index for the same reason as taints: a row's identity changes while
 * the reader types its key, and keying by content would remount the input and lose
 * focus on every keystroke.
 */
export function LabelEditor({ value, onChange, onDuplicateChange, disabled, aiId = 'node-labels' }: {
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  /**
   * Told whether the rows currently hold a duplicated key.
   *
   * The record this editor emits cannot express a duplicate — an object has one value
   * per key — so a caller that wants to refuse the write has to hear about it from the
   * rows. Without that, submitting two rows named `example.com/pool` writes one of them
   * and the reader's other value disappears without a word.
   */
  onDuplicateChange?: (hasDuplicate: boolean) => void;
  disabled?: boolean;
  /** Handle prefix, rendered on the editor and each row. */
  aiId?: string;
}): React.ReactElement {
  const t = useT();
  /*
   * Local rows, not the record, for the same reason `KeyValueControl` keeps them: a
   * blank key must survive long enough to be typed into. Emitting a record drops it.
   */
  const [rows, setRows] = React.useState<Array<[string, string]>>(() => Object.entries(value));
  const incomingKey = JSON.stringify(value);
  const lastIncoming = React.useRef(incomingKey);
  React.useEffect(() => {
    if (lastIncoming.current === incomingKey) return;
    lastIncoming.current = incomingKey;
    setRows(Object.entries(JSON.parse(incomingKey) as Record<string, string>));
  }, [incomingKey]);

  const emit = (next: Array<[string, string]>) => {
    setRows(next);
    const record: Record<string, string> = {};
    for (const [key, entryValue] of next) {
      if (key.trim() === '') continue;
      record[key] = entryValue;
    }
    lastIncoming.current = JSON.stringify(record);
    onChange(record);
  };

  const patch = (index: number, next: [string, string]) =>
    emit(visibleRows.map((row, position) => position === index ? next : row));

  const duplicateKeys = React.useMemo(() => {
    const seen = new Map<string, number>();
    for (const [key] of rows) seen.set(key, (seen.get(key) ?? 0) + 1);
    return new Set([...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key));
  }, [rows]);

  /*
   * Reported up on every change of the answer, not every render: the dialog uses it to
   * gate submit, and a callback in a dependency array that changes identity each render
   * would loop.
   */
  const hasDuplicate = duplicateKeys.size > 0;
  React.useEffect(() => { onDuplicateChange?.(hasDuplicate); }, [hasDuplicate, onDuplicateChange]);

  const keyOptions = React.useMemo(() => COMMON_LABEL_KEYS.map((key) => {
    const friendly = friendlyName(key);
    return {
      value: key,
      label: friendly ? <span className="flex flex-col gap-0.5">
        <span className="text-xs text-ai-fg">{friendly}</span>
        <span className="break-all font-ai-mono text-[11px] text-ai-fg-muted">{key}</span>
      </span> : <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary">{key}</span>,
    };
  }), []);
  const filterKey = React.useCallback((option: { value: string }, query: string) =>
    option.value.toLowerCase().includes(query)
    || (friendlyName(option.value) ?? '').toLowerCase().includes(query), []);

  /*
   * Value suggestions: the four spellings of a flag, each with its readable form.
   *
   * Most label values are an operator's own word and no list could hold them, so this
   * is a shortcut, not a constraint — the field stays free text. It exists because
   * `on`/`off` and `true`/`false` are the same idea spelled two ways depending on who
   * wrote the label, and the wrong spelling is written successfully and then silently
   * never matches the selector that reads it.
   */
  const valueOptions = React.useMemo(() => COMMON_LABEL_VALUES.map((option) => ({
    value: option,
    label: <span className="flex items-baseline gap-2">
      <span className="font-ai-mono text-[11px] text-ai-fg">{option}</span>
      <span className="text-[11px] text-ai-fg-muted">{flagSuggestionText(option, t)}</span>
    </span>,
  })), [t]);

  /*
   * An empty list still shows one row.
   *
   * Without it a node with no labels opens a dialog whose only control is 「添加标签」,
   * and the reader has to make a click before they can type anything — while the same
   * dialog on a node with labels opens straight into a field. The row is not part of
   * `value`: it contributes nothing until a key is typed, which `emit` already enforces.
   */
  const visibleRows: Array<[string, string]> = rows.length === 0 ? [['', '']] : rows;
  return <div className="flex flex-col gap-2" data-ai-id={`${aiId}:editor`}>
    {visibleRows.map(([key, entryValue], index) => {
      const duplicate = duplicateKeys.has(key) && key.trim() !== '';
      return <div key={index} className="flex flex-wrap items-start gap-2" data-ai-id={`${aiId}:row:${index}`}>
        <div className="min-w-[10rem] flex-1">
          {/*
            * The key suggests the labels Kubernetes writes, but stays free text: most
            * labels on a node are the platform's own (`node.kubesphere.io/...`,
            * `nvidia.com/...`) and an operator's (`example.com/pool`), neither of which
            * a closed list could hold.
            */}
          <AutoComplete value={key} options={keyOptions} {...(disabled === undefined ? {} : { disabled })}
            placeholder={t('node.labels.keyPlaceholder')} aria-label={t('node.labels.key')}
            {...(duplicate ? { 'aria-invalid': true } : {})}
            data-ai-id={`${aiId}:key:${index}`}
            clearLabel={t('node.labels.clearKey')} clearAiId={`${aiId}:key:${index}:clear`}
            onClear={() => patch(index, ['', entryValue])}
            /* The suggestion list carries the readable name above the raw key, so it
             * needs more room than a narrow column gives it. */
            contentClassName="w-80 min-w-80"
            filter={filterKey}
            onChange={(next) => patch(index, [next, entryValue])} />
        </div>
        <div className="min-w-[10rem] flex-1">
          {/*
            * A combobox, like the key field: the value stays free text (`training`,
            * `NVIDIA-A100-SXM4-80GB`), and the list only offers the flag spellings.
            *
            * `font-ai-mono` on the field, matching the metadata table: a label value is
            * a machine string, and the mono face is how the same value is drawn one tab
            * away.
            */}
          <AutoComplete value={entryValue} options={valueOptions} {...(disabled === undefined ? {} : { disabled })}
            className="w-full font-ai-mono text-[11px]"
            aria-label={t('node.labels.value')} placeholder={t('node.labels.valuePlaceholder')}
            data-ai-id={`${aiId}:value:${index}`}
            /* The suggestions are short, but the readable word beside each one needs
             * room; the field itself is only half the row. */
            contentClassName="w-48 min-w-48"
            onChange={(next) => patch(index, [key, next])} />
        </div>
        <Tooltip content={t('node.labels.remove')}>
          <Button variant="ghost" size="icon" disabled={disabled} aria-label={t('node.labels.remove')}
            onClick={() => emit(visibleRows.filter((_, position) => position !== index))}>
            <Icon name="trash" size={14} />
          </Button>
        </Tooltip>
        {duplicate ? <p role="alert" className={cn('w-full text-xs text-ai-danger')}>
          {t('node.labels.duplicateRow', { key })}
        </p> : null}
      </div>;
    })}
    <div>
      <Button variant="secondary" size="sm" disabled={disabled}
        data-ai-id={`${aiId}:add`}
        /* The placeholder row is already an empty row; adding a second one would show
         * two blank lines and a hint for a mistake the reader did not make. */
        onClick={() => emit([...(rows.length === 0 ? [] : rows), ['', '']])}>
        <Icon name="add" size={14} className="mr-1" />{t('node.labels.add')}
      </Button>
    </div>
    {visibleRows.some(([key]) => key.trim() === '') && rows.length > 0 ? <p className="text-xs text-ai-fg-muted">
      {t('node.labels.blankKey')}
    </p> : null}
  </div>;
}
