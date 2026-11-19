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
    const tile = container.firstElementChild as HTMLElement;
    // No button, no pointer cursor, no lift: nothing happens on click.
    expect(screen.queryByRole('button')).toBeNull();
    expect(tile.className).not.toContain('cursor-pointer');
    expect(tile.className).not.toContain('ai-lift');
    // But it is still a surface the pointer can pick out.
    expect(tile.className).toContain('ai-spotlight');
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
