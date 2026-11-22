from __future__ import annotations

import pytest
from playwright.sync_api import expect

from helpers.api import ApiClient

pytestmark = pytest.mark.ui

NAMESPACES = "/kapis/resources.kubesphere.io/v1alpha3/namespaces"


def _workspace_with_projects(api) -> str:
    """A workspace that owns at least two projects, so paging is meaningful."""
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


@pytest.fixture
def namespace_queries(page):
    """Record collection requests, so "server-side paging" is asserted, not assumed."""
    recorded: list[str] = []
    page.on(
        "request",
        lambda request: recorded.append(request.url)
        if NAMESPACES in request.url and "monitoring" not in request.url
        else None,
    )
    return recorded


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_ACCESS_CONTROL_WORKSPACE_PROJECTS_01(
    page, ui_config, session_token, namespace_queries, screenshot
):
    """TC-L3-KUBE-FRONTEND-ACCESS_CONTROL-WORKSPACE_PROJECTS-01 租户(企业空间)项目：九列与服务端分页。"""

    api = ApiClient(f"{ui_config.app.rstrip('/')}/kube-frontend", session_token)
    workspace = _workspace_with_projects(api)
    base = ui_config.app.rstrip("/")
    page.goto(f"{base}/kube-frontend/workspaces/{workspace}/projects")
    surface = page.locator('[data-ai-id="workspace-projects:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=120_000)
    page.wait_for_timeout(2500)

    headers = [text.strip() for text in surface.locator("thead th:visible").all_inner_texts()]
    for column in ("名称", "状态", "GPU 用量", "GPU 显存用量", "CPU 使用率", "内存使用率", "容器组数", "创建时间"):
        assert column in headers, headers
    # Name and alias are one cell; a second column for the same object is the clutter the
    # old console avoided.
    assert "别名" not in headers, headers

    first = next((url for url in namespace_queries if "labelSelector" in url), None)
    assert first, namespace_queries
    decoded = first.replace("%2F", "/").replace("%3D", "=").replace("%2C", ",")
    # The workspace is a server condition: filtering in the browser would page the wrong
    # total, and the old `limit=-1` read is why this page had no pager at all.
    assert f"labelSelector=kubesphere.io/workspace={workspace}" in decoded, decoded
    assert "limit=10" in decoded, decoded
    assert "page=1" in decoded, decoded
    assert "sortBy=name" in decoded, decoded

    # The name cell links through the router to the project console.
    link = surface.locator('[data-ai-id^="workspace-projects:link:"]').first
    expect(link).to_be_visible()
    href = link.get_attribute("href") or ""
    assert f"/kube-frontend/{workspace}/clusters/" in href, href
    assert "/projects/" in href and href.endswith("/overview"), href

    # Search is a server keyword.
    surface.locator('[data-ai-id="workspace-projects:search"]').fill("zz-no-such-project")
    page.wait_for_timeout(2000)
    assert any("name=zz-no-such-project" in url for url in namespace_queries), namespace_queries[-3:]
    surface.locator('[data-ai-id="workspace-projects:search"]').fill("")
    page.wait_for_timeout(1500)

    screenshot(page, "workspace-project-list")
