/**
 * Where a member-cluster segment goes in a ks-apiserver path.
 *
 * Measured on the A100 deployment (two clusters: `host` and `xc`):
 *
 *   /apis/clusters/xc/apps/v1/namespaces/default/deployments     200
 *   /apis/apps/v1/clusters/xc/namespaces/default/deployments     404
 *   /kapis/clusters/xc/resources.kubesphere.io/v1alpha3/nodes    200
 *   /kapis/resources.kubesphere.io/v1alpha3/clusters/xc/nodes    404
 *
 * So the segment belongs **immediately after the API root** (`/kapis`, `/apis`), before the
 * group -- not after the group/version, which is where this app originally put it. A single-
 * cluster install never showed it: every read went to the host cluster, where the segment is
 * omitted entirely. On a deployment with a member cluster, every cluster-scoped read of that
 * member answered 404.
 *
 * `prefix` is the whole API prefix as the app builds it today (`/kapis/<group>/<version>`,
 * `/apis/<group>/<version>`, or `/api/v1`). The host cluster keeps its original path: `host` is
 * the cluster the apiserver already runs in, and `clusters/host/...` is not the same request.
 *
 * `/api/v1` (the core group) has no cluster-scoped form on this deployment -- `/api/v1/clusters/
 * xc/nodes` answers 404 -- so core resources of a member cluster have to go through the kapis
 * resources proxy instead. That is a separate fix; this helper leaves `/api/v1` untouched rather
 * than inventing a path that does not exist.
 */
export function clusterScoped(prefix: string, cluster: string | undefined, rest: string): string {
  if (!cluster || cluster === 'host') return `${prefix}/${rest}`;
  const match = /^(\/(?:kapis|apis))\/(.*)$/.exec(prefix);
  if (!match) return `${prefix}/${rest}`;
  return `${match[1]}/clusters/${encodeURIComponent(cluster)}/${match[2]}/${rest}`;
}

/**
 * A core-group (`/api/v1/...`) read, routed to the right cluster.
 *
 * The core group has no member-cluster form: `/api/v1/clusters/xc/nodes` answers 404. The generic
 * kapis resources proxy does accept the same shape with a cluster segment, and answers 200 for
 * core resources of a member cluster (measured:
 * `/kapis/clusters/xc/resources.kubesphere.io/v1alpha3/namespaces/default/secrets`). So a member
 * read is rewritten onto that proxy rather than left to fail.
 *
 * `rest` is the part after `/api/v1/`, e.g. `namespaces/default/secrets` or `nodes`.
 */
export function corePath(cluster: string | undefined, rest: string): string {
  if (!cluster || cluster === 'host') return `/api/v1/${rest}`;
  return clusterScoped('/kapis/resources.kubesphere.io/v1alpha3', cluster, rest);
}

/**
 * A core-group (`/api/v1/...`) read for the resources the kapis proxy does **not** serve.
 *
 * `corePath` routes a member read through the generic kapis proxy, which answers 200 for
 * pods, secrets and configmaps — but **404 `resource is not supported`** for
 * `resourcequotas` and `limitranges` (measured on `agent`, 2026-11-22). The core group
 * does have a member form, and it is the same shape `coreWritePath` uses:
 *
 *   /api/clusters/agent/v1/namespaces/default/resourcequotas   200
 *   /api/clusters/agent/v1/namespaces/default/limitranges      200
 *   /kapis/clusters/agent/resources.kubesphere.io/v1alpha3/namespaces/default/resourcequotas  404
 *
 * Using `corePath` for those two made a member cluster's quota and limit-range blocks
 * report "unavailable" for objects that were readable all along — and on the project
 * detail that reads as "this project has no quota", which is a different fact.
 *
 * Host reads keep `/api/v1/...`: the cluster segment is only meaningful for a member.
 */
export function coreReadPath(cluster: string | undefined, rest: string): string {
  if (!cluster || cluster === 'host') return `/api/v1/${rest}`;
  return `/api/clusters/${encodeURIComponent(cluster)}/v1/${rest}`;
}

/**
 * A core-group (`/api/v1/...`) **write**, routed to the right cluster.
 *
 * The member form is `/api/clusters/<c>/v1/...`, not `/api/v1/clusters/<c>/...`.
 * Measured on the mlu370 deployment (2026-11-22, cluster `agent`):
 *
 *   GET    /api/clusters/agent/v1/nodes/a100-04          200
 *   PATCH  /api/clusters/agent/v1/nodes/a100-04          200
 *   POST   /api/clusters/agent/v1/namespaces/default/configmaps  201
 *   PATCH  /api/v1/nodes/a100-04                         404 (host has no such node)
 *   PATCH  /kapis/clusters/agent/resources.../nodes/a100-04      405
 *
 * This replaces an earlier guard that refused every member write. That guard was
 * written from a measurement of `/api/v1/clusters/<c>/...` (404) and `/kapis/...`
 * (405) and concluded the core group "has no member-cluster form". It does — the
 * segment goes between the API root and the version, the same place `clusterScoped`
 * puts it for grouped APIs. The cost of the wrong conclusion was that clearing a
 * taint on a member-cluster node failed with a platform-limitation message while the
 * old console performed the same write successfully.
 *
 * Refusing when the path cannot be built is still better than writing to the host
 * cluster behind the reader's back; what changed is that this path exists.
 */
export function coreWritePath(cluster: string | undefined, rest: string): string {
  if (!cluster || cluster === 'host') return `/api/v1/${rest}`;
  return `/api/clusters/${encodeURIComponent(cluster)}/v1/${rest}`;
}
