import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError, nodesWriteApi, type NodeDetail, type NodeTaint } from '@kube-ai-hub/api-client';
import { Badge, Button, Icon, InputSearch, Modal, Panel, Skeleton, Tooltip } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';
import { api } from '@/api';
import { TAINT_EFFECTS } from './nodeTaints';
import { formatValue, friendlyName, isFlagValue, LONG_VALUE, prettyJson, summarize, valueShape } from './nodeLabels';
import { LabelValueDialog } from './LabelValueDialog';
import { useFreshNode } from './useFreshNode';

/**
 * The node's metadata: labels, taints, annotations.
 *
 * The old console's metadata page was two read-only cards (labels, annotations) and
 * did not show taints at all — those lived on the running-status page. This tab keeps
 * both cards, adds the taints that belong with them, and adds the things a node with
 * 40+ labels actually needs: a search box, readable names for the keys Kubernetes
 * writes itself, and — for the one operation that does not need a key — in-place value
 * edits and deletes on the label rows.
 *
 * **Adding stays in the dialog.** Adding a label means choosing a key, and the key is
 * the field that must be unique: the dialog can offer the common keys, check the
 * grammar, and refuse a duplicate while the reader is still looking at the row. A row
 * editor on the page would have to reproduce all of that to be safe, and a duplicate
 * key in a record silently overwrites its first value. Editing an existing value and
 * deleting a row do not touch the key, so they need none of it — and those are the two
 * operations a reader performs most often ("this node is now `inference`, not
 * `training`"; "this temporary label is done").
 *
 * Annotations stay read-only on purpose: they are where controllers record what they
 * did (device inventory, CUDA versions, admission results). A hand edit can put a
 * node out of step with the component that wrote the value, and nothing on this page
 * would say which component to re-run.
 */
export function NodeMetadataPanel({ cluster, node, onEditLabels, onEditTaints, onSaved }: {
  cluster: string;
  node: NodeDetail;
  onEditLabels: () => void;
  onEditTaints: () => void;
  /** Called after a row edit or delete lands, so the page can refetch the node. */
  onSaved?: () => void;
}): React.ReactElement {
  return <div className="flex min-w-0 flex-col gap-4">
    <KeyValueSection kind="labels" cluster={cluster} node={node} entries={node.labels}
      count={Object.keys(node.labels).length} onEdit={onEditLabels} editAiId="node-detail:edit-labels"
      {...(onSaved ? { onSaved } : {})} />
    <TaintsSection taints={node.taints} onEdit={onEditTaints} />
    <KeyValueSection kind="annotations" entries={node.annotations} count={Object.keys(node.annotations).length} />
  </div>;
}

/**
 * One searchable key/value block, shared by labels and annotations.
 *
 * A single component because the two differ only in whether they can be edited — and
 * two copies would drift on the search, the empty state and the value formatting, the
 * way the old console's separate cards already had.
 */
function KeyValueSection({ kind, cluster, node, entries, count, onEdit, editAiId, onSaved }: {
  kind: 'labels' | 'annotations';
  cluster?: string;
  node?: NodeDetail;
  entries: Record<string, string>;
  count: number;
  onEdit?: () => void;
  editAiId?: string;
  onSaved?: () => void;
}): React.ReactElement {
  const t = useT();
  const [query, setQuery] = React.useState('');
  const needle = query.trim().toLowerCase();
  const rows = React.useMemo(() => {
    const all = Object.entries(entries).sort(([a], [b]) => a.localeCompare(b));
    if (!needle) return all;
    // Key *and* value: a reader looking for "which label says control-plane" types
    // either the key or the word, and searching only keys fails half of those.
    return all.filter(([key, value]) =>
      key.toLowerCase().includes(needle)
      || value.toLowerCase().includes(needle)
      || (friendlyName(key) ?? '').toLowerCase().includes(needle));
  }, [entries, needle]);

  const title = t(kind === 'labels' ? 'node.metadata.labels' : 'node.metadata.annotations');
  /*
   * In-place edits are labels-only, and only when the panel was given the node and
   * cluster they belong to. Annotations keep the read-only card they have always had.
   */
  const editable = kind === 'labels' && cluster !== undefined && node !== undefined && onSaved !== undefined;
  return <Panel title={title} icon={kind === 'labels' ? 'tag' : 'file'} titleLevel={2}
    data-ai-id={`node-metadata:${kind}`}
    /*
     * Search sits on the title line, right after the name — the same left-to-right
     * order as the node list's toolbar. `actions` is right-aligned, so putting it there
     * made this page scan in the opposite direction from every list page.
     */
    titleSuffix={count > 0 ? <InputSearch hideButton className="w-full sm:w-64"
      aria-label={t(kind === 'labels' ? 'node.metadata.search' : 'node.metadata.searchAnnotations')}
      placeholder={t('node.metadata.searchPlaceholder')} value={query} data-ai-id={`node-metadata:${kind}:search`}
      clearLabel={t('node.metadata.clearSearch')} clearAiId={`node-metadata:${kind}:search:clear`}
      onChange={(next) => setQuery(next)} onClear={() => setQuery('')} /> : null}
    actions={<div className="flex items-center gap-2">
      <Badge tone="neutral">{count}</Badge>
      {onEdit ? <Button size="sm" variant="secondary" {...actionProps(editAiId ?? 'node-metadata:edit')}
        onClick={onEdit}>{t(kind === 'labels' ? 'node.action.labels' : 'node.action.annotations')}</Button> : null}
    </div>}>
    <div className="flex flex-col gap-3">
      {count === 0 ? <p className="text-xs text-ai-fg-muted" data-ai-id={`node-metadata:${kind}:empty`}>
        {t(kind === 'labels' ? 'node.metadata.emptyLabels' : 'node.metadata.emptyAnnotations')}
      </p> : null}
      {count > 0 && rows.length === 0 ? <p className="text-xs text-ai-fg-muted" data-ai-id={`node-metadata:${kind}:no-match`}>
        {t('node.metadata.noMatch', { query: query.trim() })}
      </p> : null}
      {rows.length > 0 ? <dl className="flex min-w-0 flex-col divide-y divide-ai-line" data-ai-id={`node-metadata:${kind}:list`}>
        {rows.map(([key, value]) => (editable && cluster && node && onSaved
          ? <LabelRow key={key} cluster={cluster} node={node} labelKey={key} value={value} onSaved={onSaved} />
          : <ReadOnlyRow key={key} labelKey={key} value={value} />))}
      </dl> : null}
    </div>
  </Panel>;
}

/**
 * A label row with its two actions: edit the value (in a dialog), delete the row.
 *
 * Editing opens `LabelValueDialog` rather than turning the value cell into a field.
 * The inline editor grew a 保存 / 取消 line under the value, which pushed every row
 * below it down while the reader typed — in a list of eighteen labels the row being
 * edited slid out from under the pointer, and comparing the new value against its
 * neighbours stopped being possible. The dialog leaves the table still and gives the
 * field the dialog's width.
 *
 * The dialog is rendered per row and only while open, so the page does not carry
 * eighteen closed dialogs' state.
 */
function LabelRow({ cluster, node, labelKey, value, onSaved }: {
  cluster: string; node: NodeDetail; labelKey: string; value: string; onSaved: () => void;
}): React.ReactElement {
  const [editing, setEditing] = React.useState(false);
  return <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(9rem,16rem)_minmax(0,1fr)_auto]"
    data-ai-row={labelKey}>
    <KeyCell labelKey={labelKey} />
    <dd className="min-w-0">
      <LabelValue cluster={cluster} node={node} labelKey={labelKey} value={value} onSaved={onSaved}
        editing={editing} onEditingChange={setEditing} />
    </dd>
    <LabelDelete cluster={cluster} node={node} labelKey={labelKey} onSaved={onSaved} />
  </div>;
}

/** The key column, shared by the editable and read-only rows. */
function KeyCell({ labelKey }: { labelKey: string }): React.ReactElement {
  const friendly = friendlyName(labelKey);
  return <dt className="min-w-0 text-xs text-ai-fg">
    {friendly ? <>
      {/* The readable name leads; the raw key is what `kubectl` needs. */}
      <span className="font-medium">{friendly}</span>
      <span className="mt-0.5 block break-all font-ai-mono text-[11px] text-ai-fg-muted" title={labelKey}>{labelKey}</span>
    </> : <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary" title={labelKey}>{labelKey}</span>}
  </dt>;
}

/**
 * A label or annotation row with nothing to edit.
 *
 * Key column on the left, value on the right, both starting at the same x on every
 * row. The first version let a long key wrap into the value's space, so no two rows
 * lined up and the panel read as a paragraph rather than a table.
 */
function ReadOnlyRow({ labelKey, value }: { labelKey: string; value: string }): React.ReactElement {
  return <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(9rem,16rem)_minmax(0,1fr)]"
    data-ai-row={labelKey}>
    <KeyCell labelKey={labelKey} />
    <dd className="min-w-0"><MetadataValue value={value} /></dd>
  </div>;
}

/**
 * The delete write.
 *
 * A merge patch carrying the node's `resourceVersion` and only the label being
 * removed: a whole-object PUT would race kubelet, which owns most of a Node. The value
 * is `null` rather than an omitted key — the patch is merged server-side, and omitting
 * means "keep it". The version is passed in by the caller, because it must be the one
 * from the read that happened just before this confirmation (`useFreshNode`), not the
 * one the page loaded with.
 */
function useLabelDelete({ cluster, node, onSaved, resourceVersion }: {
  cluster: string; node: NodeDetail; onSaved: () => void; resourceVersion: string;
}) {
  return useMutation({
    mutationFn: ({ labelKey }: { labelKey: string }) =>
      nodesWriteApi(api).updateMetadata({
        cluster,
        name: node.name,
        resourceVersion,
        labels: { [labelKey]: null },
      }),
    onSuccess: onSaved,
  });
}

/** The failure sentence a row shows, or `null` before anything failed. */
function useWriteMessage(): (error: unknown) => string {
  const t = useT();
  return (error) => error instanceof ApiError ? error.message : t('error.unknown');
}

/**
 * One label's value, with the dialog that edits it.
 *
 * Edit is a link under the value, not an always-on input: a page with forty labels
 * would otherwise be forty live text fields, and every one of them would look like
 * something the reader should fill in. The link sits under the value rather than beside
 * it — the row is a two-column grid, and a third inline control made long values wrap
 * early, while a value that already carries 展开 / 收起 put two links on the same line
 * with nothing saying which one edits.
 *
 * The write itself lives in `LabelValueDialog`, next to the delete confirmation.
 */
function LabelValue({ cluster, node, labelKey, value, onSaved, editing, onEditingChange }: {
  cluster: string; node: NodeDetail; labelKey: string; value: string; onSaved: () => void;
  editing: boolean; onEditingChange: (editing: boolean) => void;
}): React.ReactElement {
  const t = useT();
  return <div className="flex min-w-0 flex-col gap-1">
    <MetadataValue value={value} />
    <button type="button" onClick={() => onEditingChange(true)} aria-label={t('node.metadata.editValue', { key: labelKey })}
      data-ai-id={`node-metadata:labels:value:edit:${labelKey}`}
      className="self-start text-[11px] text-ai-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring">
      {t('node.metadata.edit')}
    </button>
    {editing ? <LabelValueDialog cluster={cluster} node={node} labelKey={labelKey}
      onClose={() => onEditingChange(false)} onSaved={onSaved} /> : null}
  </div>;
}

/**
 * Delete one label, behind a confirmation that names it.
 *
 * Deleting a label is not reversible from this page — there is no undo, and the value
 * is gone — and some labels are load-bearing (a device-plugin label removed by mistake
 * makes the node's GPUs unschedulable). So it asks, showing `key=value` so the reader
 * confirms the row they meant and not the one above it.
 *
 * The confirmation reads the node again before it can be confirmed (`useFreshNode`):
 * kubelet bumps `resourceVersion` on every status write, so the version the page loaded
 * is stale within seconds and the patch would be refused with 「the object has been
 * modified」. The pair shown is the one read from the node, not the one the row
 * rendered — the reader confirms what is actually about to be deleted.
 */
function LabelDelete({ cluster, node, labelKey, onSaved }: {
  cluster: string; node: NodeDetail; labelKey: string; onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  return <>
    <div className="self-start">
      <Tooltip content={t('node.metadata.removeLabel')}>
        <Button variant="ghost" size="icon" aria-label={t('node.metadata.removeLabelNamed', { key: labelKey })}
          data-ai-id={`node-metadata:labels:delete:${labelKey}`} onClick={() => setOpen(true)}>
          <Icon name="trash" size={14} />
        </Button>
      </Tooltip>
    </div>
    {/* Mounted per open, so the read happens on every confirmation rather than once. */}
    {open ? <LabelDeleteDialog cluster={cluster} node={node} labelKey={labelKey}
      onClose={() => setOpen(false)} onSaved={onSaved} /> : null}
  </>;
}

/** The confirmation itself, which owns the fresh read and the write. */
function LabelDeleteDialog({ cluster, node, labelKey, onClose, onSaved }: {
  cluster: string; node: NodeDetail; labelKey: string; onClose: () => void; onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  const fresh = useFreshNode({ cluster, name: node.name });
  const [error, setError] = React.useState('');
  const friendly = friendlyName(labelKey);
  const current = fresh.node?.labels[labelKey] ?? '';
  /*
   * The version the next write carries: the one from this open's read, moved forward
   * after a 409. State rather than a value read at submit time, so a background
   * refetch cannot swap it under the reader.
   */
  const [version, setVersion] = React.useState('');
  React.useEffect(() => {
    if (!version && fresh.node) setVersion(String(fresh.node.raw.metadata?.resourceVersion ?? ''));
  }, [fresh.node, version]);

  const save = useLabelDelete({ cluster, node, onSaved, resourceVersion: version });
  const describe = useWriteMessage();
  /*
   * A lost race, shown as a sentence rather than the server's raw wording: the next
   * press of 删除 uses the version that won, and the pair stays on screen.
   */
  const conflict = save.error instanceof ApiError && save.error.status === 409;

  const confirm = () => {
    if (!version) return;
    setError('');
    save.mutate({ labelKey }, {
      onSuccess: () => onClose(),
      onError: (failure) => {
        setError(describe(failure));
        if (failure instanceof ApiError && failure.status === 409) {
          void fresh.reload().then((next) => {
            if (next) setVersion(String(next.raw.metadata?.resourceVersion ?? ''));
          });
        }
      },
    });
  };

  return <Modal open size="sm" title={t('node.metadata.deleteTitle', { key: labelKey })}
    onOpenChange={(next) => { if (!next && !save.isPending) onClose(); }}
    closeDisabled={save.isPending} closeLabel={t('common.close')}
    description={t('node.metadata.deleteHint')}
    footer={<div className="flex justify-end gap-2">
      <Button variant="ghost" disabled={save.isPending} onClick={() => { if (!save.isPending) onClose(); }}
        {...actionProps('node-metadata:labels:delete:cancel')}>{t('common.cancel')}</Button>
      <Button variant="danger" loading={save.isPending} disabled={fresh.loading || !version || save.isPending}
        {...actionProps('node-metadata:labels:delete:confirm')} onClick={confirm}>{t('common.delete')}</Button>
    </div>}>
    <div className="flex flex-col gap-2" data-ai-id="node-metadata:labels:delete:dialog"
      data-ai-state={fresh.loading ? 'loading' : fresh.error ? 'error' : fresh.refreshing ? 'refreshing' : 'ready'}>
      {fresh.loading ? <Skeleton className="h-12" /> : null}
      {fresh.error ? <p role="alert" className="text-sm text-ai-danger">
        {fresh.error instanceof ApiError ? fresh.error.message : t('error.unknown')}</p> : null}
      {!fresh.loading && !fresh.error ? <>
        {/* The exact pair being removed, in the same shape as the row it came from. */}
        <p className="break-all font-ai-mono text-xs text-ai-fg-secondary" data-ai-id="node-metadata:labels:delete:pair">
          {friendly ? `${friendly} (${labelKey})` : labelKey}={current === '' ? t('node.metadata.flag.empty') : current}
        </p>
        {conflict ? <p role="alert" className="text-sm text-ai-danger" data-ai-id="node-metadata:labels:delete:conflict">
          {t('node.metadata.conflict')}
        </p> : null}
        {error ? <p role="alert" className="text-sm text-ai-danger">{error}</p> : null}
      </> : null}
    </div>
  </Modal>;
}

/**
 * One metadata value, drawn according to its shape.
 *
 * A node's annotations are machine records, not prose: `hami.io/node-gpu-info` is 2877
 * characters of single-line JSON and `hami.io/node-mlu-register` is a 1359-character
 * array. As one line they push the key off-screen; as raw text they are unreadable even
 * when they fit. So:
 *
 * - flags become 是 / 否 / （空） — a bare `true` reads as a machine value, and an empty
 *   role label would otherwise show a dangling `key=`;
 * - JSON is pretty-printed and collapsed to `{…} 12 项` until the reader asks for it;
 * - a machine-written comma list is wrapped one item per line so each is scannable;
 * - anything else is shown inline, wrapped, in the mono face.
 */
function MetadataValue({ value }: { value: string }): React.ReactElement {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const shape = valueShape(value);
  const long = value.length > LONG_VALUE;

  if (isFlagValue(value)) {
    return <span className={value === 'true' ? 'text-xs text-ai-success' : 'text-xs text-ai-fg-muted'}>
      {formatValue(value, t)}
    </span>;
  }

  if (shape === 'text' && !long) {
    return <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary">{value}</span>;
  }

  return <div className="flex min-w-0 flex-col gap-1">
    {open ? (
      shape === 'json'
        ? <pre className="max-h-72 overflow-auto rounded-ai-sm bg-ai-surface-2 p-2 font-ai-mono text-[11px] leading-relaxed text-ai-fg-secondary"
          data-ai-id="node-metadata:value:json">{prettyJson(value)}</pre>
        : shape === 'list'
          ? <ul className="flex flex-col gap-0.5 font-ai-mono text-[11px] text-ai-fg-secondary" data-ai-id="node-metadata:value:list">
            {value.split(',').map((item, index) => <li key={index} className="break-all">{item}</li>)}
          </ul>
          : <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-ai-sm bg-ai-surface-2 p-2 font-ai-mono text-[11px] leading-relaxed text-ai-fg-secondary">{value}</pre>
    ) : (
      <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary">
        {shape === 'text' ? `${value.slice(0, LONG_VALUE)}…` : summarize(value, t)}
      </span>
    )}
    {/*
      * The toggle is only offered when there is more to see. A "展开" that reveals the
      * same single line is worse than no control at all.
      */}
    {long ? <button type="button" onClick={() => setOpen((current) => !current)}
      data-ai-id="node-metadata:value:toggle"
      className="self-start text-[11px] text-ai-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring">
      {open ? t('node.metadata.collapse') : t('node.metadata.expand')}
    </button> : null}
  </div>;
}

/**
 * The taint table.
 *
 * A taint is three facts that only mean something together — key, value, effect — so
 * the effect gets a column rather than being glued onto the key with `:`. The effect
 * name is the localized one (`NoExecute` reads 禁止运行并驱逐) with a tooltip that
 * spells out what happens to pods that are already running, which is the part people
 * get wrong: `NoExecute` evicts, `NoSchedule` does not touch them.
 */
function TaintsSection({ taints, onEdit }: { taints: NodeTaint[]; onEdit: () => void }): React.ReactElement {
  const t = useT();
  return <Panel title={t('node.metadata.taints')} icon="lock" titleLevel={2} data-ai-id="node-metadata:taints"
    actions={<div className="flex items-center gap-2">
      <Badge tone={taints.length > 0 ? 'warning' : 'neutral'}>{taints.length}</Badge>
      <Button size="sm" variant="secondary" {...actionProps('node-detail:edit-taints')}
        onClick={onEdit}>{t('node.action.taints')}</Button>
    </div>}>
    {taints.length === 0
      ? <p className="text-xs text-ai-fg-muted" data-ai-id="node-metadata:taints:empty">{t('node.detail.noTaints')}</p>
      : <div className="min-w-0 overflow-auto">
        <table className="w-full border-collapse text-[11px]" data-ai-id="node-metadata:taints:list">
          <thead>
            <tr className="text-left text-ai-fg-muted">
              <th scope="col" className="px-2 py-1.5 font-medium">{t('node.taints.key')}</th>
              <th scope="col" className="px-2 py-1.5 font-medium">{t('node.taints.value')}</th>
              <th scope="col" className="px-2 py-1.5 font-medium">{t('node.taints.effect')}</th>
            </tr>
          </thead>
          <tbody>
            {taints.map((taint) => {
              const friendly = friendlyName(taint.key);
              return <tr key={`${taint.key}=${taint.value}:${taint.effect}`} className="border-t border-ai-line"
                data-ai-row={`${taint.key}=${taint.value}:${taint.effect}`}>
                {/*
                  * Same shape as the label rows: readable name first, raw key under it in
                  * the mono face. `node.kubernetes.io/memory-pressure` is what the reader
                  * pastes into kubectl; 「内存压力」 is what they scan for. A taint nobody
                  * has named yet keeps its raw key alone rather than a guessed name.
                  */}
                <td className="px-2 py-1.5 align-top">
                  {friendly ? <>
                    <span className="text-xs text-ai-fg">{friendly}</span>
                    <span className="mt-0.5 block break-all font-ai-mono text-[11px] text-ai-fg-muted" title={taint.key}>{taint.key}</span>
                  </> : <span className="break-all font-ai-mono text-ai-fg-secondary" title={taint.key}>{taint.key}</span>}
                </td>
                <td className="px-2 py-1.5 align-top font-ai-mono text-ai-fg-muted">{taint.value || '-'}</td>
                <td className="px-2 py-1.5 align-top">
                  <Tooltip content={t(`node.taints.effect.${taint.effect}.hint` as 'node.taints.effect.NoSchedule.hint')}>
                    <span className="cursor-help whitespace-nowrap text-ai-fg-secondary">
                      {t(`node.taints.effect.${taint.effect}` as 'node.taints.effect.NoSchedule')}
                    </span>
                  </Tooltip>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
  </Panel>;
}

/** Exported so a caller can tell which effects the panel knows how to describe. */
export { TAINT_EFFECTS };
