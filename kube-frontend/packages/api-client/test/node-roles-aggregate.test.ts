import { describe, expect, it } from 'vitest';
import { createClient } from '../src/client';
import { nodeListApi } from '../src/node-list';

/**
 * The role filter's options come from `GET /nodes/stats`.
 *
 * They used to be aggregated in the browser from a `limit=-1` read of every node. On a
 * large cluster that is hundreds of MiB of JSON parsed on the main thread, so the server
 * now walks the same informer objects and returns the aggregate: `stats()` hands back
 * whatever `roles` the endpoint reported.
 *
 * Two exclusions are the server's, and the values below pin the shape this side must not
 * undo: `worker` is the default role (an explicit filter value meaning "not
 * control-plane"), and `control-plane` / its pre-1.20 alias `master` is what the `master`
 * filter already matches — listing either again would put 「控制平面节点」and「控制平面」
 * side by side, filtering identically.
 */
function harness(body: unknown) {
  const calls: Array<{ url: URL }> = [];
  const client = createClient({ fetchImpl: (async (input: RequestInfo | URL) => {
    calls.push({ url: new URL(String(input)) });
    return Response.json(body);
  }) as typeof fetch });
  return { api: nodeListApi(client), calls };
}

describe('node roles aggregate', () => {
  it('passes the endpoint\'s roles through, sorted for a stable dropdown', async () => {
    const { api, calls } = harness({
      total: 4, healthy: 4,
      roles: [{ role: 'storage', count: 3 }, { role: 'gpu-admin', count: 1 }],
    });

    /*
     * Sorted by role name so the dropdown order does not move between refreshes. The
     * endpoint returns them in whatever order its map iterates.
     */
    expect((await api.stats({ cluster: 'agent' })).roles).toEqual([
      { role: 'gpu-admin', count: 1 },
      { role: 'storage', count: 3 },
    ]);
    // One read, and it is the stats endpoint — not a `limit=-1` walk of every node.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.pathname.endsWith('/nodes/stats')).toBe(true);
    expect(calls[0]!.url.searchParams.get('limit')).toBeNull();
  });

  it('returns nothing when no node carries an extra role', async () => {
    const { api } = harness({ total: 2, healthy: 2, roles: [] });
    expect((await api.stats({ cluster: 'agent' })).roles).toEqual([]);
  });

  it('treats a missing roles field as no extra roles, not as a failure', async () => {
    /*
     * An older kube-server answers the same endpoint without `roles`. That is "the
     * cluster has no extra roles to offer", not an error: the filter falls back to its
     * built-in options, which is exactly what an empty list does.
     */
    const { api } = harness({ total: 2, healthy: 2 });
    expect((await api.stats({ cluster: 'host' })).roles).toEqual([]);
  });

  it('ignores a roles field that is not an array', async () => {
    const { api } = harness({ total: 1, healthy: 1, roles: { storage: 1 } });
    expect((await api.stats({ cluster: 'host' })).roles).toEqual([]);
  });
});
