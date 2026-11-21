import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { NodeTaint } from '@kube-ai-hub/api-client';
import { I18nProvider } from '@/i18n';
import { TaintEditor } from '@/pages/cluster/TaintEditor';

/**
 * The taint key field is a combobox, not a select.
 *
 * A taint key is free text — `dedicated`, `example.com/maintenance` — and most taints
 * an administrator adds are their own. But the keys Kubernetes writes itself are easy
 * to misspell (`node.kubernetes.io/memory-pressure`), so the field also suggests them,
 * showing the readable name above the raw key. Both halves matter: a suggestion list
 * that replaced typing would make the common case impossible, and one that only showed
 * raw keys would not be faster than typing them.
 */
function mount(initial: NodeTaint[] = [{ key: '', value: '', effect: 'NoSchedule' }]) {
  const onChange = vi.fn();
  /*
   * Stateful, because the editor is controlled: a fixed `value` would reset the field
   * on every keystroke and the assertions would read one character at a time instead
   * of what the reader ends up with.
   */
  function Harness() {
    const [taints, setTaints] = React.useState(initial);
    return <TaintEditor value={taints} onChange={(next) => { onChange(next); setTaints(next); }} />;
  }
  const view = render(<I18nProvider locale="zh"><Harness /></I18nProvider>);
  return { ...view, onChange };
}

describe('taint editor key field', () => {
  it('still accepts an arbitrary key', async () => {
    const { onChange } = mount();
    // The operator's own taint is the common case; the suggestions must not lock it out.
    await userEvent.type(screen.getByRole('combobox', { name: '键' }), 'dedicated');
    expect(onChange).toHaveBeenLastCalledWith([{ key: 'dedicated', value: '', effect: 'NoSchedule' }]);
  });

  it('suggests the keys Kubernetes writes, with a readable name and the raw key', async () => {
    mount();
    await userEvent.click(screen.getByRole('combobox', { name: '键' }));

    // `option.name` is computed from the whole element, so the two lines read as one
    // accessible name; assert on the element to see both.
    const option = screen.getByRole('option', { name: /node-role\.kubernetes\.io\/control-plane/ });
    // Both lines, because the reader recognises one and pastes the other.
    expect(option).toHaveTextContent('控制平面');
    expect(option).toHaveTextContent('node-role.kubernetes.io/control-plane');
  });

  it('filters by the readable name, not only by the raw key', async () => {
    mount();
    const input = screen.getByRole('combobox', { name: '键' });
    await userEvent.click(input);
    // 「云厂商未初始化」 is what the list displays; a reader who types it must find the
    // entry rather than get 无匹配项 for a word already on screen.
    await userEvent.type(input, '云厂商');

    expect(screen.getByRole('option', { name: /云厂商未初始化/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /控制平面节点/ })).not.toBeInTheDocument();
  });

  it('writes the raw key when a suggestion is picked', async () => {
    const { onChange } = mount();
    await userEvent.click(screen.getByRole('combobox', { name: '键' }));
    await userEvent.click(screen.getByRole('option', { name: /云厂商未初始化/ }));

    expect(onChange).toHaveBeenLastCalledWith([{ key: 'node.cloudprovider.kubernetes.io/uninitialized', value: '', effect: 'NoSchedule' }]);
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('opens the full list on a field that already has a key', async () => {
    // The list used to be filtered by the field's own value, so a filled field opened
    // a one-entry list and changing the key meant clearing it first.
    mount([{ key: 'node.kubernetes.io/not-ready', value: '', effect: 'NoExecute' }]);
    await userEvent.click(screen.getByRole('combobox', { name: '键' }));

    expect(screen.getAllByRole('option').length).toBeGreaterThan(1);
    expect(screen.getByRole('option', { name: /云厂商未初始化/ })).toBeInTheDocument();
  });

  it('clears the key with one click instead of backspacing an identifier', async () => {
    const { onChange } = mount([{ key: 'node.kubernetes.io/memory-pressure', value: '', effect: 'NoSchedule' }]);
    // A taint key is a 40-character identifier; the clear button is the same control the
    // search boxes draw, so "start over" is one click rather than N backspaces.
    await userEvent.click(screen.getByRole('button', { name: '清除键' }));

    expect(onChange).toHaveBeenLastCalledWith([{ key: '', value: '', effect: 'NoSchedule' }]);
    expect(screen.getByRole('combobox', { name: '键' })).toHaveValue('');
    // No clear button once the field is empty — there is nothing left to clear.
    expect(screen.queryByRole('button', { name: '清除键' })).not.toBeInTheDocument();
  });

  it('keeps the suggestion list open after clearing, so another key can be picked', async () => {
    mount([{ key: 'node.kubernetes.io/memory-pressure', value: '', effect: 'NoSchedule' }]);
    await userEvent.click(screen.getByRole('button', { name: '清除键' }));

    // Clearing is usually the first half of "choose a different one".
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option').length).toBeGreaterThan(1);
  });

  it('marks a duplicated row but keeps the list usable', async () => {
    // Two rows with the same key+effect: the field is invalid, and picking a different
    // suggestion is how the reader fixes it.
    mount([
      { key: 'node.kubernetes.io/not-ready', value: '', effect: 'NoExecute' },
      { key: 'node.kubernetes.io/not-ready', value: '', effect: 'NoExecute' },
    ]);
    const rows = document.querySelectorAll('[data-ai-id^="node-taints:row:"]');
    const second = within(rows[1] as HTMLElement);
    expect(second.getByRole('combobox', { name: '键' })).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(second.getByRole('combobox', { name: '键' }));
    expect(screen.getByRole('option', { name: /云厂商未初始化/ })).toBeInTheDocument();
  });

  /*
   * The value field's help line.
   *
   * A taint's value is usually empty, so the field's placeholder is 「可留空」 — but
   * `node.cloudprovider.kubernetes.io/uninitialized` is the one key whose value must be
   * `true`, and a taint missing it is silently not matched by the cloud controller.
   * The hint is the only place the editor can say that.
   */
  it('says which value a well-known key needs', () => {
    mount([{ key: 'node.cloudprovider.kubernetes.io/uninitialized', value: '', effect: 'NoSchedule' }]);
    const hint = document.querySelector('[data-ai-id="node-taints:value-hint:0"]');
    expect(hint).toBeTruthy();
    // The note explains the consequence, not just the string to type.
    expect(hint!.textContent).toContain('true');
    expect(hint!.textContent).toContain('控制器');
  });

  it('stops nagging once the conventional value is filled in', () => {
    mount([{ key: 'node.cloudprovider.kubernetes.io/uninitialized', value: 'true', effect: 'NoSchedule' }]);
    const hint = document.querySelector('[data-ai-id="node-taints:value-hint:0"]');
    // Still a line, but now it confirms rather than warns: the reader who typed it
    // should not keep seeing the instruction to type it.
    expect(hint!.textContent).toContain('常见值');
    expect(hint!.textContent).not.toContain('控制器不会匹配');
  });

  it('translates a flag value without hiding the raw string', () => {
    // `true` is what the node stores; 是 is what it means. Both belong on screen, and
    // the field itself keeps the raw one because that is what gets written.
    mount([{ key: 'dedicated', value: 'true', effect: 'NoSchedule' }]);
    const hint = document.querySelector('[data-ai-id="node-taints:value-hint:0"]');
    expect(hint!.textContent).toContain('true');
    expect(hint!.textContent).toContain('是');
    expect(screen.getByRole('textbox', { name: '值' })).toHaveValue('true');
  });

  it('stays quiet for a value that needs no explanation', () => {
    // `gpu` on an operator's own key has no convention and no readable form; a line
    // restating it would be noise on every row.
    mount([{ key: 'dedicated', value: 'gpu', effect: 'NoSchedule' }]);
    expect(document.querySelector('[data-ai-id="node-taints:value-hint:0"]')).toBeNull();
  });

  /*
   * Controller-owned keys.
   *
   * `node.kubernetes.io/unschedulable` and the kubelet's pressure taints are mirrors of
   * node state, not settings: measured on mlu370, a hand-written patch for any of them
   * was gone within 7 seconds. Offering them as suggestions produced a write that
   * reported success and then quietly undid itself.
   */
  it('no longer suggests a key a controller owns', async () => {
    mount();
    await userEvent.click(screen.getByRole('combobox', { name: '键' }));
    const offered = screen.getAllByRole('option').map((option) => option.textContent ?? '');
    // The cordon taint and the kubelet's pressure taints are the ones that get reverted.
    for (const owned of ['unschedulable', 'memory-pressure', 'disk-pressure', 'not-ready']) {
      expect(offered.some((text) => text.includes(owned))).toBe(false);
    }
    // The operator-owned ones stay: these are the ones a human really does add.
    expect(offered.some((text) => text.includes('control-plane'))).toBe(true);
  });

  it('warns, on the row, that a controller-owned key will be reverted', () => {
    mount([{ key: 'node.kubernetes.io/memory-pressure', value: '', effect: 'NoSchedule' }]);
    const row = document.querySelector('[data-ai-id="node-taints:row:0"]')!;
    expect(row.getAttribute('data-ai-state')).toBe('controller-owned');
    const hint = document.querySelector('[data-ai-id="node-taints:value-hint:0"]')!;
    // A warning, not a tip: the write will not survive.
    expect(hint.getAttribute('role')).toBe('alert');
    expect(hint.textContent).toContain('几秒内被清除');
  });

  it('points the cordon taint at the action that owns it', () => {
    mount([{ key: 'node.kubernetes.io/unschedulable', value: '', effect: 'NoSchedule' }]);
    const hint = document.querySelector('[data-ai-id="node-taints:value-hint:0"]')!;
    // 「停止调度」 is the control that actually writes this taint; naming it is the
    // whole point, since a manual entry is deleted by the node lifecycle controller.
    expect(hint.textContent).toContain('停止调度');
    expect(hint.textContent).toContain('几秒内被清除');
  });
});
