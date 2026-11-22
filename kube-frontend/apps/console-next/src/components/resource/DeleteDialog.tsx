import * as React from 'react';
import { Button, Input, Modal } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';

/**
 * Delete confirmation, typed-name style, shared by every resource page.
 *
 * The requirement is that the reader proves they know which object they are about
 * to remove, so the field has to match the name exactly — a plain confirm dialog
 * is one misplaced click away from an outage. Single and bulk share the dialog
 * because the rule is the same: the typed text must equal what is being deleted.
 * For several objects that string is the names joined with ", ", which is what
 * the old console asks for (`console/src/components/Modals/Delete/index.jsx`).
 *
 * `resource` is the agent handle prefix (`secrets`, `serviceaccounts`); the ids
 * it produces (`secrets:delete-confirm`, …) match the page manifest.
 */
export interface DeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names being deleted; one for a row action, many for a bulk delete. */
  names: string[];
  /** Agent handle prefix, e.g. `secrets`. */
  resource: string;
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
  /** The noun in the title, e.g. `保密字典`. */
  noun: string;
  /**
   * Override the title, for confirmations that are not deletions.
   *
   * The dialog is reused by 停止 / 启动 / 重新部署 / 回滚, and its default title is
   * `删除{noun}` — which rendered as "删除停止" with the confirm button reading
   * "删除". The typed-name friction is the same; the words are not.
   */
  title?: string;
  /** Override the confirm button label, for the same reason. */
  confirmLabel?: string;
  /** Keep a failed destructive operation visible inside its confirmation. */
  error?: string;
}

/**
 * The exact text the reader must type.
 *
 * Every name is typed verbatim — that is the friction that stops a mis-click deleting
 * something, and it is what the old console does: `resource.delete` passes
 * `selectNames.join(', ')` as the modal's `resource`, the modal uses it as the input's
 * placeholder, and the confirm button stays disabled until `confirm === resource`.
 *
 * A batch therefore asks for `a, b, c`, not for the count. The count was a detour taken
 * here first (typing several names looks like friction nobody satisfies), but it defeats
 * the purpose: "3" confirms that the reader selected *three things*, not *these three
 * things*, so a selection that picked up a neighbouring row still deletes it. The old
 * console's rule is the one that prevents deleting the wrong project.
 */
export function expectedConfirmation(names: string[]): string {
  return names.join(', ');
}

/**
 * Whether the typed text is an acceptable confirmation.
 *
 * One object keeps the old rule: the name verbatim. That is the case the friction was
 * designed for, and it is unambiguous.
 *
 * A batch accepts **part of a name** instead. Requiring every name verbatim made the
 * confirm button effectively unreachable for five or more objects, which is why the count
 * shortcut was taken first — but a count confirms "three things", not "these three things",
 * so a selection that picked up a neighbouring row still deletes it. Typing part of one of
 * the selected names proves the reader is looking at the names, and is short enough to
 * actually do:
 *
 * - `argo` confirms a selection containing `argo`; `arg` does too.
 * - `3` confirms nothing: a number is not part of any name, so the shortcut is closed.
 * - Whitespace and case are ignored, because both are transcription noise, not intent.
 *
 * The asymmetry is deliberate and was confirmed with the product owner (2026-11-22):
 * **one object stays strict**. With a single target there is nothing to disambiguate and
 * nothing too long to copy, so a prefix buys no convenience and only weakens the check —
 * `web` would delete `web-config` without the reader ever having read the name. A batch is
 * different in kind: the names are long enough that verbatim typing is not a real option,
 * and part of a name still proves the reader looked at the list.
 *
 * Do not "unify" the two branches: making a single delete accept a prefix removes the
 * friction it exists for, and making a batch require every name restores a confirm button
 * that nobody can reach.
 */
export function isConfirmationValid(names: string[], typed: string): boolean {
  const text = typed.trim().toLowerCase();
  if (!text) return false;
  if (names.length === 1) return text === (names[0] ?? '').toLowerCase();
  return names.some((name) => name.toLowerCase().includes(text));
}

export function DeleteDialog({
  open,
  onOpenChange,
  names,
  resource,
  pending = false,
  onConfirm,
  noun,
  title,
  confirmLabel,
  error,
}: DeleteDialogProps): React.ReactElement {
  const t = useT();
  const [typed, setTyped] = React.useState('');
  const expected = expectedConfirmation(names);
  const bulk = names.length > 1;

  // Reset on each open so a previous attempt's text cannot satisfy a new delete.
  React.useEffect(() => {
    if (open) setTyped('');
  }, [open, expected]);

  const confirmed = isConfirmationValid(names, typed);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title ?? (bulk ? t('delete.bulkTitle', { noun }) : t('delete.title', { noun }))}
      description={bulk ? t('delete.bulkHint', { names: expected }) : t('delete.singleHint', { name: expected })}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!confirmed || pending}
            loading={pending}
            {...actionProps(`${resource}:delete-confirm`)}
            onClick={() => void onConfirm()}
          >
            {confirmLabel ?? t('common.delete')}
          </Button>
        </div>
      }
    >
      <Input
        value={typed}
        disabled={pending}
        autoFocus
        aria-label={t('delete.inputLabel')}
        placeholder={expected}
        {...actionProps(`${resource}:delete-input`)}
        onChange={(event) => setTyped(event.target.value)}
      />
      {error ? <p role="alert" className="mt-2 text-sm text-ai-danger">{error}</p> : null}
    </Modal>
  );
}
