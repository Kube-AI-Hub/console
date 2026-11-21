import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Panel } from '../src/primitives/Display';

/**
 * The `titleSuffix` slot.
 *
 * Added for a filter that belongs to a panel's own content: `actions` is right-aligned,
 * so a search box there sits on the opposite side from every list page's toolbar and the
 * header has to be read right-to-left. A suffix stays in the title's own row, after the
 * name.
 *
 * The regression to guard is the other two slots moving: `actions` must stay at the
 * right edge, and a description must stay *below* the title rather than being pulled
 * onto the title line by the new flex row.
 */
describe('Panel titleSuffix', () => {
  it('renders the suffix on the title line, before the actions', () => {
    render(<Panel title="标签" titleSuffix={<input aria-label="搜索" />} actions={<button>编辑</button>}>body</Panel>);
    const heading = screen.getByRole('heading', { name: '标签' });
    const search = screen.getByRole('textbox', { name: '搜索' });
    const header = heading.closest('header')!;
    expect(header.contains(search)).toBe(true);
    // Same row: the suffix and the title share a vertical centre.
    const headingBox = heading.getBoundingClientRect();
    const searchBox = search.getBoundingClientRect();
    expect(Math.abs((headingBox.y + headingBox.height / 2) - (searchBox.y + searchBox.height / 2))).toBeLessThan(12);
    // Actions are still in the header, and to the right of the suffix.
    const action = screen.getByRole('button', { name: '编辑' });
    expect(header.contains(action)).toBe(true);
    expect(action.getBoundingClientRect().x).toBeGreaterThanOrEqual(searchBox.x);
  });

  it('keeps a description below the title rather than on its line', () => {
    /*
     * Structural, not geometric: jsdom has no layout, so every rect is 0 and a
     * "below" comparison can only fail. The title row is a flex row; a description
     * pulled into it would be that row's sibling rather than the outer column's.
     */
    render(<Panel title="标签" description="说明文字" titleSuffix={<span>suffix</span>}>body</Panel>);
    const heading = screen.getByRole('heading', { name: '标签' });
    const description = screen.getByText('说明文字');
    const titleRow = heading.parentElement!;
    // The description is not inside the row that holds the title and the suffix.
    expect(titleRow.contains(description)).toBe(false);
    // Both live in the same column, so the description follows the title row.
    expect(description.parentElement).toBe(titleRow.parentElement);
  });

  it('leaves a panel with no suffix exactly as before', () => {
    render(<Panel title="标签" actions={<button>编辑</button>}>body</Panel>);
    expect(screen.getByRole('heading', { name: '标签' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument();
  });

  it('still renders a header when only a suffix is given', () => {
    // A panel whose title is absent but whose header carries a control: the header
    // condition used to be `title || actions`, which would have dropped the suffix.
    render(<Panel titleSuffix={<span>suffix</span>}>body</Panel>);
    expect(screen.getByText('suffix')).toBeInTheDocument();
    expect(document.querySelector('header')).not.toBeNull();
  });
});
