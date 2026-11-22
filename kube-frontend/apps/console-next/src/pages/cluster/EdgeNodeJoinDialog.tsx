import * as React from 'react';
import { edgeNodesWriteApi, ApiError } from '@kube-ai-hub/api-client';
import { Button, Checkbox, FormField, Input, Modal } from '@kube-ai-hub/ui';
import { api } from '@/api';
import { useT } from '@/i18n';

/**
 * "添加边缘节点" — the old console's join flow, as two steps in one dialog.
 *
 * Step one is the name and the node's internal IP; step two is the command to run on
 * the machine. They are one dialog rather than a wizard because the command is the
 * answer to the form, not a separate task: a reader who mistypes the IP must be able to
 * correct it without losing the dialog.
 *
 * **Validating is a join call.** The edge service does not expose a "check this name"
 * endpoint; it answers `Node name sg in use` / `Node IP 172.27.19.69 in use` for a
 * refused join. A join call creates nothing — the node exists only once the returned
 * keadm command runs on the machine — so the same request serves as the check, which
 * is exactly how the old console used it (`src/components/Forms/Cluster/EdgeNode/AddNode`).
 * Verified on B200 2026-11-22: a refused call left the node collection unchanged.
 *
 * Success is the **body's** `status`, not the HTTP code: the service answers
 * `{code: 200, status: "Succeeded", data: "<command>"}`. Reading the transport instead
 * would call a refusal a success if the service ever changed which status it reports.
 */

/** Kubernetes object name: lowercase alphanumerics and inner hyphens (old `PATTERN_NAME`). */
const NAME_PATTERN = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const NAME_MAX = 63;
/** Dotted-quad, each octet 0–255 (old `PATTERN_IP`). */
const IP_PATTERN = /^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/;

/** The old console's default, `edgenode-` plus four random characters. */
function defaultName(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  for (let index = 0; index < 4; index += 1) suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `edgenode-${suffix}`;
}

/**
 * Which field the service's refusal is about.
 *
 * The service names the field in prose (`Node name sg in use`), not in a code, so the
 * sentence is the only signal. Matching it here — rather than showing one generic error
 * — is what lets the reader fix the offending field instead of guessing which of the two
 * values is taken. Anything unrecognised stays a dialog-level error: a wrong guess would
 * mark the wrong field.
 */
export function joinErrorField(message: string): 'name' | 'ip' | undefined {
  if (/node\s+name/i.test(message)) return 'name';
  if (/node\s+ip/i.test(message)) return 'ip';
  return undefined;
}

export function EdgeNodeJoinDialog({ cluster, open, onOpenChange, onJoined }: {
  cluster: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  /** Called after a command was issued, so the list can pick up a node that joins. */
  onJoined?: () => void;
}): React.ReactElement {
  const t = useT();
  const [name, setName] = React.useState(defaultName);
  const [ip, setIp] = React.useState('');
  const [defaultTaint, setDefaultTaint] = React.useState(true);
  const [errors, setErrors] = React.useState<{ name?: string; ip?: string }>({});
  const [command, setCommand] = React.useState('');
  const [failure, setFailure] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const commandRef = React.useRef<HTMLTextAreaElement | null>(null);

  /*
   * A fresh form per open. Keeping the previous command would present an old name and
   * IP as if they were the ones just entered, and the reader would copy a command for
   * a machine they are no longer adding.
   */
  React.useEffect(() => {
    if (!open) return;
    setName(defaultName());
    setIp('');
    setDefaultTaint(true);
    setErrors({});
    setCommand('');
    setFailure('');
    setCopied(false);
  }, [open]);

  const submit = async (): Promise<void> => {
    const next: typeof errors = {};
    const trimmedName = name.trim();
    const trimmedIp = ip.trim();
    if (!trimmedName) next.name = t('cluster.edgeNodes.add.nameRequired');
    else if (!NAME_PATTERN.test(trimmedName) || trimmedName.length > NAME_MAX) next.name = t('cluster.edgeNodes.add.nameInvalid');
    if (!trimmedIp) next.ip = t('cluster.edgeNodes.add.ipRequired');
    else if (!IP_PATTERN.test(trimmedIp)) next.ip = t('cluster.edgeNodes.add.ipInvalid');
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    setFailure('');
    try {
      const result = await edgeNodesWriteApi(api).join({ cluster, name: trimmedName, ip: trimmedIp, defaultTaint });
      if (result.status === 'Succeeded' && result.command) {
        setCommand(result.command);
        onJoined?.();
      } else {
        /*
         * A named field goes under that field, and the form keeps what was typed: the
         * reader has to change one value, not retype both.
         */
        const field = joinErrorField(result.message);
        if (field === 'name') setErrors({ name: result.message });
        else if (field === 'ip') setErrors({ ip: result.message });
        else setFailure(result.message || t('cluster.edgeNodes.add.failed'));
      }
    } catch (error) {
      setFailure(error instanceof ApiError && error.message ? error.message : t('cluster.edgeNodes.add.failed'));
    } finally {
      setPending(false);
    }
  };

  const copy = async (): Promise<void> => {
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      // Clipboard permission is not guaranteed; selecting the text is the fallback that
      // still lets the reader copy it by hand.
      commandRef.current?.select();
      setCopied(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('cluster.edgeNodes.add.title')}
      description={t('cluster.edgeNodes.add.description')}
      footer={
        /*
         * No footer 关闭 while the form is still being filled: the header already has
         * the × close, and two ways to dismiss one dialog read as two different
         * actions. Once the command is issued the footer carries 完成 instead, which is
         * the affirmative end of the flow rather than a second cancel.
         */
        command ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => onOpenChange(false)} data-ai-id="edgenodes:add:done">
              {t('common.confirm')}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button size="sm" disabled={pending} data-ai-id="edgenodes:add:submit" onClick={() => void submit()}>
              {pending ? t('cluster.edgeNodes.add.validating') : t('cluster.edgeNodes.add.validate')}
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3" data-ai-id="edgenodes:add:surface">
        <FormField label={t('cluster.edgeNodes.add.name')} required htmlFor="edge-node-join-name"
          {...(errors.name ? { error: errors.name } : {})}
          errorAiId="edgenodes:add:name-error" hint={t('cluster.edgeNodes.add.nameHint')}>
          <Input id="edge-node-join-name" value={name} maxLength={NAME_MAX} disabled={Boolean(command)} data-ai-id="edgenodes:add:name"
            onChange={(event) => { setName(event.target.value); setCommand(''); }} />
        </FormField>
        <FormField label={t('cluster.edgeNodes.add.ip')} required htmlFor="edge-node-join-ip"
          {...(errors.ip ? { error: errors.ip } : {})}
          errorAiId="edgenodes:add:ip-error" hint={t('cluster.edgeNodes.add.ipHint')}>
          <Input id="edge-node-join-ip" value={ip} placeholder="0.0.0.0" disabled={Boolean(command)} data-ai-id="edgenodes:add:ip"
            onChange={(event) => { setIp(event.target.value); setCommand(''); }} />
        </FormField>
        <label className="flex items-start gap-2 text-xs text-ai-fg-secondary">
          <Checkbox checked={defaultTaint} disabled={Boolean(command)} data-ai-id="edgenodes:add:taint"
            onCheckedChange={(checked) => { setDefaultTaint(checked); setCommand(''); }} />
          <span>{t('cluster.edgeNodes.add.defaultTaint', { params: 'node-role.kubernetes.io/edge="":NoSchedule' })}</span>
        </label>
        {failure ? <p role="alert" className="text-xs text-ai-danger" data-ai-id="edgenodes:add:error">{failure}</p> : null}
        {command ? (
          <div className="flex flex-col gap-2" data-ai-id="edgenodes:add:command-block">
            <p className="text-xs text-ai-fg-muted">{t('cluster.edgeNodes.add.commandHint')}</p>
            <textarea
              ref={commandRef}
              readOnly
              value={command}
              aria-label={t('cluster.edgeNodes.add.command')}
              data-ai-id="edgenodes:add:command"
              className="h-28 w-full resize-none rounded-ai-sm border border-ai-line bg-ai-surface-2 p-2 font-ai-mono text-[11px] leading-5 text-ai-fg-secondary"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" data-ai-id="edgenodes:add:copy" onClick={() => void copy()}>
                {copied ? t('cluster.edgeNodes.add.copied') : t('cluster.edgeNodes.add.copy')}
              </Button>
              <span className="text-[11px] text-ai-fg-muted">{t('cluster.edgeNodes.add.afterCopy')}</span>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
