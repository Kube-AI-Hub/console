from __future__ import annotations

import uuid

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

NAMESPACE = "default"


def _create_pod(ui, name: str) -> None:
    body = {
        "apiVersion": "v1",
        "kind": "Pod",
        "metadata": {"name": name, "namespace": NAMESPACE, "labels": {"app": "tc-cluster-pods"}},
        "spec": {"containers": [{"name": "pause", "image": "registry.k8s.io/pause:3.9"}]},
    }
    code, payload = ui.api.request("POST", f"/api/v1/namespaces/{NAMESPACE}/pods", body)
    assert code in (200, 201), f"创建临时容器组失败：{code} {repr(payload)[:200]}"


def _delete_pod(ui, name: str) -> None:
    ui.api.request("DELETE", f"/api/v1/namespaces/{NAMESPACE}/pods/{name}")


def _exists(ui, name: str) -> bool:
    code, _ = ui.api.request("GET", f"/api/v1/namespaces/{NAMESPACE}/pods/{name}")
    return code == 200


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_08(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-08 行内编辑 YAML 与删除。"""
    ui = cluster_management_page
    assert ui.api is not None

    name = f"tc-cluster-pods-{uuid.uuid4().hex[:8]}"
    _create_pod(ui, name)
    try:
        ui.open_pods()
        surface = ui.surface("cluster-pods")
        expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

        # Sorted by create time, so the pod just created is on the first page.
        row = surface.locator(f'tbody tr[data-ai-row="{name}"]')
        expect(row).to_be_visible(timeout=60_000)

        # The old cluster list offers exactly these two, in this order.
        menu = row.locator('button[aria-label="更多操作"]')
        expect(menu).to_be_visible()
        menu.click()
        items = [text.strip() for text in ui.page.get_by_role("menuitem").all_inner_texts() if text.strip()]
        assert items == ["编辑 YAML", "删除"], items
        screenshot(ui.page, "cluster-pods-row-menu")

        # 编辑 YAML opens on this object, with its name locked.
        ui.page.get_by_role("menuitem", name="编辑 YAML").click()
        submit = ui.page.locator('[data-ai-id="yaml:submit"]')
        expect(submit).to_be_visible(timeout=60_000)
        document = ui.page.locator('.cm-content').first.inner_text()
        assert f"name: {name}" in document, document[:300]
        ui.page.get_by_role("button", name="取消").click()
        expect(submit).to_be_hidden(timeout=30_000)

        # 删除 writes to the row's own namespace, which is what makes it work from a
        # cluster-wide list (the page has no namespace of its own).
        menu.click()
        with ui.page.expect_request(
            lambda request: request.method == "DELETE"
            and f"/namespaces/{NAMESPACE}/pods/{name}" in request.url,
            timeout=60_000,
        ):
            ui.page.get_by_role("menuitem", name="删除").click()
            ui.page.locator('[data-ai-id="pods:delete-input"]').fill(name)
            ui.page.locator('[data-ai-id="pods:delete-confirm"]').click()

        expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)
        expect(row).to_have_count(0, timeout=60_000)
        assert not _exists(ui, name), "删除后对象仍然存在"
    finally:
        if _exists(ui, name):
            _delete_pod(ui, name)
