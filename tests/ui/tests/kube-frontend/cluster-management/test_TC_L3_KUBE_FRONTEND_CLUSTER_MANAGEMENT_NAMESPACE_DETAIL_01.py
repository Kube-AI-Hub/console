from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

NAMESPACES = "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1"


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _pick_project(ui) -> tuple[str, str]:
    """(name, alias) of a readable project; the alias is what the sidebar title prints."""
    for item in _read(ui, NAMESPACES).get("items") or []:
        metadata = item.get("metadata") or {}
        name = str(metadata.get("name") or "")
        if not name or not (metadata.get("labels") or {}).get("kubesphere.io/workspace"):
            continue
        return name, str((metadata.get("annotations") or {}).get("kubesphere.io/alias-name") or "")
    pytest.skip("集群里没有带 kubesphere.io/workspace 标签的项目")


def _open(ui, tab: str | None = None) -> None:
    suffix = f"?tab={tab}" if tab else ""
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{_pick_project(ui)[0]}{suffix}")
    surface = ui.page.locator('[data-ai-id="namespace-detail:surface"]').last
    expect(surface).to_be_visible(timeout=60_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=120_000)
    assert surface.get_attribute("data-ai-state") == "ready"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_01(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-01 信息栏、四个页签与缺失项目。"""
    ui = cluster_management_page
    name, alias = _pick_project(ui)
    expected_title = f"{alias}({name})" if alias else name

    _open(ui)

    # Identity: the title is 别名(名称), and every attribute row is present.
    expect(ui.page.locator('[data-ai-id="namespace-detail:title"]').last).to_have_text(expected_title)
    for handle in ("status", "cluster", "workspace", "creator", "created-at", "labels"):
        expect(ui.page.locator(f'[data-ai-id="namespace-detail:{handle}"]').last).to_be_visible()

    # Four tabs, 概览 selected by default.
    for tab in ("overview", "pods", "gateway", "quota"):
        expect(ui.page.locator(f'[data-ai-id="namespace-detail:tab:{tab}"]').last).to_be_visible()
    expect(ui.page.locator('[data-ai-id="namespace-detail:tab:overview"]').last).to_have_attribute("data-state", "active")

    # The tab is in the URL, so a link can point at it and a refresh keeps it.
    ui.page.locator('[data-ai-id="namespace-detail:tab:pods"]').last.click()
    for _ in range(40):
        if "tab=pods" in ui.page.url:
            break
        ui.page.wait_for_timeout(250)
    assert "tab=pods" in ui.page.url, ui.page.url

    _open(ui, "pods")
    expect(ui.page.locator('[data-ai-id="namespace-detail:tab:pods"]').last).to_have_attribute("data-state", "active")

    # An unknown tab is ignored rather than opening a blank panel.
    _open(ui, "bogus")
    expect(ui.page.locator('[data-ai-id="namespace-detail:tab:overview"]').last).to_have_attribute("data-state", "active")

    screenshot(ui.page, "namespace-detail-tabs")

    # A project that no longer exists: 500 + not found, and no retry loop that cannot succeed.
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/tc-e2e-no-such-namespace")
    expect(ui.page.locator('[data-ai-id="namespace-detail:not-found"]').last).to_be_visible(timeout=60_000)
    expect(ui.page.locator('[data-ai-id="namespace-detail:retry"]')).to_have_count(0)
