import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { LabelEditor } from '@/pages/cluster/LabelEditor';

/**
 * The label editor is the taint editor's twin.
 *
 * Both edit a map-shaped field of one node from the same metadata tab, so they share
 * one row layout: key and value split the row, add/remove under the list, key a
 * combobox that suggests the keys Kubernetes writes while staying free text. The
 * dialog used to be a schema form, whose 2-column grid and per-field submit row made
 * the two dialogs read as different products.
 */
function mount(initial: Record<string, string> = { 'example.com/pool': 'training' }) {
  const onChange = vi.fn();
  function Harness() {
    const [labels, setLabels] = React.useState(initial);
    return <LabelEditor value={labels} onChange={(next) => { onChange(next); setLabels(next); }} />;
  }
  const view = render(<I18nProvider locale="zh"><Harness /></I18nProvider>);
  return { ...view, onChange };
}

describe('label editor', () => {
  it('shows the existing labels as editable rows', () => {
    mount();
    expect(screen.getByRole('combobox', { name: '键' })).toHaveValue('example.com/pool');
    // The value is a combobox too: it stays free text but suggests the flag spellings.
    expect(screen.getByRole('combobox', { name: '值' })).toHaveValue('training');
  });

  it('edits an existing value in place', async () => {
    const { onChange } = mount();
    // The schema form this replaced could add and remove but not change a value: the
    // row was a read-only chip.
    const value = screen.getByRole('combobox', { name: '值' });
    await userEvent.clear(value);
    await userEvent.type(value, 'inference');
    expect(onChange).toHaveBeenLastCalledWith({ 'example.com/pool': 'inference' });
  });

  it('suggests the flag spellings for a value while staying free text', async () => {
    mount({});
    const value = screen.getByRole('combobox', { name: '值' });
    await userEvent.click(value);
    // `on`/`off` and `true`/`false` are the same idea spelled two ways; the wrong
    // spelling is written successfully and then never matches the selector reading it.
    expect(await screen.findByRole('option', { name: /^true\s*是$/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^off\s*关$/ })).toBeInTheDocument();
    // Still free text: an operator's own word is typeable and not rejected.
    await userEvent.type(value, 'training');
    expect(value).toHaveValue('training');
  });

  it('adds a row with an empty key and keeps it until it is filled', async () => {
    const { onChange } = mount();
    await userEvent.click(screen.getByRole('button', { name: '添加标签' }));

    // A blank row must survive long enough to be typed into; a record-shaped state
    // drops it immediately, which is why the editor keeps rows locally.
    expect(screen.getAllByRole('combobox', { name: '键' })).toHaveLength(2);
    const rows = document.querySelectorAll('[data-ai-id^="node-labels:row:"]');
    const added = within(rows[1] as HTMLElement);
    await userEvent.type(added.getByRole('combobox', { name: '键' }), 'example.com/zone');
    expect(onChange).toHaveBeenLastCalledWith({ 'example.com/pool': 'training', 'example.com/zone': '' });
  });

  it('does not stack two blank rows when an empty list adds its first label', async () => {
    mount({});
    // The empty state already renders one row; "add" must fill it, not add a second.
    await userEvent.click(screen.getByRole('button', { name: '添加标签' }));
    expect(screen.getAllByRole('combobox', { name: '键' })).toHaveLength(1);
  });

  it('opens an empty list with a row already in place', async () => {
    // A node with no labels must not open a dialog whose only control is 「添加标签」.
    mount({});
    expect(screen.getByRole('combobox', { name: '键' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '值' })).toBeInTheDocument();
    // The placeholder row contributes nothing until a key is typed.
    expect(screen.queryByText(/未填键的行不会写入节点/)).not.toBeInTheDocument();
  });

  it('suggests well-known keys with a readable name and the raw key', async () => {
    mount({});
    await userEvent.click(screen.getByRole('combobox', { name: '键' }));

    const option = screen.getByRole('option', { name: /node-role\.kubernetes\.io\/control-plane/ });
    expect(option).toHaveTextContent('控制平面节点');
    expect(option).toHaveTextContent('node-role.kubernetes.io/control-plane');
  });

  it('still accepts a key nobody has named', async () => {
    mount({});
    // Most labels on a node are the platform's or the operator's own; a closed list
    // would make the common case impossible.
    await userEvent.type(screen.getByRole('combobox', { name: '键' }), 'my-team/gpu-pool');
    expect(screen.getByRole('combobox', { name: '键' })).toHaveValue('my-team/gpu-pool');
  });

  it('removes a label', async () => {
    const { onChange } = mount();
    await userEvent.click(screen.getByRole('button', { name: '删除该标签' }));
    expect(onChange).toHaveBeenLastCalledWith({});
  });

  it('marks a duplicated key and says which one', async () => {
    mount({ 'example.com/pool': 'a', 'example.com/zone': 'b' });
    const rows = document.querySelectorAll('[data-ai-id^="node-labels:row:"]');
    const second = within(rows[1] as HTMLElement);
    const key = second.getByRole('combobox', { name: '键' });
    await userEvent.clear(key);
    await userEvent.type(key, 'example.com/pool');

    expect(key).toHaveAttribute('aria-invalid', 'true');
    // Both duplicated rows carry the alert; the message names the key.
    expect(screen.getAllByRole('alert').map((node) => node.textContent).join(' ')).toContain('example.com/pool');
  });

  it('says that a row without a key will not be written', async () => {
    mount({});
    await userEvent.click(screen.getByRole('button', { name: '添加标签' }));
    // The blank row is not an error — it is simply not part of the record yet — but the
    // reader should know before they submit.
    expect(screen.getByText(/未填键的行不会写入节点/)).toBeInTheDocument();
  });

  it('reports a duplicated key upward so the dialog can refuse the write', async () => {
    // The emitted record cannot carry a duplicate (one value per key), so the rows have
    // to say it. Without this the second row's value would silently disappear.
    const seen: boolean[] = [];
    function Harness() {
      const [labels, setLabels] = React.useState<Record<string, string>>({ 'a/x': '1' });
      return <LabelEditor value={labels} onChange={setLabels} onDuplicateChange={(next) => seen.push(next)} />;
    }
    render(<I18nProvider locale="zh"><Harness /></I18nProvider>);
    expect(seen.at(-1)).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: '添加标签' }));
    const key = document.querySelector('[data-ai-id="node-labels:key:1"]') as HTMLInputElement;
    await userEvent.type(key, 'a/x');
    expect(seen.at(-1)).toBe(true);
  });
});
