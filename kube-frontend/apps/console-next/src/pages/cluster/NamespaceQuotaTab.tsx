import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  projectQuotaUsageApi,
  type LimitRangeSummary,
  type ProjectQuotaUsage,
} from '@kube-ai-hub/api-client';
import { Button, Icon, Skeleton, type IconName } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { ResourceErrorPanel } from '@/components/resource/ResourceErrorPanel';
import { formatBytes, formatCpu } from '@/lib/quantity';
import { useAcceleratorKinds } from './useAcceleratorKinds';

/**
 * 配额 — the old console's project quota tab, both halves.
 *
 * The old page had two panels here, and they answer two different questions:
 *
 * - **默认容器配额** (a `LimitRange`): what a container gets when it declares nothing.
 *   Four numbers plus the accelerator pair on a GPU install.
 * - **项目配额** (the kapis aggregate): how much of each resource the project uses
 *   against its cap. The old page rendered a usage bar per resource, and a resource with
 *   no `hard` entry says 无上限 rather than showing a 0% bar — a bar implies a
 *   denominator, and there is none.
 *
 * ## Why the numbers come from the aggregate, not the ResourceQuota object
 *
 * `spec.hard` only carries what an administrator capped. A project with nine deployments
 * and no quota has `hard: {}` and `status.used: {}` on its ResourceQuota object (or no
 * object at all), while the aggregate reports `count/deployments.apps: 9`. Reading the
 * object is how the previous version of this page ended up saying "this project has no
 * resource quota" next to a project running 38 services.
 *
 * ## Units
 *
 * CPU is cores (`255600m` → `255.6`), memory/storage are GiB, and everything else is a
 * count. The resource names are the old console's Chinese labels from `QUOTA_RESOURCES`;
 * an unknown key falls back to the raw resource name rather than to an empty cell, so a
 * vendor resource added by an operator is still visible.
 */
export interface NamespaceQuotaTabProps {
  cluster: string;
  namespace: string;
  limitRange: LimitRangeSummary | undefined;
  limitRangePending: boolean;
  limitRangeError: boolean;
  /** `gpu.kinds` from the platform, so the accelerator pair names the right resource. */
  onEditProjectQuota?: () => void;
  onEditDefaultQuota?: () => void;
  canWrite: boolean;
}

/** The `Container` entry of a LimitRange, as the two maps the editor edits. */
export function containerDefaultsOf(limitRange: LimitRangeSummary | undefined): {
  default?: Record<string, string>;
  defaultRequest?: Record<string, string>;
} {
  const entry = (limitRange?.rawLimits ?? []).find((candidate: Record<string, unknown>) => String(candidate['type'] ?? '') === 'Container');
  if (!entry) return {};
  return {
    ...(entry['default'] ? { default: entry['default'] as Record<string, string> } : {}),
    ...(entry['defaultRequest'] ? { defaultRequest: entry['defaultRequest'] as Record<string, string> } : {}),
  };
}

/**
 * Resource key → the label a reader recognises.
 *
 * `QUOTA_RESOURCES` in the api-client spells the same keys with the same flattening
 * (`count/deployments.apps` → `count_deployments`), so the locale table is keyed the same
 * way and the two cannot drift into two spellings of one resource.
 */
function resourceLabelKey(resource: string): string {
  const stripped = resource.replace(/^(limits|requests)\./, '');
  if (!stripped.includes('/') && !stripped.includes('.')) return `quota.resource.${stripped.replace(/\./g, '_')}`;
  return `quota.resource.${stripped.replace(/[./]/g, '_')}`;
}

function formatResource(resource: string, value: string): string {
  if (!value) return '-';
  const bare = resource.replace(/^(limits|requests)\./, '');
  if (bare === 'cpu') return `${formatCpu(value)} ${''}`.trim();
  if (bare === 'memory' || bare === 'storage' || bare === 'ephemeral-storage' || bare.startsWith('hugepages-')) {
    return formatBytes(value);
  }
  return value;
}

/** Numeric value for a bar, in the resource's own base unit; 0 when unreadable. */
function numeric(resource: string, value: string): number {
  if (!value) return 0;
  const bare = resource.replace(/^(limits|requests)\./, '');
  if (bare === 'cpu') return value.endsWith('m') ? Number(value.slice(0, -1)) / 1000 : Number(value);
  if (bare === 'memory' || bare === 'storage' || bare === 'ephemeral-storage') {
    const match = /^([0-9.]+)(Ki|Mi|Gi|Ti|K|M|G|T)?$/.exec(value);
    if (!match) return 0;
    const factor: Record<string, number> = { Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4, K: 1e3, M: 1e6, G: 1e9, T: 1e12, '': 1 };
    return Number(match[1]) * (factor[match[2] ?? ''] ?? 1);
  }
  const plain = Number(value);
  return Number.isFinite(plain) ? plain : 0;
}

export function NamespaceQuotaTab({
  cluster,
  namespace,
  limitRange,
  limitRangePending,
  limitRangeError,
  onEditProjectQuota,
  onEditDefaultQuota,
  canWrite,
}: NamespaceQuotaTabProps): React.ReactElement {
  const t = useT();
  const kinds = useAcceleratorKinds();
  const usage = useQuery({
    queryKey: ['namespace-quota-usage', cluster, namespace],
    queryFn: ({ signal }) => projectQuotaUsageApi(apiClient).get({ cluster, namespace, signal }),
    retry: false,
  });

  const defaults = containerDefaultsOf(limitRange);
  const gpuKind = kinds.kinds.find((kind) => kind.isDefault) ?? kinds.kinds[0];
  const gpuResource = gpuKind?.resourceName;
  const gpuRequest = gpuResource ? defaults.defaultRequest?.[gpuResource] : undefined;
  const gpuLimit = gpuResource ? defaults.default?.[gpuResource] : undefined;

  return (
    <div className="flex flex-col gap-4" data-ai-id="namespace-detail:quota">
      <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:quota:default">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ai-fg">{t('namespaceDetail.quota.defaultTitle')}</h2>
          {canWrite && onEditDefaultQuota ? (
            <Button size="sm" variant="secondary" {...actionProps('namespace-detail:quota:edit-default')} onClick={onEditDefaultQuota}>
              {t('namespaceDetail.quota.editDefault')}
            </Button>
          ) : null}
        </div>
        {limitRangePending ? <Skeleton className="h-20 w-full" /> : null}
        {limitRangeError ? (
          <p className="text-xs text-ai-fg-muted" data-ai-id="namespace-detail:quota:default-unavailable">
            {t('namespaceDetail.quota.unavailable')}
          </p>
        ) : null}
        {!limitRangePending && !limitRangeError && !limitRange ? (
          <p className="text-xs text-ai-fg-muted" data-ai-id="namespace-detail:quota:default-empty">
            {t('namespaceDetail.quota.emptyDefault')}
          </p>
        ) : null}
        {!limitRangePending && !limitRangeError && limitRange ? (
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4" data-ai-id="namespace-detail:quota:default-grid">
            <DefaultFigure
              icon="cpu"
              label={t('namespaceDetail.quota.cpuRequest')}
              value={defaults.defaultRequest?.['cpu'] ? `${formatCpu(defaults.defaultRequest['cpu'])} ${t('cluster.resourceMonitor.cores')}` : t('namespaceDetail.quota.noReservation')}
              aiId="namespace-detail:quota:cpu-request"
            />
            <DefaultFigure
              icon="cpu"
              label={t('namespaceDetail.quota.cpuLimit')}
              value={defaults.default?.['cpu'] ? `${formatCpu(defaults.default['cpu'])} ${t('cluster.resourceMonitor.cores')}` : t('namespaceDetail.quota.noLimit')}
              aiId="namespace-detail:quota:cpu-limit"
            />
            <DefaultFigure
              icon="memory"
              label={t('namespaceDetail.quota.memoryRequest')}
              value={defaults.defaultRequest?.['memory'] ? formatBytes(defaults.defaultRequest['memory']) : t('namespaceDetail.quota.noReservation')}
              aiId="namespace-detail:quota:memory-request"
            />
            <DefaultFigure
              icon="memory"
              label={t('namespaceDetail.quota.memoryLimit')}
              value={defaults.default?.['memory'] ? formatBytes(defaults.default['memory']) : t('namespaceDetail.quota.noLimit')}
              aiId="namespace-detail:quota:memory-limit"
            />
            {/*
              * The accelerator pair is only rendered when this install has an accelerator
              * kind: on a CPU-only cluster two rows saying 「无」 would be noise about a
              * resource that cannot exist there.
              */}
            {gpuKind ? (
              <>
                <DefaultFigure
                  icon="gpu"
                  label={t('namespaceDetail.quota.gpuType')}
                  value={gpuRequest || gpuLimit ? gpuKind.displayName : t('namespaceDetail.quota.none')}
                  aiId="namespace-detail:quota:gpu-type"
                />
                <DefaultFigure
                  icon="gpu"
                  label={t('namespaceDetail.quota.gpuLimit')}
                  value={gpuLimit || t('namespaceDetail.quota.noLimit')}
                  aiId="namespace-detail:quota:gpu-limit"
                />
              </>
            ) : null}
          </dl>
        ) : null}
      </section>

      <section className="rounded-ai-lg border border-ai-line bg-ai-surface-1 p-4" data-ai-id="namespace-detail:quota:project">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ai-fg">{t('namespaceDetail.quota.projectTitle')}</h2>
          {canWrite && onEditProjectQuota ? (
            <Button size="sm" variant="secondary" {...actionProps('namespace-detail:quota:edit-project')} onClick={onEditProjectQuota}>
              {t('namespaceDetail.quota.editProject')}
            </Button>
          ) : null}
        </div>
        {usage.isPending ? <Skeleton className="h-28 w-full" /> : null}
        {usage.isError ? (
          <ResourceErrorPanel error={usage.error} onRetry={() => void usage.refetch()} retryAiId="namespace-detail:quota:retry" />
        ) : null}
        {usage.isSuccess ? <QuotaRows usage={usage.data} /> : null}
        {!canWrite ? (
          <p className="mt-3 text-[11px] text-ai-fg-muted" data-ai-id="namespace-detail:quota:no-write">
            {t('namespaceDetail.quota.noWrite')}
          </p>
        ) : null}
      </section>
    </div>
  );
}

function QuotaRows({ usage }: { usage: ProjectQuotaUsage | undefined }): React.ReactElement {
  const t = useT();
  /*
   * The rows are the union of `used` and `hard`.
   *
   * `hard` can name a resource the project has never used (a cap set before the first
   * pod), and `used` always names what it runs. Showing only one of the two hides either
   * the cap or the usage, and the old page showed both for that reason.
   */
  const resources = [...new Set([...Object.keys(usage?.used ?? {}), ...Object.keys(usage?.hard ?? {})])];
  if (resources.length === 0) {
    return (
      <p className="text-xs text-ai-fg-muted" data-ai-id="namespace-detail:quota:project-empty">
        {t('namespaceDetail.quota.emptyProject')}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3" data-ai-id="namespace-detail:quota:list">
      {resources.map((resource) => {
        const used = usage?.used[resource] ?? '';
        const hard = usage?.hard[resource] ?? '';
        const usedNumber = numeric(resource, used);
        const hardNumber = numeric(resource, hard);
        const percent = hardNumber > 0 ? Math.min(100, Math.round((usedNumber / hardNumber) * 100)) : undefined;
        const label = t(resourceLabelKey(resource) as never);
        return (
          <li key={resource} className="flex flex-col gap-1" data-ai-row={resource}>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-ai-fg-secondary" title={resource} data-ai-id={`namespace-detail:quota:resource:${resource}`}>
                {/* A key the locale table does not know prints itself: a vendor resource
                    added by an operator must not become an empty cell. */}
                {label === resourceLabelKey(resource) ? resource : label}
              </span>
              <span className="shrink-0 tabular-nums text-ai-fg-muted" data-ai-id={`namespace-detail:quota:value:${resource}`}>
                {formatResource(resource, used) || '-'}
                {' / '}
                {hard ? formatResource(resource, hard) : t('namespaceDetail.quota.noLimit')}
              </span>
            </div>
            {/*
              * A bar only when there is a denominator. Drawing a 0% bar for an uncapped
              * resource says "you are using none of nothing", which is a different claim
              * from 「无上限」.
              */}
            {percent !== undefined ? (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-ai-surface-2">
                <div
                  className={percent >= 90 ? 'h-full rounded-full bg-ai-danger' : 'h-full rounded-full bg-ai-accent'}
                  style={{ width: `${percent}%` }}
                  data-ai-id={`namespace-detail:quota:bar:${resource}`}
                />
              </div>
            ) : (
              <div className="h-1.5 w-full rounded-full border border-dashed border-ai-line" aria-hidden="true" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function DefaultFigure({ icon, label, value, aiId }: {
  icon: IconName; label: string; value: React.ReactNode; aiId: string;
}): React.ReactElement {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-ai-md bg-ai-surface-2 text-ai-fg-secondary">
        <Icon name={icon} size={16} />
      </span>
      <div className="min-w-0">
        <dt className="truncate text-[11px] text-ai-fg-muted">{label}</dt>
        <dd className="truncate text-xs font-medium tabular-nums text-ai-fg" data-ai-id={aiId}>{value}</dd>
      </div>
    </div>
  );
}
