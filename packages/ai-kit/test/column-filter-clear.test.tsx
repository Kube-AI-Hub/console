import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ResourceList } from '../src/schema/ResourceList';

/**
 * A header filter's clear action is a finished decision.
 *
 * The panel used to stay open after clearing: the reader had to dismiss it to see the
 * list they had just un-filtered, and with only the "all" row left inside it read as if
 * the click had been ignored. Choosing a value already closed the panel; clearing now
 * follows the same rule.
 *
 * Both ways of clearing are covered because they are two different controls — the
 * footer button (option lists) and the field's own clear affordance (text filters) —
 * and only one of them was wired to close.
 */
function Demo({ filter }: { filter: Parameters<typeof ResourceList>[0]['schema']['filters'] extends Array<infer F> | undefined ? F : never }) {
  const [filters, setFilters] = React.useState<Record<string, string>>({ vendor: 'a', model: 'B200' });
  return <ResourceList
    schema={{
      rowKey: 'name',
      columns: [{ key: 'name', title: 'Name' }],
      filters: [filter],
      labels: { clearFilter: (title) => `Clear ${title}`, clearFilters: 'Clear all' },
    }}
    rows={[{ name: 'node' }]}
    filters={filters}
    onFiltersChange={setFilters}
  />;
}

describe('header filter clear', () => {
  it('closes the panel and applies the cleared value (option list)', async () => {
    const user = userEvent.setup();
    render(<Demo filter={{
      key: 'vendor', column: 'name', title: 'Vendor', aiId: 't:filter:vendor',
      options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }],
    }} />);

    await user.click(screen.getByRole('button', { name: 'Vendor' }));
    // The panel is open, showing the options.
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear Vendor' }));

    // The panel is gone: the reader sees the list they just un-filtered.
    expect(screen.queryByRole('option', { name: 'Beta' })).toBeNull();
    // And the chip no longer claims an active filter.
    expect(screen.getByRole('button', { name: 'Vendor' })).not.toHaveAttribute('data-active');
  });

  it('closes the panel and applies the cleared value (text filter)', async () => {
    const user = userEvent.setup();
    render(<Demo filter={{
      key: 'model', column: 'name', type: 'text', title: 'Model', aiId: 't:filter:model',
    }} />);

    await user.click(screen.getByRole('button', { name: 'Model' }));
    const field = screen.getByRole('textbox', { name: 'Model' });
    expect(field).toHaveValue('B200');

    /*
     * The clear affordance inside the field, not the footer button: both carry the
     * same label, and they are different controls. `:clear` is the field's.
     */
    const inFieldClear = document.querySelector<HTMLElement>('[data-ai-id="t:filter:model:clear"]');
    expect(inFieldClear).not.toBeNull();
    await user.click(inFieldClear!);

    expect(screen.queryByRole('textbox', { name: 'Model' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Model' })).not.toHaveAttribute('data-active');
  });

  it('still closes on a plain single-select choice', async () => {
    // The rule the clear action now follows; pinned so the two do not drift apart.
    const user = userEvent.setup();
    render(<Demo filter={{
      key: 'vendor', column: 'name', title: 'Vendor', aiId: 't:filter:vendor',
      options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }],
    }} />);
    await user.click(screen.getByRole('button', { name: 'Vendor' }));
    await user.click(screen.getByRole('option', { name: 'Beta' }));
    expect(screen.queryByRole('option', { name: 'Alpha' })).toBeNull();
  });
});
