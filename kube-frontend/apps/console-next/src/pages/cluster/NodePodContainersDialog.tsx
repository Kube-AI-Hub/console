import * as React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Badge, Button, Icon, Modal, Tooltip } from '@kube-ai-hub/ui';
import { actionProps } from '@kube-ai-hub/ai-surface';
import { useT } from '@/i18n';
import { containerReasonText } from '@/lib/status';
import { useClusterProjectIndex } from './useClusterProjectIndex';
import { ContainerLogsDialog } from '@/pages/app-workloads/ContainerLogsDialog';
import { ExecConsoleDialog } from '@/components/resource/ExecConsoleDialog';
import type { NodePodContainer, NodePodProbe } from '@kube-ai-hub/api-client';

/**
 * 容器组 › 容器列表.
 *
 * Laid out as the old console's container row (`components/Cards/Containers/Item`):
 *
 *   [icon + indicator] 名称 / 镜像        状态   重启次数   端口   请求   上限   [日志][终端]
 *
 * The old row's reading order is what is reproduced here, not a generic table:
 *
 * - **the name cell is two lines** — the container name with its tags, then either the
 *   status reason (when there is one) or `镜像：<image>`. The reason replaces the image
 *   because a restarting container's reason is the fact, and the image is unchanged;
 * - **state, restarts, ports** each sit in their own narrow column, one line;
 * - **requests and limits** are two columns, each showing every resource the container
 *   declares (`cpu 250m, memory 2Gi`), which is what `formatResourceInfo` printed;
 * - **logs and terminal are icon actions** at the end of the row, not text buttons.
 *
 * A container with no declared resources shows `-`, never `0` — "declares nothing" and
 * "declares zero" are different facts.
 */
export interface NodePodContainersListProps {
  cluster: string;
  namespace: string;
  podName: string;
  containers: NodePodContainer[];
  /**
   * The project's workspace, when the caller already resolved it.
   *
   * The expanded row gets it from the pod list's own project index; the dialog would
   * otherwise re-read the namespace list for a link it could have been handed.
   */
  workspace?: string;
}

/** One probe as the tooltip the old row showed: handler, then delay and timeout. */
function probeSummary(t: ReturnType<typeof useT>, probe: NodePodProbe): string {
  const title = t(`node.pods.containers.probe.${probe.kind}` as 'node.pods.containers.probe.readiness');
  return `${title} · ${probe.detail}\n${t('node.pods.containers.probe.timing', {
    delay: probe.initialDelaySeconds, timeout: probe.timeoutSeconds,
  })}`;
}

/**
 * A container's own state, in the reader's words; unknown stays visibly unknown.
 *
 * `reason` is a Kubernetes token (`Completed`, `CrashLoopBackOff`, `OOMKilled`), so it
 * goes through the reason catalogue rather than straight into the cell: the page is
 * Chinese, and `Completed` under a 「已完成」 badge reads as an untranslated leftover.
 */
function stateLabel(t: ReturnType<typeof useT>, container: NodePodContainer): string {
  if (container.state.phase === '') return t('node.pods.containers.unknown');
  // `terminated` with exit code 0 is the old card's 「已完成」, not 「已终止」.
  if (container.state.phase === 'terminated' && container.state.exitCode === 0) return t('node.pods.containers.completed');
  const key = `node.pods.containers.${container.state.phase}` as 'node.pods.containers.running';
  return container.state.reason ? containerReasonText(t, container.state.reason) : t(key);
}

/** The dot beside the icon, coloured by the container's state. */
function indicatorClass(container: NodePodContainer): string {
  if (container.state.phase === 'running') return 'bg-ai-success';
  if (container.state.phase === 'terminated') {
    return container.state.exitCode === 0 ? 'bg-ai-fg-muted' : 'bg-ai-danger';
  }
  if (container.state.phase === 'waiting') return 'bg-ai-warning';
  return 'bg-ai-fg-faint';
}

export function NodePodContainersList({
  cluster, namespace, podName, containers, workspace: workspaceProp,
}: NodePodContainersListProps): React.ReactElement {
  const t = useT();
  const navigate = useNavigate();
  const workspaceOf = useClusterProjectIndex(cluster);
  const [logsFor, setLogsFor] = React.useState<NodePodContainer | null>(null);
  const [terminalFor, setTerminalFor] = React.useState<NodePodContainer | null>(null);

  const workspace = workspaceProp ?? workspaceOf.get(namespace) ?? 'public';
  const detailUrl = (container: NodePodContainer): string =>
    `/kube-frontend/${encodeURIComponent(workspace)}/clusters/${encodeURIComponent(cluster)}`
    + `/projects/${encodeURIComponent(namespace)}/pods/${encodeURIComponent(podName)}`
    + `/containers/${encodeURIComponent(container.name)}`;

  return (
    <>
      <div className="flex min-w-0 flex-col gap-2" data-ai-id="node-pods:containers:dialog">
        {containers.length === 0 ? (
          <p className="text-sm text-ai-fg-muted">{t('node.pods.containers.empty')}</p>
        ) : (
          /*
           * `w-full` on a box that must not feed the parent table's width.
           *
           * This list is rendered inside the pod table's expanded row, and that table
           * uses `auto` layout: its width is derived from its cells, so an expanded row
           * whose content asks for more width makes the *whole* table wider. Measured on
           * mlu370 (2026-11-22) with a percentage-column version of the inner table: the
           * pod table grew to 1,250,032px inside a 1,074px scroll box, and the inner
           * 「端口」 column absorbed 1.25M of it.
           *
           * `max-w-0` + `min-w-full` is the constraint: the box may not contribute a
           * preferred width to the parent (its intrinsic contribution is 0), while it
           * still fills the width the row actually gets. The inner table then sizes
           * against the row, not the other way round.
           */
          <div className="max-w-0 min-w-full overflow-x-auto">
            {/*
              * `table-fixed` with **pixel** column widths, not percentages.
              *
              * With the default `auto` layout the widest cell — the image reference —
              * took 818 of 1039px (79%), leaving 状态 / 重启次数 / 端口 at 68 / 81 / 73.
              * A registry path is reference material, not the row's subject; the three
              * status columns are what a reader scans. Fixed layout also keeps the
              * columns stable across rows: one pod with a very long image used to shift
              * every other row's columns with it.
              *
              * The widths must be absolute: `table-fixed` derives them from the first
              * row's cells, and a percentage resolves against the table's own width,
              * which is what we just stopped the parent from stretching. 650px is the
              * cap the reader asked for — wide enough for a registry path to be mostly
              * readable, narrow enough to leave the status columns usable.
              */}
            <table className="w-full table-fixed text-left text-xs">
              <thead className="text-ai-fg-muted">
                <tr>
                  <th className="w-[650px] pb-2 pr-4 font-medium">{t('workloads.editSettings.container')}</th>
                  <th className="w-32 pb-2 pr-4 font-medium">{t('cluster.column.status')}</th>
                  <th className="w-24 pb-2 pr-4 font-medium">{t('node.pods.containers.restarts')}</th>
                  <th className="pb-2 font-medium">{t('node.pods.containers.ports')}</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((container) => {
                  const reason = container.state.reason;
                  return (
                    <tr key={container.name}
                      className="cursor-pointer border-t border-ai-line align-top transition-colors duration-ai-fast hover:bg-ai-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-ring focus-visible:ring-inset"
                      data-ai-row={container.name}
                      /*
                       * The row is a button in everything but markup: it opens the
                       * container's page from anywhere in it. `tabIndex` + `onKeyDown`
                       * are what make that true for a keyboard too — without them the row
                       * never takes focus and Enter does nothing, so a mouse-free reader
                       * can only reach the name link. `role` announces the affordance;
                       * it does not supply the behaviour, which is why both are here.
                       */
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        // Space would scroll the dialog; Enter/Space both activate.
                        event.preventDefault();
                        navigate({ to: detailUrl(container) });
                      }}
                      onClick={() => navigate({ to: detailUrl(container) })}>
                      {/*
                        * The whole row opens the container's page, not just its name.
                        *
                        * The name link stays — it is the visible affordance and it keeps
                        * middle-click / open-in-new-tab working — but the row is what a
                        * reader aims at, and a 14px word in a 650px cell was the only
                        * clickable thing in it. Actions inside the row (logs, terminal)
                        * stop propagation: they act on the container in place and must not
                        * navigate away from it.
                        */}
                      <td className="py-2.5 pr-4">
                        {/*
                          * The container icon is the row's anchor, so it is larger than a
                          * cell's text and vertically centred against the whole two-line
                          * block — `items-center`, not `items-start`: top-aligning a 28px
                          * mark against a 14px first line left it hanging below the name.
                          *
                          * The glyph is the sprite's `docker`, the same artwork the old
                          * console used (`Icon name="docker"`), not a hand-drawn box.
                          */}
                        <span className="flex items-center gap-2.5">
                          <span className="relative grid size-7 shrink-0 place-items-center rounded-ai-sm bg-ai-surface-3 text-ai-fg-secondary"
                            aria-hidden>
                            <Icon name="docker" size={18} />
                            <span className={`absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-2 ring-ai-surface-1 ${indicatorClass(container)}`}
                              data-ai-id={`node-pods:containers:indicator:${container.name}`} />
                          </span>
                          {/*
                            * `flex-1` on the text column, not just `min-w-0`.
                            *
                            * The row is `[icon] [text]`; without `flex-1` the text column
                            * is a flex item sized to its content, so a short image left
                            * the rest of the cell empty — measured 596px of content in an
                            * 818px column, a 184px gap on the right. `min-w-0` alone only
                            * permits shrinking; it does not claim the space.
                            */}
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <a className="truncate font-medium text-ai-link hover:underline" href={detailUrl(container)}
                                onClick={(event) => event.stopPropagation()}
                                data-ai-id={`node-pods:containers:detail:${container.name}`}>{container.name}</a>
                              {/*
                                * Logs and terminal sit right after the name, the way the
                                * old row put its two icons there: they act on *this*
                                * container, so they belong beside its identity rather
                                * than in a trailing column of their own.
                                *
                                * Labelled, short buttons rather than icon-only squares.
                                * Two bare glyphs in a dense row asked the reader to
                                * guess; a 24px-tall button with the word inside says
                                * what it opens, and it is still small enough to sit on
                                * the name's line without stretching it.
                                */}
                              <Button size="sm" variant="secondary"
                                className="h-6 min-h-0 shrink-0 gap-1 px-1.5 text-[11px] sm:min-h-0"
                                {...actionProps(`node-pods:containers:logs:${container.name}`)}
                                onClick={(event) => { event.stopPropagation(); setLogsFor(container); }}>
                                <Icon name="log" size={12} />
                                {t('node.pods.containers.logs')}
                              </Button>
                              {/*
                                * A terminal only exists for a running container: exec into
                                * a waiting or terminated one fails, and offering it would
                                * be a button whose only outcome is an error.
                                */}
                              {container.state.phase === 'running' ? (
                                <Button size="sm" variant="secondary"
                                  className="h-6 min-h-0 shrink-0 gap-1 px-1.5 text-[11px] sm:min-h-0"
                                  {...actionProps(`node-pods:containers:terminal:${container.name}`)}
                                  onClick={(event) => { event.stopPropagation(); setTerminalFor(container); }}>
                                  <Icon name="terminal" size={12} />
                                  {t('node.pods.containers.terminal')}
                                </Button>
                              ) : null}
                              {container.init ? (
                                <span className="rounded-ai-sm bg-ai-surface-3 px-1 text-[11px] text-ai-fg-muted">
                                  {t('node.pods.containers.init')}
                                </span>
                              ) : null}
                              {/* Probes and hooks were two tags on the old row; the tooltip
                                  is where the handler and timings lived, so it stays one. */}
                              {container.probes.length > 0 ? (
                                <Tooltip content={<ul className="flex flex-col gap-0.5">
                                  {container.probes.map((probe) => <li key={probe.kind}>{probeSummary(t, probe)}</li>)}
                                </ul>}>
                                  <span className="cursor-help rounded-ai-sm bg-ai-surface-2 px-1 text-[11px] text-ai-fg-secondary"
                                    data-ai-id={`node-pods:containers:probes:${container.name}`}>
                                    {t('node.pods.containers.probes')}
                                  </span>
                                </Tooltip>
                              ) : null}
                              {container.lifecycle.length > 0 ? (
                                <Tooltip content={<ul className="flex flex-col gap-0.5">
                                  {container.lifecycle.map((hook) => <li key={hook.kind}>
                                    {t(`node.pods.containers.hook.${hook.kind}` as 'node.pods.containers.hook.postStart')} · {hook.detail}
                                  </li>)}
                                </ul>}>
                                  <span className="cursor-help rounded-ai-sm bg-ai-surface-2 px-1 text-[11px] text-ai-fg-secondary"
                                    data-ai-id={`node-pods:containers:hooks:${container.name}`}>
                                    {t('node.pods.containers.hooks')}
                                  </span>
                                </Tooltip>
                              ) : null}
                            </span>
                            {/* The old row's second line: the reason when there is one,
                                otherwise the image.
                                *
                                * The image has **no fixed cap**: it takes the width the
                                * container column has and truncates only when it does
                                * not fit (`min-w-0` + `truncate` inside the column's
                                * own width). A fixed `max-w` cut short references that
                                * would have fit in a wide table, and a long registry
                                * path still cannot widen the column. The tooltip
                                * carries the whole reference, so the tag is never lost.
                                */}
                            {reason ? (
                              <span className="truncate text-[11px] text-ai-fg-muted" title={container.state.reason}
                                data-ai-id={`node-pods:containers:reason:${container.name}`}>
                                {containerReasonText(t, reason)}
                              </span>
                            ) : (
                              <Tooltip content={<span className="break-all font-mono">{container.image}</span>}>
                                <span className="block min-w-0 cursor-help truncate font-mono text-[11px] text-ai-fg-muted"
                                  data-ai-id={`node-pods:containers:image:${container.name}`}>
                                  {t('node.pods.containers.image')}：{container.image}
                                </span>
                              </Tooltip>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <Badge tone={container.ready ? 'success' : 'warning'}>
                            {container.ready ? t('node.pods.containers.ready') : t('node.pods.containers.notReady')}
                          </Badge>
                          <span className="text-[11px] text-ai-fg-muted"
                            title={container.state.reason || undefined}
                            data-ai-id={`node-pods:containers:state:${container.name}`}>
                            {stateLabel(t, container)}
                          </span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums text-ai-fg-secondary">{container.restarts}</td>
                      <td className="whitespace-nowrap py-2 tabular-nums text-ai-fg-secondary">
                        {container.ports.length === 0 ? '-' : container.ports.map((port) => `${port.containerPort}/${port.protocol}`).join(', ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {logsFor ? <ContainerLogsDialog
        target={{ cluster, namespace, pod: podName, container: logsFor.name }}
        onClose={() => setLogsFor(null)}
      /> : null}
      {terminalFor ? <ExecConsoleDialog
        target={{ cluster, namespace, pod: podName, container: terminalFor.name }}
        title={`${t('container.terminal.title')} · ${podName} / ${terminalFor.name}`}
        aiPrefix="node-pods:terminal"
        onClose={() => setTerminalFor(null)}
      /> : null}
    </>
  );
}

export interface NodePodContainersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cluster: string;
  namespace: string;
  podName: string;
  containers: NodePodContainer[];
}

/**
 * The same list in a dialog.
 *
 * Kept for callers with no row to expand into. The 容器组 tab no longer uses it — the
 * list opens in place there — so this exists for a host that shows one pod's containers
 * without owning the table that pod came from.
 */
export function NodePodContainersDialog({
  open, onOpenChange, cluster, namespace, podName, containers,
}: NodePodContainersDialogProps): React.ReactElement {
  const t = useT();
  if (!open) return <></>;
  return (
    /*
     * `xl`, not `lg`: the row carries the image name and two resource columns, and at
     * `max-w-2xl` the image alone pushed them behind a horizontal scrollbar.
     */
    <Modal open={open} onOpenChange={onOpenChange} size="xl" title={t('node.pods.containers.title', { name: podName })}>
      <NodePodContainersList cluster={cluster} namespace={namespace} podName={podName} containers={containers} />
    </Modal>
  );
}
