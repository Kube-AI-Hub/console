import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { nodesApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { api } from '@/api';

/**
 * Re-read one node immediately before editing it.
 *
 * A node's `resourceVersion` changes constantly without anyone touching its labels:
 * kubelet rewrites `status` (conditions, capacity, allocated resources) on a loop, and
 * every one of those writes bumps the version. So the version the page read when it
 * loaded — or worse, the one in a list row — is stale by the time a dialog is
 * submitted, and the merge patch is answered with
 *
 *   Operation cannot be fulfilled on nodes "…": the object has been modified;
 *   please apply your changes to the latest version and try again
 *
 * The taint dialog already re-reads for this reason (`NodeTaintsBulkDialog`); this hook
 * is the same rule for the three label paths. It is mounted *per open* — the caller
 * renders the dialog only while it is open — so every edit starts from a real read
 * rather than from a cache that merely looks fresh.
 *
 * The cache entry is dropped before the query subscribes: `staleTime: 0` still lets a
 * cached entry answer synchronously, which would hand the editor the previous visit's
 * version and reintroduce exactly the conflict this exists to avoid. `gcTime: 0` keeps
 * the read from outliving the dialog.
 */
export interface FreshNode {
  /** The node as the API reports it now, or `undefined` until the read lands. */
  node: NodeDetail | undefined;
  /** The read failed; `error` says why. */
  error: unknown;
  /**
   * The first read is still in flight — there is nothing to show yet.
   *
   * Only the first read. `isPending || isFetching` folded the first load and a refetch into
   * one flag, so a surface could not tell "no data yet" from "showing the previous answer
   * while re-reading", and the two looked identical: a skeleton either replaced the form on
   * every retry, or never appeared at all. The two are separate flags below.
   */
  loading: boolean;
  /**
   * A refetch is in flight while the previous answer is still on screen.
   *
   * What a surface marks as `refreshing`; it keeps its content and dims it.
   */
  refreshing: boolean;
  /**
   * Read again, keeping whatever the reader has typed.
   *
   * Used after a 409: the write lost a race, so the next attempt needs the version
   * that won it — but the reader's input is not the thing that was wrong. Resolves
   * with the node it read, so a caller that holds a version of its own can update it
   * without waiting for a render.
   */
  reload: () => Promise<NodeDetail | undefined>;
}

export function useFreshNode({ cluster, name }: { cluster: string; name: string }): FreshNode {
  const queryClient = useQueryClient();
  React.useState(() => {
    queryClient.removeQueries({ queryKey: ['node-fresh', cluster, name], exact: true });
    return true;
  });
  const query = useQuery({
    queryKey: ['node-fresh', cluster, name],
    queryFn: ({ signal }) => nodesApi(api).get({ cluster, name, namespace: '', signal }),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  return {
    node: query.data,
    error: query.error,
    loading: query.isPending,
    refreshing: query.isFetching && !query.isPending,
    reload: () => query.refetch().then((result) => result.data, () => undefined),
  };
}
