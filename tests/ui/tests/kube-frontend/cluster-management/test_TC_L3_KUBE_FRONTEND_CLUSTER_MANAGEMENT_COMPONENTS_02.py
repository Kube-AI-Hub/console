from __future__ import annotations

import urllib.parse

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

COMPONENTS = "/kapis/resources.kubesphere.io/v1alpha3/components"


def _pods_by_selector(ui, namespace: str, selector: dict[str, str]) -> list[dict]:
    """The backend pods of one component, read the way the page reads them."""
    assert ui.api is not None
    pairs = ",".join(f"{key}={value}" for key, value in sorted(selector.items()))
    path = (
        f"/kapis/resources.kubesphere.io/v1alpha3/namespaces/{namespace}/pods"
        f"?labelSelector={urllib.parse.quote(pairs, safe='')}&limit=-1"
    )
    status, body = ui.api.request("GET", path)
    if status != 200:
        return []
    return body.get("items") or [] if isinstance(body, dict) else []


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENTS_02(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-02 后端按 Service 选择器读取。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", COMPONENTS)
    if status != 200:
        pytest.skip("无法读取系统组件")
    components = body if isinstance(body, list) else (body.get("items") or []) if isinstance(body, dict) else []
    if not components:
        pytest.skip("平台没有组件数据")

    # A component whose selector is not its name: this is the case the prefix rule lost.
    candidates = [
        c for c in components
        if (c.get("label") or {}) and c["name"] not in " ".join((c.get("label") or {}).values())
        and (c.get("totalBackends") or 0) > 0
    ]
    if not candidates:
        pytest.skip("没有 label 与名称不一致的组件，无法验证按选择器读取")

    # Every component's selector must find exactly as many pods as the backend counted.
    mismatched = []
    for component in components:
        selector = component.get("label") or {}
        if not selector:
            continue
        pods = _pods_by_selector(ui, component["namespace"], selector)
        if len(pods) != (component.get("totalBackends") or 0):
            mismatched.append((component["name"], len(pods), component.get("totalBackends")))
    assert not mismatched, f"按 label 读到的 Pod 数与 totalBackends 不一致: {mismatched[:5]}"

    component = candidates[0]
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/components/{component['name']}")
    detail = ui.page.locator('[data-ai-id="component-detail"]')
    expect(detail).to_be_visible(timeout=30_000)
    expect(detail).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    # The selector is shown, so a reader can see why these pods belong to this component.
    selector_cell = ui.page.locator('[data-ai-id="component-detail:selector"]')
    expect(selector_cell).to_be_visible()
    for key, value in (component.get("label") or {}).items():
        assert f"{key}={value}" in selector_cell.inner_text()

    # And the pods are listed even though their names do not start with the component's.
    pods = _pods_by_selector(ui, component["namespace"], component.get("label") or {})
    expect(ui.page.locator('[data-ai-id="component-pods"]')).to_be_visible(timeout=30_000)
    expect(ui.page.locator('[data-ai-id="component-pods"] [data-ai-row]')).to_have_count(len(pods))
    names = [pod["metadata"]["name"] for pod in pods]
    first_row = ui.page.locator('[data-ai-id="component-pods"] [data-ai-row]').first
    assert any(name in first_row.inner_text() for name in names), first_row.inner_text()

    screenshot(ui.page, "component-pods-by-selector")
