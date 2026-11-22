import * as React from 'react';
import { Link } from '@tanstack/react-router';
import type { ProjectInfo } from '@kube-ai-hub/api-client';
import { Badge, Button } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';
import { DefinitionRow } from '@/components/resource/DefinitionRow';
import { formatTimestamp } from '@/lib/time';
import { statusLabel } from '@/lib/status';

/**
 * 项目详情的信息栏，the old console's left card.
 *
 * Laid out as the node page's sidebar (`NodeInfoSidebar`) because the two answer the
 * same question about a different object — "what is this thing, who owns it, what state
 * is it in" — and a reader who learned the node page should not have to re-learn this
 * one. The old console's project card was the same shape: identity and description at
 * the top, then a short attribute list, then the labels.
 *
 * The attributes are deliberately **not** the node page's set: a project has a tenant
 * and a creator, and no kernel or runtime. The status badge rides in the header rather
 * than as a row, because it is the one fact a reader scans for and a badge in a value
 * column reads as just another string.
 */
export interface NamespaceInfoSidebarProps {
  project: ProjectInfo;
  cluster: string;
  /** Display name of the cluster, when the cluster list has answered. */
  clusterLabel: string;
  workspaceLabel: string;
  onEditInfo?: () => void;
  onDelete?: () => void;
  canWrite: boolean;
  enterProjectHref?: string;
}

export function NamespaceInfoSidebar({
  project,
  cluster,
  clusterLabel,
  workspaceLabel,
  onEditInfo,
  onDelete,
  canWrite,
  enterProjectHref,
}: NamespaceInfoSidebarProps): React.ReactElement {
  const t = useT();
  const labels = Object.entries(project.labels);
  return (
    <aside className="min-w-0 self-start rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:basic">
      <div className="mb-4 flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <h2 className="min-w-0 truncate text-base font-semibold text-ai-fg" title={project.name} data-ai-id="namespace-detail:title">
            {project.alias ? `${project.alias}(${project.name})` : project.name}
          </h2>
          <Badge tone={project.status === 'Active' ? 'success' : 'warning'} data-ai-id="namespace-detail:status">
            {project.status ? statusLabel(t, project.status) : '-'}
          </Badge>
        </div>
        <p className="text-xs text-ai-fg-muted" data-ai-id="namespace-detail:description">
          {project.description || '-'}
        </p>
      </div>

      {/*
        * 进入项目控制台: the one way into the project console.
        *
        * The page used to end with three pills (概览 / 容器组 / 配置字典). Those are the
        * project console's own sidebar, listed again — three entries that each land on a
        * page whose navigation already offers the other two. One entry, named after the
        * destination, is the same capability without a second menu to keep in step.
        */}
      {enterProjectHref ? (
        <Link
          to={enterProjectHref}
          className="mb-4 flex min-h-8 items-center justify-center gap-1 rounded-ai-md border border-ai-line px-3 text-xs text-ai-fg-secondary transition-colors hover:border-ai-accent hover:text-ai-accent"
          data-ai-id="namespace-detail:enter-project"
        >
          {t('namespaceDetail.enterProject')} →
        </Link>
      ) : null}

      <dl className="grid grid-cols-1 gap-y-1 text-xs [&>dd]:mb-3">
        <DefinitionRow label={t('namespaceDetail.cluster')} value={clusterLabel || cluster} aiId="namespace-detail:cluster" />
        <DefinitionRow
          label={t('namespaceDetail.workspace')}
          value={project.workspace ? workspaceLabel || project.workspace : '-'}
          aiId="namespace-detail:workspace"
        />
        <DefinitionRow label={t('namespaceDetail.creator')} value={project.creator || '-'} aiId="namespace-detail:creator" />
        <DefinitionRow
          label={t('namespaceDetail.createdAt')}
          value={project.createdAt ? formatTimestamp(project.createdAt) : '-'}
          aiId="namespace-detail:created-at"
        />
      </dl>

      <div className="mt-1 flex flex-col gap-1 border-t border-ai-line pt-3 text-xs">
        <span className="text-ai-fg-muted">{t('namespaceDetail.labels')}</span>
        <div className="flex flex-wrap gap-1" data-ai-id="namespace-detail:labels">
          {labels.length === 0 ? (
            <span className="text-ai-fg-secondary">-</span>
          ) : (
            labels.map(([key, value]) => (
              <span key={key} className="max-w-full truncate rounded-full border border-ai-line px-2 py-0.5 font-mono text-[11px] text-ai-fg-secondary" title={`${key}=${value}`}>
                {key}={value}
              </span>
            ))
          )}
        </div>
      </div>

      {/*
        * The write entries sit in the sidebar, not in the page header.
        *
        * The old console put them under the project name; the node page puts its own
        * (终端 / 停止调度 / 编辑 YAML) in the header because they act on the page's whole
        * subject. Here 编辑信息 and 删除 also act on the project — but 编辑配额 and
        * 编辑默认配额 act on a *block* inside a tab, so those two live beside their block
        * and these two stay with the identity they change.
        */}
      {canWrite ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-ai-line pt-3">
          {onEditInfo ? (
            <Button size="sm" variant="secondary" {...actionProps('namespace-detail:edit-info')} onClick={onEditInfo}>
              {t('namespaceDetail.editInfo')}
            </Button>
          ) : null}
          {onDelete ? (
            <Button size="sm" variant="danger" {...actionProps('namespace-detail:delete')} onClick={onDelete}>
              {t('namespaceDetail.delete')}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 border-t border-ai-line pt-3 text-[11px] text-ai-fg-muted" data-ai-id="namespace-detail:no-write">
          {t('namespaceDetail.noWrite')}
        </p>
      )}
    </aside>
  );
}
