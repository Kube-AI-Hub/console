import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError, nodesWriteApi, type NodeDetail } from '@kube-ai-hub/api-client';
import { Alert, AutoComplete, Button, Modal, Skeleton } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import { COMMON_LABEL_VALUES, flagSuggestionText, friendlyName, isValidLabelValue } from './nodeLabels';
import { useFreshNode } from './useFreshNode';

/**
 * Edit one label's value, in a dialog.
 *
 * It used to be an inline editor on the row: the value cell turned into a field and
 * grew a 保存 / 取消 pair underneath. That moved every row below it down while the
 * reader was typing, and in a list of eighteen labels the row being edited slid out
 * from under the pointer. A dialog leaves the table still — the reader can compare the
 * value they are changing against the rows around it — and gives the field the full
 * width, which the value column never had at 1024px.
 *
 * The shape follows 编辑标签 (`NodeMetadataDialog`): a description line, a bordered
 * section with the subject named above a hint, then the field. The two are one click
 * apart in the same tab, so a reader should not have to learn a second dialog.
 *
 * The field is a combobox, not a plain input. Most values are free text, but the
 * flags (`true` / `false`, `on` / `off`) are spellings that a selector has to match
 * exactly: writing `True` or `yes` succeeds and quietly stops matching. Suggesting the
 * four does not constrain the field — an operator's own `training` is still typed.
 *
 * **The node is re-read on every open** (`useFreshNode`). Kubelet rewrites a node's
 * status on a loop and every write bumps `resourceVersion`, so the version the page
 * loaded is usually stale by the time the reader submits — and the patch comes back as
 * `the object has been modified`. The read is also what pre-fills the field, so the
 * dialog shows the value that is on the node now rather than the one the row rendered.
 */
export function LabelValueDialog({ cluster, node, labelKey, onClose, onSaved }: {
  cluster: string;
  /** The row's node; only its name is used — the version and value come from the read. */
  node: NodeDetail;
  labelKey: string;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  const fresh = useFreshNode({ cluster, name: node.name });
  /*
   * The field starts empty and is filled once by the read, not on every render: a
   * refetch after a 409 must not overwrite what the reader typed.
   */
  const [draft, setDraft] = React.useState<string | null>(null);
  const [localError, setLocalError] = React.useState('');
  const friendly = friendlyName(labelKey);
  const current = fresh.node?.labels[labelKey] ?? '';
  React.useEffect(() => {
    if (draft === null && !fresh.loading && fresh.node) setDraft(current);
  }, [current, draft, fresh.loading, fresh.node]);

  const save = useMutation({
    mutationFn: ({ value, resourceVersion }: { value: string; resourceVersion: string }) =>
      nodesWriteApi(api).updateMetadata({
        cluster,
        name: node.name,
        resourceVersion,
        labels: { [labelKey]: value },
      }),
    onSuccess: () => { onSaved(); onClose(); },
  });
  /*
   * The version the next write will carry.
   *
   * Seeded from the read on open and moved forward after a 409. Kept as state rather
   * than read from `fresh.node` at submit time so that a refetch cannot change it
   * behind the reader's back — the write must use exactly the version it was shown.
   */
  const [version, setVersion] = React.useState('');
  React.useEffect(() => {
    if (!version && fresh.node) setVersion(String(fresh.node.raw.metadata?.resourceVersion ?? ''));
  }, [fresh.node, version]);

  const submit = () => {
    if (draft === null || !version) return;
    /*
     * Nothing to write for an unchanged value: a patch would bump the node's
     * `resourceVersion` for no reason, and the next administrator's write would then
     * conflict over a change nobody made.
     */
    if (draft === current) {
      onClose();
      return;
    }
    /*
     * Checked here rather than left to the API: a 422 names no field, and in a dialog
     * that was about to close the reader would have nothing to act on.
     */
    if (!isValidLabelValue(draft)) {
      setLocalError(t('node.metadata.invalidValue', { value: draft }));
      return;
    }
    setLocalError('');
    save.mutate({ value: draft, resourceVersion: version }, {
      /*
       * A lost race is not the reader's mistake, so it is not reported as one.
       *
       * The write answered 409 because kubelet (or another administrator) bumped the
       * node between the read and the patch. Read again immediately, move the version
       * forward, keep the typed value — then the message can honestly say the latest
       * version is loaded and the next press will apply.
       */
      onError: (failure) => {
        if (failure instanceof ApiError && failure.status === 409) {
          void fresh.reload().then((next) => {
            if (next) setVersion(String(next.raw.metadata?.resourceVersion ?? ''));
          });
        }
      },
    });
  };

  /*
   * A lost race, shown as a sentence rather than the server's raw wording.
   *
   * The write answered 409 because kubelet (or another administrator) bumped the node
   * between the read and the patch. `submit` has already re-read, so the next press
   * uses the version that won while the reader's value stays in the field.
   */
  const conflict = save.error instanceof ApiError && save.error.status === 409;

  const options = React.useMemo(() => COMMON_LABEL_VALUES.map((option) => ({
    value: option,
    label: <span className="flex items-baseline gap-2">
      {/* The raw spelling is what lands on the node; the readable word is what makes
       * the list scannable for someone who does not read `true` as 「是」. */}
      <span className="font-ai-mono text-[11px] text-ai-fg">{option}</span>
      <span className="text-[11px] text-ai-fg-muted">{flagSuggestionText(option, t)}</span>
    </span>,
  })), [t]);

  return <Modal open size="md" title={t('node.metadata.valueTitle')} closeAiId="node-metadata:value:close"
    closeDisabled={save.isPending} closeLabel={t('common.close')}
    onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}
    description={t('node.metadata.valueDescription', { name: node.name })}
    footer={<div className="flex justify-end gap-2">
      <Button variant="ghost" disabled={save.isPending} onClick={() => { if (!save.isPending) onClose(); }}
        {...{ 'data-ai-id': 'node-metadata:value:cancel' }}>{t('common.cancel')}</Button>
      <Button disabled={fresh.loading || draft === null || save.isPending} loading={save.isPending} onClick={submit}
        {...{ 'data-ai-id': 'node-metadata:value:submit' }}>{t('common.save')}</Button>
    </div>}>
    <div className="flex flex-col gap-3" data-ai-id="node-metadata:value:dialog"
      data-ai-state={fresh.loading ? 'loading' : fresh.error ? 'error' : fresh.refreshing ? 'refreshing' : 'ready'}>
      <Alert tone="info">{t('node.labels.warning')}</Alert>
      {fresh.error ? <p role="alert" className="text-sm text-ai-danger" data-ai-id="node-metadata:value:load-error">
        {fresh.error instanceof ApiError ? fresh.error.message : t('error.unknown')}
      </p> : null}
      {fresh.loading ? <Skeleton className="h-28" /> : null}
      {!fresh.loading && !fresh.error && draft !== null ? <section className="rounded-ai-md border border-ai-line p-3">
        {/*
          * The subject, spelled the same way the row spells it: readable name first,
          * raw key under it in the mono face. The reader picked this row out of
          * eighteen, and the dialog has to confirm it is the right one.
          */}
        <h3 className="mb-1 text-sm font-medium text-ai-fg">{t('node.metadata.valueSection')}</h3>
        <p className="mb-2 flex flex-col gap-0.5">
          {friendly ? <span className="text-xs text-ai-fg">{friendly}</span> : null}
          <span className="break-all font-ai-mono text-[11px] text-ai-fg-muted" data-ai-id="node-metadata:value:key">{labelKey}</span>
        </p>
        <AutoComplete value={draft} options={options} disabled={save.isPending}
          placeholder={t('node.labels.valuePlaceholder')} aria-label={t('node.metadata.valueInput', { key: labelKey })}
          {...(localError ? { 'aria-invalid': true } : {})}
          data-ai-id="node-metadata:value:input"
          clearLabel={t('node.metadata.clearValue')} clearAiId="node-metadata:value:clear"
          onClear={() => { setDraft(''); setLocalError(''); }}
          contentClassName="w-64 min-w-64"
          onChange={(next) => { setDraft(next); setLocalError(''); }} />
        <p className="mt-1 text-[11px] leading-4 text-ai-fg-muted">{t('node.metadata.valueHint')}</p>
        {localError ? <p role="alert" className="mt-1 text-xs text-ai-danger"
          data-ai-id="node-metadata:value:error">{localError}</p> : null}
        {conflict ? <p role="alert" className="mt-1 text-xs text-ai-danger" data-ai-id="node-metadata:value:conflict">
          {t('node.metadata.conflict')}
        </p> : null}
        {save.error && !conflict ? <p role="alert" className="mt-1 text-xs text-ai-danger">
          {save.error instanceof ApiError ? save.error.message : t('error.unknown')}</p> : null}
      </section> : null}
    </div>
  </Modal>;
}
