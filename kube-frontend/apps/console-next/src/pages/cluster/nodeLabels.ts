import type { Translate } from '@kube-ai-hub/locales';

/**
 * Readable names for the label and annotation keys Kubernetes writes itself.
 *
 * A node carries dozens of keys like `feature.node.kubernetes.io/pci-10de.present`
 * and `node.role.kubernetes.io/control-plane`; scanning them for "which one says this
 * is a control-plane node" is slow, and the key itself is still the thing a reader
 * pastes into `kubectl`. So the display keeps both: the friendly name first, the raw
 * key beside it in the mono face.
 *
 * This is a *display* mapping, not a translation table for arbitrary keys. A key that
 * is not listed is shown verbatim — inventing a name for `my-team/gpu-pool` would be
 * worse than showing the key, because the reader would not recognise their own label.
 *
 * Keys are matched exactly (after trimming), so a versioned or prefixed variant that
 * nobody anticipated falls through to the raw key rather than to a wrong name.
 */
const FRIENDLY: Record<string, string> = {
  // Identity.
  'kubernetes.io/hostname': '主机名',
  'beta.kubernetes.io/instance-type': '实例类型',
  'node.kubernetes.io/instance-type': '实例类型',

  // Architecture and OS.
  'kubernetes.io/arch': '架构',
  'kubernetes.io/os': '操作系统',
  'beta.kubernetes.io/arch': '架构',
  'beta.kubernetes.io/os': '操作系统',

  // Roles. The value is usually empty, which is exactly why the key needs a name.
  'node-role.kubernetes.io/control-plane': '控制平面节点',
  'node-role.kubernetes.io/master': '控制平面节点',
  'node-role.kubernetes.io/worker': '工作节点',
  'node-role.kubernetes.io/edge': '边缘节点',
  'node-role.kubernetes.io/storage': '存储节点',

  // Scheduling.
  'node.kubernetes.io/exclude-from-external-load-balancers': '不加入外部负载均衡',
  'node.kubernetes.io/unschedulable': '已停止调度',

  /*
   * The taints the node controller writes itself.
   *
   * Listed here rather than in a taint-only table because a taint key is also a key
   * people paste into `kubectl`, and the metadata panel shows taints beside labels.
   * The same key must not be named one way in the taint table and another in the
   * label list.
   */
  'node.kubernetes.io/not-ready': '未就绪',
  'node.kubernetes.io/unreachable': '节点不可达',
  'node.kubernetes.io/memory-pressure': '内存压力',
  'node.kubernetes.io/disk-pressure': '磁盘压力',
  'node.kubernetes.io/pid-pressure': '进程数压力',
  'node.kubernetes.io/network-unavailable': '网络不可用',
  'node.cloudprovider.kubernetes.io/uninitialized': '云厂商未初始化',

  // Node Feature Discovery: the feature key says what the hardware has.
  'feature.node.kubernetes.io/rdma.capable': '支持 RDMA',
  'feature.node.kubernetes.io/pci-10de.present': '有 NVIDIA 设备',
  'feature.node.kubernetes.io/pci-15b3.present': '有 Mellanox 设备',
  'feature.node.kubernetes.io/cpu-cpuid.AVX': '支持 AVX',
  'feature.node.kubernetes.io/cpu-cpuid.AVX2': '支持 AVX2',
  'feature.node.kubernetes.io/cpu-cpuid.AVX512F': '支持 AVX-512',

  // NVIDIA device plugin: driver / CUDA / inventory.
  'nvidia.com/cuda.driver-version.full': 'CUDA 驱动版本',
  'nvidia.com/cuda.runtime-version.full': 'CUDA 运行时版本',
  'nvidia.com/gpu.count': 'GPU 数量',
  'nvidia.com/gpu.memory': 'GPU 显存（MiB）',
  'nvidia.com/gpu.product': 'GPU 型号',
  'nvidia.com/gpu.family': 'GPU 架构',
  'nvidia.com/gpu.mode': 'GPU 模式',
  'nvidia.com/gpu.present': '有 GPU',
  'nvidia.com/gpu.machine': 'GPU 机型',
  'nvidia.com/gpu.replicas': 'GPU 副本数',
  'nvidia.com/gfd.timestamp': 'GPU 特征发现时间',

  // Volume attachment, which decides where a pod may be scheduled.
  'volume.kubernetes.io/selected-node': '已选择的节点',

  // Annotations: what the controllers on this node recorded.
  'csi.volume.kubernetes.io/nodeid': 'CSI 节点标识',
  'flannel.alpha.coreos.com/backend-data': 'Flannel 后端数据',
  'flannel.alpha.coreos.com/backend-type': 'Flannel 后端类型',
  'flannel.alpha.coreos.com/kube-subnet-manager': 'Flannel 子网管理',
  'flannel.alpha.coreos.com/public-ip': 'Flannel 公网 IP',
  'hami.io/gpu-mode-desired': 'GPU 模式（期望）',
  'hami.io/gpu-mode-status': 'GPU 模式（状态）',
  'hami.io/node-gpu-info': 'GPU 设备信息',
  'hami.io/node-mlu-register': 'MLU 注册信息',
  'kubeadm.alpha.kubernetes.io/cri-socket': 'CRI Socket',
  'node.alpha.kubernetes.io/ttl': '节点 TTL',
  'node.kubesphere.io/cpu-limits': 'CPU 上限',
  'node.kubesphere.io/cpu-limits-fraction': 'CPU 上限比例',
  'node.kubesphere.io/cpu-requests': 'CPU 请求',
  'node.kubesphere.io/cpu-requests-fraction': 'CPU 请求比例',
  'node.kubesphere.io/memory-limits': '内存上限',
  'node.kubesphere.io/memory-limits-fraction': '内存上限比例',
  'node.kubesphere.io/memory-requests': '内存请求',
  'node.kubesphere.io/memory-requests-fraction': '内存请求比例',
};

/**
 * The label Kubernetes itself uses to mark a cordoned node.
 *
 * Named here because the metadata panel checks it when explaining why a node is not
 * schedulable — the key is the contract, not the display name.
 */
export const UNSCHEDULABLE_TAINT = 'node.kubernetes.io/unschedulable';

/**
 * Label keys worth suggesting while a reader edits a node's labels.
 *
 * The same list as the readable names, in the order the friendly table declares them:
 * identity and role first (they are what people set by hand), then the platform and
 * device-plugin keys (they are usually already there, but a reader copying a node's
 * setup needs to be able to pick them without retyping). A key absent from `FRIENDLY`
 * cannot appear here, which is the point — a suggestion list of keys with no readable
 * name would just be a wall of machine strings.
 */
export const COMMON_LABEL_KEYS: readonly string[] = Object.keys(FRIENDLY);

/** The friendly name for a key, or `undefined` when we have none. */
export function friendlyName(key: string): string | undefined {
  return FRIENDLY[key.trim()];
}

/**
 * Label values worth suggesting while a reader edits one.
 *
 * A label value is free text, and most of them are an operator's own word
 * (`training`, `inference`) that no list could hold. But a whole class of labels is a
 * flag spelled as a word, and *which* word depends on who wrote it: Kubernetes' own
 * labels use `true` / `false`, while HAMi and several device plugins use `on` / `off`.
 * Typing the wrong spelling of "yes" does not fail — the label is written, and the
 * selector that reads it simply stops matching, with nothing on screen to say so.
 *
 * Offered in the value combobox on purpose, never enforced: the list is a shortcut for
 * the four spellings, not a constraint on what a label may hold.
 */
export const COMMON_LABEL_VALUES: readonly string[] = ['true', 'false', 'on', 'off'];

/**
 * Whether a label key matches Kubernetes' syntax.
 *
 * Optional `/`-separated DNS prefix, then a name of up to 63 characters of
 * alphanumerics, `-`, `_` and `.`, starting and ending alphanumeric; 253 characters
 * overall. A reader cannot see these rules from the field, so both editors check them
 * before the write and name the offending key.
 */
export function isValidLabelKey(key: string): boolean {
  return key.length <= 253 && /^([A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?\/)?[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/.test(key);
}

/**
 * Whether a label value matches Kubernetes' syntax.
 *
 * Values are stricter than they look: up to 63 characters of alphanumerics, `-`, `_`
 * and `.`, and they must start and end with an alphanumeric. The empty string is legal
 * — that is what a role label's value is — so it is explicitly allowed rather than
 * caught by the "must not be empty" rule.
 *
 * Kept here, next to the display rules, because two editors write label values (the
 * dialog and the row editor) and a second copy of this pattern would drift.
 */
export function isValidLabelValue(value: string): boolean {
  return value.length <= 63 && /^(([A-Za-z0-9][-A-Za-z0-9_.]*)?[A-Za-z0-9])?$/.test(value);
}

/**
 * Prefixes written by Kubernetes, the device plugins and the node feature discovery
 * agents — hardware and platform facts, not how an operator classifies a machine.
 *
 * The node list shows only *classification* labels: a node carries 44–47 labels on a
 * GPU cluster and all but a handful come from here. Printing them would make the
 * column a wall of `feature.node.kubernetes.io/pci-10de.present`, and the one label
 * the operator actually wrote would be lost in it.
 *
 * This list is the single place to extend: a new accelerator vendor adds one entry,
 * and the tests pin every prefix so a typo cannot silently let 40 labels through.
 */
const SYSTEM_PREFIXES = [
  'kubernetes.io/',
  'beta.kubernetes.io/',
  'k8s.io/',
  'feature.node.kubernetes.io/',
  'node.kubernetes.io/',
  'node-role.kubernetes.io/',
  'topology.kubernetes.io/',
  'volume.kubernetes.io/',
  'nvidia.com/',
  'amd.com/',
  'huawei.com/',
  'cambricon.com/',
  'mthreads.com/',
  'metax-tech.com/',
];

/**
 * Keys already answered by a dedicated column, so the label column does not repeat them.
 *
 * `xpu-vendor` / `xpu-model` / `xpu` feed the compute-card column; `vgpu` and `vxpu`
 * stay, because they say whether virtualisation is on, which is a classification an
 * operator sets rather than a property the driver reports.
 */
const SHOWN_ELSEWHERE = new Set(['xpu', 'xpu-model', 'xpu-vendor']);

/**
 * Whether a label is an operator's classification rather than a platform fact.
 *
 * Deliberately a deny-list: an unknown key is *kept*, because a label nobody
 * anticipated is far more likely to be an operator's own than a new system prefix.
 * The failure mode is then "one extra chip", not "the label the reader needed is
 * invisible".
 */
export function isClassificationLabel(key: string): boolean {
  const trimmed = key.trim();
  if (SHOWN_ELSEWHERE.has(trimmed)) return false;
  return !SYSTEM_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

/** Every classification label on a node, sorted by key for a stable column. */
export function classificationLabels(labels: Record<string, string>): Array<[string, string]> {
  return Object.entries(labels)
    .filter(([key]) => isClassificationLabel(key))
    .sort(([a], [b]) => a.localeCompare(b));
}

/**
 * Narrow the cluster's label pairs to the ones worth offering as filter options.
 *
 * The API reports every pair it saw; this drops the platform prefixes and the keys a
 * dedicated column already shows. Counts ride along so the dropdown can be ordered by
 * how common a label is — the pool that 200 machines share is more useful at the top
 * than the one that appears once.
 */
export function classificationFacets(
  pairs: ReadonlyArray<{ key: string; value: string; count: number }>,
): Array<{ key: string; value: string; count: number }> {
  return pairs
    .filter((entry) => isClassificationLabel(entry.key))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key) || a.value.localeCompare(b.value));
}

/**
 * Keys whose value is a bare flag (`true`, `false`, or empty).
 *
 * Shown as a state word instead of `=true`: on a role label the empty value means
 * "yes, this role", and printing `node-role.kubernetes.io/worker=` leaves the reader
 * wondering whether the value is missing or the label is broken.
 */
export function isFlagValue(value: string): boolean {
  return value === '' || value === 'true' || value === 'false';
}

/** Render a flag value as a word, and anything else verbatim. */
export function formatValue(value: string, t: Translate): string {
  if (value === 'true') return t('node.metadata.flag.true');
  if (value === 'false') return t('node.metadata.flag.false');
  if (value === '') return t('node.metadata.flag.empty');
  return value;
}

/**
 * The readable form of one of the *suggested* flag spellings, for the value lists.
 *
 * Wider than `formatValue` on purpose: the suggestion list offers `on` / `off` as well
 * (HAMi and several device plugins spell "yes" that way), and each needs a word beside
 * it or the list is four machine strings. The read-only table still treats only
 * `true` / `false` / empty as flags — `vgpu=off` stays `vgpu=off` there, because the
 * list column is where an operator looks for the exact string they wrote.
 */
export function flagSuggestionText(value: string, t: Translate): string {
  if (value === 'on') return t('node.metadata.flag.on');
  if (value === 'off') return t('node.metadata.flag.off');
  return formatValue(value, t);
}

/**
 * How a metadata value is shaped, which decides how it is drawn.
 *
 * A node's annotations are mostly machine records: `hami.io/node-gpu-info` is 2877
 * characters of JSON on one line, and `hami.io/node-mlu-register` is a 1359-character
 * array. Rendered as one line they push the key off-screen and make the panel a wall of
 * text; rendered as raw text they are unreadable even when they fit.
 *
 * - `json` — parses, so it can be pretty-printed and collapsed to a summary line.
 * - `list` — comma-separated with more than a couple of items: worth wrapping per item.
 * - `text` — everything else.
 */
export type ValueShape = 'json' | 'list' | 'text';

/** A value longer than this is collapsed by default, whatever its shape. */
export const LONG_VALUE = 120;

export function valueShape(value: string): ValueShape {
  const trimmed = value.trim();
  if (/^[[{]/.test(trimmed)) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') return 'json';
    } catch {
      // Not JSON after all; fall through to the plain-text shapes.
    }
  }
  // Two or more commas with no spaces around them is a machine-written list
  // (`nvidia.com/gpu,nvidia.com/vgpu`), not prose that happens to contain commas.
  if (trimmed.split(',').length >= 3 && !/\s/.test(trimmed)) return 'list';
  return 'text';
}

/** Pretty-print a JSON value, falling back to the raw string when it does not parse. */
export function prettyJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/**
 * A one-line summary of a structured value, for the collapsed state.
 *
 * `{…}` / `[…]` plus a count says "there is something here, and how much" without
 * spending a screen row on it. The count is what a reader actually checks first
 * ("does this node report 8 cards?"), so it is worth the extra parse.
 */
export function summarize(value: string, t: Translate): string {
  const trimmed = value.trim();
  if (valueShape(trimmed) === 'json') {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return t('node.metadata.summary.list', { count: parsed.length });
      if (parsed && typeof parsed === 'object') {
        const keys = Object.keys(parsed as Record<string, unknown>);
        return t('node.metadata.summary.object', { count: keys.length });
      }
    } catch {
      // fall through
    }
  }
  if (valueShape(trimmed) === 'list') {
    return t('node.metadata.summary.list', { count: trimmed.split(',').length });
  }
  return trimmed;
}
