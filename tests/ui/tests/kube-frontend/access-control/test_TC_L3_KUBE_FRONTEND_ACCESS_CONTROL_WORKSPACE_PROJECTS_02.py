from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

from helpers.api import ApiClient

pytestmark = pytest.mark.ui

NAMESPACES = "/kapis/resources.kubesphere.io/v1alpha3/namespaces"


def _workspace_with_projects(api) -> str:
    """A workspace that owns at least one project, so the list has rows to act on."""
    status, body = api.request(
        "GET", f"{NAMESPACES}?labelSelector=kubesphere.io/workspace&limit=-1", timeout=120
    )
    assert status == 200, (status, body)
    counts: dict[str, int] = {}
    for item in (body or {}).get("items") or []:
        name = ((item.get("metadata") or {}).get("labels") or {}).get("kubesphere.io/workspace")
        if name and name != "system-workspace":
            counts[name] = counts.get(name, 0) + 1
    if not counts:
        pytest.skip("没有带租户(企业空间)标签的项目")
    return max(counts, key=counts.get)


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_ACCESS_CONTROL_WORKSPACE_PROJECTS_02(
    page, ui_config, session_token, screenshot
):
    """TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-02 租户(企业空间)项目：行操作与创建。"""

    api = ApiClient(f"{ui_config.app.rstrip('/')}/kube-frontend", session_token)
    workspace = _workspace_with_projects(api)
    base = ui_config.app.rstrip("/")
    name = f"zz-e2e-ws-{int(time.time()) % 100000}"

    page.goto(f"{base}/kube-frontend/workspaces/{workspace}/projects")
    surface = page.locator('[data-ai-id="workspace-projects:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=120_000)
    page.wait_for_timeout(2500)

    # No federated tab: that page is its own entry, because a FederatedNamespace is a
    # different object from a Namespace.
    assert page.get_by_role("tab", name="多集群项目").count() == 0

    row = surface.locator("tbody tr").first
    expect(row).to_be_visible(timeout=30_000)
    row.get_by_role("button", name="更多操作").click()
    menu = page.get_by_role("menu")
    expect(menu).to_be_visible(timeout=10_000)
    for label in ("编辑信息", "编辑配额", "删除"):
        expect(page.get_by_role("menuitem", name=label)).to_be_visible()
    # Assigning is a cluster-page action: a project reached from a workspace already has
    # that workspace's label.
    expect(page.get_by_role("menuitem", name="分配租户(企业空间)")).to_have_count(0)
    page.keyboard.press("Escape")

    # Create from here pre-fills the workspace label, or the new project would not appear
    # in this list at all.
    surface.locator('[data-ai-id="workspace-projects:create"]').click()
    expect(page.locator("#ai-field-name")).to_be_visible(timeout=10_000)
    page.locator("#ai-field-name").fill(name)
    page.get_by_role("button", name="创建", exact=True).last.click()

    try:
        status = 0
        for _ in range(40):
            status, _body = api.request("GET", f"/api/v1/namespaces/{name}")
            if status == 200:
                break
            page.wait_for_timeout(1000)
        assert status == 200, f"{name} 未创建"
        _status, obj = api.request("GET", f"/api/v1/namespaces/{name}")
        labels = ((obj or {}).get("metadata") or {}).get("labels") or {}
        assert labels.get("kubesphere.io/workspace") == workspace, labels

        page.wait_for_timeout(2500)
        created_row = surface.locator(f'[data-ai-row="{name}"]')
        for _ in range(20):
            if created_row.count():
                break
            page.wait_for_timeout(1000)
        expect(created_row).to_have_count(1)

        # 编辑信息 writes the alias, and the merged name cell shows it.
        created_row.get_by_role("button", name="更多操作").click()
        page.get_by_role("menuitem", name="编辑信息").click()
        expect(page.locator("#ai-field-alias")).to_be_visible(timeout=10_000)
        page.locator("#ai-field-alias").fill("E2E空间项目")
        page.get_by_role("button", name="确定").last.click()
        page.wait_for_timeout(2500)
        expect(surface.locator(f'[data-ai-id="workspace-projects:link:{name}"]')).to_have_text(
            f"E2E空间项目({name})"
        )

        screenshot(page, "workspace-project-create")
    finally:
        api.request("DELETE", f"/api/v1/namespaces/{name}")
