import type { LocaleKey } from '@kube-ai-hub/locales';

/**
 * The six groups the old console's 系统组件 page offered, keyed by the namespace its
 * components live in.
 *
 * `module` is the `status.configz` key that decides whether the group is installed at
 * all. The old page hid a group's button when `globals.app.hasClusterModule(...)`
 * answered false (`ServiceComponents/index.jsx` → `getConfigs`), and the overview's
 * component entries honour the same switch. `undefined` means "always installed": the
 * platform's own namespace and Kubernetes' have no configz key.
 *
 * `label` is a locale key except for the two product names, which are not translated
 * in the old console either.
 */
export interface ComponentGroup {
  key: string;
  namespace: string;
  /** Locale key, or the literal name for a product whose name is not translated. */
  label: LocaleKey | string;
  /** `configz` key that must be enabled for this group to be offered. */
  module?: string;
}

export const COMPONENT_GROUPS: readonly ComponentGroup[] = [
  { key: 'kubeaihub', namespace: 'kubesphere-system', label: 'Kube AI Hub' },
  { key: 'kubernetes', namespace: 'kube-system', label: 'Kubernetes' },
  { key: 'istio', namespace: 'istio-system', label: 'cluster.overview.module.servicemesh', module: 'servicemesh' },
  { key: 'monitoring', namespace: 'kubesphere-monitoring-system', label: 'cluster.overview.module.monitoring', module: 'monitoring' },
  { key: 'logging', namespace: 'kubesphere-logging-system', label: 'cluster.overview.module.logging', module: 'logging' },
  { key: 'devops', namespace: 'kubesphere-devops-system', label: 'cluster.overview.module.devops', module: 'devops' },
];

/** Whether a group's module is installed; an unknown configz never answers "no". */
export function groupInstalled(group: ComponentGroup, enabledModules: readonly string[] | undefined): boolean {
  if (!group.module) return true;
  if (!enabledModules) return true;
  return enabledModules.includes(group.module);
}

/** The locale key for a group's name, or `undefined` for a literal product name. */
export function groupLabelKey(group: ComponentGroup): LocaleKey | undefined {
  return group.label.startsWith('cluster.') ? (group.label as LocaleKey) : undefined;
}
