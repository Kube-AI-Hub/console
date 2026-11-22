import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal, ResourceForm, type FormSchema } from '@kube-ai-hub/ui';
import { annotationKeys, namespacesApi } from '@kube-ai-hub/api-client';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { errorMessage } from '@/components/resource/ResourceErrorPanel';

/**
 * 创建项目 — the cluster project list's and the workspace project list's one create form.
 *
 * The old console passes `cluster` from the cluster page, so its cluster picker is
 * hidden (`hideCluster: !isMultiCluster || !!cluster`), and it never passes a
 * `workspace`, so the workspace picker is hidden too. What is left is exactly three
 * fields — name, alias, description (`components/Modals/ProjectCreate/index.jsx`) — and
 * that is what this dialog renders. Adding a workspace selector here would be a fourth
 * field the old page never showed; the workspace list pre-fills it instead.
 *
 * ## Why `/api/v1` and not kapis
 *
 * Measured on mlu370 (2026-11-22): `POST /api/v1/namespaces` answers 201, while
 * `POST /kapis/resources.kubesphere.io/v1alpha3/namespaces` answers **405** — the kapis
 * resources proxy registers GET only. `namespacesApi.create` already goes through
 * `coreWritePath`, so it is the right door.
 *
 * ## Why the duplicate-name check is at submit
 *
 * `FormSchema.rules` are synchronous, and the only honest answer to "is this name taken"
 * is the server's. A local pattern check still runs on the field (it catches the typos
 * that are most of the failures); the server check runs once, on submit, and its answer
 * is shown inside the form rather than replacing it, so the typed values survive.
 */
export interface CreateProjectDialogProps {
  open: boolean;
  cluster: string;
  onOpenChange: (open: boolean) => void;
  /**
   * Pre-fill the workspace label.
   *
   * The workspace project list passes its own workspace, matching the old console's
   * `project.create` receiving a `workspace` argument (it then writes
   * `metadata.labels['kubesphere.io/workspace']`). The cluster list omits it and the
   * project lands in 用户项目.
   */
  workspace?: string;
  onCreated?: (name: string) => void;
}

/** Old console's `PATTERN_SERVICE_NAME`. */
const NAME_PATTERN = /^[a-z]([-a-z0-9]*[a-z0-9])?$/;
const NAME_MAX = 63;
/** Old console's `PATTERN_ALIAS_NAME`; the same rule as `EditInfoDialog`. */
const ALIAS_PATTERN = /^(?!-)([a-zA-Z0-9\u4e00-\u9fa5-]+)(?<!-)$/;
const ALIAS_MAX = 63;
const DESCRIPTION_MAX = 256;

export function CreateProjectDialog({
  open,
  cluster,
  onOpenChange,
  workspace,
  onCreated,
}: CreateProjectDialogProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const [error, setError] = React.useState<string | null>(null);

  // A fresh open starts clean: a failed attempt's message must not greet the next one.
  React.useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const create = useMutation({
    mutationFn: async (input: { name: string; alias: string; description: string }) => {
      /*
       * The duplicate check is a read, then the create is a write. Two round trips are
       * unavoidable without a server-side "create if absent", and the read gives the
       * reader a sentence they can act on instead of a bare `409 Conflict`.
       */
      const taken = await namespacesApi(apiClient).checkName({ cluster, namespace: '', name: input.name });
      if (taken) throw new Error(t('project.create.nameTaken'));
      const annotations: Record<string, string> = {};
      if (input.alias) annotations[annotationKeys.alias] = input.alias;
      if (input.description) annotations[annotationKeys.description] = input.description;
      return namespacesApi(apiClient).create(
        {
          apiVersion: 'v1',
          kind: 'Namespace',
          metadata: {
            name: input.name,
            ...(Object.keys(annotations).length ? { annotations } : {}),
            // Only the workspace list pre-fills this; the cluster list creates an
            // unassigned project, exactly like the old page.
            ...(workspace ? { labels: { 'kubesphere.io/workspace': workspace } } : {}),
          },
        },
        { cluster, namespace: '' },
      );
    },
    onSuccess: (_created, input) => {
      /*
       * Invalidate the collection, not one cache key: the cluster list (both type tabs),
       * the workspace list and the workspace detail's project block all show this
       * namespace, and each uses its own key.
       */
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      void queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      void queryClient.invalidateQueries({ queryKey: ['workspace-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
      onOpenChange(false);
      onCreated?.(input.name);
    },
    onError: (cause) => setError(errorMessage(t, cause)),
  });

  const schema = React.useMemo<FormSchema>(
    () => ({
      layout: { columns: 1 },
      submit: { label: t('project.create.submit'), cancelLabel: t('common.cancel') },
      fields: [
        {
          key: 'name',
          label: t('project.create.name'),
          type: 'text',
          required: true,
          hint: t('project.create.nameHint'),
          rules: [
            {
              validate: (value) => {
                const text = String(value ?? '').trim();
                if (!text) return t('project.create.nameRequired');
                if (text.startsWith('kube-')) return t('project.create.nameReserved');
                return NAME_PATTERN.test(text) && text.length <= NAME_MAX ? null : t('project.create.namePattern');
              },
            },
          ],
        },
        {
          key: 'alias',
          label: t('project.create.alias'),
          type: 'text',
          hint: t('project.create.aliasHint'),
          rules: [
            {
              validate: (value) => {
                const text = String(value ?? '').trim();
                if (!text) return null;
                return ALIAS_PATTERN.test(text) && text.length <= ALIAS_MAX ? null : t('project.create.aliasPattern');
              },
            },
          ],
        },
        {
          key: 'description',
          label: t('project.create.descriptionField'),
          type: 'textarea',
          hint: t('project.create.descriptionHint'),
          rules: [
            {
              validate: (value) =>
                String(value ?? '').length > DESCRIPTION_MAX ? t('project.create.descriptionTooLong') : null,
            },
          ],
        },
      ],
    }),
    [t],
  );

  if (!open) return <></>;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('project.create.title')}
      description={t('project.create.description')}
    >
      <ResourceForm
        schema={schema}
        defaultValues={{ name: '', alias: '', description: '' }}
        submitting={create.isPending}
        onCancel={() => onOpenChange(false)}
        onSubmit={async (raw) => {
          const values = raw as Record<string, string>;
          setError(null);
          try {
            await create.mutateAsync({
              name: values.name?.trim() ?? '',
              alias: values.alias?.trim() ?? '',
              description: values.description?.trim() ?? '',
            });
          } catch {
            /* The mutation's own message is rendered below; keep the form and its values. */
          }
        }}
      />
      {error ? (
        <p role="alert" data-ai-id="project-create:error" className="mt-2 text-sm text-ai-danger">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
