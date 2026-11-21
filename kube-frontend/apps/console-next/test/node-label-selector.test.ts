import { describe, expect, it } from 'vitest';
import { labelSelectorFor } from '@kube-ai-hub/api-client';

/**
 * Label selector assembly.
 *
 * Two rules that are easy to get backwards, and getting them backwards means an
 * empty list rather than an error:
 *
 * - **Same key OR.** Picking `vgpu=off` and `vgpu=on` asks for either state. Written
 *   as `vgpu=off,vgpu=on` it would be an AND and never match anything.
 * - **Different keys AND.** Adding `pool=a` narrows the OR result further.
 *
 * The `in (…)` form is what expresses OR within a key; repeating the key is what
 * expresses AND, which is the trap.
 */
describe('labelSelectorFor', () => {
  it('returns an empty string when nothing is selected', () => {
    // Callers concatenate the result onto the mandatory `!edge` selector; an empty
    // term must not leave a stray comma behind.
    expect(labelSelectorFor([])).toBe('');
    expect(labelSelectorFor(['', '  '])).toBe('');
  });

  it('uses `in (...)` for one value', () => {
    expect(labelSelectorFor(['vgpu=off'])).toBe('vgpu in (off)');
  });

  it('joins several values of the same key with OR', () => {
    // The case the whole function exists for: repeating `vgpu=off,vgpu=on` would be
    // an AND and match nothing.
    expect(labelSelectorFor(['vgpu=off', 'vgpu=on'])).toBe('vgpu in (off,on)');
  });

  it('joins different keys with AND', () => {
    expect(labelSelectorFor(['vgpu=off', 'pool=a'])).toBe('vgpu in (off),pool in (a)');
  });

  it('groups by key and preserves first-seen order', () => {
    expect(labelSelectorFor(['pool=a', 'vgpu=off', 'pool=b'])).toBe('pool in (a,b),vgpu in (off)');
  });

  it('deduplicates a repeated pair', () => {
    expect(labelSelectorFor(['vgpu=off', 'vgpu=off'])).toBe('vgpu in (off)');
  });

  it('treats an empty value as a presence check', () => {
    // `key=` is only valid for a label that really holds the empty string; a bare
    // `key` is "this label exists", which is what an operator's flag label means.
    expect(labelSelectorFor(['dedicated='])).toBe('dedicated');
    expect(labelSelectorFor(['dedicated'])).toBe('dedicated');
  });

  it('keeps a label key that contains a slash intact', () => {
    // Node labels are namespaced (`lubricant-demo/node-purpose`); splitting on the
    // first `/` or escaping it would break the selector.
    expect(labelSelectorFor(['lubricant-demo/node-purpose=training']))
      .toBe('lubricant-demo/node-purpose in (training)');
  });
});
