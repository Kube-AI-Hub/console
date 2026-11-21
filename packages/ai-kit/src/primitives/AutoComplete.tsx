import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '../utils/cn';
import { inputClassName } from './Input';
import { useScrollLockShield } from './useScrollLockShield';

/**
 * Text input with a suggestion list.
 *
 * Kept separate from `Select` on purpose: a select constrains the value to the
 * options, while this allows free text and merely suggests. console uses it for
 * namespace and image pickers where the list is a convenience, not a contract.
 *
 * Keyboard handling follows the combobox pattern (Arrow / Enter / Escape) and
 * the list is announced through `aria-activedescendant`, so the active option is
 * not lost for screen-reader users.
 */

export interface AutoCompleteProps {
  value?: string;
  onChange?: (value: string) => void;
  onSelect?: (value: string) => void;
  /** Suggestion list. Filtering is done here when `filter` is not supplied. */
  options: Array<{ value: string; label?: React.ReactNode; disabled?: boolean }>;
  /** Custom filter; defaults to a case-insensitive substring match. */
  filter?: (option: { value: string }, query: string) => boolean;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  /**
   * Extra classes for the suggestion popup.
   *
   * The popup defaults to the input's width. Options whose label carries two lines
   * (a readable name above the raw value) need more room than a narrow field, and
   * `Select` already exposes the same escape hatch for its list.
   */
  contentClassName?: string;
  emptyText?: string;
  /**
   * Render a clear button inside the field when it has a value.
   *
   * A combobox that only accepts typing leaves "remove what is here" as N backspaces,
   * and on a taint key that is a 40-character identifier. The button matches the one
   * `InputSearch` draws — same glyph, same place, same focus ring — so the two fields
   * read as one family.
   */
  clearLabel?: string;
  clearAiId?: string;
  onClear?: () => void;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  /** Stable automation handle, rendered on the input that acts as the combobox. */
  'data-ai-id'?: string;
}

export function AutoComplete({
  value: controlledValue,
  onChange,
  onSelect,
  options,
  filter,
  placeholder,
  disabled,
  id,
  className,
  contentClassName,
  emptyText = '无匹配项',
  clearLabel,
  clearAiId,
  onClear,
  ...aria
}: AutoCompleteProps): React.ReactElement {
  // Uncontrolled by default. A caller that passes `value` owns it; one that only
  // passes `onChange` still gets a working input, which is how console uses it.
  const [internalValue, setInternalValue] = React.useState('');
  const value = controlledValue ?? internalValue;
  const [open, setOpen] = React.useState(false);
  /**
   * The text typed since the list was opened, which is what filters it.
   *
   * Deliberately not the field's value: a field that already holds
   * `node.kubernetes.io/not-ready` would otherwise open a list filtered to that one
   * entry, so changing the key meant clearing it first — and a suggestion list that
   * hides every alternative is worse than no list. Reopening the field starts from
   * the full list; only what the reader types narrows it.
   */
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const listId = React.useId();
  /**
   * Pending "close on blur" timer.
   *
   * Closing is deferred so a click on an option lands before the list unmounts.
   * The timer has to be cancellable: re-focusing or re-clicking the input inside
   * that window used to let the stale timeout fire and shut the list the user
   * had just reopened.
   */
  const blurTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  /** Scroll shield for the suggestion popup; see `useScrollLockShield`. */
  const popupRef = useScrollLockShield<HTMLDivElement>();

  const cancelClose = () => {
    if (blurTimer.current) {
      clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
  };

  const openList = () => {
    cancelClose();
    setOpen(true);
  };

  const scheduleClose = () => {
    cancelClose();
    blurTimer.current = setTimeout(() => {
      blurTimer.current = null;
      setOpen(false);
      setQuery('');
    }, 120);
  };

  React.useEffect(() => cancelClose, []);

  /**
   * Clicking anywhere outside the field dismisses the list.
   *
   * Radix would normally handle this, but its outside-click detection cannot
   * tell the input apart from foreign clicks once the anchor is the input
   * itself — see the note on `onOpenChange`.
   */
  React.useEffect(() => {
    if (!open) return;
    /*
     * `pointerdown`, not `mousedown`: a Radix Select trigger prevents the default of
     * its own pointerdown, which suppresses the compatibility mousedown — so moving
     * from this list straight to a Select would leave both open.
     */
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && inputRef.current?.contains(target)) return;
      // The list itself lives in a portal, so a click on an option must not be
      // treated as "outside".
      if (target instanceof Element && target.closest('[data-ai-autocomplete-list]')) return;
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  const setValue = (next: string) => {
    if (controlledValue === undefined) setInternalValue(next);
    onChange?.(next);
  };

  const visible = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    const match = filter ?? ((option: { value: string }) => option.value.toLowerCase().includes(needle));
    return options.filter((option) => match(option, needle));
  }, [options, query, filter]);

  // A shrinking list can leave the highlight past the end; clamp instead of
  // rendering no active row.
  React.useEffect(() => {
    setActiveIndex((current) => (current >= visible.length ? visible.length - 1 : current));
  }, [visible.length]);

  const choose = (option: { value: string; disabled?: boolean }) => {
    if (option.disabled) return;
    setValue(option.value);
    onSelect?.(option.value);
    cancelClose();
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.min(current + 1, visible.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === 'Enter' && open && activeIndex >= 0) {
      event.preventDefault();
      const option = visible[activeIndex];
      if (option) choose(option);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <PopoverPrimitive.Root
      open={open && !disabled}
      /*
       * Only honour an open request from Radix; never let it close the list.
       *
       * The anchor here is the input, not a `Trigger`, so a click inside the
       * input is reported as an outside click and Radix fires
       * `onOpenChange(false)` immediately after the focus handler opened the
       * list. Dismissal is owned by the input's own `blur` and `Escape` paths,
       * which know whether focus actually left the field.
       */
      onOpenChange={(next) => {
        if (!next) return;
        cancelClose();
        setOpen(true);
      }}
    >
      <PopoverPrimitive.Anchor asChild>
        {/*
          * The field is a wrapper, not a bare `<input>`, when it can be cleared: the
          * button has to sit inside the field's border and the input has to give up
          * its own right padding. Same structure `Input` uses for `trailing`.
          */}
        {clearLabel ? (
          <div data-ai-field=""
            className={cn(
              'flex min-h-11 w-full items-center gap-2 rounded-ai-md border border-ai-line bg-ai-surface-1 px-3 sm:min-h-9',
              'transition-colors duration-ai-fast hover:border-ai-line-strong',
              'focus-within:border-ai-accent focus-within:ring-2 focus-within:ring-ai-accent/25',
              'aria-[invalid=true]:border-ai-danger',
              disabled ? 'cursor-not-allowed opacity-50' : '',
              className,
            )}
            {...(aria['aria-invalid'] ? { 'aria-invalid': true } : {})}
          >
            <input
              ref={inputRef}
              id={id}
              role="combobox"
              autoComplete="off"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
              aria-label={aria['aria-label']}
              aria-invalid={aria['aria-invalid']}
              {...(aria['data-ai-id'] ? { 'data-ai-id': aria['data-ai-id'] } : {})}
              disabled={disabled}
              value={value}
              placeholder={placeholder}
              // No ring of its own: the wrapper draws it, so the button is inside it.
              className="min-w-0 flex-1 bg-transparent text-sm text-ai-fg outline-none placeholder:text-ai-fg-faint focus-visible:outline-none disabled:cursor-not-allowed"
              onChange={(event) => {
                setValue(event.target.value);
                setQuery(event.target.value);
                openList();
                setActiveIndex(-1);
              }}
              onFocus={openList}
              /*
               * Opening on focus alone is not enough: clicking an input that already
               * has focus fires no focus event, so a second click after the list was
               * dismissed left the user with no way to reopen it but typing. React's
               * handler on `mousedown` covers that case without stealing focus.
               */
              onMouseDown={openList}
              onBlur={scheduleClose}
              onKeyDown={onKeyDown}
            />
            {value ? (
              <button type="button" aria-label={clearLabel} data-ai-id={clearAiId} disabled={disabled}
                className="grid size-6 shrink-0 place-items-center rounded-ai-sm text-ai-fg-muted hover:text-ai-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring"
                // Keep focus in the field: the click would blur the input and close the
                // list, and the reader is usually clearing to type something else.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setValue('');
                  setQuery('');
                  setActiveIndex(-1);
                  onClear?.();
                  inputRef.current?.focus();
                  setOpen(true);
                }}>
                <svg viewBox="0 0 24 24" className="size-3.5" stroke="currentColor" fill="none" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
              </button>
            ) : null}
          </div>
        ) : (
          <input
            ref={inputRef}
            id={id}
            role="combobox"
            autoComplete="off"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            aria-label={aria['aria-label']}
            aria-invalid={aria['aria-invalid']}
            {...(aria['data-ai-id'] ? { 'data-ai-id': aria['data-ai-id'] } : {})}
            disabled={disabled}
            value={value}
            placeholder={placeholder}
            className={cn(inputClassName, className)}
            onChange={(event) => {
              setValue(event.target.value);
              setQuery(event.target.value);
              openList();
              setActiveIndex(-1);
            }}
            onFocus={openList}
            onMouseDown={openList}
            onBlur={scheduleClose}
            onKeyDown={onKeyDown}
          />
        )}
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={popupRef}
          /*
           * Keep focus on the input. `Popover` defaults to moving focus into the
           * content on open, which blurs the input; the input's `onBlur` then
           * closed the list a frame later. That is why the first click showed
           * the list and it vanished immediately.
           */
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          align="start"
          sideOffset={4}
          // Match the input width explicitly: `--radix-popper-anchor-width` is
          // only published when Radix owns the anchor element, and here the
          // anchor is the input itself.
          className={cn(
            'z-50 max-h-60 min-w-[var(--radix-popper-anchor-width,16rem)] w-[var(--radix-popper-anchor-width,16rem)] overflow-y-auto rounded-ai-md border border-ai-line bg-ai-bg-overlay p-1 shadow-ai-pop animate-ai-scale-in',
            contentClassName,
          )}
        >
          <ul id={listId} role="listbox" aria-label={aria['aria-label']} data-ai-autocomplete-list>
            {visible.length ? (
              visible.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  aria-disabled={option.disabled}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    // Prevent the input's blur from closing the list first.
                    event.preventDefault();
                    choose(option);
                  }}
                  className={cn(
                    'cursor-pointer select-none rounded-ai-sm px-2 py-1.5 text-xs',
                    option.disabled
                      ? 'pointer-events-none opacity-50'
                      : index === activeIndex
                        ? 'bg-ai-surface-2 text-ai-fg'
                        : 'text-ai-fg-secondary',
                  )}
                >
                  {option.label ?? option.value}
                </li>
              ))
            ) : (
              <li className="px-2 py-3 text-center text-xs text-ai-fg-muted">{emptyText}</li>
            )}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
