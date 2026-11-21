import { describe, expect, it } from 'vitest';
import { eventReasonText, eventTypeLabel, rdmaStateLabel, statusLabel } from '../src/lib/status';

/**
 * Status vocabulary.
 *
 * These are the two tables that turn API enums into labels. A value missing from a
 * table is not a crash — it silently prints the raw enum, which is exactly how
 * `Active` and the RDMA `active` reached the screen while every neighbouring cell
 * was Chinese. The cases below are the values the API is known to send, so a
 * regression shows up here rather than in a screenshot review.
 */
const translate = (key: string) => `t:${key}`;

describe('statusLabel', () => {
  it('translates the namespace / project / member lifecycle', () => {
    // The old console labels these 活跃 and 删除中; both used to print raw.
    expect(statusLabel(translate, 'Active')).toBe('t:status.active');
    expect(statusLabel(translate, 'Terminating')).toBe('t:status.terminating');
  });

  it('translates storage phases', () => {
    expect(statusLabel(translate, 'Bound')).toBe('t:storage.status.bound');
    expect(statusLabel(translate, 'Pending')).toBe('t:storage.status.pending');
    expect(statusLabel(translate, 'Ready')).toBe('t:storage.status.ready');
    expect(statusLabel(translate, 'FileSystemResizePending')).toBe('t:storage.status.resizePending');
  });

  it('translates pod and workload states in both spellings', () => {
    // The API capitalizes phases; the client's derived states are lowercase.
    expect(statusLabel(translate, 'Running')).toBe('t:phase.running');
    expect(statusLabel(translate, 'running')).toBe('t:workloads.status.running');
    expect(statusLabel(translate, 'stopped')).toBe('t:workloads.status.stopped');
  });

  it('returns an unknown value unchanged rather than guessing', () => {
    // An untranslated status is visibly an API value; a wrong label is a lie.
    expect(statusLabel(translate, 'SomeFuturePhase')).toBe('SomeFuturePhase');
    expect(statusLabel(translate, '')).toBe('');
  });
});

describe('rdmaStateLabel', () => {
  it('translates every InfiniBand port state the agent reports', () => {
    expect(rdmaStateLabel(translate, 'active')).toBe('t:rdma.state.active');
    expect(rdmaStateLabel(translate, 'down')).toBe('t:rdma.state.down');
    expect(rdmaStateLabel(translate, 'init')).toBe('t:rdma.state.init');
    expect(rdmaStateLabel(translate, 'armed')).toBe('t:rdma.state.armed');
    expect(rdmaStateLabel(translate, 'act-defer')).toBe('t:rdma.state.actDefer');
    expect(rdmaStateLabel(translate, 'no-change')).toBe('t:rdma.state.noChange');
  });

  it('is case-insensitive and tolerant of padding', () => {
    // The driver has shipped `Active` and ` ACTIVE ` across versions.
    expect(rdmaStateLabel(translate, 'Active')).toBe('t:rdma.state.active');
    expect(rdmaStateLabel(translate, '  ACTIVE  ')).toBe('t:rdma.state.active');
  });

  it('returns an unknown state unchanged', () => {
    expect(rdmaStateLabel(translate, 'some-new-state')).toBe('some-new-state');
  });

  it('does not fall back to the Kubernetes phase table', () => {
    // `Pending` is a pod phase, not an RDMA state; borrowing its label here would
    // put 「等待中」 beside a port the agent called something else entirely.
    expect(rdmaStateLabel(translate, 'Pending')).toBe('Pending');
  });
});

/**
 * Event types are their own vocabulary.
 *
 * The node page and the composed-app page both render an event's `type`, and both
 * printed the raw enum — the node list showed `Normal` in a column otherwise Chinese.
 * It is deliberately not in `STATUS_LOCALE_KEYS`: `Warning` there means a node
 * condition's 「告警」, while an event's `Warning` is the old console's 「一般告警」.
 */
describe('eventTypeLabel', () => {
  it('translates the two event types', () => {
    expect(eventTypeLabel(translate, 'Normal')).toBe('t:node.event.type.normal');
    expect(eventTypeLabel(translate, 'Warning')).toBe('t:node.event.type.warning');
  });

  it('is case-insensitive', () => {
    // The API capitalizes, but a hand-written fixture may not.
    expect(eventTypeLabel(translate, 'normal')).toBe('t:node.event.type.normal');
    expect(eventTypeLabel(translate, ' WARNING ')).toBe('t:node.event.type.warning');
  });

  it('returns an unknown type unchanged', () => {
    expect(eventTypeLabel(translate, 'SomethingNew')).toBe('SomethingNew');
    expect(eventTypeLabel(translate, '')).toBe('');
  });

  it('does not borrow the node-condition label for Warning', () => {
    // `statusLabel('Warning')` is a different string on purpose; if the two tables
    // were merged, one of the two pages would read wrong.
    expect(eventTypeLabel(translate, 'Warning')).not.toBe(statusLabel(translate, 'Warning'));
  });
});

/**
 * Event reasons.
 *
 * `BackOff` is terse even to a reader who knows Kubernetes. The catalogue carries a
 * sentence for each reason the cluster actually emits — measured: 17 distinct values
 * across 104 events — and the raw token stays visible beside it, because that is what
 * `kubectl describe` prints and what the reader will search for.
 */
describe('eventReasonText', () => {
  it('translates the reasons the cluster emits', () => {
    expect(eventReasonText(translate, 'BackOff')).toBe('t:event.reason.BackOff');
    expect(eventReasonText(translate, 'FailedScheduling')).toBe('t:event.reason.FailedScheduling');
    expect(eventReasonText(translate, 'ScalingReplicaSet')).toBe('t:event.reason.ScalingReplicaSet');
  });

  it('returns undefined for a reason it has no sentence for', () => {
    // The caller shows the raw token in that case; a guessed sentence is worse than a
    // token the reader can look up.
    expect(eventReasonText(translate, 'SomeNewControllerReason')).toBeUndefined();
    expect(eventReasonText(translate, '')).toBeUndefined();
  });

  it('is case-sensitive on purpose', () => {
    // Kubernetes reasons are CamelCase identifiers, not prose; `backoff` is not a
    // reason the API sends, and folding case would hide a typo in a fixture.
    expect(eventReasonText(translate, 'backoff')).toBeUndefined();
  });
});
