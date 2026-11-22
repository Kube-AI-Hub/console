import type { LocaleKey } from '@kube-ai-hub/locales';

/**
 * A component's own description, keyed by its Service name.
 *
 * The old console derived the key from the name — `ks-apiserver` → `KS_APISERVER_DESC`
 * — and showed it under the component's title on both the card and the detail page. The
 * components endpoint has no description field, so this is UI copy rather than data.
 *
 * Only names we actually describe appear here: a component without an entry shows no
 * description rather than a raw key, which is what the old page did too (`descText !==
 * descKey` guard). Adding a component means adding a key, not editing a table of
 * fallbacks.
 */
const DESCRIPTIONS: Readonly<Record<string, LocaleKey>> = {
  'ks-apiserver': 'component.desc.ks_apiserver',
  'ks-console': 'component.desc.ks_console',
  'ks-controller-manager': 'component.desc.ks_controller_manager',
  openldap: 'component.desc.openldap',
  tower: 'component.desc.tower',
  'kube-frontend': 'component.desc.kube_frontend',
  'mc-agent': 'component.desc.mc_agent',
  'ks-minio': 'component.desc.ks_minio',
  'ks-minio-svc': 'component.desc.ks_minio_svc',
  'juicefs-metadb': 'component.desc.juicefs_metadb',
  'juicefs-metadb-headless': 'component.desc.juicefs_metadb_headless',
  coredns: 'component.desc.coredns',
  'metrics-server': 'component.desc.metrics_server',
  'kube-scheduler-svc': 'component.desc.kube_scheduler_svc',
  'kube-controller-manager-svc': 'component.desc.kube_controller_manager_svc',
  'hami-scheduler': 'component.desc.hami_scheduler',
  'hami-gpu-agent': 'component.desc.hami_gpu_agent',
  'hami-mlu-exporter': 'component.desc.hami_mlu_exporter',
  'hami-device-plugin-monitor': 'component.desc.hami_device_plugin_monitor',
  'prometheus-k8s': 'component.desc.prometheus_k8s',
  'prometheus-operated': 'component.desc.prometheus_operated',
  'prometheus-operator': 'component.desc.prometheus_operator',
  'node-exporter': 'component.desc.node_exporter',
  'node-exporter-edge': 'component.desc.node_exporter_edge',
  'kube-state-metrics': 'component.desc.kube_state_metrics',
  'alertmanager-main': 'component.desc.alertmanager_main',
  'alertmanager-operated': 'component.desc.alertmanager_operated',
  'thanos-ruler-kubesphere': 'component.desc.thanos_ruler_kubesphere',
  'thanos-ruler-operated': 'component.desc.thanos_ruler_operated',
  'notification-manager-svc': 'component.desc.notification_manager_svc',
  'gpu-dcgm-exporter': 'component.desc.gpu_dcgm_exporter',
  'opensearch-cluster-master': 'component.desc.opensearch_cluster_master',
  'opensearch-cluster-data': 'component.desc.opensearch_cluster_data',
  'opensearch-dashboard-opensearch-dashboards': 'component.desc.opensearch_dashboard_opensearch_dashboards',
  'logsidecar-injector-admission': 'component.desc.logsidecar_injector_admission',
  'ks-events-admission': 'component.desc.ks_events_admission',
  'ks-events-ruler': 'component.desc.ks_events_ruler',
  'kube-auditing-webhook-svc': 'component.desc.kube_auditing_webhook_svc',
  'devops-apiserver': 'component.desc.devops_apiserver',
  'devops-jenkins': 'component.desc.devops_jenkins',
  'devops-jenkins-agent': 'component.desc.devops_jenkins_agent',
  'webhook-server-service': 'component.desc.webhook_server_service',
  's2ioperator-metrics-service': 'component.desc.s2ioperator_metrics_service',
  's2ioperator-trigger-service': 'component.desc.s2ioperator_trigger_service',
};

/** The description key for a component, or `undefined` when we have no copy for it. */
export function componentDescriptionKey(name: string): LocaleKey | undefined {
  return DESCRIPTIONS[name];
}
