import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { nodeInsightsApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Badge, Table } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { rdmaStateLabel } from '@/lib/status';
import { topologyRows } from './nodeDetailModel';
import { formatGpuMemory } from './gpuFormat';
import { NodeTopology } from './NodeTopology';
import { GPU_VENDOR_LABEL_KEYS, vendorKey } from './gpuVendors';

export function NodeHardwarePanel({ cluster, node }: { cluster: string; node: NodeDetail }): React.ReactElement {
  const t = useT();
  const [selected, setSelected] = React.useState('');
  const cards = useQuery({ queryKey: ['node-cards', cluster, node.name], retry: false,
    queryFn: ({ signal }) => nodeInsightsApi(api).cards({ cluster, node: node.name, signal }) });
  const ports = useQuery({ queryKey: ['node-ports', cluster, node.name], retry: false,
    queryFn: ({ signal }) => nodeInsightsApi(api).ports({ cluster, node: node.name, signal }) });
  const topology = topologyRows(node.gpuTopology);
  /* `nvidia` → 英伟达; an unknown vendor keeps its own spelling rather than a dash. */
  const vendorName = (vendor: string) => {
    const key = vendorKey(vendor);
    return key ? t(GPU_VENDOR_LABEL_KEYS[key]) : vendor;
  };
  return <div className="flex min-w-0 flex-col gap-4">
    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:cards">
      {/*
        * Count on the right, like the RDMA panel beside it: "7 / 7 正常" is the
        * health summary, and the title alone ("物理显卡 · 7") made the reader add up
        * the status column to find out whether any card was down.
        */}
      <header className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t('node.hardware.cards')}</h2>
        {cards.data ? <Badge tone={cards.data.every((card) => card.health) ? 'success' : 'warning'}>
          {cards.data.filter((card) => card.health).length} / {cards.data.length} {t('node.health.normal')}
        </Badge> : null}
      </header>
      {cards.isError ? <ResourceErrorPanel error={cards.error} onRetry={() => void cards.refetch()} retryAiId="node-detail:cards-retry" /> :
        /*
         * The same ten columns the old console's 显卡列表 has. The first version showed
         * six and dropped vendor / mode / vGPU / core — the four that say how the card
         * is *configured*, which is the question a node page answers. The data was
         * already in `GpuDevice`; only the columns were missing.
         */
        <Table rows={cards.data ?? []} loading={cards.isPending} rowKey={(row) => row.uuid} empty={t('common.empty')} columns={[
          { key: 'index', title: t('cluster.gpu.column.index'), render: (row) => row.index },
          /*
           * The UUID is the row's identity, so it has to be readable in full.
           *
           * A `max-w-*` cap cannot do that: the cell was 224px at the body font and
           * every row read `12013010-2153-0000-0000-00000…`, so two cards could only
           * be told apart by the tooltip. Raising the cap to 256px still clipped —
           * the table distributes width across ten columns, so the cap was never the
           * binding constraint. `whitespace-nowrap` lets the column ask for the 238px
           * a 36-character UUID needs in the mono face, and `truncate` stays as the
           * last resort on a genuinely narrow viewport.
           */
          { key: 'uuid', title: t('cluster.gpu.column.uuid'), render: (row) => <Link to="/kube-frontend/clusters/$cluster/gpus/$name"
            params={{ cluster, name: row.uuid }}
            className="block whitespace-nowrap font-ai-mono text-[11px] text-ai-link" title={row.uuid}>{row.uuid}</Link> },
          { key: 'health', title: t('cluster.column.status'), className: 'whitespace-nowrap', render: (row) => <Badge tone={row.health ? 'success' : 'warning'}>{t(row.health ? 'cluster.gpu.healthy' : 'cluster.gpu.unhealthy')}</Badge> },
          { key: 'model', title: t('cluster.gpu.column.model'), render: (row) => row.model || '-' },
          { key: 'numa', title: t('node.hardware.numa'), render: (row) => row.numa ?? '-' },
          { key: 'vendor', title: t('cluster.gpu.column.vendor'), render: (row) => row.vendor ? vendorName(row.vendor) : '-' },
          { key: 'mode', title: t('cluster.gpu.column.mode'), render: (row) => row.mode || '-' },
          { key: 'vgpu', title: t('node.hardware.column.vgpu'), className: 'whitespace-nowrap', render: (row) => `${row.vgpuUsed}/${row.vgpuTotal}` },
          { key: 'core', title: t('node.hardware.column.core'), className: 'whitespace-nowrap', render: (row) => `${row.coreUsed}/${row.coreTotal}` },
          { key: 'memory', title: t('node.hardware.column.memory'), className: 'whitespace-nowrap', render: (row) => row.memoryTotalMiB > 0 ? `${formatGpuMemory(row.memoryUsedMiB)} / ${formatGpuMemory(row.memoryTotalMiB)}` : '-' },
        ]} />}
    </section>
    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:rdma">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t('node.hardware.rdma')}</h2>
        {ports.data ? <Badge tone={ports.data.every((port) => port.healthy) ? 'success' : 'warning'}>{ports.data.filter((port) => port.healthy).length} / {ports.data.length} {t('node.health.normal')}</Badge> : null}
      </header>
      {ports.isError ? <ResourceErrorPanel error={ports.error} onRetry={() => void ports.refetch()} retryAiId="node-detail:rdma-retry" /> :
        <Table rows={ports.data ?? []} loading={ports.isPending} rowKey={(row) => `${row.device}/${row.port}`}
          rowAttributes={(row) => ({ 'data-ai-port': `${row.device}/${row.port}` })} empty={t('node.hardware.noPorts')} columns={[
            { key: 'device', title: t('node.hardware.device'), className: 'whitespace-nowrap', render: (row) => row.device || '-' },
            { key: 'linkLayer', title: t('node.hardware.transport'), className: 'whitespace-nowrap', render: (row) => row.linkLayer === 'Ethernet' ? 'RoCE' : row.linkLayer },
            { key: 'port', title: t('node.hardware.port'), render: (row) => row.port || '-' },
            { key: 'state', title: t('cluster.column.status'), className: 'whitespace-nowrap', render: (row) => <span title={`physState: ${row.physicalState}`}>
              <Badge tone={row.healthy ? 'success' : 'warning'}>{rdmaStateLabel(t, row.state)}</Badge></span> },
            { key: 'speedBytes', title: t('node.hardware.speed'), className: 'whitespace-nowrap', render: (row) => row.speedBytes === undefined ? '-' : `${row.speedBytes * 8 / 1e9} Gb/s` },
            { key: 'hca', title: t('node.hardware.hca'), render: (row) => <span className="block max-w-40 truncate" title={row.hca}>{row.hca || '-'}</span> },
            { key: 'firmware', title: t('node.hardware.firmware'), className: 'whitespace-nowrap', render: (row) => row.firmware || '-' },
            { key: 'resourceReady', title: t('node.hardware.resource'), className: 'whitespace-nowrap', render: (row) => t(row.resourceReady ? 'node.hardware.available' : 'node.hardware.unavailable') },
          ]} />}
    </section>
    <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="node-detail:topology">
      <h2 className="mb-3 text-sm font-semibold">{t('node.hardware.topology')}</h2>
      {topology.rows.length === 0
        ? <p className="text-xs text-ai-fg-muted">{t('node.hardware.noTopology')}</p>
        : <NodeTopology columns={topology.columns} rows={topology.rows} selected={selected} onSelect={setSelected} />}
    </section>
  </div>;
}
