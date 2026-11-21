import * as React from 'react';
import { Badge, Modal } from '@kube-ai-hub/ui';
import { useT } from '@/i18n';
import type { NodePodContainer } from '@kube-ai-hub/api-client';

/**
 * 容器组 › 容器列表.
 *
 * The old console's node detail opened this list **inline** under the pod card
 * (`components/Cards/Pods/Item.jsx` → `Cards/Containers/Item`). The new list is a
 * schema-driven table with no row-expansion slot, so the same content opens in a dialog
 * instead of adding an expansion API that exactly one page would use (迁移指南 §5：
 * 抽象等到第二个使用者出现).
 *
 * The fields are the ones the old container row carried: image, readiness, restart count,
 * and the four requests/limits. A container with no declared resources shows `-`, never
 * `0` — "declares nothing" and "declares zero" are different facts.
 */
export interface NodePodContainersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podName: string;
  containers: NodePodContainer[];
}

export function NodePodContainersDialog({ open, onOpenChange, podName, containers }: NodePodContainersDialogProps): React.ReactElement {
  const t = useT();
  if (!open) return <></>;

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="md" title={t('node.pods.containers.title', { name: podName })}>
      <div className="flex min-w-0 flex-col gap-3" data-ai-id="node-pods:containers:dialog">
        {containers.length === 0 ? (
          <p className="text-sm text-ai-fg-muted">{t('node.pods.containers.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-ai-fg-muted">
                <tr>
                  <th className="pb-2 pr-4 font-medium">{t('workloads.editSettings.container')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('node.pods.containers.image')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('cluster.column.status')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('node.pods.containers.restarts')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('node.pods.containers.cpuRequest')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('node.pods.containers.cpuLimit')}</th>
                  <th className="pb-2 pr-4 font-medium">{t('node.pods.containers.memoryRequest')}</th>
                  <th className="pb-2 font-medium">{t('node.pods.containers.memoryLimit')}</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((container) => (
                  <tr key={container.name} className="border-t border-ai-line" data-ai-row={container.name}>
                    <td className="py-1.5 pr-4">
                      <span className="font-medium text-ai-fg">{container.name}</span>
                      {container.init ? (
                        <span className="ml-2 text-[11px] text-ai-fg-muted">{t('node.pods.containers.init')}</span>
                      ) : null}
                    </td>
                    <td className="py-1.5 pr-4 font-mono text-[11px] text-ai-fg-secondary">{container.image}</td>
                    <td className="py-1.5 pr-4">
                      <Badge tone={container.ready ? 'success' : 'warning'}>
                        {container.ready ? t('node.pods.containers.ready') : t('node.pods.containers.notReady')}
                      </Badge>
                    </td>
                    <td className="py-1.5 pr-4 tabular-nums text-ai-fg-secondary">{container.restarts}</td>
                    <td className="py-1.5 pr-4 tabular-nums text-ai-fg-secondary">{container.cpuRequest}</td>
                    <td className="py-1.5 pr-4 tabular-nums text-ai-fg-secondary">{container.cpuLimit}</td>
                    <td className="py-1.5 pr-4 tabular-nums text-ai-fg-secondary">{container.memoryRequest}</td>
                    <td className="py-1.5 tabular-nums text-ai-fg-secondary">{container.memoryLimit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
