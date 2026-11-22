import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError, nodesWriteApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Alert, Button, Modal, Skeleton } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { LabelEditor } from './LabelEditor';
import { isValidLabelKey, isValidLabelValue } from './nodeLabels';
import { useFreshNode } from './useFreshNode';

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
 * The editor is `LabelEditor`, the same row shape as the taint dialog: key and value
 * split the row, add and remove live under the list, the whole thing sits in a bordered
 * section. It used to be a `ResourceForm` with a `key-value` field, which is the schema
 * layer's generic control — a form with a submit row per field, a 2-column grid, and a
 * separate "add" line. Next to the taint dialog (same tab, same kind of edit) the two
 * read as two different products.
 *
 * The write is a narrow patch with the object's `resourceVersion`: kubelet owns most
 * of a Node, and a whole-object PUT would race it.
 */
export function NodeMetadataDialog({ cluster, node, onClose, onSaved }: {
  cluster: string; node: NodeDetail; onClose: () => void; onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  /*
   * Read the node again before showing its labels.
   *
   * kubelet rewrites `status` on a loop and every write bumps `resourceVersion`, so the
   * version the page loaded is stale within seconds; patching with it is answered with
   * 「the object has been modified」. `NodeTaintsBulkDialog` already re-reads for the
   * same reason, and this dialog is one click away from it in the same tab.
   *
   * The read is also what the editor starts from: the rows are the labels on the node
   * now, not the ones the panel rendered.
   */
  const fresh = useFreshNode({ cluster, name: node.name });
  /*
   * Frozen once, when the read lands: the diff needs the baseline after the reader has
   * edited the rows, and recomputing it from a refetch would resurrect deleted labels.
   */
  const [baseline, setBaseline] = React.useState<NodeDetail | null>(null);
  const [labels, setLabels] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (baseline || !fresh.node) return;
    setBaseline(fresh.node);
    setLabels(fresh.node.labels);
  }, [baseline, fresh.node]);
  const [localError, setLocalError] = React.useState('');
  /*
   * Held separately from `localError` so the message disappears when the reader fixes
   * the rows: a duplicate is a live property of the editor, not a verdict on the last
   * submit. A message that stays after the fix teaches the reader to ignore it.
   */
  const [hasDuplicate, setHasDuplicate] = React.useState(false);
  const [duplicateBlocked, setDuplicateBlocked] = React.useState(false);
  React.useEffect(() => { if (!hasDuplicate) setDuplicateBlocked(false); }, [hasDuplicate]);
  /*
   * The version the next write carries.
   *
   * The read on open supplies it, and a 409 moves it forward — but only the version
   * moves. `baseline` stays frozen, because the diff (which labels were removed) is
   * computed against what the reader started from: replacing it after a conflict would
   * resurrect labels they deleted.
   */
  const [version, setVersion] = React.useState('');
  React.useEffect(() => {
    if (!version && fresh.node) setVersion(String(fresh.node.raw.metadata?.resourceVersion ?? ''));
  }, [fresh.node, version]);

  const save = useMutation({
    mutationFn: () => {
      if (!baseline) throw new Error('not ready');
      /*
       * Removed keys are sent as `null`, not omitted.
       *
       * The patch is merged server-side, so leaving a key out means "keep it". A
       * reader who deletes a label expects it gone; `null` is how the merge-patch
       * vocabulary says so.
       */
      const removed = Object.fromEntries(Object.keys(baseline.labels).filter((key) => !(key in labels)).map((key) => [key, null]));
      return nodesWriteApi(api).updateMetadata({ cluster, name: node.name, resourceVersion: version, labels: { ...removed, ...labels } });
    },
    onSuccess: () => { onSaved(); onClose(); },
    /*
     * A lost race is not the reader's mistake: read again, move the version forward and
     * keep every row they typed. The message then says the latest version is loaded, so
     * the next 确认 applies rather than failing the same way.
     */
    onError: (failure) => {
      if (failure instanceof ApiError && failure.status === 409) {
        void fresh.reload().then((next) => {
          if (next) setVersion(String(next.raw.metadata?.resourceVersion ?? ''));
        });
      }
    },
  });

  const submit = () => {
    if (!baseline || !version) return;
    /*
     * A duplicated key is refused before the write, not silently collapsed.
     *
     * The editor emits a record, and a record has one value per key: two rows named
     * `example.com/pool` would reach the API as one, and the row the reader filled
     * second would vanish with no message. The row already says it is duplicated; this
     * keeps the dialog open so they can act on it.
     */
    if (hasDuplicate) {
      setDuplicateBlocked(true);
      return;
    }
    /*
     * A key that does not match Kubernetes' syntax is rejected by the API per key, which
     * turns one typo into a generic 422 in a dialog that was about to close. Catching it
     * here keeps the message next to the field the reader can fix.
     */
    const invalid = Object.keys(labels).find((key) => !isValidLabelKey(key));
    if (invalid) {
      setLocalError(t('node.labels.invalidKey', { key: invalid }));
      return;
    }
    /*
     * A value that fails the label grammar is refused for the same reason: the API
     * answers 422 for the whole patch, naming no field, and the dialog would close with
     * the reader unable to tell which of forty labels was at fault.
     */
    const badValue = Object.entries(labels).find(([, value]) => !isValidLabelValue(value));
    if (badValue) {
      setLocalError(t('node.labels.invalidValue', { key: badValue[0], value: badValue[1] }));
      return;
    }
    setLocalError('');
    save.mutate();
  };

  return <Modal open size="xl" title={t('node.action.labels')} closeAiId="node-metadata-edit:labels:close"
    closeDisabled={save.isPending} closeLabel={t('common.close')}
    onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}
    description={t('node.labels.description', { name: node.name })}
    footer={<div className="flex justify-end gap-2">
      <Button variant="ghost" disabled={save.isPending} onClick={() => { if (!save.isPending) onClose(); }}
        {...{ 'data-ai-id': 'node-metadata-edit:labels:cancel' }}>{t('common.cancel')}</Button>
      <Button disabled={!baseline || !version || save.isPending} loading={save.isPending} onClick={submit}
        {...{ 'data-ai-id': 'node-metadata-edit:labels:submit' }}>{t('common.confirm')}</Button>
    </div>}>
    {/*
      * `node-metadata-edit:labels`, not `node-metadata:labels`: the metadata panel
      * already owns that handle for its read-only section, and two elements sharing one
      * `data-ai-id` makes automation address whichever comes first — measured here as
      * the panel's search box answering for the dialog's key/value rows.
      */}
    <div className="flex flex-col gap-3" data-ai-id="node-metadata-edit:labels"
      data-ai-state={fresh.loading ? 'loading' : fresh.error ? 'error' : fresh.refreshing ? 'refreshing' : 'ready'}>
      <Alert tone="info">{t('node.labels.warning')}</Alert>
      {fresh.error ? <p role="alert" className="text-sm text-ai-danger" data-ai-id="node-metadata-edit:labels:load-error">
        {fresh.error instanceof ApiError ? fresh.error.message : t('error.unknown')}
      </p> : null}
      {fresh.loading ? <Skeleton className="h-40" /> : null}
      {!fresh.loading && !fresh.error && baseline ? <>
        <section className="rounded-ai-md border border-ai-line p-3">
          <h3 className="mb-1 text-sm font-medium text-ai-fg">{t('node.metadata.labels')}</h3>
          <p className="mb-2 text-xs text-ai-fg-muted">{t('node.labels.hint')}</p>
          <LabelEditor value={labels} onChange={setLabels} onDuplicateChange={setHasDuplicate}
            disabled={save.isPending} aiId="node-labels" />
        </section>
        {duplicateBlocked ? <p role="alert" className="text-sm text-ai-danger">{t('node.labels.duplicate')}</p> : null}
        {localError ? <p role="alert" className="text-sm text-ai-danger">{localError}</p> : null}
        {save.error instanceof ApiError && save.error.status === 409
          /* A lost race, not a mistake: the reader's rows are kept and the next press of
           * 确认 uses the version that won. */
          ? <p role="alert" className="text-sm text-ai-danger" data-ai-id="node-metadata-edit:labels:conflict">
            {t('node.metadata.conflict')}</p>
          : save.error ? <p role="alert" className="text-sm text-ai-danger">
            {save.error instanceof ApiError ? save.error.message : t('error.unknown')}</p> : null}
      </> : null}
    </div>
  </Modal>;
}
