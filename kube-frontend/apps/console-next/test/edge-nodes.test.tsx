import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { EdgeNodesPage } from '@/pages/cluster/EdgeNodesPage';
import { EdgeNodeJoinDialog, joinErrorField } from '@/pages/cluster/EdgeNodeJoinDialog';

vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

/**
 * The edge-node list is the node list with one selector swapped, so most of what these
 * tests pin is *agreement*: the same metric formatting, the same taint tooltip, the same
 * server-side filtering. The parts unique to this page are the edge selector, the
 * edge-scoped statistics, and the join dialog.
 */
const raw = {
  metadata: {
    name: 'sg', creationTimestamp: '2026-11-14T19:05:02Z',
    labels: { 'node-role.kubernetes.io/edge': '', 'node-role.kubernetes.io/agent': '' },
  },
  spec: { taints: [{ key: 'node-role.kubernetes.io/edge', effect: 'NoSchedule' }] },
  status: {
    addresses: [{ type: 'InternalIP', address: '172.27.19.69' }],
    conditions: [
      { type: 'Ready', status: 'True' },
      { type: 'MemoryPressure', status: 'False' },
    ],
    nodeInfo: {},
    allocatable: { cpu: '8', memory: '15471120Ki', pods: '110' },
  },
};

function mount(element: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider locale="zh">{element}</I18nProvider></QueryClientProvider>);
}

function stubFetch(handler: (url: URL) => Response | undefined) {
  const calls: URL[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    return handler(url) ?? Response.json({ items: [], totalItems: 0 });
  }));
  return calls;
}

describe('edge node list', () => {
  it('reads only edge-labelled nodes, from the server, with the edge scope on statistics', async () => {
    const calls = stubFetch((url) => {
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, CPU: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      return Response.json({ items: [raw], totalItems: 1 });
    });
    mount(<EdgeNodesPage cluster="host" />);
    await screen.findByText('sg');

    const list = calls.find((url) => url.pathname.endsWith('/nodes') && !url.pathname.endsWith('/stats'));
    expect(list).toBeDefined();
    // The positive selector, not the negated one the regular node list sends.
    expect(list!.searchParams.get('labelSelector')).toBe('node-role.kubernetes.io/edge');
    // Server-side paging: `limit` is the page size, never `-1` (read-everything).
    expect(list!.searchParams.get('limit')).toBe('10');

    const stats = calls.find((url) => url.pathname.endsWith('/stats'));
    expect(stats).toBeDefined();
    // Statistics describe the edge set; borrowing the fleet's numbers would put "2/3
    // healthy" above a one-row list.
    expect(stats!.searchParams.get('labelSelector')).toBe('node-role.kubernetes.io/edge');
  });

  it('renders every column the old console had, with representative content', async () => {
    stubFetch((url) => {
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, CPU: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [
        { metric_name: 'node_cpu_utilisation', data: { result: [{ metric: { node: 'sg' }, value: [0, '0.12'] }] } },
        { metric_name: 'node_cpu_usage', data: { result: [{ metric: { node: 'sg' }, value: [0, '0.96'] }] } },
        { metric_name: 'node_cpu_total', data: { result: [{ metric: { node: 'sg' }, value: [0, '8'] }] } },
        { metric_name: 'node_memory_utilisation', data: { result: [{ metric: { node: 'sg' }, value: [0, '0.18'] }] } },
        { metric_name: 'node_memory_usage_wo_cache', data: { result: [{ metric: { node: 'sg' }, value: [0, '2812612608'] }] } },
        { metric_name: 'node_memory_total', data: { result: [{ metric: { node: 'sg' }, value: [0, '15947284480'] }] } },
        { metric_name: 'node_pod_running_count', data: { result: [{ metric: { node: 'sg' }, value: [0, '4'] }] } },
        { metric_name: 'node_pod_quota', data: { result: [{ metric: { node: 'sg' }, value: [0, '110'] }] } },
      ] });
      return Response.json({ items: [raw], totalItems: 1 });
    });
    mount(<EdgeNodesPage cluster="host" />);
    const row = await screen.findByText('sg');
    expect(row).toBeInTheDocument();

    // The six facts the old list showed. The first version of this page dropped four of
    // them, and asserting only the headers would have passed with empty cells.
    //
    // Waited for rather than read immediately: the metrics are a second request that
    // resolves after the rows, so a synchronous read would see the names but not the
    // numbers.
    await waitFor(() => {
      const text = document.body.textContent ?? '';
      expect(text).toContain('172.27.19.69');          // internal IP, second line of the name
      expect(text).toContain('1 条污点');               // taint count beside the status
      expect(text).toContain('边缘');                   // role badge
      expect(text).toContain('12%');                    // CPU ratio
      expect(text).toContain('18%');                    // memory ratio
      expect(text).toContain('4%');                     // pods ratio
    });
    // Created-at is formatted, not the raw RFC 3339 the API sends.
    expect(document.body.textContent ?? '').not.toContain('2026-11-14T19:05:02Z');
  });

  it('sends search and status to the server and returns to page one', async () => {
    const calls = stubFetch((url) => {
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 1, healthy: 1, CPU: 1 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      return Response.json({ items: [raw], totalItems: 40 });
    });
    mount(<EdgeNodesPage cluster="host" />);
    await screen.findByText('sg');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('page') === '2')).toBe(true));

    await user.type(screen.getByRole('searchbox', { name: '按名称或 IP 搜索' }), '172.27');
    await waitFor(() => expect(calls.some((url) =>
      url.searchParams.get('name') === '172.27' && url.searchParams.get('page') === '1')).toBe(true));
  });

  it('keeps the statistics stable while the list narrows', async () => {
    const calls = stubFetch((url) => {
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 7, healthy: 6, CPU: 7 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      return Response.json({ items: [raw], totalItems: 7 });
    });
    mount(<EdgeNodesPage cluster="host" />);
    await screen.findByText('sg');
    expect(document.querySelector('[data-stat-key="total"]')).toHaveTextContent('7');

    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: '按名称或 IP 搜索' }), 'nothing-matches');
    await waitFor(() => expect(calls.some((url) => url.searchParams.get('name') === 'nothing-matches')).toBe(true));
    // The tile answers "what is in this cluster's edge set", not "what is on screen".
    expect(document.querySelector('[data-stat-key="total"]')).toHaveTextContent('7');
    expect(calls.filter((url) => url.pathname.endsWith('/stats')).every((url) => !url.searchParams.has('name'))).toBe(true);
  });

  it('shows a distinct empty state that points at the join flow, not a bare table', async () => {
    stubFetch((url) => {
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 0, healthy: 0 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      // The SSAR probe that gates 「添加边缘节点」 answers `allowed`; without it the page
      // hides the entry (an explicit `false` is the only value that hides it).
      if (url.pathname.includes('selfsubjectaccessreviews')) return Response.json({ allowed: true });
      return Response.json({ items: [], totalItems: 0 });
    });
    mount(<EdgeNodesPage cluster="host" />);
    // The empty state is the moment a reader needs the join command, so it says so.
    expect(await screen.findByText('暂无边缘节点')).toBeInTheDocument();
    expect(screen.getByText(/用「添加边缘节点」取得/)).toBeInTheDocument();
    /*
     * The action appears twice on purpose, and both copies are the shared list's:
     * `schema.primaryAction` renders in the toolbar *and* inside the empty state, because
     * a header button is easy to miss when an empty table body is what drew the eye. The
     * two carry distinct handles, so assert the empty-state one — that is the copy whose
     * absence would mean the empty state stopped offering a way out.
     */
    expect(document.querySelector('[data-ai-id="edgenodes:add"]')).toBeTruthy();
    expect(document.querySelector('[data-ai-id="empty-state:primary"]')).toBeTruthy();
  });

  it('offers a retry instead of an empty table when the read fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) return Response.json({ total: 0, healthy: 0 });
      if (url.pathname.includes('/monitoring.')) return Response.json({ results: [] });
      return new Response(JSON.stringify({ message: 'upstream is down' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }));
    mount(<EdgeNodesPage cluster="host" />);
    expect(await screen.findByRole('button', { name: '重试' }, { timeout: 5_000 })).toBeInTheDocument();
  });
});

describe('edge node join dialog', () => {
  it('maps the service refusal onto the field it names', () => {
    // The service names the field in prose; a wrong guess would mark the wrong input.
    expect(joinErrorField('Node name sg in use')).toBe('name');
    expect(joinErrorField('Node IP 172.27.19.69 in use')).toBe('ip');
    expect(joinErrorField('edge service unavailable')).toBeUndefined();
  });

  it('validates locally, then keeps the typed values when the service refuses the name', async () => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      calls.push(url);
      // The service's own shape: a refusal is `Failure` in the body with the field named.
      return Response.json({ code: 400, status: 'Failure', message: 'Node name sg in use' });
    }));
    mount(<EdgeNodeJoinDialog cluster="host" open onOpenChange={vi.fn()} />);
    const user = userEvent.setup();

    const name = await screen.findByRole('textbox', { name: /名称/ });
    const ip = screen.getByRole('textbox', { name: /内部 IP 地址/ });
    const submit = screen.getByRole('button', { name: '校验并取得命令' });

    // 1. Required fields: no request is sent for an empty form.
    await user.clear(name);
    await user.click(submit);
    expect(await screen.findByText('请设置边缘节点的名称。')).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    // 2. Format: still local.
    await user.type(name, 'Invalid_Name');
    await user.type(ip, 'not-an-ip');
    await user.click(submit);
    expect(await screen.findByText(/名称只能包含小写字母/)).toBeInTheDocument();
    expect(await screen.findByText('请输入合法的 IPv4 地址。')).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    // 3. The service's refusal lands on the name field, and both values survive: the
    //    reader changes one value, not both.
    await user.clear(name);
    await user.type(name, 'sg');
    await user.clear(ip);
    await user.type(ip, '172.27.19.69');
    await user.click(submit);
    expect(await screen.findByText('Node name sg in use')).toBeInTheDocument();
    expect(name).toHaveValue('sg');
    expect(ip).toHaveValue('172.27.19.69');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.searchParams.get('node_name')).toBe('sg');
    expect(calls[0]!.searchParams.get('node_ip')).toBe('172.27.19.69');
    expect(calls[0]!.searchParams.get('add_default_taint')).toBe('true');
  });

  it('shows the command on success, and success is the body status rather than the HTTP code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      code: 200, status: 'Succeeded',
      data: 'arch=$(uname -m); ./keadm join --kubeedge-version=1.13.0 --edgenode-name edgenode-x',
    })));
    mount(<EdgeNodeJoinDialog cluster="host" open onOpenChange={vi.fn()} />);
    const user = userEvent.setup();
    await user.clear(await screen.findByRole('textbox', { name: /名称/ }));
    await user.type(screen.getByRole('textbox', { name: /名称/ }), 'edgenode-x');
    await user.type(screen.getByRole('textbox', { name: /内部 IP 地址/ }), '172.27.19.98');
    await user.click(screen.getByRole('button', { name: '校验并取得命令' }));

    const command = await screen.findByLabelText('边缘节点配置命令');
    expect((command as HTMLTextAreaElement).value).toContain('keadm join');
    expect(screen.getByRole('button', { name: '复制命令' })).toBeInTheDocument();
  });

  it('treats a body-level Failure as a failure even when the transport says 200', async () => {
    // The contract is the body's `status`; a service that reports a refusal with 200 must
    // still not show a command.
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 200, status: 'Failure', message: 'edge service busy' })));
    mount(<EdgeNodeJoinDialog cluster="host" open onOpenChange={vi.fn()} />);
    const user = userEvent.setup();
    await user.clear(await screen.findByRole('textbox', { name: /名称/ }));
    await user.type(screen.getByRole('textbox', { name: /名称/ }), 'edgenode-y');
    await user.type(screen.getByRole('textbox', { name: /内部 IP 地址/ }), '172.27.19.97');
    await user.click(screen.getByRole('button', { name: '校验并取得命令' }));

    expect(await screen.findByText('edge service busy')).toBeInTheDocument();
    expect(screen.queryByLabelText('边缘节点配置命令')).toBeNull();
  });
});
