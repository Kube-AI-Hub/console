import * as React from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { ApiError, nodesApi, nodesWriteApi, type NodeDetail, type NodeTaint } from '@kube-ai-hub/api-client';
import { Alert, Badge, Button, Collapse, Modal, Skeleton } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';
import type { Translate } from '@kube-ai-hub/locales';
import { commonTaints, distinctTaints, formatTaint, isControllerOwnedTaint, mergeTaints, parseNodeTaints, TAINT_EFFECTS, taintId, taintsUnchanged, toTaintYaml, type TaintDraft } from './nodeTaints';
import { UNSCHEDULABLE_TAINT } from './nodeLabels';
import { TaintEditor } from './TaintEditor';

interface Outcome {
  name: string;
  /** `saved` or `skipped` (nothing to write); failures carry the API message. */
  status: 'saved' | 'skipped' | 'failed';
  message?: string;
}

/**
 * Bulk taint editing, following the old console's two-level model.
 *
 * One shared block for taints every selected node has in common, then one block per
 * node for what is left. Editing the shared block changes all of them; editing a
 * node's own block changes only that node. The alternative — one form per node —
 * makes the common case (add the same taint to five nodes) five identical edits,
 * and the alternative — only a shared block — silently deletes the taints that were
 * never shared.
 *
 * Writes are per node and each carries that node's own `resourceVersion`, because
 * the node object is owned by kubelet and other administrators: one conflict must
 * not roll back the nodes that already succeeded. Failures are listed by name rather
 * than collapsed into "批量更新失败", which leaves the reader unable to tell which
 * node still needs attention.
 */
export function NodeTaintsBulkDialog({ cluster, names, onClose, onSaved }: {
  cluster: string;
  names: string[];
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const t = useT();
  /*
   * Drop any cached node before this open's first read.
   *
   * `staleTime: 0` still lets a cached entry answer synchronously, so a reused
   * instance (or a cache that outlived an unmount) would hand the editor the previous
   * visit's nodes and skip the loading state entirely. Removing the entries *before*
   * `useQueries` subscribes is what makes every open a real read: the skeleton shows,
   * and the editor is built from what the API answers now.
   *
   * Done in a `useState` initialiser, not as a bare statement: the initialiser runs
   * exactly once per mount, while a body statement would repeat on every render and,
   * under StrictMode, discard a response that had just arrived.
   */
  const queryClient = useQueryClient();
  React.useState(() => {
    for (const name of names) {
      queryClient.removeQueries({ queryKey: ['node-taints-bulk', cluster, name], exact: true });
    }
    return true;
  });
  /*
   * Re-read the nodes instead of trusting the list rows.
   *
   * The row has the taints but not the `resourceVersion`, and a bulk write without
   * one would overwrite whatever another administrator changed since the page was
   * loaded. Fetching also means the editor starts from the state it is about to
   * patch.
   */
  const queries = useQueries({
    queries: names.map((name) => ({
      queryKey: ['node-taints-bulk', cluster, name],
      queryFn: ({ signal }: { signal: AbortSignal }) => nodesApi(api).get({ cluster, name, namespace: '', signal }),
      retry: false,
      staleTime: 0,
      gcTime: 0,
    })),
  });
  const nodes = React.useMemo(() => queries.map((query) => query.data).filter((node): node is NodeDetail => Boolean(node)), [queries]);
  /*
   * "Still loading" for the reader, not for the cache.
   *
   * `isPending` turns false the moment a cached entry satisfies the query, so on a
   * second open the dialog rendered a skeleton-less body with the previous visit's
   * data while the real read was in flight. A query that is fetching is not ready to
   * show, whatever the cache says.
   */
  const waiting = queries.length === 0 || queries.some((query) => query.isPending || query.isFetching);
  const loadError = queries.find((query) => query.isError)?.error;

  const [draft, setDraft] = React.useState<TaintDraft | null>(null);
  const [localError, setLocalError] = React.useState('');
  const [outcomes, setOutcomes] = React.useState<Outcome[] | null>(null);

  /*
   * The baseline is frozen on first load: `oldCommon` is what the shared block
   * started with, and the diff needs it after the reader has edited the block.
   * Recomputing it from the live nodes on every render would move the baseline
   * under the editor and resurrect taints the reader just deleted.
   */
  const [baseline, setBaseline] = React.useState<NodeDetail[] | null>(null);
  /*
   * Which node set the current baseline describes.
   *
   * The dialog is mounted per open (`{kind === 'taints' ? <Dialog/> : null}`), so a
   * fresh mount starts clean. But the same component instance survives when the page
   * re-renders with a different selection — bulk-editing A then B, or a save that
   * refreshes the node — and then the frozen baseline described the *previous* nodes.
   * That is what made a second open show the first visit's rows.
   */
  const baselineKey = names.join('\u0000');
  const [baselineOf, setBaselineOf] = React.useState<string | null>(null);
  /*
   * Whether the reads have actually come back this time.
   *
   * `isPending` is false on mount when the cache still holds the previous visit's
   * response, so gating on `loading` alone froze `baseline` on stale data and the
   * fresh response arrived too late to matter — `baseline` never re-freezes. A query
   * that is fetching for any reason is not an answer yet, so the editor waits for
   * both: nothing pending and nothing in flight.
   */
  const settled = queries.length > 0 && queries.every((query) => query.isFetched && !query.isFetching);
  React.useEffect(() => {
    // A different selection invalidates everything the reader edited for the old one.
    if (baselineOf !== null && baselineOf !== baselineKey) {
      setBaseline(null);
      setDraft(null);
      setOutcomes(null);
      setLocalError('');
      setBaselineOf(null);
      return;
    }
    if (baseline || !settled || nodes.length !== names.length) return;
    setBaseline(nodes);
    setBaselineOf(baselineKey);
    const shared = commonTaints(nodes);
    setDraft({ common: shared, perNode: Object.fromEntries(nodes.map((node) => [node.name, distinctTaints(node, shared)])) });
  }, [baseline, baselineOf, baselineKey, names.length, nodes, settled]);

  const oldCommon = React.useMemo(() => (baseline ? commonTaints(baseline) : []), [baseline]);

  /*
   * Every way out goes through here.
   *
   * `onClose` only tells the page to unmount this dialog; it does not clear what the
   * reader typed. The page is free to keep the instance mounted across opens (the
   * `Modal` stays in the tree while its exit animation runs), and when it does, the
   * frozen `baseline` and the edited `draft` survive — so a second open showed the
   * previous visit's rows. Clearing here makes "closed" mean "nothing carried over",
   * whatever the parent does with the component.
   */
  const dismiss = React.useCallback(() => {
    setDraft(null);
    setBaseline(null);
    setBaselineOf(null);
    setOutcomes(null);
    setLocalError('');
    onClose();
  }, [onClose]);

  const save = useMutation({
    mutationFn: async () => {
      if (!baseline || !draft) throw new Error('not ready');
      const results: Outcome[] = [];
      for (const node of baseline) {
        if (taintsUnchanged(node, oldCommon, draft)) {
          results.push({ name: node.name, status: 'skipped' });
          continue;
        }
        try {
          await nodesWriteApi(api).updateMetadata({
            cluster, name: node.name, taints: mergeTaints(node, oldCommon, draft),
            resourceVersion: String(node.raw.metadata?.resourceVersion ?? ''),
          });
          results.push({ name: node.name, status: 'saved' });
        } catch (error) {
          results.push({ name: node.name, status: 'failed', message: describeFailure(error, t) });
        }
      }
      return results;
    },
    onSuccess: (results) => {
      setOutcomes(results);
      // Partial success still changes the cluster, so the list must refresh either way.
      if (results.some((result) => result.status === 'saved')) onSaved();
      /*
       * Closing is decided by `submit`, on the awaited result: a failure has to stay on
       * screen to name the nodes that still need attention, and "nothing changed" stays
       * too — the reader pressed confirm, and a dialog that vanishes with no words
       * would read as success.
       */
    },
  });

  const submit = () => {
    if (!draft || !baseline) return;
    /*
     * Validate every node's list before writing anything.
     *
     * A duplicate key+effect or an empty key is rejected by the API per node, which
     * would turn a typo in the shared block into N partial failures. Catching it
     * here keeps "nothing was written" a state the reader can reason about.
     */
    for (const node of baseline) {
      const ids = mergeTaints(node, oldCommon, draft).map(taintId);
      if (ids.length !== new Set(ids).size) {
        setLocalError(t('node.taints.duplicate', { name: node.name }));
        return;
      }
      const merged = mergeTaints(node, oldCommon, draft);
      if (merged.some((taint) => !taint.key.trim())) {
        setLocalError(t('node.taints.emptyKey', { name: node.name }));
        return;
      }
      /*
       * A controller-owned key is refused rather than written and reverted.
       *
       * The write would succeed — the API accepts it and answers 200 — and the
       * controller would delete the taint seconds later, so the reader would see
       * 「已更新」 and find nothing changed. Saying which control owns it, before
       * anything is written, is the only outcome that stays true.
       */
      const owned = merged.find((taint) => isControllerOwnedTaint(taint.key));
      if (owned) {
        setLocalError(owned.key.trim() === UNSCHEDULABLE_TAINT
          ? t('node.taints.rejectCordon', { name: node.name })
          : t('node.taints.rejectController', { name: node.name, key: owned.key }));
        return;
      }
    }
    setLocalError('');
    /*
     * Close from here, not from `onSuccess`.
     *
     * `onSuccess` runs after the mutation's own state update, and by then the parent
     * may already have re-rendered; closing on the awaited result keeps the decision
     * in one place and lets the two cases that must stay open be stated next to the
     * result that decides them.
     */
    void save.mutateAsync().then((results) => {
      const saved = results.some((result) => result.status === 'saved');
      const failed = results.some((result) => result.status === 'failed');
      if (saved && !failed) dismiss();
    }).catch(() => undefined);
  };

  const failed = outcomes?.filter((result) => result.status === 'failed') ?? [];
  const savedCount = outcomes?.filter((result) => result.status === 'saved').length ?? 0;
  const unchanged = outcomes?.every((result) => result.status === 'skipped') ?? false;
  const done = outcomes !== null;

  return <Modal open size="xl" title={t('node.taints.bulkTitle')} closeAiId="node-taints-bulk:close"
    closeDisabled={save.isPending} closeLabel={t('common.close')}
    onOpenChange={(open) => { if (!open && !save.isPending) dismiss(); }}
    description={t('node.taints.bulkDescription', { count: names.length })}
    footer={<div className="flex justify-end gap-2">
      <Button variant="ghost" disabled={save.isPending} onClick={() => { if (!save.isPending) dismiss(); }}
        {...{ 'data-ai-id': 'node-taints-bulk:cancel' }}>{done ? t('common.close') : t('common.cancel')}</Button>
      {done ? null : <Button disabled={!draft || waiting || save.isPending} loading={save.isPending}
        onClick={submit} {...{ 'data-ai-id': 'node-taints-bulk:submit' }}>{t('common.confirm')}</Button>}
    </div>}>
    <div className="flex flex-col gap-3" data-ai-id="node-taints-bulk:surface"
      data-ai-state={waiting ? 'loading'
        : loadError ? 'error'
          : queries.some((query) => query.isFetching) ? 'refreshing'
            : 'ready'}>
      <Alert tone="warning">{t('node.taints.warning')}</Alert>
      {loadError ? <p role="alert" className="text-sm text-ai-danger">
        {loadError instanceof ApiError ? loadError.message : t('error.unknown')}</p> : null}
      {waiting ? <Skeleton className="h-40" /> : null}
      {!waiting && draft && baseline ? <>
        <section className="rounded-ai-md border border-ai-line p-3">
          <h3 className="mb-1 text-sm font-medium text-ai-fg">{baseline.length > 1 ? t('node.taints.common') : t('node.taints.title')}</h3>
          <p className="mb-2 text-xs text-ai-fg-muted">{baseline.length > 1 ? t('node.taints.commonHint') : t('node.taints.singleHint')}</p>
          <TaintEditor value={draft.common} onChange={(next) => setDraft({ ...draft, common: next })} disabled={save.isPending}
            aiId="node-taints:common" />
        </section>
        {baseline.length > 1 ? <section>
          <h3 className="mb-2 text-sm font-medium text-ai-fg">{t('node.taints.perNode')}</h3>
          <Collapse items={baseline.map((node) => ({
            key: node.name,
            title: <span className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              <Badge tone={draft.perNode[node.name]?.length ? 'info' : 'neutral'}>
                {t('node.taints.count', { count: draft.perNode[node.name]?.length ?? 0 })}
              </Badge>
            </span>,
            content: <div className="pt-2">
              <TaintEditor value={draft.perNode[node.name] ?? []} disabled={save.isPending} aiId={`node-taints:${node.name}`}
                onChange={(next) => setDraft({ ...draft, perNode: { ...draft.perNode, [node.name]: next } })} />
            </div>,
          }))} />
        </section> : null}
      </> : null}
      {localError ? <p role="alert" className="text-sm text-ai-danger">{localError}</p> : null}
      {save.error ? <p role="alert" className="text-sm text-ai-danger">
        {save.error instanceof ApiError ? save.error.message : t('error.unknown')}</p> : null}
      {outcomes ? <div role="status" className="flex flex-col gap-1 text-sm" data-ai-id="node-taints-bulk:result">
        {unchanged ? <p className="text-ai-fg-muted">{t('node.taints.unchangedAll')}</p> : null}
        {savedCount > 0 ? <p className="text-ai-success">{t('node.taints.saved', { count: savedCount })}</p> : null}
        {failed.length > 0 ? <>
          <p className="text-ai-danger">{t('node.taints.failed', { count: failed.length })}</p>
          <ul className="ml-4 list-disc text-xs text-ai-danger">
            {failed.map((result) => <li key={result.name}>{result.name}: {result.message}</li>)}
          </ul>
        </> : null}
      </div> : null}
    </div>
  </Modal>;
}

function describeFailure(error: unknown, t: Translate): string {
  if (error instanceof ApiError && error.status === 409) return t('node.taints.conflict');
  if (error instanceof ApiError && error.status === 403) return t('node.taints.forbidden');
  return error instanceof Error ? error.message : t('error.unknown');
}

/**
 * Re-exported so the page can render a taint list without importing the editor.
 *
 * The list's status tooltip already prints `key=value:effect`; keeping the formatter
 * next to the parser means the two cannot disagree about how a taint is spelled.
 */
export { formatTaint, parseNodeTaints, toTaintYaml, TAINT_EFFECTS };
export type { NodeTaint };
