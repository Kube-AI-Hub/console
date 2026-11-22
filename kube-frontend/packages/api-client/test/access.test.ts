import { describe, expect, it } from 'vitest';
import { createClient } from '../src/client';
import {
  isProtectedPlatformUser,
  namespaceMembersApi,
  passwordChecks,
  passwordProblem,
  platformRoleOf,
  toClusterRoleSummary,
  toLoginRecord,
  toUserSummary,
  toWorkspaceSummary,
  userDetailApi,
  usersWriteApi,
} from '../src/access';

/**
 * Platform access mapping.
 *
 * Every field that matters lives in metadata, and the platform has used more than
 * one key over time — so "which key" is the specification here.
 */

describe('platform role', () => {
  it('prefers the platform-role annotation', () => {
    expect(
      platformRoleOf({ metadata: { annotations: { 'iam.kubesphere.io/platform-role': 'platform-admin' } } }),
    ).toBe('platform-admin');
  });

  it('falls back to the legacy globalrole key', () => {
    // Older objects carry `globalrole`; reading only the new key shows an empty
    // column for accounts that do have a role.
    expect(
      platformRoleOf({ metadata: { annotations: { 'iam.kubesphere.io/globalrole': 'platform-regular' } } }),
    ).toBe('platform-regular');
  });

  it('is empty when neither key exists', () => {
    expect(platformRoleOf({ metadata: { annotations: {} } })).toBe('');
  });
});

describe('user summary', () => {
  it('treats a user with no status as active', () => {
    expect(toUserSummary({ metadata: { name: 'alice' } }).status).toBe('Active');
  });

  it('reports a disabled account as disabled', () => {
    expect(toUserSummary({ metadata: { name: 'bob' }, status: { state: 'Disabled' } }).status).toBe('Disabled');
  });

  it('prefers status.lastLoginTime over the annotation, which also changes on password reset', () => {
    const user = toUserSummary({
      metadata: {
        name: 'carol',
        annotations: { 'iam.kubesphere.io/last-login-time': '2026-01-01T00:00:00Z' },
      },
      status: { lastLoginTime: '2026-11-01T08:00:00Z' },
    });
    expect(user.lastLogin).toBe('2026-11-01T08:00:00Z');
  });

  it('falls back to the last-login annotation when status has none', () => {
    const user = toUserSummary({
      metadata: {
        name: 'carol',
        annotations: { 'iam.kubesphere.io/last-login-time': '2026-11-01T08:00:00Z' },
      },
    });
    expect(user.lastLogin).toBe('2026-11-01T08:00:00Z');
    expect(toUserSummary({ metadata: { name: 'nobody' } }).lastLogin).toBe('');
  });

  /*
   * `spec.email` wins over the annotation.
   *
   * Every write path in this console (create, admin edit, personal settings) sets the spec
   * field, and so does the old console's mapper; reading the annotation first left the 邮箱
   * column blank for every account that had one. The annotation stays as a fallback for
   * installations that only carry it.
   */
  it('prefers spec.email and falls back to the annotation', () => {
    const withSpec = toUserSummary({
      metadata: { name: 'carol', annotations: { email: 'stale@example.com' } },
      spec: { email: 'c@example.com' },
    });
    expect(withSpec.email).toBe('c@example.com');

    const annotationOnly = toUserSummary({
      metadata: { name: 'dave', annotations: { email: 'd@example.com' } },
    });
    expect(annotationOnly.email).toBe('d@example.com');
  });
});

describe('cluster role summary', () => {
  it('marks template roles and counts rules', () => {
    const role = toClusterRoleSummary({
      metadata: { name: 'role-template-manage-users' },
      rules: [{}, {}],
    });
    expect(role.system).toBe(true);
    expect(role.ruleCount).toBe(2);
  });

  it('does not mark a regular role as a template', () => {
    expect(toClusterRoleSummary({ metadata: { name: 'platform-admin' } }).system).toBe(false);
  });
});

describe('workspace summary', () => {
  it('calls a workspace with no clusters the host cluster', () => {
    // `spec.clusters` empty means "this cluster only", which the old console labels
    // "Cluster"; showing nothing there reads as missing data.
    expect(toWorkspaceSummary({ metadata: { name: 'ws' }, spec: { clusters: [] } }).clusters).toBe('Cluster');
  });

  it('counts multi-cluster associations', () => {
    const ws = toWorkspaceSummary({ metadata: { name: 'ws' }, spec: { clusters: [{}, {}, {}] }, status: { phase: 'Active' } });
    expect(ws.clusters).toBe('Multi-cluster (3)');
    expect(ws.status).toBe('Active');
  });
});

/**
 * Password rules.
 *
 * The console is stricter than the apiserver: the CRD wants 8–64 bytes plus lower case, upper
 * case and a digit, while the copy the reader sees also promises a special character. These
 * cases pin the whole rule, because the difference between "the form refused" and "the server
 * refused with a 422 full of regex" is exactly this function.
 */
describe('user detail', () => {
  it('reads lastLoginTime from status and does not substitute the annotation', async () => {
    const client = createClient({
      fetchImpl: (async () =>
        Response.json({
          metadata: {
            name: 'alice',
            creationTimestamp: '2026-01-01T00:00:00Z',
            annotations: {
              'iam.kubesphere.io/last-login-time': '2026-01-02T00:00:00Z',
              'kubesphere.io/description': 'ops',
            },
          },
          spec: { email: 'a@example.com' },
          status: { state: 'Active', lastLoginTime: '2026-11-01T08:00:00Z' },
        })) as typeof fetch,
    });
    const detail = await userDetailApi(client).get({ name: 'alice' });
    expect(detail.lastLoginTime).toBe('2026-11-01T08:00:00Z');
    expect(detail.email).toBe('a@example.com');
    expect(detail.description).toBe('ops');
    expect(detail.state).toBe('Active');
  });
});

describe('login records', () => {
  it('keeps missing success undefined and empty IP empty', () => {
    const mapped = toLoginRecord({
      metadata: { name: 'admin-1', creationTimestamp: '2026-11-14T21:00:23Z' },
      spec: { reason: 'authenticated successfully' },
    });
    expect(mapped.success).toBeUndefined();
    expect(mapped.sourceIP).toBe('');
    expect(mapped.reason).toBe('authenticated successfully');
  });

  it('maps a failed sign-in without turning a missing flag into false', () => {
    const failed = toLoginRecord({
      metadata: { name: 'admin-2' },
      spec: { success: false, sourceIP: '10.0.0.1', reason: 'invalid password' },
    });
    expect(failed.success).toBe(false);
    expect(failed.sourceIP).toBe('10.0.0.1');
    expect(toLoginRecord({ metadata: { name: 'x' }, spec: { success: 'yes' } }).success).toBeUndefined();
  });

  it('pages with sortBy createTime and uses totalItems, not the page length', async () => {
    const urls: URL[] = [];
    const client = createClient({
      fetchImpl: (async (input) => {
        urls.push(new URL(String(input), 'http://localhost'));
        return Response.json({
          totalItems: 100,
          items: Array.from({ length: 10 }, (_, index) => ({
            metadata: { name: `admin-${index}`, creationTimestamp: '2026-11-14T21:00:23Z' },
            spec: { success: true, sourceIP: '10.233.76.4', reason: 'authenticated successfully' },
          })),
        });
      }) as typeof fetch,
    });
    const page = await userDetailApi(client).loginRecords({ name: 'admin', page: 2, limit: 10 });
    expect(page.total).toBe(100);
    expect(page.items).toHaveLength(10);
    expect(page.items[0]?.success).toBe(true);
    expect(Object.fromEntries(urls[0]!.searchParams)).toMatchObject({
      page: '2',
      limit: '10',
      sortBy: 'createTime',
      ascending: 'false',
    });
  });

  it('does not invent a total when totalItems is missing', async () => {
    const client = createClient({
      fetchImpl: (async () => Response.json({ items: [{ metadata: { name: 'a' }, spec: {} }] })) as typeof fetch,
    });
    const page = await userDetailApi(client).loginRecords({ name: 'alice' });
    expect(page.total).toBe(1);
  });
});

describe('protected platform users', () => {
  it('protects preset accounts and the signed-in user, not an ordinary name', () => {
    expect(isProtectedPlatformUser('admin')).toBe(true);
    expect(isProtectedPlatformUser('sonarqube')).toBe(true);
    expect(isProtectedPlatformUser('alice', 'alice')).toBe(true);
    expect(isProtectedPlatformUser('alice', 'admin')).toBe(false);
    expect(isProtectedPlatformUser('ui-test')).toBe(false);
    expect(isProtectedPlatformUser('')).toBe(true);
  });
});

describe('user create', () => {
  it('always marks the account uninitialized and only sends a description when given one', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const client = createClient({
      fetchImpl: (async (_input, init) => {
        bodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        return Response.json({ metadata: { name: 'alice' } });
      }) as typeof fetch,
    });
    await usersWriteApi(client).create({
      name: 'alice',
      email: 'a@example.com',
      password: 'TcE2e@2026A',
      platformRole: 'platform-regular',
    });
    await usersWriteApi(client).create({
      name: 'bob',
      email: 'b@example.com',
      password: 'TcE2e@2026A',
      platformRole: 'platform-admin',
      description: 'temporary',
    });
    const first = (bodies[0]?.['metadata'] as { annotations: Record<string, string> }).annotations;
    const second = (bodies[1]?.['metadata'] as { annotations: Record<string, string> }).annotations;
    expect(first['iam.kubesphere.io/uninitialized']).toBe('true');
    expect(first['iam.kubesphere.io/platform-role']).toBe('platform-regular');
    expect(first).not.toHaveProperty('kubesphere.io/description');
    expect(second['iam.kubesphere.io/uninitialized']).toBe('true');
    expect(second['kubesphere.io/description']).toBe('temporary');
  });
});

describe('administrator password reset', () => {
  it('PUTs only the new password, never currentPassword', async () => {
    let url = '';
    let body: unknown;
    const client = createClient({
      fetchImpl: (async (input, init) => {
        url = String(input);
        body = JSON.parse(String(init?.body ?? '{}'));
        return Response.json({ message: 'success' });
      }) as typeof fetch,
    });
    await usersWriteApi(client).resetPassword({ name: 'alice', password: 'TcE2e@2026B' });
    expect(url).toContain('/kapis/iam.kubesphere.io/v1alpha2/users/alice/password');
    expect(body).toEqual({ password: 'TcE2e@2026B' });
    expect(body).not.toHaveProperty('currentPassword');
  });
});

describe('password problem', () => {
  it('accepts a password that satisfies every requirement', () => {
    expect(passwordProblem('Abcdefg1@')).toBeNull();
  });

  it('names the first unmet requirement, shortest first', () => {
    expect(passwordProblem('Abc1@')).toBe('too-short');
    expect(passwordProblem('12345678')).toBe('no-letter');
    expect(passwordProblem('ABCDEFG1@')).toBe('no-lower');
    expect(passwordProblem('abcdefg1@')).toBe('no-upper');
    expect(passwordProblem('Abcdefgh@')).toBe('no-digit');
  });

  it('requires a special character, which the apiserver does not', () => {
    // The platform accepts this one; the console does not, on purpose.
    expect(passwordProblem('Abcdefg1')).toBe('no-special');
  });

  it('caps the length in bytes, not characters', () => {
    // 30 Chinese characters: 30 characters but 90 bytes, and the CRD counts bytes.
    expect(passwordProblem('密'.repeat(30) + 'Aa1@')).toBe('too-long');
  });

  it('reports each requirement for the strength panel', () => {
    expect(passwordChecks('abc')).toEqual({ length: false, letterCase: false, digit: false, special: false });
    expect(passwordChecks('Abcdefg1')).toEqual({ length: true, letterCase: true, digit: true, special: false });
    expect(passwordChecks('Abcdefg1@')).toEqual({ length: true, letterCase: true, digit: true, special: true });
  });
});


/**
 * 分配企业空间's second write: binding a project administrator.
 *
 * The old console's `project.assignworkspace` patches the workspace label and then calls
 * `UserStore.create`, which resolves to this route. Writing only the label leaves the
 * named administrator with no role in the project — the regression these cases exist to
 * prevent.
 */
describe('namespace members', () => {
  it('binds through the unprefixed member route and sends the role', async () => {
    const calls: string[] = [];
    let body: unknown;
    const client = createClient({
      fetchImpl: (async (input, init) => {
        const url = String(input);
        calls.push(`${init?.method ?? 'GET'} ${url.replace('http://localhost', '')}`);
        if (url.includes('/users/')) {
          return new Response(JSON.stringify({ metadata: { name: 'alice' } }), { headers: { 'content-type': 'application/json' } });
        }
        body = init?.body ? JSON.parse(String(init.body)) : undefined;
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });

    await namespaceMembersApi(client).invite({ cluster: 'host', namespace: 'demo', username: 'alice' });

    /*
     * No `klusters/<cluster>` segment: the old console wrote one and the backend we run
     * answers that path with 404 while the unprefixed route answers 200 (mlu370,
     * 2026-11-22). A cluster segment here would make the bind silently fail.
     */
    /*
     * Three calls: the account check, the role probe, then the bind. The probe exists
     * because a member cluster can answer 404 for the role itself, and the reader needs a
     * sentence that says so instead of a bare "Resource not found".
     */
    expect(calls).toEqual([
      'GET /kapis/iam.kubesphere.io/v1alpha2/users/alice',
      'GET /kapis/iam.kubesphere.io/v1alpha2/namespaces/demo/roles/admin',
      'POST /kapis/iam.kubesphere.io/v1alpha2/namespaces/demo/members',
    ]);
    // The project administrator is the `admin` role, as in the old action.
    expect(body).toEqual([{ username: 'alice', roleRef: 'admin' }]);
  });

  it('refuses a username the platform does not have', async () => {
    // The binding endpoint validates the role but not the account: a typo'd username is
    // accepted and then matches nobody, so the account has to be checked here.
    const client = createClient({
      fetchImpl: (async () => new Response('{}', {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch,
    });
    await expect(namespaceMembersApi(client).invite({ cluster: 'host', namespace: 'demo', username: 'nobody' }))
      .rejects.toThrow();
  });

  it('treats an existing binding as success, so a retry is idempotent', async () => {
    // The documented recovery from a half-finished 分配企业空间 is "retry the bind". If a
    // 409 were an error, that retry could never succeed once the first attempt created it.
    const client = createClient({
      fetchImpl: (async (input, init) => {
        const url = String(input);
        if (url.includes('/users/')) {
          return new Response(JSON.stringify({ metadata: { name: 'alice' } }), { headers: { 'content-type': 'application/json' } });
        }
        if (init?.method === 'POST') {
          return new Response(JSON.stringify({ message: 'already exists' }), {
            status: 409,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });
    await expect(namespaceMembersApi(client).invite({ cluster: 'host', namespace: 'demo', username: 'alice' })).resolves.toBeUndefined();
  });

  it('lists the project’s members with their roles', async () => {
    const client = createClient({
      fetchImpl: (async () => new Response(JSON.stringify({
        items: [{ username: 'alice', roleRef: 'admin' }, { metadata: { name: 'bob' }, roleRef: 'viewer' }],
      }), { headers: { 'content-type': 'application/json' } })) as typeof fetch,
    });
    await expect(namespaceMembersApi(client).list({ cluster: 'host', namespace: 'demo' })).resolves.toEqual([
      { username: 'alice', roleRef: 'admin' },
      { username: 'bob', roleRef: 'viewer' },
    ]);
  });
});


describe('namespace members on a member cluster', () => {
  /*
   * The regression this pins: a namespace that lives only on a member cluster cannot be
   * resolved from the host, so binding `admin` there answered
   * `404 role.rbac.authorization.k8s.io "admin" not found` — which the dialog showed as
   * "Resource not found" after the workspace label had already been written.
   *
   * Measured on mlu370 (2026-11-22) against `weave`, which exists only on `agent`:
   * the host route answers 404, `/kapis/clusters/agent/...` answers 200.
   *
   * The old console did not hit this because it wrote `/klusters/<c>/...` and then
   * rewrote the path in `src/utils/index.js` `getClusterUrl()` into exactly the shape
   * asserted below — the segment moved in front of the API group, not dropped.
   */
  it('binds through the kapis cluster prefix, not the host route', async () => {
    const calls: string[] = [];
    const client = createClient({
      fetchImpl: (async (input, init) => {
        const url = String(input);
        calls.push(`${init?.method ?? 'GET'} ${url.replace('http://localhost', '')}`);
        if (url.includes('/users/')) {
          return new Response(JSON.stringify({ metadata: { name: 'alice' } }), { headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });

    await namespaceMembersApi(client).invite({ cluster: 'agent', namespace: 'weave', username: 'alice' });

    // The account check stays on the platform route: users are platform objects, and a
    // member prefix there would answer 404 for every real account.
    expect(calls[0]).toBe('GET /kapis/iam.kubesphere.io/v1alpha2/users/alice');
    // The role probe and the binding both carry the cluster: without it the host cannot
    // find the namespace's `admin` Role and answers 404.
    expect(calls[1]).toBe('GET /kapis/clusters/agent/iam.kubesphere.io/v1alpha2/namespaces/weave/roles/admin');
    expect(calls[2]).toBe('POST /kapis/clusters/agent/iam.kubesphere.io/v1alpha2/namespaces/weave/members');
    // The old console's spelling stays wrong on this backend.
    expect(calls[2]).not.toContain('klusters');
  });

  it('reads the member list through the same prefix', async () => {
    const calls: string[] = [];
    const client = createClient({
      fetchImpl: (async (input, init) => {
        calls.push(`${init?.method ?? 'GET'} ${String(input).replace('http://localhost', '')}`);
        return new Response(JSON.stringify({ items: [{ username: 'alice', roleRef: 'admin' }] }), {
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch,
    });

    await namespaceMembersApi(client).list({ cluster: 'agent', namespace: 'weave' });
    expect(calls[0]).toBe('GET /kapis/clusters/agent/iam.kubesphere.io/v1alpha2/namespaces/weave/members?limit=-1');
  });

  it('keeps the host route for the host cluster', async () => {
    const calls: string[] = [];
    const client = createClient({
      fetchImpl: (async (input, init) => {
        calls.push(`${init?.method ?? 'GET'} ${String(input).replace('http://localhost', '')}`);
        if (String(input).includes('/users/')) {
          return new Response(JSON.stringify({ metadata: { name: 'alice' } }), { headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });

    await namespaceMembersApi(client).invite({ cluster: 'host', namespace: 'argo', username: 'alice' });
    // A host namespace must not gain a `/kapis/clusters/host/` segment: that spelling is
    // for member clusters only and would be a second code path to keep correct.
    expect(calls[2]).toBe('POST /kapis/iam.kubesphere.io/v1alpha2/namespaces/argo/members');
  });
});

  it('names the missing role instead of surfacing a bare 404', async () => {
    /*
     * The reported failure: a project on a member cluster had no default roles yet, so the
     * bind answered `404 role.rbac.authorization.k8s.io "admin" not found` and the dialog
     * showed only "Resource not found" — after the workspace label had already been
     * written, which makes it look like the assignment itself failed.
     */
    const client = createClient({
      fetchImpl: (async (input, init) => {
        const url = String(input);
        if (url.includes('/users/')) {
          return new Response(JSON.stringify({ metadata: { name: 'alice' } }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.includes('/roles/') && (init?.method ?? 'GET') === 'GET') {
          return new Response(JSON.stringify({ kind: 'Status', reason: 'NotFound' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
    });

    await expect(
      namespaceMembersApi(client).invite({ cluster: 'agent', namespace: 'weave', username: 'alice' }),
    ).rejects.toThrow(/Role "admin" does not exist in project "weave"/);
  });
