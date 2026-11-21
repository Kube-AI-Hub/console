import * as React from 'react';
import { cn } from '../utils/cn';
import { Button } from '../primitives/Button';
import { Input, Textarea } from '../primitives/Input';
import { Select } from '../primitives/Select';
import { Checkbox, RadioGroup, Slider, Switch } from '../primitives/Toggles';
import { InputNumber } from '../primitives/InputNumber';
import { DatePicker } from '../primitives/DatePicker';
import { FormField } from '../primitives/FormField';
import { Tag } from '../primitives/Display';
import { getByPath, getFieldRenderer, setByPath } from './registry';
import { focusFirstInvalidField } from '../utils/focusFirstInvalid';

/* ---------------- Types ---------------- */

export interface FieldRule {
  /** Return an error message, or `null` when the value is valid. */
  validate?: (value: unknown, values: Record<string, unknown>) => string | null;
}

export interface FormFieldSchema {
  key: string;
  label: React.ReactNode;
  /** Built-in type; registered types take precedence when not built in. */
  type:
    | 'text'
    | 'password'
    | 'textarea'
    | 'number'
    | 'select'
    | 'radio'
    | 'checkbox'
    | 'switch'
    | 'slider'
    | 'date'
    | 'tags'
    | 'key-value'
    | string;
  required?: boolean;
  placeholder?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
  /** Span the full row of a multi-column layout. */
  wide?: boolean;
  /** Only render when this returns true. */
  visible?: (values: Record<string, unknown>) => boolean;
  options?: Array<{ value: string; label: string; disabled?: boolean }>;
  /** Numeric bounds for `number` / `slider`. */
  min?: number;
  max?: number;
  step?: number;
  rules?: FieldRule[];
}

/**
 * Field list plus layout.
 *
 * Not generic over the value shape: the schema is data, and every consumer
 * reads it through `Record<string, unknown>` paths. Typing it per form would
 * force casts at each `getByPath` without adding safety.
 */
export interface FormSchema {
  fields: FormFieldSchema[];
  layout?: { columns?: 1 | 2 | 3 };
  submit?: { label?: string; cancelLabel?: string };
}

export interface ResourceFormProps<TValues extends Record<string, unknown>> {
  schema: FormSchema;
  /** Controlled values; omit for uncontrolled internal state. */
  values?: TValues;
  defaultValues?: TValues;
  onChange?: (values: TValues) => void;
  onSubmit: (values: TValues) => void | Promise<void>;
  onCancel?: () => void;
  submitting?: boolean;
  className?: string;
  /**
   * Turn a failed submit into a sentence.
   *
   * Defaults to the error's own message, which for upstream API failures is often the
   * bare HTTP reason ("Conflict"). A caller that knows what it is creating can say
   * "a user with that name already exists" instead — ai-kit has no locales, so the
   * caller is the only one who can phrase it.
   */
  describeError?: (error: unknown) => string;
}

/* ---------------- Validation ---------------- */

export function validateField(
  field: FormFieldSchema,
  values: Record<string, unknown>,
): string | null {
  const value = getByPath(values, field.key);

  if (field.required) {
    const empty =
      value === undefined ||
      value === null ||
      value === '' ||
      (Array.isArray(value) && value.length === 0);
    if (empty) return `${typeof field.label === 'string' ? field.label : field.key} 不能为空`;
  }

  for (const rule of field.rules ?? []) {
    const message = rule.validate?.(value, values);
    if (message) return message;
  }

  return null;
}

export function validateForm(
  schema: Pick<FormSchema, 'fields'>,
  values: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of schema.fields) {
    if (field.visible && !field.visible(values)) continue;
    const message = validateField(field, values);
    if (message) errors[field.key] = message;
  }
  return errors;
}

/* ---------------- Field control ---------------- */

interface FieldControlProps {
  field: FormFieldSchema;
  id: string;
  value: unknown;
  values: Record<string, unknown>;
  invalid: boolean;
  onChange: (next: unknown) => void;
}

function FieldControl({ field, id, value, values, invalid, onChange }: FieldControlProps): React.ReactElement {
  const custom = getFieldRenderer(field.type);
  if (custom) {
    return (custom as unknown as (context: unknown) => React.ReactElement)({
      value,
      onChange,
      id,
      invalid,
      disabled: field.disabled ?? false,
      placeholder: field.placeholder,
    });
  }

  switch (field.type) {
    case 'password':
      return (
        <Input id={id} type="password" aria-invalid={invalid} disabled={field.disabled} placeholder={field.placeholder}
          value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />
      );
    case 'textarea':
      return (
        <Textarea id={id} aria-invalid={invalid} disabled={field.disabled} placeholder={field.placeholder}
          value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />
      );
    case 'number':
      return (
        <InputNumber id={id} aria-invalid={invalid} disabled={field.disabled} placeholder={field.placeholder}
          value={typeof value === 'number' ? value : null} min={field.min} max={field.max} step={field.step}
          onChange={onChange} />
      );
    case 'select':
      return (
        <Select id={id} aria-invalid={invalid} disabled={field.disabled} placeholder={field.placeholder}
          options={field.options ?? []} value={value === undefined || value === null ? undefined : String(value)}
          onValueChange={onChange} />
      );
    case 'radio':
      return (
        <RadioGroup options={field.options ?? []} value={String(value ?? '')} disabled={field.disabled}
          onValueChange={onChange} />
      );
    case 'checkbox':
      return (
        <Checkbox id={id} checked={Boolean(value)} disabled={field.disabled}
          onCheckedChange={onChange} />
      );
    case 'switch':
      return (
        <Switch id={id} checked={Boolean(value)} disabled={field.disabled} onCheckedChange={onChange} />
      );
    case 'slider':
      return (
        <Slider value={[typeof value === 'number' ? value : (field.min ?? 0)]} min={field.min} max={field.max}
          step={field.step} disabled={field.disabled}
          onValueChange={(next) => onChange(next[0] ?? 0)} />
      );
    case 'date':
      return (
        <DatePicker id={id} disabled={field.disabled} placeholder={field.placeholder}
          value={value === undefined || value === null ? undefined : String(value)} onChange={onChange} />
      );
    case 'tags':
      return <TagsControl id={id} value={Array.isArray(value) ? value.map(String) : []} disabled={field.disabled} onChange={onChange} />;
    case 'key-value':
      return <KeyValueControl id={id} value={value} disabled={field.disabled} onChange={onChange} />;
    default:
      return (
        <Input id={id} aria-invalid={invalid} disabled={field.disabled} placeholder={field.placeholder}
          value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} />
      );
  }
  // `values` is part of the contract for custom renderers that need siblings.
  void values;
}

/** Free-form string list, edited as removable tags plus an add input. */
function TagsControl({ id, value, disabled, onChange }: { id: string; value: string[]; disabled?: boolean; onChange: (next: string[]) => void }): React.ReactElement {
  const [draft, setDraft] = React.useState('');
  const add = () => {
    const text = draft.trim();
    if (!text || value.includes(text)) return;
    onChange([...value, text]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        <div className="flex flex-wrap gap-1">
          {value.map((item) => (
            <Tag key={item} onRemove={disabled ? undefined : () => onChange(value.filter((entry) => entry !== item))}>
              {item}
            </Tag>
          ))}
        </div>
      ) : null}
      <Input
        id={id}
        disabled={disabled}
        value={draft}
        placeholder="输入后回车添加"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            add();
          }
        }}
      />
    </div>
  );
}

/**
 * Editable key/value pairs, used for labels and annotations.
 *
 * Every existing row is editable, not just deletable. The first version rendered the
 * key and value as read-only `<span>`s, so "change a label's value" was only possible
 * by deleting the row and retyping it — which the reader experiences as "this dialog
 * cannot edit labels".
 *
 * The rows are held as an *ordered list*, not re-derived from the record on every
 * keystroke. Deriving them meant clearing a key produced a `''` entry, which the next
 * render collapsed — the row the reader was editing disappeared mid-edit. The record is
 * only what gets reported upward; the list is what the reader sees.
 */
function KeyValueControl({ id, value, disabled, onChange }: { id: string; value: unknown; disabled?: boolean; onChange: (next: Record<string, string>) => void }): React.ReactElement {
  const incoming = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, string>) : {};
  /*
   * `rows` is local state, synced from `value` only when the record changes *from the
   * outside* (a refetch, or the parent resetting the form). Comparing the serialized
   * form is enough here: these are flat string maps.
   */
  const [rows, setRows] = React.useState<Array<[string, string]>>(() => Object.entries(incoming));
  const incomingKey = JSON.stringify(incoming);
  const lastIncoming = React.useRef(incomingKey);
  React.useEffect(() => {
    if (lastIncoming.current === incomingKey) return;
    lastIncoming.current = incomingKey;
    setRows(Object.entries(JSON.parse(incomingKey) as Record<string, string>));
  }, [incomingKey]);

  const [draftKey, setDraftKey] = React.useState('');
  const [draftValue, setDraftValue] = React.useState('');

  /** Report the list upward as a record; a blank key is skipped rather than emitted. */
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

  const add = () => {
    const key = draftKey.trim();
    if (!key) return;
    emit([...rows, [key, draftValue]]);
    setDraftKey('');
    setDraftValue('');
  };

  /** True when another row already owns this key, which the API would reject. */
  const isDuplicate = (index: number, key: string) =>
    key !== '' && rows.some(([entryKey], position) => position !== index && entryKey === key);

  return (
    <div className="flex flex-col gap-2">
      {rows.map(([key, entryValue], index) => {
        const duplicate = isDuplicate(index, key);
        return (
          <div key={index} className="flex items-start gap-2" data-ai-row={key || `row-${index}`}>
            <Input className="min-w-0 flex-1 font-ai-mono text-[11px]" disabled={disabled} value={key}
              aria-label={`键 ${index + 1}`} aria-invalid={duplicate || undefined}
              onChange={(event) => emit(rows.map((row, position) => position === index ? [event.target.value, row[1]] : row))} />
            <Input className="min-w-0 flex-1 font-ai-mono text-[11px]" disabled={disabled} value={entryValue}
              aria-label={`值 ${index + 1}`}
              onChange={(event) => emit(rows.map((row, position) => position === index ? [row[0], event.target.value] : row))} />
            <Button variant="ghost" size="icon" aria-label={`删除 ${key}`} disabled={disabled}
              onClick={() => emit(rows.filter((_, position) => position !== index))}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-3.5">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </Button>
            {duplicate ? <p role="alert" className="w-full text-xs text-ai-danger">键 {key} 已存在。</p> : null}
          </div>
        );
      })}
      <div className="flex items-center gap-2">
        <Input id={id} className="flex-1" disabled={disabled} value={draftKey} placeholder="键"
          onChange={(event) => setDraftKey(event.target.value)} />
        <Input className="flex-1" disabled={disabled} value={draftValue} placeholder="值"
          onChange={(event) => setDraftValue(event.target.value)} />
        <Button variant="secondary" size="sm" disabled={disabled || !draftKey.trim()} onClick={add}>添加</Button>
      </div>
    </div>
  );
}

/* ---------------- Component ---------------- */

const columnClass: Record<1 | 2 | 3, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
};

export function ResourceForm<TValues extends Record<string, unknown>>({
  describeError,
  schema,
  values,
  defaultValues,
  onChange,
  onSubmit,
  onCancel,
  submitting = false,
  className,
}: ResourceFormProps<TValues>): React.ReactElement {
  const [internal, setInternal] = React.useState<TValues>((defaultValues ?? {}) as TValues);
  const current = (values ?? internal) as Record<string, unknown>;
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const [submitError, setSubmitError] = React.useState<string>('');

  const update = (key: string, next: unknown) => {
    const updated = setByPath(current, key, next);
    if (values === undefined) setInternal(updated as TValues);
    onChange?.(updated as TValues);
  };

  const formRef = React.useRef<HTMLFormElement>(null);

  const commit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError('');
    const nextErrors = validateForm(schema, current);
    setErrors(nextErrors);
    setTouched(Object.fromEntries(schema.fields.map((field) => [field.key, true])));
    if (Object.keys(nextErrors).length) {
      /*
       * Move the caret to the first field that failed.
       *
       * Without this a rejected submit looks like nothing happened whenever the
       * offending field is below the fold — the message is rendered but out of view.
       * The fields are rendered in schema order, so the first key in that order (not in
       * the object's key order) is the one nearest the top.
       *
       * The scroll/focus itself lives in `focusFirstInvalidField` so that hand-written
       * dialogs (which do not use this form) get the same behaviour from one
       * implementation instead of a second, drifting copy.
       */
      const firstInvalid = schema.fields.find((field) => nextErrors[field.key]);
      if (firstInvalid) {
        const id = `ai-field-${firstInvalid.key.replace(/\./g, '-')}`;
        focusFirstInvalidField(formRef.current, id);
      }
      return;
    }
    /*
     * A rejected submit is caught here, not left to become an unhandled rejection.
     *
     * Every caller passes `mutateAsync`, which throws on failure; without this the
     * dialog stays open with the user's input intact but shows nothing, and the only
     * trace is a console error. The message is surfaced above the submit row, and the
     * values are left in place so the user can fix and retry instead of retyping.
     */
    try {
      await onSubmit(current as TValues);
    } catch (error) {
      setSubmitError(describeError ? describeError(error) : error instanceof Error ? error.message : String(error));
    }
  };

  const columns = schema.layout?.columns ?? 2;

  return (
    <form ref={formRef} onSubmit={commit} noValidate className={cn('flex flex-col gap-4', className)}>
      <div className={cn('grid gap-4', columnClass[columns])}>
        {schema.fields.map((field) => {
          if (field.visible && !field.visible(current)) return null;
          const id = `ai-field-${field.key.replace(/\./g, '-')}`;
          const error = touched[field.key] ? errors[field.key] : undefined;
          return (
            <FormField
              key={field.key}
              htmlFor={id}
              fieldKey={field.key}
              label={field.label}
              required={field.required}
              hint={field.hint}
              error={error}
              className={cn(field.wide && columns > 1 && 'sm:col-span-2 lg:col-span-3')}
            >
              <FieldControl
                field={field}
                id={id}
                value={getByPath(current, field.key)}
                values={current}
                invalid={Boolean(error)}
                onChange={(next) => update(field.key, next)}
              />
            </FormField>
          );
        })}
      </div>

      {submitError ? (
        <p role="alert" data-ai-id="form:submit-error" className="rounded-ai-sm border border-ai-danger/40 bg-ai-danger/10 px-2 py-1.5 text-xs text-ai-danger">
          {submitError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
            {schema.submit?.cancelLabel ?? '取消'}
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={submitting}>
          {schema.submit?.label ?? '提交'}
        </Button>
      </div>
    </form>
  );
}
