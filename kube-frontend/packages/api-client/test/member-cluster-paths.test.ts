import { describe, expect, it } from 'vitest';
import { createClient } from '../src/client';
import { clusterScoped, corePath, coreWritePath } from '../src/paths';
import { configMapsApi } from '../src/configmaps';

/**
 * Where the member-cluster segment goes.
 *
 * Both rules were measured on a two-cluster deployment and both were broken:
 *
 *  - for a grouped API the segment was appended after the group/version, which 404s on a member;
 *  - for the core group it was omitted entirely, so a ConfigMap created from a member-cluster page
 *    silently landed on the host cluster. An attempt to fix that by refusing every member core
 *    write was itself wrong: the member form exists at `/api/clusters/<c>/v1/...`, measured on
 *    mlu370 (2026-11-22). Refusing made "clear this taint" fail on member nodes.
 *
 * These assertions are cheap and they are the only thing that will notice a regression: the pages
 * themselves look fine while writing to the wrong cluster.
 */
describe('member-cluster paths', () => {
  it('puts the cluster segment before the group, not after the version', () => {
    expect(clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', 'xc', 'nodes')).toBe(
      '/kapis/clusters/xc/resources.kubesphere.io/v1alpha3/nodes',
    );
    expect(clusterScoped('/apis/apps/v1', 'xc', 'namespaces/ns/deployments')).toBe(
      '/apis/clusters/xc/apps/v1/namespaces/ns/deployments',
    );
    // The host cluster keeps its original path: `clusters/host/...` is not the same request.
    expect(clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', 'host', 'nodes')).toBe(
      '/kapis/resources.kubesphere.io/v1alpha3/nodes',
    );
    expect(clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', undefined, 'nodes')).toBe(
      '/kapis/resources.kubesphere.io/v1alpha3/nodes',
    );
  });

  it('routes a core read of a member through the kapis proxy', () => {
    expect(corePath('xc', 'namespaces/ns/secrets')).toBe(
      '/kapis/clusters/xc/resources.kubesphere.io/v1alpha3/namespaces/ns/secrets',
    );
    expect(corePath('host', 'nodes')).toBe('/api/v1/nodes');
  });

  it('puts a core write on the member cluster instead of the host', () => {
    expect(coreWritePath('host', 'namespaces/ns/configmaps')).toBe('/api/v1/namespaces/ns/configmaps');
    /*
     * The member segment goes between the API root and the version. Measured on
     * mlu370: `/api/clusters/agent/v1/namespaces/default/configmaps` → 201. The form
     * this test used to assert — refusal — came from measuring
     * `/api/v1/clusters/agent/...` (404) and `/kapis/...` (405), which are different
     * URLs, not evidence that no member form exists.
     */
    expect(coreWritePath('agent', 'namespaces/ns/configmaps')).toBe('/api/clusters/agent/v1/namespaces/ns/configmaps');
    expect(coreWritePath(undefined, 'nodes/gpu01')).toBe('/api/v1/nodes/gpu01');
  });

  it('keeps a grouped write on the member cluster, where it is supported', () => {
    // `/apis/<group>` has a member form, so an ingress/job create is allowed there.
    expect(clusterScoped('/apis/networking.k8s.io/v1', 'xc', 'namespaces/ns/ingresses')).toBe(
      '/apis/clusters/xc/networking.k8s.io/v1/namespaces/ns/ingresses',
    );
  });

  it('sends a create to the cluster the page is showing', async () => {
    const calls: string[] = [];
    const client = createClient({ fetchImpl: (async (input) => {
      calls.push(String(input));
      return new Response('{}', { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch });

    await configMapsApi(client).create({ namespace: 'spaces', name: 'x', data: {} } as never, 'agent');
    expect(calls.map((call) => new URL(call).pathname))
      .toEqual(['/api/clusters/agent/v1/namespaces/spaces/configmaps']);
  });
});
