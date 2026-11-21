import { render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { NodeResourcesPanel } from '@/pages/cluster/NodeResourcesPanel';

/**
 * The 事件 tab's reason column.
 *
 * `BackOff` and `FailedScheduling` are terse even to a reader who knows Kubernetes.
 * The cell carries a Chinese sentence above the raw token, and the token stays visible
 * because that is what `kubectl describe` prints and what the reader searches for.
 *
 * A live cluster was not usable as evidence for this: the nodes reachable from the dev
 * backend had no Node events at all, so the two-line shape could not be observed in a
 * browser. These assertions are the ones a reader would make on a node that has them.
 */

/** One event as the API mapper hands it to the panel. */
function event(overrides: Record<string, unknown>) {
  return {
    metadata: { name: 'e1' },
    type: 'Warning',
    reason: 'BackOff',
    note: 'Back-off restarting failed container',
    deprecatedSource: { component: 'kubelet', host: 'node-a' },
    deprecatedCount: 3,
    deprecatedFirstTimestamp: '2026-11-21T10:00:00Z',
    deprecatedLastTimestamp: '2026-11-21T10:20:00Z',
    ...overrides,
  };
}

function mount(events: Array<Record<string, unknown>>) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.includes('events.k8s.io')) return Response.json({ items: events });
    return Response.json({ items: [] });
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <NodeResourcesPanel cluster="host" node="node-a" kind="events" />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The reason cell of each row, in order. */
function reasonCells(): HTMLElement[] {
  const table = document.querySelector('[data-ai-id="node-detail:events"]');
  if (!table) return [];
  return [...(table as HTMLElement).querySelectorAll('tbody tr')]
    .map((row) => row.children[1] as HTMLElement | undefined)
    .filter((cell): cell is HTMLElement => Boolean(cell) && cell!.textContent !== '');
}

/**
 * Wait until the table holds the given reason.
 *
 * The panel renders its table before the query resolves, so "a row exists" is true
 * with an empty first cell — asserting on row count alone reads the skeleton.
 */
async function waitForReason(reason: string): Promise<HTMLElement> {
  return waitFor(() => {
    const cell = reasonCells().find((candidate) => candidate.textContent?.includes(reason));
    expect(cell).toBeTruthy();
    return cell!;
  });
}

describe('node detail 事件 tab · reason column', () => {
  it('shows a sentence above the raw reason', async () => {
    mount([event({})]);
    const cell = await waitForReason('BackOff');

    // Two lines: the sentence a reader can act on, and the token they will search for.
    expect(cell.textContent).toContain('反复重启，正在退避重试');
    expect(cell.textContent).toContain('BackOff');
    // The two lines are siblings in a column flex, not one run-on string.
    const wrapper = cell.firstElementChild!;
    expect(wrapper.className).toContain('flex-col');
    expect(wrapper.children.length).toBe(2);
  });

  it('keeps the raw reason visible rather than only in a tooltip', async () => {
    mount([event({})]);
    const cell = await waitForReason('BackOff');

    // The token is rendered text, not an attribute: a tooltip would be invisible to a
    // reader scanning the column, and they are about to paste it into `kubectl`.
    expect(cell.querySelector('[title]')).toBeNull();
  });

  it('shows an unknown reason alone, without inventing a sentence', async () => {
    mount([event({ reason: 'SomeNewControllerReason' })]);
    const cell = await waitForReason('SomeNewControllerReason');

    expect(cell.textContent?.trim()).toBe('SomeNewControllerReason');
    // One span, one line: no second line, because there is nothing true to put on it.
    expect(cell.firstElementChild!.children.length).toBe(0);
  });

  it('matches reasons case-sensitively', async () => {
    // `backoff` is not a reason the API sends; folding case would hide a fixture typo
    // by silently translating it.
    mount([event({ reason: 'backoff' })]);
    const cell = await waitForReason('backoff');

    expect(cell.textContent?.trim()).toBe('backoff');
    expect(cell.firstElementChild!.children.length).toBe(0);
  });
});
