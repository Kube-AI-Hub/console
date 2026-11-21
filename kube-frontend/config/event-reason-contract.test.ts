import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The event-reason catalogue and its mapping stay in step.
 *
 * Two files carry the same list: the locale (`event.reason.*` keys) and the lookup
 * table in `lib/status.ts`. Adding a sentence to one and forgetting the other is
 * silent — the label exists but nothing asks for it, or the mapping points at a key
 * that no longer resolves and the cell falls back to the raw token. Neither shows up
 * as an error at runtime, so it is checked here.
 *
 * The other direction matters too: a mapping entry with no locale key would render as
 * the key itself, which is worse than the raw enum.
 */
const root = new URL('..', import.meta.url).pathname;
const LOCALES = join(root, 'packages/locales/src/index.ts');
const STATUS = join(root, 'apps/console-next/src/lib/status.ts');

/** Every `event.reason.<Name>` key in the catalogue. */
function catalogueKeys(): Set<string> {
  const source = readFileSync(LOCALES, 'utf8');
  return new Set([...source.matchAll(/'event\.reason\.(\w+)':/g)].map((match) => match[1]!));
}

/** Every `<Name>: 'event.reason.<Name>'` entry in the lookup table. */
function mappedKeys(): Set<string> {
  const source = readFileSync(STATUS, 'utf8');
  return new Set([...source.matchAll(/^\s*(\w+): 'event\.reason\./gm)].map((match) => match[1]!));
}

describe('event reason catalogue', () => {
  it('covers every reason that has a mapping', () => {
    const missing = [...mappedKeys()].filter((key) => !catalogueKeys().has(key));
    expect(missing, `这些原因有映射但缺文案：${missing.join(', ')}`).toEqual([]);
  });

  it('maps every reason that has a sentence', () => {
    // A sentence nobody looks up is dead weight; it also hides the fact that the
    // mapping was not updated when the sentence was added.
    const unmapped = [...catalogueKeys()].filter((key) => !mappedKeys().has(key));
    expect(unmapped, `这些原因有文案但没接进映射：${unmapped.join(', ')}`).toEqual([]);
  });

  it('covers the reasons Kubernetes documents for pods', () => {
    /*
     * The set the backend's own pod-status model lists
     * (`kube-server/pkg/models/resources/v1alpha3/pod/pods.go`): container waiting,
     * container terminated, and the pod-level reasons. These are the states a reader
     * most often needs explained, so they are the floor for "wide enough".
     */
    const documented = [
      'ContainerCreating', 'CrashLoopBackOff', 'CreateContainerConfigError', 'ErrImagePull',
      'ImagePullBackOff', 'CreateContainerError', 'InvalidImageName',
      'OOMKilled', 'Completed', 'Error', 'ContainerCannotRun', 'DeadlineExceeded', 'Evicted',
      'NodeAffinity', 'NodeLost', 'Shutdown', 'UnexpectedAdmissionError',
    ];
    const missing = documented.filter((reason) => !mappedKeys().has(reason));
    expect(missing, `缺少 Kubernetes 文档列出的原因：${missing.join(', ')}`).toEqual([]);
  });
});
