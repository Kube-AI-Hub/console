from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

PODS = "/kapis/resources.kubesphere.io/v1alpha3/pods"

STATES = ("Waiting", "Running", "Completed", "Error")


def _total(ui, path: str) -> int:
    code, body = ui.api.request("GET", path)
    assert code == 200, f"读取总数失败：{code}"
    return int(body.get("totalItems") or 0)


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_07(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-07 项目范围筛选。"""
    ui = cluster_management_page
    assert ui.api is not None

    cluster_total = _total(ui, f"{PODS}?limit=1")
    if cluster_total == 0:
        pytest.skip("集群没有容器组")

    # Pick a project that actually has pods, so the assertion is about narrowing rather
    # than about an empty namespace.
    code, body = ui.api.request("GET", "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=50")
    assert code == 200
    project = ""
    for item in body.get("items") or []:
        candidate = (item.get("metadata") or {}).get("name") or ""
        if candidate and _total(ui, f"{PODS.replace('/pods', '')}/namespaces/{candidate}/pods?limit=1"):
            project = candidate
            break
    if not project:
        pytest.skip("没有带容器组的项目")

    project_total = _total(ui, f"{PODS.replace('/pods', '')}/namespaces/{project}/pods?limit=1")
    project_counts = {
        state: _total(ui, f"{PODS.replace('/pods', '')}/namespaces/{project}/pods?limit=1&status={state}")
        for state in STATES
    }

    ui.open_pods()
    surface = ui.surface("cluster-pods")
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

    # The project picker is a scope: it changes the namespace segment, not a query key.
    with ui.page.expect_response(
        lambda response: f"/namespaces/{project}/pods" in response.url and "limit=1" not in response.url,
        timeout=90_000,
    ) as captured:
        ui.pod_project_filter().click()
        ui.page.get_by_role("option", name=project, exact=False).first.click()
    assert captured.value.ok
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)

    rows = surface.locator("tbody tr[data-ai-row]")
    expect(rows).to_have_count(min(project_total, 20), timeout=60_000)

    # The band follows the scope: four numbers that add up to this project's pods.
    band = ui.pod_band()
    expect(band).to_contain_text(str(project_total), timeout=90_000)
    band_total = sum(project_counts.values())
    assert band_total == project_total, f"四项计数之和 {band_total} 与项目总数 {project_total} 不一致"
    screenshot(ui.page, "cluster-pods-project-scope")

    # Clearing restores the cross-project read.
    ui.page.locator('[data-ai-id="cluster-pods:filter:project:clear"]').first.click()
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)
    expect(rows).to_have_count(min(cluster_total, 20), timeout=60_000)
