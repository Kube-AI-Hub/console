import { useQuery } from '@tanstack/react-query';
import { clustersApi } from '@kube-ai-hub/api-client';
import { api as apiClient } from '@/api';

/**
 * Whether the cluster behind this page can answer resource reads.
 *
 * A member cluster that has not joined returns **200 with an empty list** for most
 * kapis reads rather than an error — measured on `agent` while it was `Ready=False`:
 * the pods endpoint answered `totalItems: 0`. Without this check every panel on the
 * page reads that as "there is nothing here", which is a different and wrong fact:
 * the node list, the pod list and the event stream all go empty at once, and the
 * reader concludes the page is broken rather than that the cluster is down.
 *
 * The read is cheap and cached with the rest of the cluster's detail
 * (`cluster-detail`), so a page that already loads the cluster pays nothing.
 */
export interface ClusterReadiness {
  /** `undefined` while the read is in flight or has failed. */
  ready: boolean | undefined;
  /** The controller's own sentence, e.g. "Cluster is Not Ready now". */
  message: string;
  /** True only when the cluster is known not-ready. */
  notReady: boolean;
}

export function useClusterReady(cluster: string): ClusterReadiness {
  /*
   * Same query key and reader as the cluster layout and the shell's switcher.
   *
   * Three places now ask "is this cluster ready": the sidebar (disables rows), the
   * layout (replaces the page), and the panels that would otherwise render an empty
   * list. Two different keys would let them disagree — the sidebar showing rows while
   * a panel shows the not-ready notice, or worse, the notice outliving the recovery
   * because its own cache was never invalidated.
   */
  const query = useQuery({
    queryKey: ['clusters'],
    queryFn: ({ signal }) => clustersApi(apiClient).list({ signal }),
    staleTime: 30_000,
    retry: false,
  });
  const item = query.data?.items.find((entry) => entry.name === cluster);
  const ready = item?.ready;
  return {
    ready,
    message: item?.readyMessage ?? '',
    /*
     * Only when we positively know it is not ready. An in-flight or failed readiness
     * read must not turn a working page into a warning: "we could not check" is not
     * "the cluster is down".
     */
    notReady: ready === false,
  };
}
