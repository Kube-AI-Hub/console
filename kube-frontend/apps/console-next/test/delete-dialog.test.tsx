import { describe, expect, it } from 'vitest';
import { expectedConfirmation, isConfirmationValid } from '@/components/resource/DeleteDialog';

/**
 * What the delete dialog asks the reader to type.
 *
 * The confirmation has to prove the reader is looking at **which** objects are going
 * away, not merely at how many. A count satisfies the second and fails the first: a
 * selection that picked up a neighbouring row still deletes it, and the reader never had
 * to read a name.
 *
 * So one object is confirmed by its name verbatim, and a batch by **part of any selected
 * name**. The old console demanded every name joined with ", " — correct in intent,
 * unusable in practice (nobody reproduces `a, b, c` from a list of twenty), which is why
 * this started out asking for a count instead. Part of a name keeps the intent and is
 * short enough to actually type.
 */
describe('expectedConfirmation', () => {
  it('asks for the name when deleting one object', () => {
    expect(expectedConfirmation(['web-config'])).toBe('web-config');
  });

  it('lists the names when deleting a batch', () => {
    // The placeholder is what the reader reads to decide what to type, so it has to be
    // the names — a count there would reintroduce the shortcut this replaced.
    expect(expectedConfirmation(['a', 'b'])).toBe('a, b');
    expect(expectedConfirmation(['argo', 'cert-manager'])).toBe('argo, cert-manager');
  });

  it('asks for an empty string when nothing is selected', () => {
    // The confirm button then stays disabled, which is the right outcome for a
    // delete that has no target.
    expect(expectedConfirmation([])).toBe('');
  });
});

describe('isConfirmationValid', () => {
  it('keeps one object strict, deliberately unlike a batch', () => {
    /*
     * Confirmed with the product owner (2026-11-22): a single delete is not relaxed to
     * accept a prefix. There is nothing to disambiguate and nothing too long to copy, so a
     * prefix buys no convenience and only weakens the check — `web` would delete
     * `web-config` without the reader ever having read the name.
     *
     * The next case shows the batch accepting exactly that same prefix. The asymmetry is
     * the point; do not "unify" them.
     */
    expect(isConfirmationValid(['web-config'], 'web-config')).toBe(true);
    expect(isConfirmationValid(['web-config'], 'web')).toBe(false);
    expect(isConfirmationValid(['web-config'], 'web-')).toBe(false);
    expect(isConfirmationValid(['web-config'], '')).toBe(false);

    // Same fragment, same name — accepted only because the selection is a batch.
    expect(isConfirmationValid(['web-config', 'db-config'], 'web')).toBe(true);
  });

  it('lets a batch match part of any selected name', () => {
    expect(isConfirmationValid(['argo', 'cert-manager'], 'argo')).toBe(true);
    expect(isConfirmationValid(['argo', 'cert-manager'], 'arg')).toBe(true);
    expect(isConfirmationValid(['argo', 'cert-manager'], 'cert')).toBe(true);
    // Matching is per name, not over the joined string: a fragment that only exists
    // across the separator (`o, c`) is not a name and must not confirm.
    expect(isConfirmationValid(['argo', 'cert-manager'], 'o, c')).toBe(false);
  });

  it('never accepts a bare count', () => {
    // The shortcut that was removed. "2" confirms the size of the selection, not which
    // two rows it holds.
    expect(isConfirmationValid(['a', 'b'], '2')).toBe(false);
    expect(isConfirmationValid(['a', 'b', 'c'], '3')).toBe(false);
  });

  it('ignores case and surrounding whitespace', () => {
    // Both are transcription noise rather than intent, and rejecting them only makes
    // the reader retype a name they already got right.
    expect(isConfirmationValid(['Argo'], 'argo')).toBe(true);
    expect(isConfirmationValid(['argo'], '  ARGO  ')).toBe(true);
  });

  it('rejects text that matches none of the names', () => {
    expect(isConfirmationValid(['argo', 'cert-manager'], 'zzz')).toBe(false);
    expect(isConfirmationValid(['argo'], 'argo-2')).toBe(false);
  });
});
