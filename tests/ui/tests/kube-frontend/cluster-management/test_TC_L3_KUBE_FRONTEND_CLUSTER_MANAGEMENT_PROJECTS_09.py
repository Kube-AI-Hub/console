from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def _unique(prefix: str) -> str:
    return f"{prefix}-{int(time.time()) % 100000}"


def _create_project(api, name: str) -> None:
    status, body = api.request(
        "POST",
        "/api/v1/namespaces",
        {"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": name}},
    )
    assert status in (200, 201), (status, body)


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_09(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-09 项目列表：批量删除。"""

    ui = cluster_management_page
    assert ui.api is not None
    first = _unique("zz-e2e-bulk-a")
    second = _unique("zz-e2e-bulk-b")
    created: list[str] = []

    try:
        _create_project(ui.api, first)
        created.append(first)
        _create_project(ui.api, second)
        created.append(second)

        ui.open("namespaces")
        ui.wait_ready("namespaces")
        surface = ui.surface("namespaces")

        bulk = surface.locator('[data-ai-id="projects:bulk-delete"]')
        # Kept mounted: an absent control is indistinguishable from a missing feature.
        expect(bulk).to_be_visible(timeout=30_000)
        expect(bulk).to_be_disabled()

        # The two temporary projects are unassigned, so they are checkable.
        surface.locator(f'[data-ai-id="projects:select:{first}"]').click()
        expect(bulk).to_be_enabled()

        # A system-workspace project has no checkbox: the same predicate hides 删除.
        ui.page.locator('[data-ai-id="namespaces:type:system"]').click()
        expect(ui.page.locator('[data-ai-id="namespaces:type:system"]')).to_have_attribute("data-state", "active", timeout=30_000)
        for _ in range(20):
            if surface.locator("tbody tr").count():
                break
            ui.page.wait_for_timeout(1000)
        system_row = surface.locator("tbody tr").first
        expect(system_row.get_by_role("checkbox")).to_have_count(0)

        # Back to the user tab; switching clears the selection.
        ui.page.locator('[data-ai-id="namespaces:type:user"]').click()
        expect(ui.page.locator('[data-ai-id="namespaces:type:user"]')).to_have_attribute("data-state", "active", timeout=30_000)
        for _ in range(20):
            if surface.locator(f'[data-ai-id="projects:select:{first}"]').count():
                break
            ui.page.wait_for_timeout(1000)
        # The selection was cleared by the tab change, so the button is disabled again.
        expect(bulk).to_be_disabled()

        surface.locator(f'[data-ai-id="projects:select:{first}"]').click()
        surface.locator(f'[data-ai-id="projects:select:{second}"]').click()
        expect(bulk).to_be_enabled()
        bulk.click()

        dialog = ui.page.get_by_role("dialog")
        expect(dialog).to_be_visible(timeout=10_000)
        # The dialog lists the names it is about to delete.
        expect(dialog).to_contain_text(first)
        expect(dialog).to_contain_text(second)

        confirm = dialog.get_by_role("button", name="删除").last
        expect(confirm).to_be_disabled()

        field = dialog.locator("input").first
        # A count confirms the size of the selection, not which rows it holds.
        field.fill("2")
        expect(confirm).to_be_disabled()
        # Part of one of the selected names is enough.
        field.fill(first[:6])
        expect(confirm).to_be_enabled()
        confirm.click()

        # Sequential deletes: both namespaces go away.
        for name in (first, second):
            for _ in range(40):
                status, _body = ui.api.request("GET", f"/api/v1/namespaces/{name}")
                if status == 404:
                    break
                ui.page.wait_for_timeout(1000)
            assert status == 404, f"{name} 未被删除"
            created.remove(name)

        screenshot(ui.page, "cluster-project-bulk-delete")
    finally:
        for name in created:
            ui.api.request("DELETE", f"/api/v1/namespaces/{name}")
