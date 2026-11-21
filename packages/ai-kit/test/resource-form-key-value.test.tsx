import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ResourceForm, type FormSchema } from '../src/schema/ResourceForm';

/**
 * Editing an existing key/value row.
 *
 * The first version rendered each entry as read-only spans, so changing a label's
 * value meant deleting the row and retyping it — which reads as "this dialog cannot
 * edit labels". These pin that both halves are editable, that a rename keeps the
 * entry's position, and that a duplicate key is visible before submit rather than
 * being rejected by the API.
 */
const schema: FormSchema = {
  fields: [{ key: 'labels', label: '标签', type: 'key-value' }],
  submit: { label: '确认' },
};

function mount(initial: Record<string, string>) {
  const onChange = vi.fn();
  /*
   * Stateful, like every real caller (`NodeMetadataDialog` holds `values` in state).
   * A constant `values` prop makes the control read-only from the reader's side, which
   * is a property of the harness, not of the control.
   */
  function Harness() {
    const [values, setValues] = React.useState<Record<string, unknown>>({ labels: initial });
    return <ResourceForm schema={schema} values={values}
      onChange={(next) => { setValues(next); onChange(next); }} onSubmit={vi.fn()} />;
  }
  const view = render(<Harness />);
  return { ...view, onChange };
}

/** The last record the form reported, or `undefined` if it never changed. */
const lastLabels = (onChange: ReturnType<typeof vi.fn>) =>
  onChange.mock.calls.at(-1)?.[0]?.labels as Record<string, string> | undefined;

describe('ResourceForm key-value control', () => {
  it('lets an existing value be edited in place', async () => {
    const { onChange } = mount({ 'example.com/pool': 'training' });
    const value = screen.getByRole('textbox', { name: '值 1' });
    await userEvent.clear(value);
    await userEvent.type(value, 'inference');
    expect(lastLabels(onChange)).toEqual({ 'example.com/pool': 'inference' });
  });

  it('lets an existing key be renamed, keeping its position', async () => {
    const { onChange } = mount({ first: '1', second: '2' });
    const key = screen.getByRole('textbox', { name: '键 1' });
    await userEvent.clear(key);
    await userEvent.type(key, 'renamed');
    // Order is part of the contract: the row must not jump to the end on rename.
    expect(Object.keys(lastLabels(onChange) ?? {})).toEqual(['renamed', 'second']);
  });

  it('flags a duplicate key instead of waiting for the API to reject it', async () => {
    mount({ first: '1', second: '2' });
    const key = screen.getByRole('textbox', { name: '键 2' });
    await userEvent.clear(key);
    await userEvent.type(key, 'first');
    // Both rows now carry the same key, so both are flagged: the reader has to see
    // that the collision is between two specific rows, not just "something is wrong".
    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]).toHaveTextContent('first');
    expect(key).toHaveAttribute('aria-invalid', 'true');
  });

  it('still adds a new pair', async () => {
    const { onChange } = mount({ existing: '1' });
    await userEvent.type(screen.getByPlaceholderText('键'), 'added');
    await userEvent.type(screen.getByPlaceholderText('值'), '2');
    await userEvent.click(screen.getByRole('button', { name: '添加' }));
    expect(lastLabels(onChange)).toEqual({ existing: '1', added: '2' });
  });

  it('still deletes a pair', async () => {
    const { onChange } = mount({ existing: '1', other: '2' });
    await userEvent.click(screen.getByRole('button', { name: '删除 existing' }));
    expect(lastLabels(onChange)).toEqual({ other: '2' });
  });
});
