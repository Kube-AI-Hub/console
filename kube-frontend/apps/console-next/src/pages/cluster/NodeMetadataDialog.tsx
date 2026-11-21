import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { nodesWriteApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Modal, ResourceForm, type FormSchema } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';

export { parseNodeTaints } from './nodeTaints';

/**
 * Edit a node's labels.
 *
 * Labels only. Taints used to share this dialog behind a `kind` switch, with a YAML
 * textarea as the editor — while the node list edited the same field as structured
 * rows. Two editors for one field meant two ways to get it wrong, and the textarea
 * could not say what `NoExecute` does to running pods. Taints now go through
 * `NodeTaintsBulkDialog` (the list's dialog, with one name), so this one keeps the
 * single job it does well.
 *
 * The write is a narrow patch with the object's `resourceVersion`: kubelet owns most
 * of a Node, and a whole-object PUT would race it.
 */
export function NodeMetadataDialog({ cluster, node, onClose, onSaved }: {
  cluster: string; node: NodeDetail; onClose: () => void; onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  // Keep the version paired with the form's initial values, even if the page refetches.
  const [original] = React.useState(node);
  const [values, setValues] = React.useState<Record<string, unknown>>({ labels: original.labels });
  const save = useMutation({
    mutationFn: (next: Record<string, unknown>) => {
      const resourceVersion = String(original.raw.metadata?.resourceVersion ?? '');
      const labels = next.labels as Record<string, string>;
      /*
       * Removed keys are sent as `null`, not omitted.
       *
       * The patch is merged server-side, so leaving a key out means "keep it". A
       * reader who deletes a label expects it gone; `null` is how the merge-patch
       * vocabulary says so.
       */
      const removed = Object.fromEntries(Object.keys(original.labels).filter((key) => !(key in labels)).map((key) => [key, null]));
      return nodesWriteApi(api).updateMetadata({ cluster, name: node.name, resourceVersion, labels: { ...removed, ...labels } });
    },
    onSuccess: () => { onSaved(); onClose(); },
  });
  const schema: FormSchema = {
    fields: [{ key: 'labels', label: t('node.detail.labels'), type: 'key-value' }],
    submit: { label: t('common.confirm'), cancelLabel: t('common.cancel') },
  };
  return <Modal open title={t('node.action.labels')} size="lg"
    onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
    {/*
      * `node-metadata-edit:labels`, not `node-metadata:labels`: the metadata panel
      * already owns that handle for its read-only section, and two elements sharing one
      * `data-ai-id` makes automation address whichever comes first — measured here as
      * the panel's search box answering for the dialog's key/value rows.
      */}
    <div data-ai-id="node-metadata-edit:labels">
      <ResourceForm schema={schema} values={values} onChange={setValues} submitting={save.isPending}
        onCancel={() => { if (!save.isPending) onClose(); }} onSubmit={(next) => save.mutateAsync(next)} />
    </div>
  </Modal>;
}
