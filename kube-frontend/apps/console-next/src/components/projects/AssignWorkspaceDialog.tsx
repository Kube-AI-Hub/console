import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal, ResourceForm, type FormSchema } from '@kube-ai-hub/ui';
import {
  annotationKeys,
  namespacesApi,
  namespaceMembersApi,
  workspacesApi,
  workspaceMembersApi,
  type NamespaceSummary,
} from '@kube-ai-hub/api-client';
import { useT } from '@/i18n';
import { api as apiClient } from '@/api';
import { errorMessage } from '@/components/resource/ResourceErrorPanel';

/**
 * 分配租户(企业空间) — attach a project to an enterprise space, and bind its administrator.
 *
 * ## Two writes, because the old console writes twice
 *
 * `src/actions/project.js` `project.assignworkspace` does:
 *
 * ```js
 * await store.patch(detail, data)                                   // workspace label + creator
 * await userStore.create([{ username, roleRef: 'admin' }], {...})   // → POST …/namespaces/<ns>/members
 * ```
 *
 * Writing only the label is a **functional regression**, not a cosmetic one: the project
 * appears under the workspace, but the account named as its administrator holds no role
 * in it. Verified on mlu370: the `spaces` member `admin` has `RoleBinding admin-admin`
 * (`roleRef: Role/admin`, `subjects: User/admin`), which is what the second write
 * creates.
 *
 * ## Failure handling
 *
 * The order is patch → bind, and a failed bind does **not** roll the label back. The
 * label is already true (the project *is* in the workspace); retrying the bind is
 * idempotent (`namespaceMembersApi.invite` treats 409 as success), while a rollback
 * would race two writes and could leave neither state. The message says which half
 * succeeded, so the reader knows a retry is safe.
 *
 * ## Why the administrator list comes from the workspace
 *
 * The old modal lists users from the selected workspace (`UserStore` with
 * `workspace`, i.e. `workspacemembers`). Offering every account in the platform would
 * suggest an administrator who cannot even see the workspace.
 */
export interface AssignWorkspaceDialogProps {
  open: boolean;
  cluster: string;
  /** The project being assigned. */
  project: NamespaceSummary;
  onOpenChange: (open: boolean) => void;
  onAssigned?: () => void;
}

export function AssignWorkspaceDialog({
  open,
  cluster,
  project,
  onOpenChange,
  onAssigned,
}: AssignWorkspaceDialogProps): React.ReactElement {
  const t = useT();
  const queryClient = useQueryClient();
  const [workspace, setWorkspace] = React.useState('');
  const [partial, setPartial] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    // Seeded from the row, not blank: a project that already carries a workspace label
    // (the action is hidden then, but the row may have changed under the dialog) shows
    // where it currently sits rather than pretending it is unassigned.
    setWorkspace(project.workspace);
    setPartial(null);
  }, [open, project.workspace]);

  const workspaces = useQuery({
    queryKey: ['workspaces', cluster, 'assign-options'],
    enabled: open,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const result = await workspacesApi(apiClient).list({
        cluster, namespace: '', page: 1, pageSize: 200, sortBy: 'name', order: 'asc', signal,
      });
      return result.items;
    },
  });

  const members = useQuery({
    queryKey: ['workspace-members', workspace, 'assign-options'],
    // No workspace, no members: an empty list is the honest answer, not an error.
    enabled: open && Boolean(workspace),
    staleTime: 60_000,
    queryFn: ({ signal }) => workspaceMembersApi(apiClient).list({ workspace, signal }),
  });

  const assign = useMutation({
    mutationFn: async (input: { workspace: string; username: string }) => {
      /*
       * `metadata.labels` is the whole map, merged here from the row's own labels.
       * A merge patch replaces the map it names, so sending only the workspace key would
       * strip every other label on the namespace.
       */
      await namespacesApi(apiClient).patch({
        cluster,
        namespace: '',
        name: project.name,
        body: {
          metadata: {
            labels: { ...project.labels, 'kubesphere.io/workspace': input.workspace },
            annotations: { [annotationKeys.creator]: input.username },
          },
        },
      });
      await namespaceMembersApi(apiClient).invite({
        cluster,
        namespace: project.name,
        username: input.username,
        roleRef: 'admin',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
      void queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      void queryClient.invalidateQueries({ queryKey: ['workspace-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['project-type-counts'] });
      onOpenChange(false);
      onAssigned?.();
    },
    onError: async (cause) => {
      /*
       * Which half failed decides what the reader is told.
       *
       * Re-read the project: if the label is now there, the patch succeeded and only the
       * binding failed, which is the retry-safe case. Reading instead of tracking a flag
       * means the message is true even if the patch landed but the response was lost.
       */
      try {
        const current = await namespacesApi(apiClient).get({ cluster, namespace: '', name: project.name });
        if (current.workspace === workspace) {
          setPartial(t('project.assign.partial', { reason: errorMessage(t, cause) }));
          // The list is already wrong about the workspace: refresh it so the row shows
          // the half that did succeed.
          void queryClient.invalidateQueries({ queryKey: ['cluster', 'namespaces'] });
          return;
        }
      } catch {
        /* The re-read is diagnostic only; fall through to the plain message. */
      }
      setPartial(errorMessage(t, cause));
    },
  });

  const schema = React.useMemo<FormSchema>(
    () => ({
      layout: { columns: 1 },
      submit: { label: t('common.confirm'), cancelLabel: t('common.cancel') },
      fields: [
        {
          key: 'workspace',
          label: t('project.assign.workspace'),
          type: 'select',
          required: true,
          hint: t('project.assign.workspaceHint'),
          // ai-kit's own default is Chinese; the page's word comes from the catalogue so
          // an English page says "Select…". When there is nothing to pick, the hint takes
          // over and says so.
          placeholder: workspaces.data?.length ? t('common.selectPlaceholder') : t('project.assign.noWorkspace'),
          options: (workspaces.data ?? []).map((entry) => ({
            value: entry.name,
            label: entry.alias ? `${entry.alias}(${entry.name})` : entry.name,
          })),
        },
        {
          key: 'username',
          label: t('project.assign.administrator'),
          type: 'select',
          required: true,
          hint: t('project.assign.administratorHint'),
          disabled: !workspace,
          placeholder: workspace ? t('common.selectPlaceholder') : t('project.assign.workspaceHint'),
          options: (members.data ?? []).map((entry) => ({ value: entry.username, label: entry.username })),
        },
      ],
    }),
    [members.data, t, workspace, workspaces.data],
  );

  if (!open) return <></>;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('project.assign.title')}
      description={t('project.assign.description')}
      /*
       * A form modal must not close because a dropdown was used.
       *
       * Radix's `Select` renders its list in a portal outside the dialog's DOM subtree, so
       * the dialog's outside-pointer check treats the option click as "outside" and closes
       * the whole dialog — the reader loses the workspace they just picked and the
       * administrator field with it. Dismissal stays available through 取消 and Escape.
       */
      dismissOnOutside={false}
    >
      <ResourceForm
        schema={schema}
        defaultValues={{ workspace, username: '' }}
        submitting={assign.isPending}
        onCancel={() => onOpenChange(false)}
        onChange={(next) => {
          const value = (next as Record<string, unknown>).workspace;
          const picked = String(value ?? '');
          if (picked !== workspace) setWorkspace(picked);
        }}
        onSubmit={async (raw) => {
          const values = raw as Record<string, unknown>;
          setPartial(null);
          try {
            await assign.mutateAsync({
              workspace: String(values.workspace ?? ''),
              username: String(values.username ?? ''),
            });
          } catch {
            /* Reported by `onError`, which can tell a half-success from a total failure. */
          }
        }}
      />
      {partial ? (
        <p role="alert" data-ai-id="project-assign:error" className="mt-2 text-sm text-ai-danger">
          {partial}
        </p>
      ) : null}
    </Modal>
  );
}
