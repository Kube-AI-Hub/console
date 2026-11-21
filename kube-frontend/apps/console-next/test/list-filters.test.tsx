import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { useNodeFilter, useVendorFilter } from '@/components/resource/listFilters';
import { GPU_VENDOR_LABEL_KEYS } from '@/pages/cluster/gpuVendors';

/**
 * The shared list filters exist so a page cannot get the option list wrong.
 *
 * The drift this replaces: the node page offered the bundled vendors plus the ones
 * the cluster reports, while the GPU page offered only the bundled ones — so a vendor
 * an operator had installed but this console had never heard of was filterable on one
 * page and invisible on the other. These pin the union, the single/multi flag and the
 * search box, because those are the three things that drifted.
 */
function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, {
    client: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  }, children);
}

const label = (vendor: string) => vendor.toUpperCase();

describe('useVendorFilter', () => {
  it('offers the bundled vendors unioned with what the cluster reports', () => {
    const { result } = renderHook(
      () => useVendorFilter({ discovered: ['acme'], title: 'Vendor', allLabel: 'All', label, aiId: 'x:filter:vendor' }),
      { wrapper },
    );
    const values = result.current.options!.map((option) => option.value);
    // Every bundled accelerator is there, so a supported vendor with no node yet is
    // still selectable.
    for (const key of Object.keys(GPU_VENDOR_LABEL_KEYS)) {
      if (key === 'CPU') continue;
      expect(values).toContain(key);
    }
    // And an installed-but-unbundled vendor is not silently unreachable.
    expect(values).toContain('acme');
    // CPU is not an accelerator, so it is not offered by default.
    expect(values).not.toContain('CPU');
  });

  it('is searchable and single-select unless asked otherwise', () => {
    const { result } = renderHook(
      () => useVendorFilter({ discovered: [], title: 'Vendor', allLabel: 'All', label, aiId: 'x:filter:vendor' }),
      { wrapper },
    );
    expect(result.current.searchable).toBe(true);
    // Single by default: the GPU endpoint matches one substring, so a comma list
    // would match nothing.
    expect(result.current.multiple).toBeUndefined();
  });

  it('honours multiple when the backing endpoint splits on commas', () => {
    const { result } = renderHook(
      () => useVendorFilter({ discovered: [], title: 'Vendor', allLabel: 'All', label, aiId: 'x:filter:vendor', multiple: true }),
      { wrapper },
    );
    expect(result.current.multiple).toBe(true);
  });

  it('keeps CPU available for a page that lists CPU-only rows', () => {
    const { result } = renderHook(
      () => useVendorFilter({ discovered: [], title: 'Vendor', allLabel: 'All', label, aiId: 'x:filter:vendor', includeCpu: true }),
      { wrapper },
    );
    expect(result.current.options!.map((option) => option.value)).toContain('CPU');
  });
});

describe('useNodeFilter', () => {
  it('is a searchable picker, not a substring box', () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ items: [], totalItems: 0 })));
    const { result } = renderHook(
      () => useNodeFilter({ cluster: 'host', title: 'Node', aiId: 'x:filter:node' }),
      { wrapper },
    );
    // No `type: 'text'`: the reader picks from nodes that exist instead of having to
    // know a name before they can narrow by it.
    expect(result.current.type).toBeUndefined();
    expect(result.current.searchable).toBe(true);
    expect(result.current.key).toBe('nodeName');
  });

  it('places the filter on a column header when asked', () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ items: [], totalItems: 0 })));
    const { result } = renderHook(
      () => useNodeFilter({ cluster: 'host', title: 'Node', aiId: 'x:filter:node', column: 'nodeName' }),
      { wrapper },
    );
    expect(result.current.column).toBe('nodeName');
  });

  it('asks the server for matches instead of shipping every node', async () => {
    /*
     * A node is ~34 KB (44 labels plus its whole status), so a 10000-node cluster used
     * to mean 323 MiB of JSON parsed on the main thread to fill this dropdown. The
     * picker now sends the typed text as the `name` parameter and takes what comes
     * back — the request URL is the contract worth pinning.
     */
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      calls.push(url);
      return Response.json({
        items: [{ metadata: { name: 'gpu02' }, status: { addresses: [{ type: 'InternalIP', address: '172.16.10.21' }] } }],
        totalItems: 1,
      });
    }));
    const { result } = renderHook(
      () => useNodeFilter({ cluster: 'host', title: 'Node', aiId: 'x:filter:node' }),
      { wrapper },
    );

    // The whole list is never requested.
    expect(result.current.options).toBeUndefined();
    expect(typeof result.current.loadOptions).toBe('function');

    const options = await result.current.loadOptions!('gpu');
    const last = calls.at(-1)!;
    expect(last.searchParams.get('name')).toBe('gpu');
    // A bounded page, not `limit=-1`.
    expect(last.searchParams.get('limit')).not.toBe('-1');

    // The IP is a second line, not part of the name, and it is searchable.
    expect(options).toHaveLength(1);
    expect(options[0]!.label).toBe('gpu02');
    expect(options[0]!.hint).toBe('172.16.10.21');
    expect(options[0]!.keywords).toContain('172.16.10.21');
  });

  it('returns the first page for an empty query', async () => {
    /*
     * Opening the picker has to show something: an empty box gives no hint that nodes
     * exist or what they are called, and forces a keystroke before the control does
     * anything. One bounded page is the same read the list itself makes — not the whole
     * cluster, which is what this picker used to do.
     */
    const calls: URL[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      calls.push(url);
      return Response.json({ items: [{ metadata: { name: 'gpu02' }, status: {} }], totalItems: 1 });
    }));
    const { result } = renderHook(
      () => useNodeFilter({ cluster: 'host', title: 'Node', aiId: 'x:filter:node' }),
      { wrapper },
    );

    const options = await result.current.loadOptions!('   ');
    expect(options.map((option) => option.value)).toEqual(['gpu02']);
    const last = calls.at(-1)!;
    // No `name` narrowing, and still a bounded page.
    expect(last.searchParams.has('name')).toBe(false);
    expect(last.searchParams.get('limit')).toBe('50');
    expect(last.searchParams.get('page')).toBe('1');
  });

  it('omits the hint for a node that reports no address', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      items: [{ metadata: { name: 'bare' }, status: {} }], totalItems: 1,
    })));
    const { result } = renderHook(
      () => useNodeFilter({ cluster: 'host', title: 'Node', aiId: 'x:filter:node' }),
      { wrapper },
    );
    const options = await result.current.loadOptions!('bare');
    // An empty second line would be a blank row; absence is the honest rendering.
    expect(options[0]!.hint).toBeUndefined();
  });
});
