from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

NAMESPACES = "/kapis/resources.kubesphere.io/v1alpha3/namespaces"


@pytest.fixture
def namespace_queries(cluster_management_page):
    """Record the collection requests, so "server-side filter" is asserted, not assumed."""
    recorded: list[str] = []
    cluster_management_page.page.on(
        "request",
        lambda request: recorded.append(request.url)
        if NAMESPACES in request.url and "monitoring" not in request.url
        else None,
    )
    return recorded


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_07(
    cluster_management_page, namespace_queries, screenshot
):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-07 项目列表：列头筛选。"""

    ui = cluster_management_page
    assert ui.api is not None

    status, body = ui.api.request(
        "GET",
        f"{NAMESPACES}?labelSelector=kubesphere.io/workspace!=system-workspace&limit=-1",
        timeout=120,
    )
    assert status == 200, (status, body)
    workspaces = sorted(
        {
            ((item.get("metadata") or {}).get("labels") or {}).get("kubesphere.io/workspace")
            for item in (body or {}).get("items") or []
        }
        - {None, ""}
    )
    if not workspaces:
        pytest.skip("集群里没有带租户(企业空间)标签的用户项目，租户筛选无从核对")
    tenant = workspaces[0]

    ui.open("namespaces")
    ui.wait_ready("namespaces")
    surface = ui.surface("namespaces")

    # --- status: a kapis filter parameter, not fieldSelector -------------------------
    surface.locator('[data-ai-id="projects:filter:status"]').click()
    ui.page.get_by_role("option", name="删除中").click()
    ui.page.wait_for_timeout(1500)
    status_queries = [url for url in namespace_queries if "status=" in url]
    assert status_queries, "状态筛选没有发出 status 参数"
    assert "status=Terminating" in status_queries[-1], status_queries[-1]
    # An unknown fieldSelector key is silently ignored by this collection, so a
    # fieldSelector-based filter would look applied and change nothing.
    assert "fieldSelector" not in status_queries[-1], status_queries[-1]

    surface.locator('[data-ai-id="projects:filter:status"]').click()
    reset = surface.locator('[data-ai-id="projects:filter:status:reset"]')
    if reset.count():
        reset.click()
    ui.page.wait_for_timeout(1000)

    # --- tenant: a server labelSelector that composes with the type tab -------------
    surface.locator('[data-ai-id="projects:filter:workspace"]').click()
    ui.page.get_by_role("checkbox", name=tenant).click()
    ui.page.wait_for_timeout(2000)
    tenant_query = next(
        (url for url in reversed(namespace_queries) if "in%20(" in url or "in (" in url), None
    )
    assert tenant_query, f"租户筛选没有发出 in (...) 条件：{namespace_queries[-3:]}"
    decoded = tenant_query.replace("%20", " ").replace("%2C", ",")
    assert f"kubesphere.io/workspace in ({tenant})" in decoded, decoded
    # The type tab's condition must still be there: a label selector is a conjunction.
    assert "kubesphere.io/workspace!=system-workspace" in decoded, decoded

    # --- alias: client-side, because the alias lives in an annotation ----------------
    surface.locator('[data-ai-id="projects:filter:workspace"]').click()
    tenant_reset = surface.locator('[data-ai-id="projects:filter:workspace:reset"]')
    if tenant_reset.count():
        tenant_reset.click()
    ui.page.wait_for_timeout(1000)
    surface.locator('[data-ai-id="projects:filter:alias"]').click()
    ui.page.get_by_role("textbox", name="别名").fill("zz-no-such-alias")
    ui.page.wait_for_timeout(1000)
    expect(surface.locator("tbody tr")).to_have_count(0)

    clear_all = surface.get_by_role("button", name="清除全部条件")
    if clear_all.count():
        clear_all.click()
    ui.page.wait_for_timeout(1500)
    expect(surface.locator("tbody tr").first).to_be_visible(timeout=30_000)
    screenshot(ui.page, "cluster-project-filters")
