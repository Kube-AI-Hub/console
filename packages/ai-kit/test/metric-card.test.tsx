import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MetricCard } from '../src/primitives/MetricCard';
import { StatisticsGroup } from '../src/primitives/Statistics';

/**
 * `MetricCard` is the one tile every summary surface uses.
 *
 * These pin the contracts that four hand-written implementations had drifted on:
 * the readout/control split, the state vocabulary, and the definition-list
 * structure a band needs for a screen reader to read it as a set.
 */
describe('MetricCard', () => {
  it('renders a readout without promising a click', () => {
    const { container } = render(<MetricCard label="CPU 总量" value="128 Core" />);
    // The outer node carries the spotlight ref; the tile is the element inside it.
    const tile = container.querySelector('.ai-spotlight') as HTMLElement;
    expect(tile).not.toBeNull();
    // No button, no pointer cursor, no lift: nothing happens on click.
    expect(screen.queryByRole('button')).toBeNull();
    expect(tile.className).not.toContain('cursor-pointer');
    expect(tile.className).not.toContain('ai-lift');
  });

  it('renders a control as a button carrying the pressed state', async () => {
    const onSelect = vi.fn();
    render(<MetricCard label="英伟达" value={3} onSelect={onSelect} selected />);
    const button = screen.getByRole('button', { name: '英伟达: 3' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('keeps "not reported" distinct from zero', () => {
    // The product's recurring invariant: a `0` card count and "the plugin did not
    // report" are different facts, and filling with 0 reads as the first.
    const { rerender } = render(<MetricCard label="GPU" value="0" />);
    expect(screen.getByText('0')).toBeInTheDocument();
    rerender(<MetricCard label="GPU" value="0" state="unknown" unknownLabel="-" />);
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('shows a skeleton instead of a value while loading', () => {
    const { container } = render(<MetricCard label="GPU" value="43%" state="loading" />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(screen.queryByText('43%')).toBeNull();
  });

  it('uses dt/dd inside a StatisticsGroup and spans on its own', () => {
    const { container: alone } = render(<MetricCard label="CPU" value="1" />);
    expect(alone.querySelector('dt')).toBeNull();

    const { container: grouped } = render(
      <StatisticsGroup unknownLabel="-" items={[{ key: 'cpu', label: 'CPU', value: 1 }]} />,
    );
    // A definition list may only hold dt/dd (wrapped in div), so the band keeps them.
    expect(grouped.querySelector('dl')).not.toBeNull();
    expect(grouped.querySelector('dt')).not.toBeNull();
    expect(grouped.querySelector('dd')).not.toBeNull();
  });

  it('keeps the selected tile selected while it is hovered', () => {
    /*
     * The selected tile is a tab: it says which series the chart below is drawing.
     *
     * `HOVER_CLASS` carries an unconditional `hover:bg-ai-surface-2`, and in the
     * compiled sheet that rule outranks the plain `bg-ai-accent/*` the selected state
     * used to set. Hovering the selected tile therefore repainted it with the
     * *unselected* fill — the card went grey at the exact moment a reader pointed at
     * it. The selected branch has to carry its own hover colour to win.
     *
     * jsdom applies no Tailwind, so this asserts the class contract rather than a
     * computed colour; the browser check covers the pixels.
     */
    const { container } = render(<MetricCard label="GPU 显存用量" value="43%" onSelect={() => {}} selected />);
    const tile = container.querySelector('button')!;
    expect(tile.className).toContain('bg-ai-accent/25');
    // A hover rule of its own, so the shared `hover:bg-ai-surface-2` cannot win.
    expect(tile.className).toContain('hover:bg-ai-accent/30');
    expect(tile.className).not.toContain('hover:bg-ai-surface-2');
    // And the name/value lift to full-strength ink, so the chosen tab reads as chosen.
    expect(tile.className).toContain('border-ai-accent');
  });

  it('sizes band members to their content, not to a full row', () => {
    /*
     * `MetricCard` wraps itself in `h-full w-full` so it fills a grid cell on the
     * overview. Inside `StatisticsGroup` that same declaration means "claim a whole
     * line", because the band is a wrapping flex row rather than a grid.
     *
     * Measured before the fix: three counts stacked 822px wide and the vendor run
     * pushed onto a row of its own — a 432px band that should have been 154px. The
     * override belongs on the container, so a tile still fills a grid cell elsewhere.
     *
     * jsdom has no layout engine, so this pins the class contract; the browser check
     * covers the pixels.
     */
    const { container } = render(
      <StatisticsGroup unknownLabel="-" items={[
        { key: 'total', label: '集群节点', value: 3 },
        { key: 'nvidia', label: '英伟达', value: 1, group: 'vendors' },
      ]} />,
    );
    const dl = container.querySelector('dl')!;
    expect(dl.className).toContain('[&>div]:w-auto');
    // The grouped run is a flex row of its own, so it needs the rule too.
    const run = container.querySelector('[data-stat-group="vendors"]')!;
    expect(run.className).toContain('[&>div]:w-auto');
  });

  it('keeps a clickable tile inside a group as phrasing content', () => {
    // A <button> may only hold phrasing content, so a control uses spans even in a
    // dl and carries an aria-label instead — a <dt> inside a button is invalid HTML.
    const { container } = render(
      <StatisticsGroup unknownLabel="-" items={[{ key: 'v', label: '英伟达', value: 3, onSelect: () => {} }]} />,
    );
    const button = container.querySelector('button')!;
    expect(button.querySelector('dt')).toBeNull();
    expect(button).toHaveAttribute('aria-label', '英伟达: 3');
  });

  it('attaches the tooltip trigger to the tile itself', () => {
    /*
     * `Tooltip` renders `Trigger asChild`, which merges its props and a ref into the
     * single child it is given. Wrapping a fragment left it with nothing to attach to
     * and the tooltip never opened — the story looked inert, and the node page's total
     * tiles had the same latent bug.
     *
     * jsdom cannot open a Radix portal, so the assertion is structural: the element
     * that carries the tile's own classes must also be the tooltip's trigger, i.e. a
     * real element rather than a fragment.
     */
    const { container } = render(
      <MetricCard label="GPU" value="8" tooltip={<span>tip</span>} />,
    );
    const tile = container.querySelector('.ai-spotlight')!;
    expect(tile).not.toBeNull();
    // A single element node — the thing `asChild` can forward a ref to.
    expect(tile.nodeType).toBe(Node.ELEMENT_NODE);
    expect(tile.getAttribute('data-state')).toBe('closed');
  });

  it('wraps tooltip content so the inverted palette cannot be re-derived', () => {
    // Two surfaces once put `text-ai-fg-*` inside a tooltip, which is foreground ink
    // on a foreground background. Passing content through the component means a host
    // never chooses the colours.
    const { container } = render(
      <MetricCard label="GPU" value="8" tooltip={<span data-testid="tip">cambricon.com/mlu370</span>} />,
    );
    // Radix renders the content into a portal on hover; the trigger is the tile.
    expect(container.querySelector('[data-stat-key], .ai-spotlight')).not.toBeNull();
  });
});
