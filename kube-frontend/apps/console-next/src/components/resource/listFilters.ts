import * as React from 'react';
import { nodeListApi } from '@kube-ai-hub/api-client';
import { api } from '@/api';
import type { ListFilter } from '@kube-ai-hub/ui';
import { GPU_VENDOR_LABEL_KEYS } from '@/pages/cluster/gpuVendors';

/**
 * Reusable list filters.
 *
 * Each of these answers one question — "which accelerator", "which node" — and the
 * answer has to be the same on every page that asks it. Built per page, the vendor
 * list drifted: the node list offered the cluster's discovered vendors plus the bundled
 * names, while the GPU list offered only the bundled names, so a vendor an operator had
 * installed but this console had never heard of was unfilterable there.
 *
 * A hook rather than a component because a `ListFilter` is data: `ResourceList` already
 * knows how to render it — on a column header or in the toolbar, single- or multi-select,
 * with or without a search box. Returning the descriptor means a page cannot get the
 * rendering wrong, and adding a page means one line.
 *
 * The project picker lives in `components/projects/useProjects.ts` (`useProjectFilter`)
 * for the same reason; it is separate only because its data source is the project API.
 */

/**
 * Every accelerator vendor this cluster can show, as filter options.
 *
 * The bundled list unioned with what the API reports. The union matters in both
 * directions: a bundled name no node has yet still belongs in the picker (it is a
 * vendor the platform supports), and a discovered name that is not bundled must not be
 * silently unreachable.
 *
 * `CPU` is excluded by default: it is not an accelerator, and the pages using this
 * filter are about accelerators. `includeCpu` is for a page that lists CPU-only rows too.
 */
export function useVendorOptions(
  discovered: ReadonlyArray<string>,
  options: { includeCpu?: boolean; label: (vendor: string) => string } = { label: (vendor) => vendor },
): Array<{ value: string; label: string }> {
  const { includeCpu = false, label } = options;
  return React.useMemo(() => {
    const bundled = Object.keys(GPU_VENDOR_LABEL_KEYS).filter((key) => includeCpu || key !== 'CPU');
    const names = Array.from(new Set([...bundled, ...discovered.filter(Boolean)]));
    return names.map((vendor) => ({ value: vendor, label: label(vendor) }));
  }, [discovered, includeCpu, label]);
}

/**
 * A vendor filter, ready to drop into a schema.
 *
 * Single-select by default because the GPU listing endpoint matches `deviceVendor` with
 * one `strings.Contains`; the node endpoint splits on commas, so a page backed by it can
 * pass `multiple: true`. The flag is explicit rather than inferred — guessing from the
 * caller's API would be a hidden coupling.
 */
export function useVendorFilter(args: {
  /** Vendors the API reports for this cluster; see `useVendorOptions`. */
  discovered: ReadonlyArray<string>;
  title: string;
  allLabel: string;
  label: (vendor: string) => string;
  aiId: string;
  multiple?: boolean;
  includeCpu?: boolean;
  emptyText?: string;
  /** Column key, to render the filter on that header instead of in the toolbar. */
  column?: string;
}): ListFilter {
  const { discovered, title, allLabel, label, aiId, multiple = false, includeCpu = false, emptyText, column } = args;
  const options = useVendorOptions(discovered, { includeCpu, label });
  return React.useMemo(() => ({
    key: 'vendor',
    title,
    allLabel,
    // A handful of vendors, but an operator can install several and their order is not
    // memorable; typing two letters beats scanning.
    searchable: true,
    ...(multiple ? { multiple: true } : {}),
    ...(emptyText ? { emptyText } : {}),
    ...(column ? { column } : {}),
    aiId,
    options,
  }), [options, title, allLabel, aiId, multiple, emptyText, column]);
}

/**
 * Node options for a picker, searched on the server.
 *
 * The picker used to read every node once (`pageSize: -1`) and filter locally. A node
 * is ~34 KB — its whole status plus 44 labels — so a 10000-node cluster meant 323 MiB
 * of JSON parsed on the main thread to show a dropdown of names. Now it asks the server
 * for one bounded page, narrowed by `name` when the reader types.
 *
 * An empty query returns the **first page** rather than nothing: opening the picker and
 * seeing an empty box gives the reader no hint that nodes exist or what they are called,
 * and forces a keystroke before the control does anything. One page of 50 is a bounded,
 * predictable cost — it is the same read the list itself makes, not the whole cluster.
 *
 * Each option carries the node's internal IP as a second line and as a search keyword.
 * Names are not always what a reader has: an alert, a pod's `spec.nodeName` and a
 * ticket all tend to quote the address.
 *
 * The returned function is stable per cluster, so the filter's effect does not re-fire
 * on every render.
 */
export function useNodeSearch(cluster: string): (query: string) => Promise<Array<{ value: string; label: string; hint?: string; keywords?: string }>> {
  return React.useCallback(async (query: string) => {
    const trimmed = query.trim();
    const body = await nodeListApi(api).list({
      cluster, page: 1, pageSize: 50, sortBy: 'name', order: 'asc',
      ...(trimmed ? { keyword: trimmed } : {}),
    });
    return body.items.map((node) => ({
      value: node.name,
      label: node.name,
      ...(node.internalIP ? { hint: node.internalIP, keywords: `${node.name} ${node.internalIP}` } : {}),
    }));
  }, [cluster]);
}

/**
 * A node filter, ready to drop into a schema.
 *
 * A picker rather than a substring box: the reader should not have to know a node's name
 * before they can narrow by it, and a free-text field gives no hint that "gpu02" exists.
 */
export function useNodeFilter(args: {
  cluster: string;
  title: string;
  aiId: string;
  emptyText?: string;
  loadingText?: string;
  column?: string;
  multiple?: boolean;
}): ListFilter {
  const { cluster, title, aiId, emptyText, loadingText, column, multiple = false } = args;
  const loadOptions = useNodeSearch(cluster);
  return React.useMemo(() => ({
    key: 'nodeName',
    title,
    searchable: true,
    ...(multiple ? { multiple: true } : {}),
    ...(emptyText ? { emptyText } : {}),
    ...(loadingText ? { loadingText } : {}),
    ...(column ? { column } : {}),
    aiId,
    loadOptions,
  }), [loadOptions, title, aiId, emptyText, loadingText, column, multiple]);
}
