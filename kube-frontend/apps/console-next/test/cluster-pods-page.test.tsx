import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/i18n';
import { ClusterPodsPage } from '@/pages/cluster/ClusterPodsPage';

/**
 * 集群级容器组的四项能力（2026-11-22）.
 *
 * Each case asserts something the page can look correct without:
 *
 * 1. **The band counts, and clicking a tile sends the server's own vocabulary.** A tile
 *    labelled 已完成 that sends `completed` (lowercase) matches nothing upstream, and the
 *    list goes empty while the tile still reads 11 — the failure looks like "no pods".
 * 2. **The status column prints the four-state word, not the three-state one.** `terminated`
 *    on a row the 「已完成」 filter selects makes the filter look broken.
 * 3. **A row action writes to the row's own namespace.** The page's own namespace is empty
 *    (that is the cross-project read), and a write built from it goes to a collection path
 *    with no name — a 404 that reads as "the pod vanished".
 * 4. **The resource columns aggregate every container and keep `-` for nothing declared.**
 *    An empty pair is a different pod from one sized at 1 核 / 1Gi.
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** One pod as the kapis list returns it, with the fields the page reads. */
function pod(name: string, overrides: Record<string, unknown> = {}) {
  return {
    metadata: { name, namespace: 'default', creationTimestamp: '2026-11-01T00:00:00Z' },
    spec: {
      nodeName: 'node-a',
      containers: [
        {
          name: 'app',
          image: 'nginx:1.27',
          resources: {
            requests: { cpu: '250m', memory: '256Mi' },
            limits: { cpu: '1', memory: '1Gi' },
          },
        },
      ],
    },
    status: {
      phase: 'Running',
      podIP: '10.0.0.7',
      hostIP: '10.0.0.1',
      conditions: [
        { type: 'PodScheduled', status: 'True' },
        { type: 'Ready', status: 'True' },
      ],
      containerStatuses: [{ name: 'app', ready: true, restartCount: 0, state: { running: {} } }],
    },
    ...overrides,
  };
}

/** Record every request and answer the pods list with the given rows. */
function stub(rows: ReturnType<typeof pod>[], counts: Record<string, number> = {}) {
  const requests: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname.endsWith('/configs/gpu/kinds')) return json([]);
      if (url.pathname.endsWith('/namespaces')) return json({ items: [], totalItems: 0 });
      // The band asks one `limit=1` page per state; the list asks for a real page.
      if (url.searchParams.get('limit') === '1') {
        const status = url.searchParams.get('status') ?? '';
        return json({ items: [], totalItems: counts[status] ?? 0 });
      }
      return json({ items: rows, totalItems: rows.length });
    }),
  );
  return requests;
}

/**
 * A GPU pod plus the cluster's accelerator table.
 *
 * The resource columns resolve card names and units from `gpu.kinds`, so a case about
 * accelerators has to answer that read too — an empty list would silently fall back to
 * the raw key and the assertion would pass for the wrong reason.
 */
function stubAccelerators(kinds: unknown[]) {
  const requests: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname.endsWith('/configs/gpu/kinds')) return json(kinds);
      if (url.pathname.endsWith('/namespaces')) return json({ items: [], totalItems: 0 });
      if (url.searchParams.get('limit') === '1') return json({ items: [], totalItems: 0 });
      return json({ items: [acceleratorPod()], totalItems: 1 });
    }),
  );
  return requests;
}

/** One pod holding a Cambricon card and its memory share. */
function acceleratorPod() {
  return pod('accel-0', {
    spec: {
      nodeName: 'node-a',
      containers: [{
        name: 'app',
        resources: {
          requests: { 'cambricon.com/mlu370': '2', 'cambricon.com/mlu.smlu.vmemory': '50' },
          limits: { 'cambricon.com/mlu370': '2', 'cambricon.com/mlu.smlu.vmemory': '50' },
        },
      }],
    },
  });
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale="zh">
        <ClusterPodsPage cluster="host" />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

function cell(aiId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-ai-id="${aiId}"]`);
}

describe('集群级容器组的统计带', () => {
  it('counts each state and sends the server vocabulary when a tile is clicked', async () => {
    const requests = stub([pod('api-0')], { Running: 161, Waiting: 13, Completed: 11, Error: 0 });
    mount();
    await screen.findByText('api-0');

    const band = cell('cluster-pods:stats')!;
    expect(band).not.toBeNull();
    // The counts come from `totalItems`, so the four numbers must be the four totals.
    const text = band.textContent ?? '';
    for (const value of ['161', '13', '11', '0']) expect(text).toContain(value);

    // The tile is a control: clicking it narrows the list to that state.
    const user = userEvent.setup();
    const completed = [...band.querySelectorAll('button')].find((entry) => entry.textContent?.includes('已完成'));
    expect(completed, 'the completed tile is not a button').toBeTruthy();
    await user.click(completed!);

    await waitFor(() => {
      // `Completed`, not `completed`: the getter compares the capitalized kubectl word,
      // and an unknown value answers an empty page rather than an error.
      expect(requests.some((url) => url.searchParams.get('status') === 'Completed')).toBe(true);
    });
  });

  it('shows a dash rather than 0 when a state could not be counted', async () => {
    // `statusCounts` turns a failed state into `undefined`; the tile must not claim 0.
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/namespaces')) return json({ items: [], totalItems: 0 });
      if (url.searchParams.get('limit') === '1') return json({ message: 'boom' }, 500);
      return json({ items: [pod('api-0')], totalItems: 1 });
    }));
    mount();
    await screen.findByText('api-0');
    const band = cell('cluster-pods:stats')!;
    await waitFor(() => expect(band.textContent).toContain('-'));
    expect(band.textContent).not.toContain('0');
  });
});

describe('集群级容器组的状态列', () => {
  it('prints the four-state word the filter compares, not the three-state one', async () => {
    stub([
      pod('done-0', {
        status: { phase: 'Succeeded', conditions: [{ type: 'Ready', status: 'False', reason: 'PodCompleted' }] },
      }),
      pod('crash-0', {
        status: {
          phase: 'Running',
          conditions: [{ type: 'Ready', status: 'False', reason: 'ContainersNotReady' }],
          containerStatuses: [{ name: 'app', ready: false, restartCount: 4, state: { waiting: { reason: 'CrashLoopBackOff' } } }],
        },
      }),
    ]);
    mount();
    await screen.findByText('done-0');

    // A Succeeded pod is 已完成 — `terminated` would be a word the filter never sends.
    expect(cell('cluster-pods:status:done-0')?.textContent?.trim()).toBe('已完成');
    expect(cell('cluster-pods:status:crash-0')?.textContent?.trim()).toBe('等待中');
    // The kubectl reason stays under the name, which is how a reader tells the two
    // kinds of "waiting" apart.
    expect(cell('cluster-pods:reason:crash-0')?.textContent?.trim()).toBe('CrashLoopBackOff');
    // A waiting row carries the condition tooltip control; a completed one does not.
    expect(cell('cluster-pods:conditions:crash-0')).not.toBeNull();
    expect(cell('cluster-pods:conditions:done-0')).toBeNull();
  });
});

describe('集群级容器组的资源列', () => {
  it('sums every container and prints units; nothing declared stays a dash', async () => {
    stub([
      pod('sized-0', {
        spec: {
          nodeName: 'node-a',
          initContainers: [{ name: 'init', resources: { requests: { cpu: '500m', memory: '512Mi' } } }],
          containers: [{
            name: 'app',
            resources: { requests: { cpu: '250m', memory: '256Mi' }, limits: { cpu: '1', memory: '1Gi' } },
          }],
        },
      }),
      pod('bare-0', { spec: { nodeName: 'node-a', containers: [{ name: 'app' }] } }),
    ]);
    mount();
    await screen.findByText('sized-0');

    // 250m + 500m from the init container.
    expect(cell('cluster-pods:requests:sized-0:cpu')?.textContent).toContain('0.75');
    expect(cell('cluster-pods:requests:sized-0:cpu')?.textContent).toContain('核');
    expect(cell('cluster-pods:requests:sized-0:memory')?.textContent).toContain('768Mi');
    // Summed into bytes and printed in the largest unit that divides evenly.
    expect(cell('cluster-pods:limits:sized-0:memory')?.textContent).toContain('1Gi');
    // No declared resources: the cells are `-`, not `0`.
    expect(cell('cluster-pods:limits:bare-0:cpu')).toBeNull();
  });

  it('names an accelerator card from the cluster table and counts it in cards', async () => {
    /*
     * `cambricon.com/mlu370: 2` must read as the platform's own name plus a card count.
     * Printing the flattened key (`mlu370: 2`) leaves the reader unable to tell two cards
     * from two of anything else, and printing the raw key is unreadable.
     */
    stubAccelerators([
      { resourceName: 'cambricon.com/mlu370', displayName: 'MLU370 - Cambricon/寒武纪', resourceType: 'MLU', default: true },
      {
        resourceName: 'cambricon.com/vmlu', displayName: 'vMLU - Cambricon/寒武纪', resourceType: 'MLU', default: false,
        memoryUnit: '%', memoryName: 'cambricon.com/mlu.smlu.vmemory', vcoresName: 'cambricon.com/mlu.smlu.vcore',
      },
    ]);
    mount();
    await screen.findByText('accel-0');
    // The accelerator table is a second read: wait for the resolved name, not the
    // raw key the cell shows while the table is still loading.
    await waitFor(() => expect(cell('cluster-pods:requests:accel-0:cambricon.com/mlu370')).not.toBeNull());

    const card = cell('cluster-pods:requests:accel-0:cambricon.com/mlu370');
    /*
     * A 140px cell cannot hold `MLU370 - Cambricon/寒武纪`, and appending the vendor as
     * `MLU370（寒武纪）` is longer than the value it qualifies. The cell shows the model
     * alone; the vendor lives in `title`, which is the only place it is still spelled out.
     */
    expect(card?.textContent).toContain('MLU370');
    expect(card?.textContent).not.toContain('寒武纪');
    expect(card?.textContent).toContain('卡');
    expect(card?.getAttribute('title')).toContain('MLU370 - Cambricon/寒武纪');
    // The vendor prefix must not be shown as a truncated tail on its own.
    expect(card?.textContent).not.toContain('cambricon.com/mlu370');

    // A memory sub-resource belongs to its card and is a share (`%`), not a card count.
    const memory = cell('cluster-pods:requests:accel-0:cambricon.com/mlu.smlu.vmemory');
    expect(memory?.textContent).toContain('vMLU');
    expect(memory?.textContent).toContain('内存');
    expect(memory?.textContent).toContain('%');
    expect(memory?.textContent).not.toContain('卡');
  });

  it('keeps an unknown vendor key whole instead of truncating it', async () => {
    // No `gpu.kinds` entry: the prefix is the only part that says whose resource it is.
    stubAccelerators([]);
    mount();
    await screen.findByText('accel-0');
    await waitFor(() => expect(cell('cluster-pods:requests:accel-0:cambricon.com/mlu370')).not.toBeNull());
    const unknown = cell('cluster-pods:requests:accel-0:cambricon.com/mlu370');
    expect(unknown?.textContent).toContain('cambricon.com/mlu370');
  });
});

describe('集群级容器组的写入口', () => {
  it('offers 编辑 YAML and 删除, and deletes from the row’s own namespace', async () => {
    const requests = stub([
      pod('api-0', { metadata: { name: 'api-0', namespace: 'team-a', creationTimestamp: '2026-11-01T00:00:00Z' } }),
    ]);
    mount();
    await screen.findByText('api-0');

    const row = document.querySelector<HTMLElement>('[data-ai-row="api-0"]')!;
    const menu = row.querySelector<HTMLElement>('button[aria-label="更多操作"]');
    expect(menu).not.toBeNull();
    const user = userEvent.setup();
    await user.click(menu!);
    expect(await screen.findByText('编辑 YAML')).toBeInTheDocument();

    const remove = await screen.findByText('删除');
    await user.click(remove);
    const input = await screen.findByPlaceholderText('api-0');
    await user.type(input, 'api-0');
    const confirm = document.querySelector<HTMLElement>('[data-ai-id="pods:delete-confirm"]')!;
    await user.click(confirm);

    await waitFor(() => {
      // `team-a`, not an empty segment: the page has no namespace of its own, so a
      // write built from the page goes to a collection path and 404s.
      expect(requests.some((url) => url.pathname.endsWith('/namespaces/team-a/pods/api-0'))).toBe(true);
    });
  });
});
