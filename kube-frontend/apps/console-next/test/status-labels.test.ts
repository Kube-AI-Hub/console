import { describe, expect, it } from 'vitest';
import { rdmaStateLabel, statusLabel } from '../src/lib/status';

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
