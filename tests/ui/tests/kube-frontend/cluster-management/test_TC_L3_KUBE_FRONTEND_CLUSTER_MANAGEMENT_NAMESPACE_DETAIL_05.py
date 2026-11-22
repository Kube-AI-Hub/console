from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

CLUSTER_GATEWAY = "kubesphere-router-kubesphere-system"


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _project(ui) -> str:
    for item in _read(ui, "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1").get("items") or []:
        name = str((item.get("metadata") or {}).get("name") or "")
        if name and (item.get("metadata") or {}).get("labels", {}).get("kubesphere.io/workspace"):
            return name
    pytest.skip("集群里没有带 kubesphere.io/workspace 标签的项目")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_05(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-05 网关页签（只读两卡）。"""
    ui = cluster_management_page
    namespace = _project(ui)

    gateways = _read(ui, "/kapis/gateway.kubesphere.io/v1alpha1/namespaces/kubesphere-controls-system/gateways")
    cluster_gateway = next(
        (row for row in gateways.get("items") or [] if (row.get("metadata") or {}).get("name") == CLUSTER_GATEWAY),
        None,
    )

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{namespace}?tab=gateway")
    expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
        "data-ai-state", "loading", timeout=120_000)

    if cluster_gateway is not None:
        card = ui.page.locator('[data-ai-id="namespace-detail:gateway:cluster"]').last
        expect(card).to_be_visible(timeout=60_000)
        expect(ui.page.locator('[data-ai-id="namespace-detail:gateway:cluster-name"]').last).to_have_text(CLUSTER_GATEWAY)
        expect(ui.page.locator('[data-ai-id="namespace-detail:gateway:cluster-detail"]').last).to_be_visible()

    # Either the project has a gateway or the tab explains how to get one — never a blank panel.
    project_card = ui.page.locator('[data-ai-id="namespace-detail:gateway:project"]')
    empty_card = ui.page.locator('[data-ai-id="namespace-detail:gateway:empty"]')
    assert project_card.count() + empty_card.count() > 0, "网关页签既没有项目网关也没有空态"
    if project_card.count():
        for handle in ("name", "type", "address", "node-ports", "replicas", "tracing", "creator", "created-at"):
            expect(ui.page.locator(f'[data-ai-id="namespace-detail:gateway:{handle}"]').last).to_be_visible()
    else:
        expect(empty_card.last).to_be_visible()

    # Read-only: the write lives on the project settings page, so no create/edit/delete here.
    body = ui.page.locator('[data-ai-id="namespace-detail:gateway"]').last.inner_text()
    for forbidden in ("启用网关", "编辑", "删除"):
        assert forbidden not in body, f"网关页签出现了写入口：{forbidden}"

    screenshot(ui.page, "namespace-detail-gateway")
