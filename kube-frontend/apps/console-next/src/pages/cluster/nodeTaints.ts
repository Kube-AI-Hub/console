import { parse } from 'yaml';
import type { NodeTaint } from '@kube-ai-hub/api-client';
import { toYaml } from '@/components/resource/yaml';

/**
 * Taint parsing and diffing, shared by the single-node dialog and the bulk editor.
 *
 * Kept out of the dialogs because the bulk path needs the same rules applied to
 * several nodes at once: one parser means "valid here" cannot disagree with "valid
 * on the detail page", and the merge below is the part worth reading on its own.
 */

export const TAINT_EFFECTS = ['NoSchedule', 'PreferNoSchedule', 'NoExecute'] as const;

export type TaintEffect = (typeof TAINT_EFFECTS)[number];

/**
 * Taint keys an administrator can add by hand, offered as suggestions in the editor.
 *
 * Ordered by how often one is added by hand, not alphabetically: `node-role.*` is the
 * one people reach for, while `uninitialized` is usually already on the node. The
 * order is what makes the list usable — a curated list sorted alphabetically starts
 * with `node.cloudprovider…`, which nobody picks first.
 *
 * Only the key is suggested, never the effect. The row's effect may already be a
 * deliberate choice, and filling it in from a suggestion would silently overwrite
 * that; the effect each key normally carries is documented next to it instead:
 *
 * - `uninitialized` — NoSchedule, with the value `true`, until a cloud provider
 *   initialises the node.
 * - `node-role.*` — NoSchedule, on dedicated control-plane nodes.
 *
 * Every key here also has a readable name in `nodeLabels.ts`; the editor shows
 * `可读名称 (原始 key)` so the reader can recognise the taint and still see what
 * will be written.
 */
export const COMMON_TAINT_KEYS = [
  'node-role.kubernetes.io/control-plane',
  'node-role.kubernetes.io/master',
  'node.cloudprovider.kubernetes.io/uninitialized',
] as const;

/**
 * Taint keys a controller owns, which a hand-written patch cannot keep.
 *
 * These are not settings, they are mirrors of node state. `kubelet` writes the
 * pressure and network taints from what it measures; the node lifecycle controller
 * writes `unschedulable` from `spec.unschedulable` and `not-ready` / `unreachable`
 * from the node's heartbeat. The owner reconciles them on a loop, so a value written
 * by hand is deleted seconds later.
 *
 * Measured on mlu370 (`njc-0f06-ai02-ds4`): each key below was patched onto a healthy
 * node and read back — every one was gone within 7 seconds, while `node-role.*` and
 * `uninitialized` survived. That is why they are no longer suggestions: offering them
 * produced a write that reported success and then quietly undid itself.
 *
 * The fix is not "never write these" — the point is that the reader must be told which
 * control actually owns the outcome:
 *
 * - `unschedulable` → the cordon action on the node (停止调度).
 * - the rest → nothing in this console; they follow from the node's real condition.
 */
export const CONTROLLER_OWNED_TAINT_KEYS = [
  'node.kubernetes.io/unschedulable',
  'node.kubernetes.io/not-ready',
  'node.kubernetes.io/unreachable',
  'node.kubernetes.io/memory-pressure',
  'node.kubernetes.io/disk-pressure',
  'node.kubernetes.io/pid-pressure',
  'node.kubernetes.io/network-unavailable',
] as const;

/** Whether a controller owns this key, so a manual write would be reverted. */
export function isControllerOwnedTaint(key: string): boolean {
  return (CONTROLLER_OWNED_TAINT_KEYS as readonly string[]).includes(key.trim());
}

/** Identity of a taint: Kubernetes keys taints by `key` + `effect`, not by value. */
export function taintId(taint: Pick<NodeTaint, 'key' | 'effect'>): string {
  return `${taint.key}:${taint.effect}`;
}

/** `key=value:effect`, the form the list tooltip and `kubectl describe` print. */
export function formatTaint(taint: NodeTaint): string {
  return `${taint.key}${taint.value ? `=${taint.value}` : ''}:${taint.effect}`;
}

/**
 * The taint values that mean something on their own.
 *
 * Most taints carry no value at all, and the ones that do usually carry an operator's
 * own string (`dedicated=gpu`), which cannot be translated. But Kubernetes itself
 * writes a few values with a fixed meaning, and printing `=true` for those makes the
 * reader decode a flag that the API is using as a word.
 *
 * A value not in this table is returned unchanged — the same rule as the key names:
 * a guessed translation of someone's `maintenance-batch-7` would be worse than the
 * string they typed.
 */
const TAINT_VALUE_TEXT: Record<string, string> = {
  true: '是',
  false: '否',
};

/** A readable form of a taint value, or `undefined` when it needs no translation. */
export function taintValueText(value: string): string | undefined {
  return TAINT_VALUE_TEXT[value.trim()];
}

/**
 * The value each well-known taint normally carries.
 *
 * The key list above already documents these in prose; this is the same information as
 * data so the editor can show it while the reader is typing. A taint's value is usually
 * empty, which is why the field's placeholder is 「可留空」 — but `uninitialized` without
 * `true` is a taint the cloud controller will not match, and the reader has no way to
 * know that from the field alone.
 *
 * Only keys whose value is *not* free-form appear here. `dedicated`, for instance, is
 * absent: its value is whatever the operator chose, and suggesting one would be
 * inventing a convention.
 */
export const COMMON_TAINT_VALUES: Record<string, { value: string; note: string }> = {
  'node.cloudprovider.kubernetes.io/uninitialized': {
    value: 'true',
    note: '云厂商初始化节点后由控制器移除；缺少该值控制器不会匹配。',
  },
};

export function parseNodeTaints(text: string): NodeTaint[] {
  const entries: unknown = parse(text);
  if (!Array.isArray(entries)) throw new Error('Expected a YAML array of taints');
  const seen = new Set<string>();
  return entries.map((entry: unknown) => {
    const taint = entry as Record<string, unknown> | null;
    if (!taint || typeof taint.key !== 'string' || !taint.key.trim() ||
      typeof taint.effect !== 'string' || !(TAINT_EFFECTS as readonly string[]).includes(taint.effect) ||
      (taint.value !== undefined && typeof taint.value !== 'string')) throw new Error('Invalid taint key, value or effect');
    const id = taintId({ key: taint.key, effect: taint.effect });
    if (seen.has(id)) throw new Error('Duplicate taint key and effect');
    seen.add(id);
    return { key: taint.key, value: String(taint.value ?? ''), effect: taint.effect,
      ...(taint.timeAdded ? { timeAdded: String(taint.timeAdded) } : {}) };
  });
}

/** Serialise back to the YAML the form edits, so the two views round-trip. */
export function toTaintYaml(taints: NodeTaint[]): string {
  return toYaml(taints);
}

/**
 * Taints present on every selected node.
 *
 * The bulk editor shows these once, at the top, and each node's remaining taints
 * under its own heading — the same split the old console made. A taint that only
 * some nodes carry cannot be edited in the shared block: applying it there would
 * silently spread it to nodes that never had it.
 */
export function commonTaints(nodes: Array<{ taints: NodeTaint[] }>): NodeTaint[] {
  if (nodes.length === 0) return [];
  const [first, ...rest] = nodes;
  const others = rest.map((node) => new Set(node.taints.map(taintId)));
  return (first?.taints ?? []).filter((taint) => others.every((ids) => ids.has(taintId(taint))));
}

/** Taints a node carries that the shared block does not account for. */
export function distinctTaints(node: { taints: NodeTaint[] }, common: NodeTaint[]): NodeTaint[] {
  const shared = new Set(common.map(taintId));
  return node.taints.filter((taint) => !shared.has(taintId(taint)));
}

export interface TaintDraft {
  /** Edited shared block: replaces the old shared set on every selected node. */
  common: NodeTaint[];
  /** Per-node additions and removals, keyed by node name. */
  perNode: Record<string, NodeTaint[]>;
}

/**
 * Apply a draft to one node.
 *
 * The result is `(node's own taints − old shared set) + new shared set`, with the
 * per-node list taking precedence on `key`+`effect`. Order is stable — shared first,
 * then node-specific — so a node whose taints did not change produces an identical
 * array and the caller can skip the write instead of bumping `resourceVersion` for
 * nothing.
 */
export function mergeTaints(node: { name: string; taints: NodeTaint[] }, oldCommon: NodeTaint[], draft: TaintDraft): NodeTaint[] {
  const shared = new Set(oldCommon.map(taintId));
  const own = node.taints.filter((taint) => !shared.has(taintId(taint)));
  const merged = new Map<string, NodeTaint>();
  for (const taint of draft.perNode[node.name] ?? own) merged.set(taintId(taint), taint);
  for (const taint of draft.common) merged.set(taintId(taint), taint);
  return [...merged.values()];
}

/** Whether applying the draft would leave this node exactly as it is. */
export function taintsUnchanged(node: { name: string; taints: NodeTaint[] }, oldCommon: NodeTaint[], draft: TaintDraft): boolean {
  const next = mergeTaints(node, oldCommon, draft);
  const before = new Set(node.taints.map(taintId));
  return next.length === node.taints.length && next.every((taint) => before.has(taintId(taint)));
}
