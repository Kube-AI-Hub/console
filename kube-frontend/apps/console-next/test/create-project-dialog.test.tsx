import { fireEvent, render, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createQueryClient } from '@/query';
import { I18nProvider } from '@/i18n';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';

/**
 * 创建项目.
 *
 * The old console's `Modals/ProjectCreate` asks for exactly three fields on the cluster
 * page (name, alias, description) — it hides the cluster picker because the caller passes
 * one, and the workspace picker because the caller passes none. These cases pin that
 * shape, the two regular expressions, the reserved `kube-` prefix, and the one body
 * difference the workspace list depends on.
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

interface Captured {
  bodies: unknown[];
  /** `GET` probes for the duplicate-name check. */
  probes: string[];
}

function stub(options: { taken?: boolean } = {}): Captured {
  const captured: Captured = { bodies: [], probes: [] };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.method === 'POST') {
      captured.bodies.push(init.body ? JSON.parse(String(init.body)) : undefined);
      return json({ metadata: { name: 'demo' } }, 201);
    }
    captured.probes.push(url.pathname);
    return options.taken
      ? json({ metadata: { name: 'demo' } })
      : json({ kind: 'Status', reason: 'NotFound' }, 404);
  }));
  return captured;
}

function mount(props: { workspace?: string } = {}) {
  const client = createQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale="zh">
        <CreateProjectDialog open cluster="host" onOpenChange={() => {}} {...props} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const field = (key: string): HTMLInputElement | HTMLTextAreaElement =>
  document.getElementById(`ai-field-${key}`) as HTMLInputElement | HTMLTextAreaElement;

const submitButton = (): HTMLButtonElement => {
  const button = [...document.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === '创建');
  if (!button) throw new Error('create button not found');
  return button as HTMLButtonElement;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('create project dialog', () => {
  it('asks for name, alias and description only', async () => {
    stub();
    mount();
    await waitFor(() => expect(field('name')).toBeTruthy());
    expect(field('alias')).toBeTruthy();
    expect(field('description')).toBeTruthy();
    /*
     * No cluster or workspace picker. The old page hides both: `hideCluster` is true
     * because the caller passed a cluster, and no `workspace` is passed at all. Adding
     * either here would be a field the page never showed.
     */
    expect(field('cluster')).toBeNull();
    expect(field('workspace')).toBeNull();
  });

  it('rejects an uppercase, leading-hyphen or dotted name before any request', async () => {
    const captured = stub();
    mount();
    await waitFor(() => expect(field('name')).toBeTruthy());

    for (const invalid of ['Demo', '-demo', 'de.mo', 'demo_1']) {
      fireEvent.change(field('name'), { target: { value: invalid } });
      fireEvent.click(submitButton());
      await waitFor(() => expect(document.querySelector('[role="alert"]')).toBeTruthy());
    }
    // Nothing was sent: the pattern is a local rule, so a bad name costs no round trip.
    expect(captured.probes).toEqual([]);
    expect(captured.bodies).toEqual([]);
  });

  it('rejects the reserved kube- prefix with its own message', async () => {
    stub();
    mount();
    await waitFor(() => expect(field('name')).toBeTruthy());
    fireEvent.change(field('name'), { target: { value: 'kube-system' } });
    fireEvent.click(submitButton());
    // A generic pattern error would leave the reader guessing why a syntactically valid
    // name is refused; the prefix rule is the actual reason.
    await waitFor(() => expect(document.body.textContent).toContain('kube-'));
  });

  it('reports a taken name instead of creating a second project', async () => {
    const captured = stub({ taken: true });
    mount();
    await waitFor(() => expect(field('name')).toBeTruthy());
    fireEvent.change(field('name'), { target: { value: 'demo' } });
    fireEvent.click(submitButton());

    await waitFor(() => expect(document.querySelector('[data-ai-id="project-create:error"]')).toBeTruthy());
    expect(captured.bodies).toEqual([]);
    // The typed values survive the failure: retyping a rejected name is the cost of a
    // dialog that clears itself.
    expect(field('name').value).toBe('demo');
  });

  it('writes the alias and description as annotations, and no workspace label by default', async () => {
    const captured = stub();
    mount();
    await waitFor(() => expect(field('name')).toBeTruthy());
    fireEvent.change(field('name'), { target: { value: 'demo' } });
    // No space: the old `PATTERN_ALIAS_NAME` allows Chinese, letters, digits and inner
    // hyphens, and a space is not in it.
    fireEvent.change(field('alias'), { target: { value: 'DemoTeam' } });
    fireEvent.change(field('description'), { target: { value: '一个示例项目' } });
    fireEvent.click(submitButton());

    await waitFor(() => expect(captured.bodies.length).toBe(1));
    const body = captured.bodies[0] as {
      apiVersion: string;
      kind: string;
      metadata: { name: string; annotations?: Record<string, string>; labels?: Record<string, string> };
    };
    expect(body.kind).toBe('Namespace');
    expect(body.metadata.name).toBe('demo');
    expect(body.metadata.annotations).toEqual({
      'kubesphere.io/alias-name': 'DemoTeam',
      'kubesphere.io/description': '一个示例项目',
    });
    /*
     * The cluster page creates an unassigned project, exactly like the old page. The
     * `!=system-workspace` selector includes a namespace with no label, so it still lands
     * on 用户项目.
     */
    expect(body.metadata.labels).toBeUndefined();
  });

  it('labels the workspace when the workspace page passes one', async () => {
    const captured = stub();
    mount({ workspace: 'llm-apps' });
    await waitFor(() => expect(field('name')).toBeTruthy());
    fireEvent.change(field('name'), { target: { value: 'demo' } });
    fireEvent.click(submitButton());

    await waitFor(() => expect(captured.bodies.length).toBe(1));
    const body = captured.bodies[0] as { metadata: { labels?: Record<string, string> } };
    // The label is what puts the new project in that workspace's list at all.
    expect(body.metadata.labels).toEqual({ 'kubesphere.io/workspace': 'llm-apps' });
  });

  it('validates the alias with the old PATTERN_ALIAS_NAME', async () => {
    const captured = stub();
    mount();
    await waitFor(() => expect(field('alias')).toBeTruthy());
    fireEvent.change(field('name'), { target: { value: 'demo' } });
    // A leading hyphen is what the old pattern rejected.
    fireEvent.change(field('alias'), { target: { value: '-Demo' } });
    fireEvent.click(submitButton());
    await waitFor(() => expect(document.querySelector('[role="alert"]')).toBeTruthy());
    expect(captured.bodies).toEqual([]);

    /*
     * Chinese is allowed, as in the old console — and a corrected value must actually
     * submit. `ResourceForm` re-validates on submit, so the assertion is a second click,
     * not the error disappearing on keystroke.
     */
    fireEvent.change(field('alias'), { target: { value: '示例团队' } });
    fireEvent.click(submitButton());
    await waitFor(() => expect(captured.bodies.length).toBe(1));
  });
});
