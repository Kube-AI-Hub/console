import { describe, expect, it } from 'vitest';
import { componentStatus, labelSelectorOf, toComponentSummary } from '@kube-ai-hub/api-client';

/**
 * 系统组件的数据契约（2026-11-22）.
 *
 * Three facts the page depends on, each of which was wrong or missing before:
 *
 * 1. `label` is the backing Service's `spec.selector` and must survive into the
 *    summary — it is how the backends are found. Matching by name prefix found nothing
 *    for 20 of 47 components on mlu370 (`ks-minio-svc` → `ks-minio-0`).
 * 2. Health has **three** values, not two: a component with no backends is 已停止,
 *    which is a different answer from 异常 (some backends down).
 * 3. The selector has to render as a stable query string, because it is part of a
 *    query key; an unstable order would refetch on every render.
 */

const COMPONENT = {
  name: 'ks-minio-svc',
  namespace: 'kubesphere-system',
  label: { app: 'minio', release: 'ks-minio' },
  startedAt: '2026-11-16T10:42:13Z',
  totalBackends: 1,
  healthyBackends: 1,
};

describe('toComponentSummary', () => {
  it('carries the Service selector, which is how its backends are found', () => {
    expect(toComponentSummary(COMPONENT).selector).toEqual({ app: 'minio', release: 'ks-minio' });
  });

  it('reads the selector from `label`, the field kube-server fills from spec.selector', () => {
    // The name says nothing about the pods: `ks-minio-svc`'s pod is `ks-minio-0`.
    const summary = toComponentSummary(COMPONENT);
    expect(summary.name).toBe('ks-minio-svc');
    expect(labelSelectorOf(summary.selector)).toBe('app=minio,release=ks-minio');
  });

  it('defaults a missing selector to empty rather than throwing', () => {
    /*
     * `label` is an optional property, so a missing one is absent — not `undefined`.
     * Assigning it explicitly is what `exactOptionalPropertyTypes` rejects, hence the
     * destructure-and-drop rather than `{ ...COMPONENT, label: undefined }`.
     */
    const { label: _label, ...withoutLabel } = COMPONENT;
    expect(toComponentSummary(withoutLabel).selector).toEqual({});
  });

  it('is not "up" when it has no backends', () => {
    expect(toComponentSummary({ ...COMPONENT, totalBackends: 0, healthyBackends: 0 }).up).toBe(false);
  });
});

describe('labelSelectorOf', () => {
  it('sorts keys so the same selector always renders the same string', () => {
    // Both spellings describe one selector; only one may reach the query key.
    expect(labelSelectorOf({ release: 'ks-minio', app: 'minio' })).toBe(labelSelectorOf({ app: 'minio', release: 'ks-minio' }));
    expect(labelSelectorOf({ release: 'ks-minio', app: 'minio' })).toBe('app=minio,release=ks-minio');
  });

  it('is empty for an empty selector, which the caller must refuse', () => {
    // An empty selector matches *everything* in Kubernetes' semantics; sending it would
    // list the whole namespace as "this component's backends".
    expect(labelSelectorOf({})).toBe('');
    expect(labelSelectorOf({ app: '' })).toBe('');
  });
});

describe('componentStatus', () => {
  it('is healthy when every backend is up', () => {
    expect(componentStatus({ healthy: 3, total: 3 })).toBe('healthy');
  });

  it('is warning when some backends are down', () => {
    expect(componentStatus({ healthy: 1, total: 3 })).toBe('warning');
  });

  it('is stopped when there are no backends at all', () => {
    // Not `warning`: "degraded" and "never came up" are different facts, and the old
    // page labelled them 异常 and 已停止.
    expect(componentStatus({ healthy: 0, total: 0 })).toBe('stopped');
  });
});
