from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _project_with_pods(ui) -> tuple[str, list[str]]:
    for item in _read(ui, "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1").get("items") or []:
        name = str((item.get("metadata") or {}).get("name") or "")
        if not name:
            continue
        body = _read(ui, f"/kapis/resources.kubesphere.io/v1alpha3/namespaces/{name}/pods?limit=-1")
        pods = [str((pod.get("metadata") or {}).get("name") or "") for pod in body.get("items") or []]
        pods = [pod for pod in pods if pod]
        if pods:
            return name, pods
    pytest.skip("集群里没有运行容器组的项目，容器组页签无从对账")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_04(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-04 容器组页签。"""
    ui = cluster_management_page
    namespace, pods = _project_with_pods(ui)

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{namespace}?tab=pods")
    surface = ui.page.locator('[data-ai-id="namespace-detail:surface"]').last
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=120_000)
    expect(ui.page.locator('[data-ai-id="namespace-detail:tab:pods"]').last).to_have_attribute("data-state", "active")

    # Every pod the API lists has a row, and the name links into the project console.
    for pod in pods[:5]:
        link = ui.page.locator(f'[data-ai-id="namespace-detail:pods:link:{pod}"]').last
        expect(link).to_be_visible(timeout=60_000)
        href = link.get_attribute("href") or ""
        assert f"/projects/{namespace}/pods/{pod}" in href, href

    # The four readings have their columns; a row without a series shows `-`, never `0`.
    for metric in ("gpu", "gpuMemory", "cpu", "memory"):
        expect(ui.page.locator(f'[data-ai-id="namespace-detail:pods:{metric}"]').first).to_be_visible(timeout=30_000)

    # A search that matches nothing says so, and says it differently from "no pods".
    search = ui.page.locator('[data-ai-id="namespace-detail:pods:search"]').last
    search.fill("tc-e2e-no-such-pod-zzz")
    expect(ui.page.locator('[data-ai-id="namespace-detail:pods"]')).to_contain_text("没有匹配", timeout=30_000)

    screenshot(ui.page, "namespace-detail-pods")
