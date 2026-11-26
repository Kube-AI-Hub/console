import { describe, expect, it } from 'vitest';
import { zh } from '@kube-ai-hub/locales';
import { buildClusterMenu } from '@/shell/AppShell';
import type { MenuNode } from '@kube-ai-hub/ui';

/**
 * 集群侧栏的形状.
 *
 * The menu is the product's table of contents: which pages exist, what they are
 * called, and which of them are one entry with tabs. That is exactly what a
 * refactor loses silently — a page still renders, it just stops being reachable —
 * so the tree is pinned here rather than left to the E2E suite, which needs a
 * cluster and a login to say the same thing.
 *
 * The assertions are about **shape**, not about the full text of every row: a
 * changed label is a copy decision, while a changed parent, order or key is a
 * navigation bug.
 */

/** The locale, as a translate function; the dictionary is the source of truth. */
function t(key: keyof typeof zh): string {
  return zh[key] ?? String(key);
}

function menu(options: { notReady?: boolean } = {}): MenuNode[] {
  return buildClusterMenu({
    cluster: 'host',
    notReady: options.notReady ?? false,
    ...(options.notReady ? { notReadyReason: zh['cluster.overview.notReady'] } : {}),
    t,
    onNavigate: () => undefined,
  });
}

/** `label` of every row at the top level, in order. */
function topLevel(nodes: MenuNode[]): string[] {
  return nodes.map((node) => String(node.label));
}

function childrenOf(nodes: MenuNode[], label: string): string[] {
  const group = nodes.find((node) => node.label === label);
  return (group?.children ?? []).map((child) => String(child.label));
}

function hrefOf(nodes: MenuNode[], label: string): string | undefined {
  const stack = [...nodes];
  while (stack.length) {
    const node = stack.shift() as MenuNode;
    if (node.label === label) return node.href;
    stack.push(...(node.children ?? []));
  }
  return undefined;
}

describe('cluster sidebar', () => {
  it('lists 概览 first, ungrouped, then the groups in the product order', () => {
    expect(topLevel(menu())).toEqual([
      zh['cluster.overview.title'],
      zh['cluster.nav.groupCompute'],
      zh['nav.groupMonitoring'],
      zh['cluster.nav.groupLogsAudit'],
      zh['cluster.nav.groupProjectsWorkloads'],
      zh['cluster.nav.groupConfig'],
      zh['cluster.nav.customResources'],
      zh['nav.groupStorage'],
      zh['cluster.nav.groupNetwork'],
      zh['cluster.nav.groupSettings'],
    ]);
  });

  it('groups 算力资源 as nodes, compute cards and edge nodes', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupCompute'])).toEqual([
      zh['cluster.nodes.title'],
      zh['cluster.gpu.title'],
      zh['cluster.edgeNodes.title'],
    ]);
  });

  it('groups 监控告警 as state, trends, then alerts', () => {
    expect(childrenOf(menu(), zh['nav.groupMonitoring'])).toEqual([
      zh['cluster.monitor.title'],
      zh['cluster.gpuResource.title'],
      zh['cluster.resourceMonitor.title'],
      zh['cluster.alerting.messages.title'],
      zh['cluster.alerting.policies.title'],
      zh['customMonitoring.title'],
    ]);
  });

  it('groups 日志与审计 as logs, events, cost and audit', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupLogsAudit'])).toEqual([
      zh['search.logs.title'],
      zh['cluster.events.title'],
      zh['bill.title'],
      zh['search.audit.title'],
    ]);
  });

  it('groups 项目与负载, with 应用负载 and 任务 as one row each', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupProjectsWorkloads'])).toEqual([
      zh['cluster.nav.namespaces'],
      zh['cluster.nav.pods'],
      // One row per tab group: the three controllers and the two job kinds are tabs
      // inside these two pages, not twelve sibling entries.
      zh['cluster.nav.tabWorkloads'],
      zh['cluster.nav.tabJobs'],
    ]);
  });

  it('groups 配置, naming the Kubernetes kind after the product word', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupConfig'])).toEqual([
      zh['cluster.nav.configmaps'],
      zh['cluster.nav.secrets'],
      zh['cluster.config.serviceaccounts.title'],
    ]);
  });

  it('groups 存储, with 卷快照 as one row', () => {
    expect(childrenOf(menu(), zh['nav.groupStorage'])).toEqual([
      zh['cluster.nav.pvc'],
      zh['cluster.nav.pv'],
      zh['cluster.storageClasses.title'],
      zh['cluster.nav.tabSnapshots'],
      zh['cluster.juicefs.title'],
    ]);
  });

  it('groups 网络与入口 as services, ingress, gateways, policies and pools', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupNetwork'])).toEqual([
      zh['cluster.workloads.services.title'],
      zh['cluster.nav.ingresses'],
      zh['cluster.clusterGateways.title'],
      zh['cluster.network.policies.title'],
      zh['cluster.network.ipPools.title'],
    ]);
  });

  it('groups 集群管理 as identity, components, visibility, members, roles, log collection', () => {
    expect(childrenOf(menu(), zh['cluster.nav.groupSettings'])).toEqual([
      zh['cluster.settings.title'],
      zh['cluster.components.title'],
      zh['cluster.visibility.title'],
      zh['cluster.members.title'],
      zh['cluster.roles.title'],
      zh['cluster.logCollections.title'],
    ]);
  });

  it('keeps CRD at the top level, between 配置 and 存储', () => {
    const labels = topLevel(menu());
    const crd = labels.indexOf(zh['cluster.nav.customResources']);
    expect(crd).toBeGreaterThan(labels.indexOf(zh['cluster.nav.groupConfig']));
    expect(crd).toBeLessThan(labels.indexOf(zh['nav.groupStorage']));
  });

  it('has no sidebar row for kubectl or DevOps', () => {
    const flat: string[] = [];
    const walk = (nodes: MenuNode[]): void => {
      for (const node of nodes) {
        flat.push(String(node.label));
        walk(node.children ?? []);
      }
    };
    walk(menu());
    expect(flat).not.toContain(zh['kubectl.title']);
    expect(flat).not.toContain(zh['devops.title']);
  });

  it('points each tab group at its first tab, so the row is a real link', () => {
    expect(hrefOf(menu(), zh['cluster.nav.tabWorkloads'])).toBe('/kube-frontend/clusters/host/deployments');
    expect(hrefOf(menu(), zh['cluster.nav.tabJobs'])).toBe('/kube-frontend/clusters/host/jobs');
    expect(hrefOf(menu(), zh['cluster.nav.tabSnapshots'])).toBe('/kube-frontend/clusters/host/volume-snapshots');
  });

  it('keys a tab group row by the group, so every tab lights the same row', () => {
    const workloadRow = menu()
      .flatMap((node) => node.children ?? [])
      .find((node) => node.label === zh['cluster.nav.tabWorkloads']);
    expect(workloadRow?.key).toBe('cluster:tabgroup:cluster.nav.tabWorkloads');
  });

  it('disables everything but 概览 on a cluster that has not joined', () => {
    const nodes = menu({ notReady: true });
    expect(nodes[0]?.disabled).toBeUndefined();
    const rest = nodes.slice(1).flatMap((node) => node.children ?? []);
    expect(rest.length).toBeGreaterThan(0);
    for (const row of rest) {
      expect(row.disabled).toBe(true);
      expect(row.title).toBe(zh['cluster.overview.notReady']);
    }
  });
});
