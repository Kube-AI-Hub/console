from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def _unique(prefix: str) -> str:
    return f"{prefix}-{int(time.time()) % 100000}"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_06(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-06 项目列表：创建项目。"""

    ui = cluster_management_page
    assert ui.api is not None
    name = _unique("zz-e2e-create")

    ui.open("namespaces")
    ui.wait_ready("namespaces")
    surface = ui.surface("namespaces")

    create = surface.locator('[data-ai-id="projects:create"]')
    expect(create).to_be_visible(timeout=30_000)
    create.click()

    # Exactly three fields: the cluster page passes a cluster (so the picker is hidden)
    # and no workspace (so there is none). Anything else is a field the old page never had.
    expect(ui.page.locator("#ai-field-name")).to_be_visible(timeout=10_000)
    expect(ui.page.locator("#ai-field-alias")).to_be_visible()
    expect(ui.page.locator("#ai-field-description")).to_be_visible()
    assert ui.page.locator("#ai-field-cluster").count() == 0
    assert ui.page.locator("#ai-field-workspace").count() == 0

    def submit() -> None:
        ui.page.get_by_role("button", name="创建", exact=True).last.click()

    # A reserved prefix is refused locally, with its own message.
    ui.page.locator("#ai-field-name").fill("kube-e2e-bad")
    submit()
    expect(ui.page.locator('[role="alert"]').first).to_be_visible(timeout=10_000)

    ui.page.locator("#ai-field-name").fill(name)
    ui.page.locator("#ai-field-alias").fill("E2E创建")
    ui.page.locator("#ai-field-description").fill("由用例创建，结束会删除")
    submit()

    try:
        # The write goes to /api/v1, not kapis (which answers 405 to POST).
        status = 0
        for _ in range(40):
            status, _body = ui.api.request("GET", f"/api/v1/namespaces/{name}")
            if status == 200:
                break
            ui.page.wait_for_timeout(1000)
        assert status == 200, f"{name} 未创建"

        _status, obj = ui.api.request("GET", f"/api/v1/namespaces/{name}")
        annotations = ((obj or {}).get("metadata") or {}).get("annotations") or {}
        labels = ((obj or {}).get("metadata") or {}).get("labels") or {}
        assert annotations.get("kubesphere.io/alias-name") == "E2E创建", annotations
        # The cluster page creates an unassigned project, so it lands on 用户项目.
        assert "kubesphere.io/workspace" not in labels, labels

        ui.page.wait_for_timeout(2000)
        row = surface.locator(f'[data-ai-row="{name}"]')
        for _ in range(20):
            if row.count():
                break
            ui.page.wait_for_timeout(1000)
        expect(row).to_have_count(1)
        # Name cell is 别名(名称), the old console's getDisplayNameNew.
        expect(surface.locator(f'[data-ai-id="projects:link:{name}"]')).to_have_text(f"E2E创建({name})")

        # The system tab has no create entry (old page: onCreate null for system).
        ui.page.locator('[data-ai-id="namespaces:type:system"]').click()
        expect(ui.page.locator('[data-ai-id="projects:create"]')).to_have_count(0)
        screenshot(ui.page, "cluster-project-create")
    finally:
        ui.api.request("DELETE", f"/api/v1/namespaces/{name}")
