import type { IconName } from '@kube-ai-hub/ui';
import type { LocaleKey } from '@kube-ai-hub/locales';

/**
 * Areas: the old console's functional grouping, declared once.
 *
 * The old console groups its pages in `server/config.yaml` — 应用负载 / 存储 /
 * 配置 / 监控告警 / 项目设置 — and every navigation surface reads that one file:
 * the sidebar, the breadcrumb and the tabs inside a group. Rebuilding the same
 * information in four places (sidebar, tab bar, breadcrumb, AI manifest) is how a
 * console with forty pages ends up with three different answers to "what belongs
 * in Configuration".
 *
 * So this file is the only place an area is described. Adding a page to an area
 * is an entry here plus its route; no navigation code changes.
 *
 * Scope matters because the same area key can exist at project and cluster level
 * (the old console has both 配置 groups, with different contents). Pages are
 * matched on the route's scope first, then on the page segment.
 */

/** Where a page lives; the shell derives it from the URL. */
export type AreaScope = 'project' | 'cluster' | 'platform' | 'workspace';

/** One navigable page inside an area. */
export interface AreaPage {
  /** Route segment, exactly as the old console spells it (`deployments`, `pods`). */
  key: string;
  /** Path for the page, relative to the scope root (no leading slash). */
  path: string;
  titleKey: LocaleKey;
  /** Login/authorisation key the old console gates the page on, if any. */
  authKey?: string;
  /**
   * Whether the page is implemented in this app yet.
   *
   * Declared rather than inferred so a planned page can appear in the sidebar as
   * "not yet available" instead of silently missing — the difference between
   * "we have not migrated it" and "it does not exist".
   */
  status?: 'ready' | 'planned';
  /**
   * Heading this page is listed under in the sidebar, when the scope has a nested
   * navigation.
   *
   * The cluster console does: eleven pages in one flat list is past the point where a
   * reader can find what they want without reading all of them, and the old console
   * groups them (节点/系统组件/项目、配置、存储、监控告警、集群设置). A page without one
   * sits at the top level, which is where 概览 belongs.
   */
  groupKey?: LocaleKey;
  /**
   * Sidebar label, when the menu names the object by its kind and the page does not.
   *
   * The cluster menu reads 「配置字典 ConfigMap」 — the product's word plus the Kubernetes
   * kind, because a reader who has only ever used `kubectl` looks for the kind. The page
   * heading keeps the plain word (「配置字典」); a heading that ends in a type name reads
   * like a table header, not like a page. Falls back to `titleKey`.
   */
  navKey?: LocaleKey;
  /**
   * Tab group this page is a tab of, as the group's locale key.
   *
   * The cluster menu lists one entry per group (应用负载 → 部署 / 有状态副本集 /
   * 守护进程集) and the page renders the tabs, rather than the menu growing a third
   * level. Pages sharing a key are the group's tabs, in the order they appear here.
   */
  tabGroupKey?: LocaleKey;
  /**
   * Label for this page's tab inside its tab group, when it differs from `titleKey`.
   *
   * The cluster snapshot pages reuse the project storage titles (「存储卷快照」,
   * 「快照类型」) for their headings, because those are the same objects. Inside the
   * 卷快照 group those names repeat the group, so the tabs read 「快照 / 快照类 /
   * 快照内容」 instead. Falls back to `titleKey`.
   */
  tabLabelKey?: LocaleKey;
  /**
   * Reachable, but not a menu entry.
   *
   * `kubectl` is opened from the overview shortcut and the header's toolbox; a sidebar
   * row for it would be a second, permanent entry for an occasional action.
   */
  hidden?: boolean;
}

/** A titled group of pages — the tabs of an area. */
export interface AreaSection {
  key: string;
  titleKey: LocaleKey;
  /** Pages in the order the old console's navigation lists them. */
  pages: readonly AreaPage[];
}

export interface Area {
  key: string;
  scope: AreaScope;
  titleKey: LocaleKey;
  icon: IconName;
  /**
   * The area's pages, flat. Order is the tab order.
   *
   * Sections exist only where the old console renders nested navigation (工作负载
   * with three tabs, 任务 with two); a flat area is the common case and must stay
   * cheap to declare.
   */
  sections?: readonly AreaSection[];
  pages?: readonly AreaPage[];
  /** Page a bare area URL opens. */
  defaultPage?: string;
}

/**
 * The areas this app knows about, in the old console's sidebar order.
 *
 * Only 配置 is implemented so far; the others are declared with `status: 'planned'`
 * so the navigation can show where the rest of the console is going without
 * pretending it is there. This list grows one area per migration iteration.
 */
export const AREAS: readonly Area[] = [
  {
    key: 'workspace',
    scope: 'workspace',
    titleKey: 'workspace.nav.groupWorkspace',
    icon: 'cluster',
    defaultPage: 'overview',
    /*
     * The workspace console (`/kube-frontend/workspaces/<ws>/…`), its own scope in the old
     * console: above projects, below the platform. Only the pages that answer "what is in this
     * workspace" are here so far; roles, departments and quotas follow.
     */
    pages: [
      { key: 'overview', path: 'overview', titleKey: 'workspace.overview.title', status: 'ready' },
      { key: 'projects', path: 'projects', titleKey: 'workspace.projects.title', status: 'ready' },
      { key: 'devops', path: 'devops', titleKey: 'devops.title', status: 'ready' },
      { key: 'members', path: 'members', titleKey: 'workspace.members.title', status: 'ready' },
      { key: 'quota', path: 'quota', titleKey: 'workspace.quota.title', status: 'ready' },
      { key: 'roles', path: 'roles', titleKey: 'workspace.roles.title', status: 'ready' },
      { key: 'user-groups', path: 'user-groups', titleKey: 'workspace.userGroups.title', status: 'ready' },
    ],
  },

  {
    key: 'project-overview',
    scope: 'project',
    titleKey: 'project.overview.title',
    icon: 'dashboard',
    defaultPage: 'overview',
    pages: [
      // The landing page for a project: what it is, what quota it has, and where to go next.
      { key: 'overview', path: 'overview', titleKey: 'project.overview.title', status: 'ready' },
    ],
  },
  {
    key: 'config',
    scope: 'project',
    titleKey: 'nav.groupConfig',
    icon: 'hammer',
    defaultPage: 'configmaps',
    pages: [
      // The old console lists 保密字典 before 配置字典; the link order is what
      // people remember, so it is kept even though configmaps shipped first.
      { key: 'secrets', path: 'secrets', titleKey: 'secrets.title', status: 'ready' },
      { key: 'configmaps', path: 'configmaps', titleKey: 'configmaps.title', status: 'ready' },
      { key: 'serviceaccounts', path: 'serviceaccounts', titleKey: 'serviceaccounts.title', status: 'ready' },
    ],
  },
  {
    key: 'app-workloads',
    scope: 'project',
    titleKey: 'nav.groupWorkload',
    icon: 'appcenter',
    defaultPage: 'deployments',
    /*
     * The old console nests these in the sidebar (工作负载 3 页签, 任务 2 页签). The
     * tab strip is flat and scrollable instead: two levels of tabs for eight pages
     * costs a click and hides pages behind a group, while the sidebar already
     * carries the area. Order follows `projectNavs` so the strip reads like the
     * old navigation.
     */
    pages: [
      { key: 'deployments', path: 'deployments', titleKey: 'workloads.deployments.title', status: 'ready' },
      { key: 'statefulsets', path: 'statefulsets', titleKey: 'workloads.statefulsets.title', status: 'ready' },
      { key: 'daemonsets', path: 'daemonsets', titleKey: 'workloads.daemonsets.title', status: 'ready' },
      { key: 'jobs', path: 'jobs', titleKey: 'workloads.jobs.title', status: 'ready' },
      { key: 'cronjobs', path: 'cronjobs', titleKey: 'workloads.cronjobs.title', status: 'ready' },
      { key: 'pods', path: 'pods', titleKey: 'workloads.pods.title', status: 'ready' },
      { key: 'services', path: 'services', titleKey: 'workloads.services.title', status: 'ready' },
      { key: 'ingresses', path: 'ingresses', titleKey: 'workloads.ingresses.title', status: 'ready' },
      { key: 'grayrelease', path: 'grayrelease', titleKey: 'grayRelease.title', status: 'ready' },
      { key: 'applications', path: 'applications', titleKey: 'installedApps.projectTitle', status: 'ready' },
    ],
  },
  {
    /*
     * 项目级 DevOps 工具页：老 console 的 /:namespace/s2ibuilders（镜像构建器）。
     */
    key: 'devops-project',
    scope: 'project',
    titleKey: 'devopsProject.title',
    icon: 'terminal',
    defaultPage: 's2ibuilder',
    pages: [
      { key: 's2ibuilder', path: 's2ibuilder', titleKey: 'devopsProject.s2ibuilder.title', status: 'ready' },
    ],
  },
  {
    key: 'storage',
    scope: 'project',
    titleKey: 'nav.groupStorage',
    icon: 'database',
    defaultPage: 'persistentvolumeclaims',
    pages: [
      { key: 'persistentvolumeclaims', path: 'persistentvolumeclaims', titleKey: 'storage.volumes.title', status: 'ready' },
      { key: 'volumesnapshots', path: 'volumesnapshots', titleKey: 'storage.snapshots.title', status: 'ready' },
    ],
  },
  {
    key: 'monitoring',
    scope: 'project',
    titleKey: 'nav.groupMonitoring',
    icon: 'monitor',
    defaultPage: 'alerts',
    pages: [
      { key: 'alerts', path: 'alerts', titleKey: 'monitoring.alerts.title', status: 'ready' },
      { key: 'alertingrules', path: 'alertingrules', titleKey: 'monitoring.rules.title', status: 'ready' },
      { key: 'custom-monitoring', path: 'custom-monitoring', titleKey: 'customMonitoring.title', status: 'ready' },
    ],
  },
  {
    key: 'settings',
    scope: 'project',
    titleKey: 'nav.groupSettings',
    icon: 'cogwheel',
    defaultPage: 'baseinfo',
    pages: [
      // 基本信息 first: the old console lists it before the access-control pages.
      { key: 'baseinfo', path: 'baseinfo', titleKey: 'settings.baseInfo.title', status: 'ready' },
      { key: 'roles', path: 'roles', titleKey: 'settings.roles.title', status: 'ready' },
      { key: 'members', path: 'members', titleKey: 'settings.members.title', status: 'ready' },
      { key: 'networkpolicies', path: 'networkpolicies', titleKey: 'settings.network.title', status: 'ready' },
      { key: 'gateways', path: 'gateways', titleKey: 'settings.gateway.title', status: 'ready' },
      { key: 'log-collections', path: 'log-collections', titleKey: 'logCollection.title', status: 'ready' },
    ],
  },
  {
    key: 'cluster-management',
    scope: 'cluster',
    titleKey: 'nav.groupCluster',
    icon: 'cluster',
    defaultPage: 'overview',
    /*
     * Cluster-scoped: the pages sit under `/kube-frontend/clusters/<id>/…` with no
     * workspace and no project. The old console puts them in 集群管理, reached from
     * the platform switcher rather than from inside a project.
     *
     * **This order is the menu order.** `AppShell` emits groups in order of first
     * appearance and pages in list order, so a reader looking for 存储 finds it in the
     * same place in the sidebar as in this array. Regrouping is therefore an edit here,
     * not in the shell.
     *
     * Three groups are **tabs, not rows**: 应用负载 (three controllers), 任务 (two) and
     * 卷快照 (three). The menu shows one entry each and the page renders the strip —
     * twelve sibling rows under 项目与负载/存储 would be a wall of near-identical names
     * ("部署 / 有状态副本集 / 守护进程集") where the reader is choosing a *view*, not a
     * destination.
     */
    pages: [
      // Overview is the landing page, as it is in the old console: the first question
      // about a cluster is "what is it and is anything wrong", not "list its nodes".
      { key: 'overview', path: 'overview', titleKey: 'cluster.overview.title', status: 'ready' },

      // 算力资源: the three inventories an operator opens first.
      { key: 'nodes', path: 'nodes', titleKey: 'cluster.nodes.title', status: 'ready', groupKey: 'cluster.nav.groupCompute' },
      { key: 'gpus', path: 'gpus', titleKey: 'cluster.gpu.title', status: 'ready', groupKey: 'cluster.nav.groupCompute' },
      { key: 'edgenodes', path: 'edgenodes', titleKey: 'cluster.edgeNodes.title', status: 'ready', groupKey: 'cluster.nav.groupCompute' },

      // 监控告警: current state, then trends, then the alerts those trends produce.
      { key: 'monitor', path: 'monitor', titleKey: 'cluster.monitor.title', status: 'ready', groupKey: 'nav.groupMonitoring' },
      // Trends over time come from the monitoring API's range query, a different read
      // from the current-value panel on the overview.
      { key: 'gpu-resource', path: 'gpu-resource', titleKey: 'cluster.gpuResource.title', status: 'ready', groupKey: 'nav.groupMonitoring' },
      { key: 'monitor-resource', path: 'monitor-resource', titleKey: 'cluster.resourceMonitor.title', status: 'ready', groupKey: 'nav.groupMonitoring' },
      { key: 'alerting-messages', path: 'alerting-messages', titleKey: 'cluster.alerting.messages.title', status: 'ready', groupKey: 'nav.groupMonitoring' },
      { key: 'alerting-policies', path: 'alerting-policies', titleKey: 'cluster.alerting.policies.title', status: 'ready', groupKey: 'nav.groupMonitoring' },
      { key: 'custom-monitoring', path: 'custom-monitoring', titleKey: 'customMonitoring.title', status: 'ready', groupKey: 'nav.groupMonitoring' },

      // 日志与审计: what happened, then what it cost. 资源事件 and 资源消费 are neither
      // logs nor audit records, but they are the same kind of question ("why did this
      // happen / where did the quota go"), and the old console buries them under 监控.
      { key: 'logs', path: 'logs', titleKey: 'search.logs.title', status: 'ready', groupKey: 'cluster.nav.groupLogsAudit' },
      { key: 'events', path: 'events', titleKey: 'cluster.events.title', status: 'ready', groupKey: 'cluster.nav.groupLogsAudit' },
      { key: 'bill', path: 'bill', titleKey: 'bill.title', status: 'ready', groupKey: 'cluster.nav.groupLogsAudit' },
      { key: 'audit-logs', path: 'audit-logs', titleKey: 'search.audit.title', status: 'ready', groupKey: 'cluster.nav.groupLogsAudit' },

      // 项目与负载: the namespace is the unit, then the objects inside it.
      { key: 'namespaces', path: 'namespaces', titleKey: 'cluster.projects.title', navKey: 'cluster.nav.namespaces', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads' },
      { key: 'pods', path: 'pods', titleKey: 'cluster.workloads.pods.title', navKey: 'cluster.nav.pods', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads' },
      { key: 'deployments', path: 'deployments', titleKey: 'cluster.workloads.deployments.title', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads', tabGroupKey: 'cluster.nav.tabWorkloads' },
      { key: 'statefulsets', path: 'statefulsets', titleKey: 'cluster.workloads.statefulsets.title', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads', tabGroupKey: 'cluster.nav.tabWorkloads' },
      { key: 'daemonsets', path: 'daemonsets', titleKey: 'cluster.workloads.daemonsets.title', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads', tabGroupKey: 'cluster.nav.tabWorkloads' },
      { key: 'jobs', path: 'jobs', titleKey: 'cluster.workloads.jobs.title', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads', tabGroupKey: 'cluster.nav.tabJobs' },
      { key: 'cronjobs', path: 'cronjobs', titleKey: 'cluster.workloads.cronjobs.title', status: 'ready', groupKey: 'cluster.nav.groupProjectsWorkloads', tabGroupKey: 'cluster.nav.tabJobs' },

      // 配置: namespace objects, listed across projects (DEC-04 in the design doc).
      { key: 'configmaps', path: 'configmaps', titleKey: 'cluster.config.configmaps.title', navKey: 'cluster.nav.configmaps', status: 'ready', groupKey: 'cluster.nav.groupConfig' },
      { key: 'secrets', path: 'secrets', titleKey: 'cluster.config.secrets.title', navKey: 'cluster.nav.secrets', status: 'ready', groupKey: 'cluster.nav.groupConfig' },
      { key: 'serviceaccounts', path: 'serviceaccounts', titleKey: 'cluster.config.serviceaccounts.title', status: 'ready', groupKey: 'cluster.nav.groupConfig' },

      // CRDs sit at the top level: they are the cluster's extension surface, not a
      // member of any of the resource groups below, and one row does not need a group.
      { key: 'custom-resources', path: 'custom-resources', titleKey: 'cluster.customResources.title', navKey: 'cluster.nav.customResources', status: 'ready' },

      // 存储: claims → volumes → classes, then the snapshots taken of them.
      { key: 'persistentvolumeclaims', path: 'persistentvolumeclaims', titleKey: 'cluster.pvc.title', navKey: 'cluster.nav.pvc', status: 'ready', groupKey: 'nav.groupStorage' },
      { key: 'persistentvolumes', path: 'persistentvolumes', titleKey: 'cluster.persistentVolumes.title', navKey: 'cluster.nav.pv', status: 'ready', groupKey: 'nav.groupStorage' },
      { key: 'storageclasses', path: 'storageclasses', titleKey: 'cluster.storageClasses.title', status: 'ready', groupKey: 'nav.groupStorage' },
      { key: 'volume-snapshots', path: 'volume-snapshots', titleKey: 'storage.snapshots.title', navKey: 'cluster.nav.snapshots', tabLabelKey: 'cluster.snapshots.title', status: 'ready', groupKey: 'nav.groupStorage', tabGroupKey: 'cluster.nav.tabSnapshots' },
      { key: 'volume-snapshot-classes', path: 'volume-snapshot-classes', titleKey: 'storage.snapshotClasses.title', navKey: 'cluster.nav.snapshotClasses', tabLabelKey: 'cluster.snapshotClasses.title', status: 'ready', groupKey: 'nav.groupStorage', tabGroupKey: 'cluster.nav.tabSnapshots' },
      { key: 'volume-snapshot-content', path: 'volume-snapshot-content', titleKey: 'cluster.snapshotContent.title', status: 'ready', groupKey: 'nav.groupStorage', tabGroupKey: 'cluster.nav.tabSnapshots' },
      { key: 'juicefs-storage', path: 'juicefs-storage', titleKey: 'cluster.juicefs.title', status: 'ready', groupKey: 'nav.groupStorage' },

      // 网络与入口: how traffic reaches the cluster, then how it is fenced.
      { key: 'services', path: 'services', titleKey: 'cluster.workloads.services.title', status: 'ready', groupKey: 'cluster.nav.groupNetwork' },
      { key: 'ingresses', path: 'ingresses', titleKey: 'cluster.workloads.ingresses.title', navKey: 'cluster.nav.ingresses', status: 'ready', groupKey: 'cluster.nav.groupNetwork' },
      { key: 'gateways', path: 'gateways', titleKey: 'cluster.clusterGateways.title', status: 'ready', groupKey: 'cluster.nav.groupNetwork' },
      { key: 'networkpolicies', path: 'networkpolicies', titleKey: 'cluster.network.policies.title', status: 'ready', groupKey: 'cluster.nav.groupNetwork' },
      { key: 'ippools', path: 'ippools', titleKey: 'cluster.network.ipPools.title', status: 'ready', groupKey: 'cluster.nav.groupNetwork' },

      // 集群管理: the cluster's own record and who may touch it. Editable cluster
      // attributes come first — only the description is writable, the rest of the
      // object is owned by the installer, and a console that edited it would disagree
      // with the thing that actually configures the cluster.
      { key: 'settings', path: 'settings', titleKey: 'cluster.settings.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },
      { key: 'components', path: 'components', titleKey: 'cluster.components.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },
      { key: 'visibility', path: 'visibility', titleKey: 'cluster.visibility.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },
      { key: 'members', path: 'members', titleKey: 'cluster.members.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },
      { key: 'roles', path: 'roles', titleKey: 'cluster.roles.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },
      { key: 'log-collections', path: 'log-collections', titleKey: 'cluster.logCollections.title', status: 'ready', groupKey: 'cluster.nav.groupSettings' },

      // Reachable from 集群概览's shortcut and the header toolbox; not a menu row.
      { key: 'kubectl', path: 'kubectl', titleKey: 'kubectl.title', status: 'ready', hidden: true },
    ],
  },
  {
    key: 'access',
    scope: 'platform',
    titleKey: 'nav.groupAccess',
    icon: 'key',
    defaultPage: 'users',
    /*
     * Platform scope: no workspace, no cluster, no project. These are the platform's
     * own records, so the area renders under `/kube-frontend/access/…`.
     * `defaultPage` is what `/kube-frontend/access` redirects to (see the access
     * index route); keep it in sync with that `beforeLoad` target.
     */
    pages: [
      { key: 'users', path: 'users', titleKey: 'platform.users.title', status: 'ready' },
      { key: 'clusterroles', path: 'clusterroles', titleKey: 'platform.roles.title', status: 'ready' },
      { key: 'workspaces', path: 'workspaces', titleKey: 'platform.workspaces.title', status: 'ready' },
    ],
  },
  {
    /*
     * 联邦项目：多集群联邦作用域。2026-11-15 组件开启后进入迁移范围；先登记入口，
     * 页面按区域分批交付（见计划 §3.0）。
     */
    key: 'federated-projects',
    scope: 'workspace',
    titleKey: 'fedprojects.title',
    icon: 'cluster',
    defaultPage: 'federatedprojects',
    pages: [
      { key: 'federatedprojects', path: 'federatedprojects', titleKey: 'fedprojects.list.title', status: 'ready' },
    ],
  },
  /*
   * DevOps 工程（`/clusters/<cluster>/devops`）**不在集群菜单里**：2026-11-26 的菜单重排
   * 决定集群侧栏只列集群自身的资源与运维页面，DevOps 工程属于项目/租户侧的交付流水线。
   * 页面与路由保留（书签与组件页跳转仍可用），只是不再有侧栏入口，所以这里没有登记。
   * 重新加回时，登记一条 `scope: 'cluster'` 的 area 即可，菜单会自动出现。
   */
  {
    /*
     * 租户(企业空间)应用仓库：老 console 的 /:workspace/apps 与 /:workspace/repos。openpitrix 已开启，
     * 仓库接口 /kapis/openpitrix.io/v1/workspaces/<ws>/repos 返回真实数据。
     */
    key: 'app-repos',
    scope: 'workspace',
    titleKey: 'appRepos.title',
    icon: 'openpitrix',
    defaultPage: 'repos',
    pages: [
      { key: 'repos', path: 'repos', titleKey: 'appRepos.repos.title', status: 'ready' },
      { key: 'apps', path: 'apps', titleKey: 'appRepos.apps.title', status: 'ready' },
      // 已安装应用：跨项目汇总的 release 列表（/workspaces/<ws>/applications），是安装结果的回读入口。
      { key: 'apps/instances', path: 'apps/instances', titleKey: 'installedApps.title', status: 'ready' },
    ],
  },
  {
    key: 'app-store',
    scope: 'platform',
    titleKey: 'admin.appsManage',
    icon: 'openpitrix',
    defaultPage: 'store',
    pages: [
      { key: 'store', path: 'store', titleKey: 'store.manage.apps', status: 'ready' },
      { key: 'categories', path: 'categories', titleKey: 'store.manage.categories', status: 'ready' },
      { key: 'reviews', path: 'reviews', titleKey: 'store.manage.reviews', status: 'ready' },
    ],
  },
  {
    key: 'platform-settings',
    scope: 'platform',
    titleKey: 'nav.groupPlatformSettings',
    icon: 'cogwheel',
    defaultPage: 'info',
    pages: [
      { key: 'info', path: 'info', titleKey: 'platform.settings.info', status: 'ready' },
      { key: 'third-login', path: 'third-login', titleKey: 'thirdLogin.title', status: 'ready' },
      // 通知渠道是一个页面一个渠道，与老 console 一致（notification-configuration 的五个页签）。
      { key: 'mail', path: 'mail', titleKey: 'mail.title', status: 'ready' },
      { key: 'dingtalk', path: 'dingtalk', titleKey: 'channel.dingtalk.title', status: 'ready' },
      { key: 'wecom', path: 'wecom', titleKey: 'channel.wecom.title', status: 'ready' },
      { key: 'slack', path: 'slack', titleKey: 'channel.slack.title', status: 'ready' },
      { key: 'webhook', path: 'webhook', titleKey: 'channel.webhook.title', status: 'ready' },
      { key: 'feishu', path: 'feishu', titleKey: 'channel.feishu.title', status: 'ready' },
    ],
  },
] as const;

/** Areas of one scope. */
export function areasFor(scope: AreaScope): readonly Area[] {
  return AREAS.filter((area) => area.scope === scope);
}

/** Every page of an area, flattened, in tab order. */
export function areaPages(area: Area): readonly AreaPage[] {
  if (area.pages) return area.pages;
  return (area.sections ?? []).flatMap((section) => section.pages);
}

/** The page whose route segment is `segment`, if the area has one. */
export function findPage(area: Area, segment: string): AreaPage | undefined {
  return areaPages(area).find((page) => page.key === segment);
}

/** The area a page segment belongs to, within a scope. */
export function areaOfPage(scope: AreaScope, segment: string): Area | undefined {
  return areasFor(scope).find((area) => findPage(area, segment) !== undefined);
}

/**
 * The tabs of one tab group, in registry order.
 *
 * A tab group is the middle ground between a flat menu and a third level: 应用负载
 * is one sidebar row whose page renders 部署 / 有状态副本集 / 守护进程集 as a strip.
 * Returns an empty list for a page that is not part of one, so a caller can render
 * the strip unconditionally.
 */
export function tabPages(area: Area, page: AreaPage | undefined): readonly AreaPage[] {
  if (!page?.tabGroupKey) return [];
  return areaPages(area).filter((candidate) => candidate.tabGroupKey === page.tabGroupKey);
}

/**
 * The menu entry a page belongs to: its tab group's first page, or itself.
 *
 * The sidebar has one row per tab group, and that row has to be a real link (a
 * group heading is a `<button>`, which cannot be middle-clicked or opened in a new
 * tab). So the row points at the group's first tab and is highlighted while any of
 * the group's tabs is open.
 */
export function menuEntryOf(area: Area, page: AreaPage): AreaPage {
  const tabs = tabPages(area, page);
  return tabs[0] ?? page;
}

/**
 * Path of a page inside a scope, for building links.
 *
 * **No area segment in the URL.** Pages keep the old console's paths exactly
 * (`/kube-frontend/<workspace>/clusters/<cluster>/projects/<namespace>/configmaps`),
 * so a bookmark from the old console maps onto the new one by prefixing
 * `/kube-frontend`, nothing else. The area is a navigation concept: it decides
 * which group a page belongs to and which tabs its breadcrumb shows, not where
 * the page lives.
 *
 * `scopeRoot` carries the route's own parameters, which is why it is passed in
 * rather than built here: that keeps the registry a plain data table a test can
 * enumerate without a router.
 */
export function pageHref(scopeRoot: string, page: AreaPage): string {
  const root = scopeRoot.replace(/\/+$/, '');
  return `${root}/${page.path}`.replace(/\/{2,}/g, '/');
}
