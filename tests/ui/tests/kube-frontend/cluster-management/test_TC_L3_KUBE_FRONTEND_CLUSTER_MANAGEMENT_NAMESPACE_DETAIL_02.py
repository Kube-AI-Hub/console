from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

CARDS = ("pods", "deployments", "statefulsets", "daemonsets", "jobs", "cronjobs", "volumes", "services", "routes")
QUOTA_KEYS = {
    "pods": "count/pods",
    "deployments": "count/deployments.apps",
    "statefulsets": "count/statefulsets.apps",
    "daemonsets": "count/daemonsets.apps",
    "jobs": "count/jobs.batch",
    "cronjobs": "count/cronjobs.batch",
    "volumes": "persistentvolumeclaims",
    "services": "count/services",
    "routes": "count/ingresses.extensions",
}


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _busy_project(ui) -> str:
    """A project with at least one pod, so the counts are not all zero."""
    for item in _read(ui, "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1").get("items") or []:
        name = str((item.get("metadata") or {}).get("name") or "")
        if not name:
            continue
        if _read(ui, f"/kapis/resources.kubesphere.io/v1alpha2/namespaces/{name}/quotas").get("data", {}).get("used", {}).get("count/pods", "0") != "0":
            return name
    pytest.skip("集群里没有运行容器组的项目，应用资源计数无从对账")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_02(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-02 概览 › 应用资源：计数与异常负载。"""
    ui = cluster_management_page
    namespace = _busy_project(ui)

    # The aggregate, not the ResourceQuota object: `spec.hard` only lists capped resources.
    aggregate = _read(ui, f"/kapis/resources.kubesphere.io/v1alpha2/namespaces/{namespace}/quotas").get("data") or {}
    used = aggregate.get("used") or {}
    hard = aggregate.get("hard") or {}

    status, abnormal_body = ui.api.request("GET", f"/kapis/resources.kubesphere.io/v1alpha2/namespaces/{namespace}/abnormalworkloads")
    abnormal = (abnormal_body or {}).get("data") if status == 200 and isinstance(abnormal_body, dict) else None

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{namespace}?tab=overview")
    expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
        "data-ai-state", "loading", timeout=120_000)

    for card in CARDS:
        cell = ui.page.locator(f'[data-ai-id="namespace-detail:resources:card:{card}"]').last
        expect(cell).to_be_visible(timeout=30_000)
        value = used.get(QUOTA_KEYS[card])
        if value is None:
            # A key the aggregate omits is unreported, never zero.
            expect(cell).to_contain_text("-")
        else:
            expect(cell).to_contain_text(value)
            if hard.get(QUOTA_KEYS[card]):
                expect(cell).to_contain_text(f"/ {hard[QUOTA_KEYS[card]]}")

    if abnormal is None:
        expect(ui.page.locator('[data-ai-id="namespace-detail:resources:abnormal-unavailable"]').last).to_be_visible()
        expect(ui.page.locator('[data-ai-id^="namespace-detail:resources:abnormal:"]')).to_have_count(0)
    else:
        for card, key in (("pods", "pods"), ("deployments", "deployments")):
            count = int(abnormal.get(key) or 0)
            badge = ui.page.locator(f'[data-ai-id="namespace-detail:resources:abnormal:{card}"]')
            if count > 0:
                expect(badge.last).to_have_text(str(count))
            else:
                expect(badge).to_have_count(0)

    screenshot(ui.page, "namespace-detail-application-resources")
