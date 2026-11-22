import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal, ResourceForm, type FormSchema } from '@kube-ai-hub/ui';
import { type LimitRangeSummary } from '@kube-ai-hub/api-client';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';

/**
 * 编辑默认容器配额 — the LimitRange a project injects into containers.
 *
 * The old console's `DefaultResourceEditModal` edits exactly four numbers: the default
 * CPU/memory *request* and *limit*. GPU defaults are a fifth pair on an accelerated
 * install, and they are carried through untouched rather than dropped — the modal merges
 * into the existing `Container` entry instead of replacing the whole `spec`.
 *
 * Two rules that are easy to get wrong, both copied from the old behaviour:
 *
 * 1. **An empty field removes the key, it does not write `0`.** `0` is a legal quantity
 *    and means "no CPU at all", which is the opposite of what an empty box says.
 * 2. **Other `limits[]` entries survive.** A LimitRange may also constrain `Pod` or a
 *    vendor resource; rewriting `spec.limits` with a single `Container` entry would
 *    silently drop them, and Kubernetes would stop enforcing them.
 */
export interface LimitRangeEditDialogProps {
  open: boolean;
  namespace: string;
  /** The project's first LimitRange, when it has one. */
  limitRange: LimitRangeSummary | undefined;
  /** The GPU resource key this install uses, when it has one (`nvidia.com/gpu`). */
  gpuResource?: string;
  /** The `Container` entry as stored, so untouched keys can be preserved. */
  rawContainerDefaults?: { default?: Record<string, string>; defaultRequest?: Record<string, string> };
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}

/** Form keys must not contain dots: `ResourceForm` writes them as nested paths. */
const FIELDS = [
  { key: 'requests_cpu', resource: 'cpu', bucket: 'defaultRequest' },
  { key: 'requests_memory', resource: 'memory', bucket: 'defaultRequest' },
  { key: 'limits_cpu', resource: 'cpu', bucket: 'default' },
  { key: 'limits_memory', resource: 'memory', bucket: 'default' },
] as const;

export function LimitRangeEditDialog({
  open,
  namespace,
  limitRange,
  gpuResource,
  rawContainerDefaults,
  onOpenChange,
  onSaved,
}: LimitRangeEditDialogProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();

  const apply = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      /*
       * Build the two maps by starting from what is stored and only touching the four
       * keys this dialog owns — that is what keeps a vendor GPU default intact.
       */
      const request: Record<string, string> = { ...(rawContainerDefaults?.defaultRequest ?? {}) };
      const limit: Record<string, string> = { ...(rawContainerDefaults?.default ?? {}) };
      for (const field of FIELDS) {
        const target = field.bucket === 'defaultRequest' ? request : limit;
        const value = String(values[field.key] ?? '').trim();
        if (value) target[field.resource] = value;
        else delete target[field.resource];
      }

      const container = {
        type: 'Container',
        ...(Object.keys(request).length > 0 ? { defaultRequest: request } : {}),
        ...(Object.keys(limit).length > 0 ? { default: limit } : {}),
      };

      /*
       * Preserve every other entry of `spec.limits`.
       *
       * `limitRange` is the flattened summary, so it cannot carry the untouched entries;
       * the caller re-reads the object for that reason. A project with no LimitRange at
       * all starts from an empty list.
       */
      const otherEntries = (limitRange?.rawLimits ?? []).filter((entry: Record<string, unknown>) => entry['type'] !== 'Container');
      const spec = { limits: [...otherEntries, container] };

      if (!limitRange) {
        await apiClient.request(`/api/v1/namespaces/${encodeURIComponent(namespace)}/limitranges`, {
          method: 'POST',
          body: {
            apiVersion: 'v1',
            kind: 'LimitRange',
            metadata: { name: `${namespace}-limits`, namespace },
            spec,
          },
        });
        return;
      }
      await apiClient.request(
        `/api/v1/namespaces/${encodeURIComponent(namespace)}/limitranges/${encodeURIComponent(limitRange.name)}`,
        {
          method: 'PUT',
          body: {
            apiVersion: 'v1',
            kind: 'LimitRange',
            metadata: { name: limitRange.name, namespace, resourceVersion: limitRange.resourceVersion },
            spec,
          },
        },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['namespace-detail-limitranges', namespace] });
      void queryClient.invalidateQueries({ queryKey: ['limitranges', namespace] });
      onSaved?.();
    },
  });

  const schema = React.useMemo<FormSchema>(
    () => ({
      title: t('namespaceDetail.limitRange.title'),
      submit: { label: t('common.confirm'), cancelLabel: t('common.cancel') },
      fields: [
        {
          key: 'requests_cpu',
          label: t('namespaceDetail.quota.cpuRequest'),
          type: 'text' as const,
          placeholder: '100m',
          rules: [{ validate: quantityRule(t) }],
        },
        {
          key: 'requests_memory',
          label: t('namespaceDetail.quota.memoryRequest'),
          type: 'text' as const,
          placeholder: '128Mi',
          rules: [{ validate: quantityRule(t) }],
        },
        {
          key: 'limits_cpu',
          label: t('namespaceDetail.quota.cpuLimit'),
          type: 'text' as const,
          placeholder: '500m',
          rules: [{ validate: quantityRule(t) }],
        },
        {
          key: 'limits_memory',
          label: t('namespaceDetail.quota.memoryLimit'),
          type: 'text' as const,
          placeholder: '512Mi',
          rules: [{ validate: quantityRule(t) }],
        },
        ...(gpuResource ? [{
          key: 'limits_gpu',
          label: `${t('namespaceDetail.quota.gpuLimit')} (${gpuResource})`,
          type: 'text' as const,
          placeholder: '1',
          rules: [{ validate: quantityRule(t) }],
        }] : []),
      ],
    }),
    [gpuResource, t],
  );

  if (!open) return <></>;

  const defaults: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const source = field.bucket === 'defaultRequest' ? rawContainerDefaults?.defaultRequest : rawContainerDefaults?.default;
    defaults[field.key] = source?.[field.resource] ?? '';
  }
  if (gpuResource) defaults['limits_gpu'] = rawContainerDefaults?.default?.[gpuResource] ?? '';

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="lg" title={t('namespaceDetail.limitRange.title')} description={t('namespaceDetail.limitRange.description')}>
      <ResourceForm
        schema={schema}
        defaultValues={defaults}
        submitting={apply.isPending}
        onCancel={() => onOpenChange(false)}
        onSubmit={async (raw) => {
          const values = raw as Record<string, unknown>;
          // The GPU default is a separate resource key inside `default`, not one of the
          // four dotted fields, so it is folded in before the merge above sees it.
          if (gpuResource) {
            const gpu = String(values['limits_gpu'] ?? '').trim();
            const limit = { ...(rawContainerDefaults?.default ?? {}) };
            if (gpu) limit[gpuResource] = gpu;
            else delete limit[gpuResource];
            rawContainerDefaults = { ...rawContainerDefaults, default: limit };
          }
          await apply.mutateAsync(values);
          onOpenChange(false);
        }}
      />
    </Modal>
  );
}

/** Kubernetes quantity: a number with an optional unit. */
function quantityRule(t: ReturnType<typeof useT>) {
  return (value: unknown): string | null => {
    const text = String(value ?? '').trim();
    if (!text) return null;
    return /^[0-9]+(\.[0-9]+)?(m|Ki|Mi|Gi|Ti|Pi|Ei|k|M|G|T|P|E)?$/.test(text) ? null : t('quota.invalidQuantity');
  };
}
