import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { toNodeDetail } from '@kube-ai-hub/api-client';
import { I18nProvider } from '@/i18n';
import { NodeMetadataPanel } from '@/pages/cluster/NodeMetadataPanel';

/**
 * The metadata tab.
 *
 * Three things make a node with forty labels readable, and each is easy to lose in a
 * refactor: search matches keys *and* values (not just keys), a key Kubernetes writes
 * keeps its raw spelling beside the friendly name, and annotations stay read-only —
 * they are where controllers record what they did, and a hand edit puts the node out
 * of step with the component that wrote the value.
 */
function mount(node = toNodeDetail({
  metadata: {
    name: 'gpu01',
    labels: {
      'kubernetes.io/hostname': 'gpu01',
      'node-role.kubernetes.io/control-plane': '',
      'feature.node.kubernetes.io/pci-10de.present': 'true',
      'example.com/pool': 'training',
    },
    annotations: {
      'nvidia.com/cuda.runtime-version.full': '13.2',
      'example.com/note': 'hand written',
    },
  },
  spec: { taints: [
    { key: 'dedicated', value: 'gpu', effect: 'NoSchedule' },
    { key: 'maintenance', value: '', effect: 'NoExecute' },
  ] },
  status: {},
})) {
  return render(<I18nProvider locale="zh"><NodeMetadataPanel cluster="host" node={node}
    onEditLabels={vi.fn()} onEditTaints={vi.fn()} /></I18nProvider>);
}

describe('node metadata panel', () => {
  it('shows all three sections', () => {
    mount();
    expect(screen.getByText('标签')).toBeInTheDocument();
    expect(screen.getByText('污点')).toBeInTheDocument();
    expect(screen.getByText('注解')).toBeInTheDocument();
  });

  it('names a well-known key and keeps the raw key beside it', () => {
    mount();
    // The friendly name is what the reader scans for; the raw key is what they paste
    // into kubectl, so both have to be present.
    const row = document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')!;
    expect(row).toHaveTextContent('控制平面节点');
    expect(row).toHaveTextContent('node-role.kubernetes.io/control-plane');
  });

  it('leaves an unknown key verbatim rather than inventing a name', () => {
    // `example.com/pool` is the user's own label; a made-up Chinese name would be
    // unrecognisable to the person who wrote it.
    mount();
    const row = document.querySelector('[data-ai-row="example.com/pool"]')!;
    expect(row).toHaveTextContent('example.com/pool');
  });

  it('formats flag values as words, not as =true or a dangling equals', () => {
    mount();
    const on = document.querySelector('[data-ai-row="feature.node.kubernetes.io/pci-10de.present"]')!;
    expect(on).toHaveTextContent('是');
    // An empty value on a role label means "yes, this role".
    const role = document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')!;
    expect(role).toHaveTextContent('（空）');
  });

  it('searches keys, values and friendly names', async () => {
    mount();
    const search = screen.getByRole('searchbox', { name: '搜索标签' });

    // By key fragment.
    await userEvent.type(search, 'hostname');
    expect(document.querySelector('[data-ai-row="kubernetes.io/hostname"]')).not.toBeNull();
    expect(document.querySelector('[data-ai-row="example.com/pool"]')).toBeNull();

    // By value, which a key-only search would miss.
    await userEvent.clear(search);
    await userEvent.type(search, 'training');
    expect(document.querySelector('[data-ai-row="example.com/pool"]')).not.toBeNull();

    // By friendly name, which is how someone looks for the role label.
    await userEvent.clear(search);
    await userEvent.type(search, '控制平面');
    expect(document.querySelector('[data-ai-row="node-role.kubernetes.io/control-plane"]')).not.toBeNull();
  });

  it('says nothing matched instead of showing an empty list', async () => {
    mount();
    await userEvent.type(screen.getByRole('searchbox', { name: '搜索标签' }), 'zzz-nothing');
    expect(screen.getByText(/没有匹配/)).toBeInTheDocument();
  });

  it('renders the taint effect in the agreed wording', () => {
    mount();
    // 「不执行」 would be the dangerous literal reading of NoExecute; the agreed label
    // names the two things it does instead.
    expect(screen.getByText('拒绝调度（仅限新 Pod）')).toBeInTheDocument();
    expect(screen.getByText('禁止运行并驱逐')).toBeInTheDocument();
  });

  it('puts the search box on the title line, after the name', () => {
    mount();
    const section = document.querySelector('[data-ai-id="node-metadata:labels"]')!;
    const search = section.querySelector('[data-ai-id="node-metadata:labels:search"]')!;
    const header = section.querySelector('header')!;
    // On the title's own line: `actions` is right-aligned, so a search box there reads
    // in the opposite direction from every list page's toolbar.
    expect(header.contains(search)).toBe(true);
    // Count and the edit entry stay in the header's right corner.
    expect(header.querySelector('[data-ai-id="node-detail:edit-labels"]')).not.toBeNull();
    // Left of the actions: the title block is `flex-1`, so search starts before them.
    const heading = header.querySelector('h2')!;
    expect(search.getBoundingClientRect().x).toBeGreaterThanOrEqual(heading.getBoundingClientRect().x);
  });

  it('keeps annotations read-only', () => {
    mount();
    const section = document.querySelector('[data-ai-id="node-metadata:annotations"]')!;
    // No edit entry: an annotation edit can put the node out of step with the
    // controller that wrote it, and nothing on this page says which one to re-run.
    expect(section.querySelector('button[data-ai-id*="edit"]')).toBeNull();
    expect(screen.getByText('CUDA 运行时版本')).toBeInTheDocument();
  });

  it('offers edit entries for labels and taints only', () => {
    mount();
    expect(document.querySelector('[data-ai-id="node-detail:edit-labels"]')).not.toBeNull();
    expect(document.querySelector('[data-ai-id="node-detail:edit-taints"]')).not.toBeNull();
  });
});
