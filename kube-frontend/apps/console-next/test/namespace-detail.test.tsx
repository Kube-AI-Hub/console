import { describe, expect, it, vi } from 'vitest';
import { containerDefaultsOf } from '@/pages/cluster/NamespaceQuotaTab';
import { isNamespaceTabKey } from '@/pages/cluster/NamespaceDetailPage';

/**
 * The project detail's pure logic: the tab whitelist and the LimitRange projection.
 *
 * The editor itself is a dialog with a form; what can be wrong without rendering is
 * these two functions — a tab key the route does not accept, and a projection that
 * picks the wrong `spec.limits[]` entry (which would silently rewrite a `Pod` limit as
 * a `Container` default).
 */
describe('namespace detail tabs', () => {
  it('accepts exactly the four tabs the old console had', () => {
    for (const key of ['overview', 'pods', 'gateway', 'quota']) expect(isNamespaceTabKey(key)).toBe(true);
  });

  it('rejects a stale or invented tab key so the page opens on 概览', () => {
    for (const key of ['', 'events', 'Overview', undefined, 'pods/1']) {
      expect(isNamespaceTabKey(key as string | undefined)).toBe(false);
    }
  });
});

describe('containerDefaultsOf', () => {
  it('returns the Container entry and ignores every other type', () => {
    const projected = containerDefaultsOf({
      name: 'limits',
      resourceVersion: '1',
      limits: [],
      rawLimits: [
        { type: 'Pod', max: { cpu: '4' } },
        { type: 'Container', default: { cpu: '500m' }, defaultRequest: { cpu: '100m' } },
      ],
    });
    expect(projected).toEqual({ default: { cpu: '500m' }, defaultRequest: { cpu: '100m' } });
  });

  it('drops an empty bucket instead of returning an empty object', () => {
    const projected = containerDefaultsOf({
      name: 'limits',
      resourceVersion: '1',
      limits: [],
      rawLimits: [{ type: 'Container', default: { memory: '1Gi' } }],
    });
    // `exactOptionalPropertyTypes`: a missing key and `{}` are different, and the editor
    // spreads this into the object it writes.
    expect(projected).toEqual({ default: { memory: '1Gi' } });
    expect('defaultRequest' in projected).toBe(false);
  });

  it('returns nothing for a project with no LimitRange', () => {
    expect(containerDefaultsOf(undefined)).toEqual({});
  });
});

describe('physical resource scope', () => {
  /**
   * `rangeMetricsApi.cluster({ scope: 'namespace' })` used to emit the literal path
   * segment `namespace`, which is not a resource: the panel answered 404 and the tab said
   * 资源不存在. The scope and its name have to be built together.
   */
  it('builds namespaces/<name>, not the bare word namespace', async () => {
    const { rangeMetricsApi } = await import('@kube-ai-hub/api-client');
    const request = vi.fn(async () => ({ results: [] }));
    const api = rangeMetricsApi({ request } as never);
    await api.cluster({
      cluster: 'host',
      scope: 'namespace',
      namespace: 'spaces',
      metrics: ['namespace_cpu_usage'],
      start: 0,
      end: 60_000,
      step: '60s',
    });
    const path = String((request.mock.calls[0] as unknown[])[0]);
    expect(path).toContain('/namespaces/spaces');
    expect(path).not.toMatch(/\/namespaces?$/);
    expect(path).not.toContain('/namespace?');
  });

  it('falls back to the cluster read when a namespace scope has no name', async () => {
    const { rangeMetricsApi } = await import('@kube-ai-hub/api-client');
    const request = vi.fn(async () => ({ results: [] }));
    const api = rangeMetricsApi({ request } as never);
    await api.cluster({ cluster: 'host', scope: 'namespace', metrics: ['namespace_cpu_usage'], start: 0, end: 60_000, step: '60s' });
    expect(String((request.mock.calls[0] as unknown[])[0])).toMatch(/\/cluster$/);
  });
});
