import * as React from 'react';
import type { NodeDetail, NodeTaint } from '@kube-ai-hub/api-client';
import { Badge, Button, InputSearch, Panel, Tooltip } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';
import { TAINT_EFFECTS } from './nodeTaints';
import { formatValue, friendlyName, isFlagValue, LONG_VALUE, prettyJson, summarize, valueShape } from './nodeLabels';

/**
 * The node's metadata: labels, taints, annotations.
 *
 * The old console's metadata page was two read-only cards (labels, annotations) and
 * did not show taints at all — those lived on the running-status page. This tab keeps
 * both cards, adds the taints that belong with them, and adds the two things a node
 * with 40+ labels actually needs: a search box and readable names for the keys
 * Kubernetes writes itself. That is a deliberate extension, not a re-creation; the
 * design record says so.
 *
 * Annotations are read-only on purpose: they are where controllers record what they
 * did (device inventory, CUDA versions, admission results). A hand edit can put a
 * node out of step with the component that wrote the value, and nothing on this page
 * would say which component to re-run.
 */
export function NodeMetadataPanel({ cluster, node, onEditLabels, onEditTaints }: {
  cluster: string;
  node: NodeDetail;
  onEditLabels: () => void;
  onEditTaints: () => void;
}): React.ReactElement {
  return <div className="flex min-w-0 flex-col gap-4">
    <KeyValueSection kind="labels" entries={node.labels} count={Object.keys(node.labels).length}
      onEdit={onEditLabels} editAiId="node-detail:edit-labels" />
    <TaintsSection taints={node.taints} onEdit={onEditTaints} />
    <KeyValueSection kind="annotations" entries={node.annotations} count={Object.keys(node.annotations).length} />
  </div>;
  // `cluster` is accepted for symmetry with the other panels and for future per-cluster
  // hints; nothing in this panel needs it yet.
  void cluster;
}

/**
 * One searchable key/value block, shared by labels and annotations.
 *
 * A single component because the two differ only in whether they can be edited — and
 * two copies would drift on the search, the empty state and the value formatting, the
 * way the old console's separate cards already had.
 */
function KeyValueSection({ kind, entries, count, onEdit, editAiId }: {
  kind: 'labels' | 'annotations';
  entries: Record<string, string>;
  count: number;
  onEdit?: () => void;
  editAiId?: string;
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
        {rows.map(([key, value]) => {
          const friendly = friendlyName(key);
          /*
           * Key column on the left, value on the right, both starting at the same x on
           * every row. The first version let a long key wrap into the value's space, so
           * no two rows lined up and the panel read as a paragraph rather than a table.
           */
          return <div key={key} className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(9rem,16rem)_minmax(0,1fr)]"
            data-ai-row={key}>
            <dt className="min-w-0 text-xs text-ai-fg">
              {friendly ? <>
                {/* The readable name leads; the raw key is what `kubectl` needs. */}
                <span className="font-medium">{friendly}</span>
                <span className="mt-0.5 block break-all font-ai-mono text-[11px] text-ai-fg-muted" title={key}>{key}</span>
              </> : <span className="break-all font-ai-mono text-[11px] text-ai-fg-secondary" title={key}>{key}</span>}
            </dt>
            <dd className="min-w-0">
              <MetadataValue value={value} />
            </dd>
          </div>;
        })}
      </dl> : null}
    </div>
  </Panel>;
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
