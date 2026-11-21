import * as React from 'react';
import { cn } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';

/**
 * How two devices are connected, as a small closed set.
 *
 * The raw matrix carries NVIDIA's own tokens (`NV12`, `PXB`, `NODE`, `SYS`, …). They
 * are accurate but unreadable on their own: `NV12` and `PXB` both look like four
 * random characters, yet one is a 600 GB/s NVLink and the other is a PCIe hop. The
 * table is only useful if a reader can tell those apart at a glance, so every token
 * is mapped to a *speed class* and the cell is coloured by that class.
 */
export type LinkKind = 'nvlink' | 'pcie' | 'bridge' | 'self' | 'none';

/**
 * Token → kind.
 *
 * - `NV*` — NVLink (NV1…NV18 depending on the topology version).
 * - `PIX` / `PXB` / `PHB` — PCIe: same switch, same bridge, or host bridge. All are
 *   PCIe, but `PHB` crosses the CPU, so it is slower than `PIX`; the tooltip keeps
 *   the raw token so the distinction is not lost.
 * - `NODE` / `SYS` — across NUMA nodes or across sockets: the slow path.
 * - `X` — the diagonal, the device against itself.
 * - Cambricon's `H_B` / `SGL` / `MUL` and MetaX's `MLK*` are grouped with the PCIe
 *   class: they describe a link inside one host, not a fabric.
 */
export function linkKind(token: string): LinkKind {
  const value = (token || '').trim().toUpperCase();
  if (!value || value === '-') return 'none';
  if (value === 'X') return 'self';
  if (/^NV\d+$/.test(value)) return 'nvlink';
  if (/^(PIX|PXB|PHB|H_B|SGL|MUL|MLK.*)$/.test(value)) return 'pcie';
  if (/^(NODE|SYS|CPU|SOC)$/.test(value)) return 'bridge';
  return 'none';
}

/** The tooltip's one-line explanation for a cell. */
export function linkDescription(token: string): string {
  const value = (token || '').trim().toUpperCase();
  switch (value) {
    case 'X': return 'Self';
    case 'PIX': return 'PCIe — same PCIe switch';
    case 'PXB': return 'PCIe — same PCIe host bridge, different switch';
    case 'PHB': return 'PCIe — across the CPU host bridge';
    case 'NODE': return 'NUMA — across NUMA nodes on one socket';
    case 'SYS': return 'System — across CPU sockets';
    default: return /^NV\d+$/.test(value) ? `NVLink — ${value}` : value;
  }
}

const KIND_CLASS: Record<LinkKind, string> = {
  // The accent for the fast path: this is the fact people open the page to check.
  nvlink: 'bg-ai-accent/20 text-ai-accent border-ai-accent/40',
  pcie: 'bg-ai-info/15 text-ai-info border-ai-info/30',
  bridge: 'bg-ai-warning/15 text-ai-warning border-ai-warning/30',
  self: 'bg-ai-surface-2 text-ai-fg-muted border-ai-line',
  none: 'text-ai-fg-muted/50 border-transparent',
};

const KIND_DOT: Record<LinkKind, string> = {
  nvlink: 'bg-ai-accent',
  pcie: 'bg-ai-info',
  bridge: 'bg-ai-warning',
  self: 'bg-ai-fg-muted',
  none: 'bg-ai-line',
};

export interface TopologyProps {
  columns: string[];
  rows: Array<{ device: string; connections: Record<string, string> }>;
  selected: string;
  onSelect: (device: string) => void;
}

/**
 * The GPU/NIC matrix, drawn as a grid rather than a `<table>`.
 *
 * A table was the honest first version and it read as a wall of four-letter tokens.
 * This keeps the same rows and columns but gives every cell a colour for its link
 * class, a tooltip naming the raw token, and a hover state — the matrix is a map of
 * which cards talk to which, and that question is answered by shape and colour far
 * faster than by reading `NV12` forty-nine times.
 *
 * Accessibility: the grid keeps `role="table"` and real row/column headers, so a
 * screen reader still gets the matrix rather than a pile of divs.
 */
export function NodeTopology({ columns, rows, selected, onSelect }: TopologyProps): React.ReactElement {
  const t = useT();
  const [hovered, setHovered] = React.useState<string>('');

  // A row or column stays lit while the reader is on it: cross-highlighting is what
  // makes a 7×9 matrix traceable without moving the mouse along both axes.
  const active = hovered || selected;
  const litRow = rows.find((row) => row.device === active)?.device;
  const litColumn = columns.includes(active) ? active : '';

  return <div className="flex min-w-0 flex-col gap-3">
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" data-ai-id="node-detail:topology-legend">
      {(['nvlink', 'pcie', 'bridge', 'self'] as const).map((kind) => <li key={kind} className="flex items-center gap-1.5 text-[11px] text-ai-fg-secondary">
        <span className={cn('size-2 rounded-full', KIND_DOT[kind])} aria-hidden="true" />
        {t(kind === 'nvlink' ? 'node.hardware.topology.nvlink'
          : kind === 'pcie' ? 'node.hardware.topology.pcie'
            : kind === 'bridge' ? 'node.hardware.topology.bridge'
              : 'node.hardware.topology.self')}
      </li>)}
    </ul>
    <p className="text-[11px] text-ai-fg-muted">{t('node.hardware.topology.hint')}</p>

    <div className="min-w-0 overflow-auto rounded-ai-md border border-ai-line">
      {/*
        * `w-auto` rather than `w-full`: with nine columns stretched across a 1473px
        * panel every cell became 141px wide, so the matrix read as nine separate
        * blocks instead of one map. Sized to its content it stays compact and the
        * cross-highlight is visible in one glance.
        */}
      <table className="border-collapse text-[11px]" role="table">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-ai-surface-1 px-2 py-1.5 text-left font-medium text-ai-fg-muted">
              {t('node.hardware.device')}
            </th>
            {columns.map((column) => <th key={column} scope="col"
              className={cn('px-2 py-1.5 text-center font-medium transition-colors duration-ai-fast',
                litColumn === column ? 'text-ai-accent' : 'text-ai-fg-muted')}>
              {column}
            </th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <tr key={row.device} data-ai-device={row.device}
            onPointerEnter={() => setHovered(row.device)}
            onPointerLeave={() => setHovered('')}>
            <th scope="row" className={cn('sticky left-0 z-10 bg-ai-surface-1 px-2 py-1 text-left font-medium transition-colors duration-ai-fast',
              litRow === row.device ? 'text-ai-accent' : 'text-ai-fg-secondary')}>
              <button type="button" data-ai-id={`node-detail:topology-select:${row.device}`}
                onClick={() => onSelect(row.device === selected ? '' : row.device)}
                className={cn('rounded-ai-sm px-1 py-0.5 transition-colors duration-ai-fast',
                  'hover:bg-ai-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring',
                  row.device === selected && 'bg-ai-accent/15 text-ai-accent')}>
                {row.device}
              </button>
            </th>
            {columns.map((column) => {
              const token = row.connections[column] ?? '-';
              const kind = linkKind(token);
              // A cell is "on" when its own row or column is the active one.
              const lit = litRow === row.device || litColumn === column;
              return <td key={column} className="p-0.5 text-center">
                <span
                  title={`${row.device} ↔ ${column}: ${linkDescription(token)}`}
                  data-ai-connection={`${row.device}:${column}`}
                  data-link-kind={kind}
                  className={cn(
                    'flex h-7 min-w-11 items-center justify-center rounded-ai-sm border tabular-nums',
                    'transition-[background-color,border-color,color,transform] duration-ai-fast ease-ai-out',
                    KIND_CLASS[kind],
                    // The hovered/locked cross lights up; everything else fades back so
                    // the lit path is unmistakable at a glance.
                    lit ? 'scale-[1.04] font-semibold' : active ? 'opacity-40' : 'opacity-100',
                    kind !== 'none' && kind !== 'self' && 'cursor-help',
                  )}>
                  {token}
                </span>
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
  </div>;
}
