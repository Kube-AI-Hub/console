import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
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
 * Every node of the cluster, for a picker.
 *
 * `pageSize: -1` asks for the whole list in one read, which is what the node API means
 * by it. A cluster with enough nodes to make that expensive would need a remote-search
 * picker; the option list is the single place that change would land, which is the point
 * of keeping it here.
 *
 * Each option carries the node's internal IP as a second line and as a search keyword.
 * Names are not always what a reader has: an alert, a pod's `spec.nodeName` and a
 * ticket all tend to quote the address, and a picker that only matched names made the
 * reader look the name up first. The IP is a `hint` rather than part of the label so the
 * entry stays one short line for the common case.
 */
export function useNodeOptions(cluster: string): Array<{ value: string; label: string; hint?: string; keywords?: string }> {
  const query = useQuery({
    queryKey: ['list-filter-nodes', cluster],
    queryFn: ({ signal }) => nodeListApi(api).list({
      cluster, page: 1, pageSize: -1, sortBy: 'name', order: 'asc', signal,
    }),
    // Nodes join and leave rarely within a session.
    staleTime: 60_000,
    retry: false,
  });
  return React.useMemo(
    () => (query.data?.items ?? []).map((node) => ({
      value: node.name,
      label: node.name,
      ...(node.internalIP ? { hint: node.internalIP, keywords: `${node.name} ${node.internalIP}` } : {}),
    })),
    [query.data],
  );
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
  column?: string;
  multiple?: boolean;
}): ListFilter {
  const { cluster, title, aiId, emptyText, column, multiple = false } = args;
  const options = useNodeOptions(cluster);
  return React.useMemo(() => ({
    key: 'nodeName',
    title,
    searchable: true,
    ...(multiple ? { multiple: true } : {}),
    ...(emptyText ? { emptyText } : {}),
    ...(column ? { column } : {}),
    aiId,
    options,
  }), [options, title, aiId, emptyText, column, multiple]);
}
