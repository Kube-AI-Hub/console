/**
 * Translating the status values the API returns.
 *
 * One table, because the same concept shows up on more than one page: a claim is
 * `Bound` on the storage list, on the storage detail and (for a volume) on the
 * persistent-volume list. Two copies of the mapping drift — one translates, the other
 * shows the raw enum, and a reader sees `已绑定` in one place and `Bound` in another for
 * the same thing.
 *
 * A value with no entry is returned unchanged rather than guessed at: an untranslated
 * status is visibly an API value, while a wrong label is a lie.
 */
const STATUS_LOCALE_KEYS: Record<string, string> = {
  // PersistentVolumeClaim / volume phases.
  Bound: 'storage.status.bound',
  Pending: 'storage.status.pending',
  Lost: 'storage.status.lost',
  Ready: 'storage.status.ready',
  Resizing: 'storage.status.resizing',
  FileSystemResizePending: 'storage.status.resizePending',
  // PersistentVolume phases without a claim equivalent.
  Available: 'phase.available',
  Released: 'phase.released',
  // Pod / Job phases.
  Running: 'phase.running',
  Succeeded: 'phase.succeeded',
  Failed: 'phase.failed',
  Unknown: 'phase.unknown',
  /*
   * Namespace / project / user / member lifecycle. The old console labels `Active`
   * as 活跃 and `Terminating` as 删除中; both used to print the raw enum here, so the
   * same project read 「活跃」 on one page and `Active` on another.
   */
  Active: 'status.active',
  Terminating: 'status.terminating',
  /*
   * The pod list's four states arrive lowercased from the client (`running`, `waiting`,
   * `completed`, `error`) while the API spells phases capitalized. Both spellings map to the
   * same labels, so the cluster pods list cannot read "running" while the project page reads
   * 「运行中」 (guide pitfall 52).
   */
  running: 'workloads.status.running',
  waiting: 'workloads.filter.status.waiting',
  completed: 'workloads.filter.status.completed',
  error: 'workloads.filter.status.error',
  /*
   * `terminated` is the third value `podStatus` returns (a pod in a terminal phase,
   * `Succeeded` or `Failed`), and it had no label: the status filter could pick it
   * while the column printed the raw token. Found by adding the filter, 2026-11-22.
   */
  terminated: 'workloads.status.terminated',
  /*
   * The rest of the workload vocabulary (`WORKLOAD_STATUS` in the api-client): a deployment that
   * is stopped or rolling out must not print the raw enum on the cluster list while the project
   * list prints 「已停止」/「更新中」 — found by the breakpoint/theme sweep, 2026-11-19.
   */
  updating: 'workloads.status.updating',
  stopped: 'workloads.status.stopped',
  terminating: 'workloads.status.terminating',
};

/** The translated label for an API status value, or the value itself. */
export function statusLabel(t: (key: never) => string, status: string): string {
  const key = STATUS_LOCALE_KEYS[status]
    ?? STATUS_LOCALE_KEYS[status.charAt(0).toUpperCase() + status.slice(1)]
    ?? STATUS_LOCALE_KEYS[status.toLowerCase()];
  return key ? t(key as never) : status;
}

/**
 * RDMA port states, which are not Kubernetes phases.
 *
 * The agent answers InfiniBand's own port states (`active`, `down`, `init`, `armed`,
 * `act-defer`, `no-change`) — a different vocabulary from `Running`/`Pending`, so it
 * gets its own table rather than being folded into `STATUS_LOCALE_KEYS`. The old
 * console maps exactly these six (`RDMA_PORT_STATE_*`), and they are what the port
 * list's status column shows.
 */
const RDMA_STATE_KEYS: Record<string, string> = {
  active: 'rdma.state.active',
  down: 'rdma.state.down',
  init: 'rdma.state.init',
  armed: 'rdma.state.armed',
  'act-defer': 'rdma.state.actDefer',
  'no-change': 'rdma.state.noChange',
};

/** The translated label for an RDMA port state, or the value itself when unknown. */
export function rdmaStateLabel(t: (key: never) => string, state: string): string {
  const key = RDMA_STATE_KEYS[state.trim().toLowerCase()];
  return key ? t(key as never) : state;
}

/**
 * Event types, which are their own two-value vocabulary.
 *
 * Kept out of `STATUS_LOCALE_KEYS` on purpose: `Warning` is also a node condition
 * tone (「告警」), and an event's `Warning` is the old console's 「一般告警」 — the
 * same word means a different thing in each place. Folding them together would make
 * one of the two wrong.
 */
const EVENT_TYPE_KEYS: Record<string, string> = {
  normal: 'node.event.type.normal',
  warning: 'node.event.type.warning',
};

/** The translated label for an event type, or the value itself when unknown. */
export function eventTypeLabel(t: (key: never) => string, type: string): string {
  const key = EVENT_TYPE_KEYS[type.trim().toLowerCase()];
  return key ? t(key as never) : type;
}

/**
 * Event reasons, spelled out.
 *
 * `BackOff` and `FailedScheduling` are terse even to a reader who knows Kubernetes,
 * and opaque to one who does not. The catalogue carries a sentence for each reason
 * the cluster actually emits (measured: 17 distinct values across 104 events).
 *
 * A reason with no entry is returned unchanged rather than guessed at — the same rule
 * as `statusLabel`. Kubernetes keeps adding reasons, and inventing a sentence for one
 * we have not seen would be worse than showing the raw token.
 */
const EVENT_REASON_KEYS: Record<string, string> = {
  BackOff: 'event.reason.BackOff',
  BackoffLimitExceeded: 'event.reason.BackoffLimitExceeded',
  Completed: 'event.reason.Completed',
  ContainerCannotRun: 'event.reason.ContainerCannotRun',
  ContainerCreating: 'event.reason.ContainerCreating',
  CrashLoopBackOff: 'event.reason.CrashLoopBackOff',
  CreateContainerConfigError: 'event.reason.CreateContainerConfigError',
  CreateContainerError: 'event.reason.CreateContainerError',
  Created: 'event.reason.Created',
  CreatingLoadBalancerFailed: 'event.reason.CreatingLoadBalancerFailed',
  DeadlineExceeded: 'event.reason.DeadlineExceeded',
  DeadlineExceededJob: 'event.reason.DeadlineExceededJob',
  DeletingLoadBalancer: 'event.reason.DeletingLoadBalancer',
  DeletingLoadBalancerFailed: 'event.reason.DeletingLoadBalancerFailed',
  EndpointSlicesUpdated: 'event.reason.EndpointSlicesUpdated',
  EnsuredLoadBalancer: 'event.reason.EnsuredLoadBalancer',
  EnsuringLoadBalancer: 'event.reason.EnsuringLoadBalancer',
  ErrImagePull: 'event.reason.ErrImagePull',
  Error: 'event.reason.Error',
  Evicted: 'event.reason.Evicted',
  ExternalProvisioning: 'event.reason.ExternalProvisioning',
  Failed: 'event.reason.Failed',
  FailedAttachVolume: 'event.reason.FailedAttachVolume',
  FailedCreate: 'event.reason.FailedCreate',
  FailedCreateCronJob: 'event.reason.FailedCreateCronJob',
  FailedDelete: 'event.reason.FailedDelete',
  FailedKillPod: 'event.reason.FailedKillPod',
  FailedMapVolume: 'event.reason.FailedMapVolume',
  FailedMount: 'event.reason.FailedMount',
  FailedScheduling: 'event.reason.FailedScheduling',
  FailedSync: 'event.reason.FailedSync',
  FailedToUpdateEndpointSlices: 'event.reason.FailedToUpdateEndpointSlices',
  FailedUpdate: 'event.reason.FailedUpdate',
  FileSystemResizeRequired: 'event.reason.FileSystemResizeRequired',
  ImagePullBackOff: 'event.reason.ImagePullBackOff',
  InvalidImageName: 'event.reason.InvalidImageName',
  Killing: 'event.reason.Killing',
  MissingEndpoints: 'event.reason.MissingEndpoints',
  NodeAffinity: 'event.reason.NodeAffinity',
  NodeLost: 'event.reason.NodeLost',
  NodeNotReady: 'event.reason.NodeNotReady',
  NodeNotReadyForService: 'event.reason.NodeNotReadyForService',
  NodeNotSchedulable: 'event.reason.NodeNotSchedulable',
  NodeReady: 'event.reason.NodeReady',
  NodeSchedulable: 'event.reason.NodeSchedulable',
  OOMKilled: 'event.reason.OOMKilled',
  Provisioning: 'event.reason.Provisioning',
  ProvisioningFailed: 'event.reason.ProvisioningFailed',
  ProvisioningSucceeded: 'event.reason.ProvisioningSucceeded',
  Pulled: 'event.reason.Pulled',
  Pulling: 'event.reason.Pulling',
  SawCompletedJob: 'event.reason.SawCompletedJob',
  ScalingReplicaSet: 'event.reason.ScalingReplicaSet',
  Scheduled: 'event.reason.Scheduled',
  Shutdown: 'event.reason.Shutdown',
  Started: 'event.reason.Started',
  SuccessfulAttachVolume: 'event.reason.SuccessfulAttachVolume',
  SuccessfulCreate: 'event.reason.SuccessfulCreate',
  SuccessfulCreateCronJob: 'event.reason.SuccessfulCreateCronJob',
  SuccessfulDelete: 'event.reason.SuccessfulDelete',
  SuccessfulMountVolume: 'event.reason.SuccessfulMountVolume',
  Sync: 'event.reason.Sync',
  SyncLoadBalancerFailed: 'event.reason.SyncLoadBalancerFailed',
  Synced: 'event.reason.Synced',
  UnexpectedAdmissionError: 'event.reason.UnexpectedAdmissionError',
  Unhealthy: 'event.reason.Unhealthy',
  UpdatedLoadBalancer: 'event.reason.UpdatedLoadBalancer',
  VolumeResizeFailed: 'event.reason.VolumeResizeFailed',
};

/** The readable sentence for an event reason, or `undefined` when it is unknown. */
export function eventReasonText(t: (key: never) => string, reason: string): string | undefined {
  const key = EVENT_REASON_KEYS[reason.trim()];
  return key ? t(key as never) : undefined;
}

/**
 * A container's state reason, in the reader's language.
 *
 * The same catalogue as the event column, for the same reason: `Completed` and
 * `CrashLoopBackOff` are the values Kubernetes writes, not words a Chinese page should
 * print. The raw token stays reachable through the cell's `title`, so a reader
 * comparing against `kubectl describe` still has it.
 *
 * Unlike `eventReasonText`, an unknown reason returns the token itself rather than
 * `undefined`: a container row has no second line to fall back to, and showing the
 * token is more useful than showing nothing.
 */
export function containerReasonText(t: (key: never) => string, reason: string): string {
  return eventReasonText(t, reason) ?? reason;
}
