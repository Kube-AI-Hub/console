import * as React from 'react';
import { Link } from '@tanstack/react-router';
import type { GpuDevice, NodeDetail } from '@kube-ai-hub/api-client';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { DefinitionRow } from '@/components/resource/DefinitionRow';
import { useT } from '@/i18n';
import { formatGpuMemory } from './gpuFormat';
import { GPU_VENDOR_LABEL_KEYS, vendorKey } from './gpuVendors';
import { GPU_MODES } from './gpuModeConfig';

/**
 * The card's own facts, in the same left column the node page uses.
 *
 * Every field the old console printed is here, in its order: status, node, uuid, index,
 * model, vendor, NUMA, mode, then the node-level facts (total memory, vGPU mode, driver
 * and engine versions, split count). The node-level ones live on the node object, not on
 * the card, because a card is not a Kubernetes object — it is a device the node reports.
 *
 * The last four are conditional on purpose, exactly as the old page had them: a CPU-only
 * or older driver reports no engine version, and a card that never had a split count
 * should not print a dash where the field does not apply.
 */
export function GpuInfoSidebar({ gpu, node, cluster }: {
  gpu: GpuDevice;
  /** The node that owns this card; `undefined` while the second read is in flight. */
  node: NodeDetail | undefined;
  cluster: string;
}): React.ReactElement {
  const t = useT();
  const vendor = vendorKey(gpu.vendor);
  const mode = GPU_MODES[gpu.vendor.toLowerCase()]?.find((entry) => entry.value === gpu.mode);
  const info = node?.nodeInfo;
  /*
   * The node's vGPU mode, read from `gpuMode` rather than from `nodeInfo`.
   *
   * `virtualCardMode` is not a `nodeInfo` field — the API client maps it onto the node's
   * own `gpuMode` (see `toNodeDetail`). Reading `nodeInfo.virtualCardMode` would type as
   * an error and, at runtime, always be undefined.
   */
  const virtualMode = node?.gpuMode
    ? GPU_MODES[node.gpuVendor?.toLowerCase() ?? '']?.find((entry) => entry.value === node.gpuMode)
    : undefined;
  return <aside className="min-w-0 self-start rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="gpu-detail:basic">
    <h2 className="mb-4 text-sm font-semibold">{t('cluster.gpu.detail.basic')}</h2>
    <dl className="grid grid-cols-1 gap-y-1 text-xs [&>dd]:mb-3">
      {/*
        * No health row: the badge beside the page title already says it. Two copies of
        * one verdict invite the reader to check whether they disagree.
        */}
      <DefinitionRow
        label={t('cluster.gpu.detail.node')}
        aiId="gpu-detail:node"
        value={gpu.node ? (
          <Link
            to="/kube-frontend/clusters/$cluster/nodes/$name"
            params={{ cluster, name: gpu.node }}
            className="text-ai-link hover:underline"
            {...actionProps(`gpu-detail:node-link:${gpu.node}`)}
          >
            {gpu.node}
          </Link>
        ) : '-'}
      />
      <DefinitionRow label={t('cluster.gpu.detail.uuid')} aiId="gpu-detail:uuid-row" value={gpu.uuid || '-'} />
      <DefinitionRow label={t('cluster.gpu.detail.index')} value={String(gpu.index)} />
      <DefinitionRow label={t('cluster.gpu.detail.model')} value={gpu.model || '-'} />
      <DefinitionRow
        label={t('cluster.gpu.detail.vendor')}
        value={vendor ? t(GPU_VENDOR_LABEL_KEYS[vendor]) : gpu.vendor || '-'}
      />
      <DefinitionRow label={t('cluster.gpu.detail.numa')} value={gpu.numa === undefined ? '-' : String(gpu.numa)} />
      <DefinitionRow label={t('cluster.gpu.detail.mode')} value={mode ? t(mode.labelKey) : gpu.mode || '-'} />
      {/*
        * The card's own memory total, not the node's.
        *
        * `gpuMemoryTotalMiB` on the node is the sum over every card; printing it here
        * would show a single card with the memory of eight. The card carries its own
        * `memoryTotalMiB` and that is the only correct source for this row.
        */}
      <DefinitionRow
        label={t('cluster.gpu.detail.memoryTotal')}
        value={gpu.memoryTotalMiB > 0 ? formatGpuMemory(gpu.memoryTotalMiB) : '-'}
      />
      {node ? <DefinitionRow
        label={t('cluster.gpu.detail.virtualMode')}
        value={node.gpuMode ? (virtualMode ? t(virtualMode.labelKey) : node.gpuMode) : '-'}
      /> : null}
      {info?.gpuDriverVersion ? <DefinitionRow label={t('cluster.gpu.detail.driverVersion')} value={info.gpuDriverVersion} /> : null}
      {info?.gpuEngineVersion ? <DefinitionRow label={t('cluster.gpu.detail.engineVersion')} value={info.gpuEngineVersion} /> : null}
      {info?.deviceSplitCount !== undefined && info.deviceSplitCount !== ''
        ? <DefinitionRow label={t('node.mode.splitCount')} value={String(info.deviceSplitCount)} />
        : null}
    </dl>
  </aside>;
}
