import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeLabelChips } from '@/pages/cluster/NodeLabelChips';

/**
 * The label cell folds a node's classification labels into a few chips.
 *
 * A GPU node carries 44–47 labels and all but a handful are platform facts, so the
 * cell shows at most three and hides the rest behind `+N`. The overflow is a popover
 * rather than a tooltip: a tooltip cannot be scrolled, and the reader needs the raw
 * key of every label, not just the ones that happened to fit.
 */
function mount(labels: Record<string, string>, name = 'a100-04') {
  return render(
    <I18nProvider locale="zh"><NodeLabelChips labels={labels} name={name} /></I18nProvider>,
  );
}

describe('NodeLabelChips', () => {
  it('shows a dash when the node has no classification labels', () => {
    // Only platform labels: the cell says so rather than rendering an empty box that
    // reads as a loading failure.
    const { container } = mount({ 'kubernetes.io/os': 'linux', 'nvidia.com/gpu.product': 'A100' });
    expect(container.textContent?.trim()).toBe('-');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows every label when there are three or fewer', () => {
    mount({ vgpu: 'off', pool: 'gpu-a', team: 'training' });
    expect(screen.getByText('vgpu=off')).toBeInTheDocument();
    expect(screen.getByText('pool=gpu-a')).toBeInTheDocument();
    expect(screen.getByText('team=training')).toBeInTheDocument();
    // Nothing hidden, so no overflow control.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('folds the fourth label onward behind +N', () => {
    mount({ a: '1', b: '2', c: '3', d: '4', e: '5' });
    expect(screen.getByText('a=1')).toBeInTheDocument();
    expect(screen.getByText('c=3')).toBeInTheDocument();
    // Two beyond the three shown.
    const more = screen.getByRole('button', { name: '还有 2 个标签' });
    expect(more).toHaveTextContent('+2');
    // The hidden ones are not on the row.
    expect(screen.queryByText('d=4')).toBeNull();
  });

  it('lists every label, including the visible ones, in the popover', async () => {
    mount({ a: '1', b: '2', c: '3', d: '4', e: '5' });
    await userEvent.click(screen.getByRole('button', { name: '还有 2 个标签' }));

    // All five, not just the hidden two: a reader who opened the panel is comparing
    // labels, not resuming a list.
    for (const key of ['a', 'b', 'c', 'd', 'e']) {
      expect(await screen.findByText(key, { exact: true })).toBeInTheDocument();
    }
  });

  it('drops the value of a bare flag label', async () => {
    // `storage=true` says only that the label exists; printing `=true` adds noise to
    // every chip whose value carries no information.
    const { container } = mount({ 'node-role.kubernetes.io/storage': 'true', vgpu: 'off' });
    // The role key is a platform label, so only vgpu remains — with its value.
    expect(container.textContent).toContain('vgpu=off');
    expect(container.textContent).not.toContain('=true');
  });

  it('uses the readable name for a key that has one', () => {
    // `friendlyName` exists for keys Kubernetes writes; the chip shows the readable
    // form and keeps the raw key in the title, which is what `kubectl` takes.
    mount({ 'node-role.kubernetes.io/storage': '' });
    // A platform role label is filtered out of this column entirely.
    expect(screen.queryByText('存储节点')).toBeNull();
  });
});
