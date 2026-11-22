from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def wait_until(condition, *, page=None, timeout_ms: int = 20_000, interval_ms: int = 250, message: str = "") -> None:
    """Poll `condition` until it is truthy.

    This Playwright build has no `expect.poll`, and a fixed `wait_for_timeout` before an
    assertion is the pattern the weak-assertion gate rejects: it either flakes on a slow
    response or sleeps for nothing. Polling keeps the wait tied to the fact being asserted.

    `page` is not optional in spirit: a synchronous `time.sleep` blocks the driver's event
    loop, so events that arrive *during* the wait (a websocket opening, a response landing)
    are never dispatched and the condition can never become true. Passing the page makes
    the wait pump that loop.
    """
    waited = 0
    while waited <= timeout_ms:
        if condition():
            return
        if page is not None:
            page.wait_for_timeout(interval_ms)
        else:
            time.sleep(interval_ms / 1000)
        waited += interval_ms
    raise AssertionError(message or f"condition not met within {timeout_ms}ms")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODE_PAGES_02(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-02 边缘节点列表 · 搜索筛选分页与列显隐。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes?labelSelector=node-role.kubernetes.io%2Fedge")
    assert status == 200, (status, body)
    names = [item["metadata"]["name"] for item in body.get("items") or []]
    if not names:
        pytest.skip("集群没有边缘节点")

    requests: list[str] = []
    ui.page.on("request", lambda request: requests.append(request.url))

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes")
    surface = ui.page.locator('[data-ai-id="edgenodes:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    def list_requests() -> list[str]:
        return [url for url in requests if "/nodes?" in url and "stats" not in url and "monitoring" not in url]

    def wait_for(predicate) -> str:
        for _ in range(30):
            matched = [url for url in list_requests() if predicate(url)]
            if matched:
                return matched[-1]
            ui.page.wait_for_timeout(500)
        raise AssertionError(f"没有匹配的列表请求；已发出：{list_requests()}")

    # Search: the server narrows by `name`, and the page goes back to page one.
    needle = names[0][:3]
    ui.page.locator('[data-ai-id="edgenodes:search"]').fill(needle)
    url = wait_for(lambda value: f"name={needle}" in value)
    assert "page=1" in url, url
    expect(surface.locator("[data-ai-row]").first).to_be_visible(timeout=30_000)

    # Status filter: on the status column's header, and it reaches the request.
    ui.page.locator('[data-ai-id="edgenodes:search"]').fill("")
    status_filter = ui.page.locator('[data-ai-id="edgenodes:filter:status"]')
    expect(status_filter).to_be_visible(timeout=20_000)
    status_filter.click()
    ui.page.get_by_role("option", name="运行中").click()
    url = wait_for(lambda value: "status=running" in value)
    assert "page=1" in url, url

    # Sorting: name ascending is the default, so the first click must ask for the other
    # direction. A default of `desc` made the first click a no-op (same value, no state
    # change, no request) and the header looked dead.
    before = len(list_requests())
    ui.page.get_by_role("button", name="名称", exact=True).click()
    wait_until(lambda: len(list_requests()) > before, page=ui.page, timeout_ms=20_000, message="点击名称列头没有发出排序请求")
    assert "ascending=false" in list_requests()[-1], list_requests()[-1]

    # Page size: the picker must reach the request, not be a dead control.
    ui.page.locator('[data-ai-id="edgenodes:search"]').fill("")
    ui.page.get_by_role("combobox", name="每页条数").click()
    ui.page.get_by_role("option", name="100").click()
    url = wait_for(lambda value: "limit=100" in value)
    assert "page=1" in url, url

    # Column visibility: hide 创建时间, confirm it is gone, then reset. The chooser's rows
    # are `menuitem`s carrying a per-column handle, not checkboxes.
    headers = lambda: [t.strip() for t in surface.locator("thead th:visible").all_inner_texts() if t.strip()]
    assert "创建时间" in headers(), headers()
    ui.page.get_by_role("button", name="显示列").click()
    option = ui.page.locator('[data-ai-id="edgenodes:columns:createdAt"]')
    expect(option).to_be_visible(timeout=10_000)
    option.click()
    wait_until(lambda: "创建时间" not in headers(), page=ui.page, timeout_ms=20_000, message="隐藏列后仍在")
    ui.page.keyboard.press("Escape")
    ui.page.get_by_role("button", name="显示列").click()
    reset = ui.page.locator('[role="menu"] [role="menuitem"]', has_text="恢复默认列").first
    expect(reset).to_be_visible(timeout=10_000)
    reset.click()
    wait_until(lambda: "创建时间" in headers(), page=ui.page, timeout_ms=20_000, message="重置后没有恢复")
    ui.page.keyboard.press("Escape")

    # No page-level horizontal scroll: the table scrolls inside its own container.
    overflow = ui.page.evaluate(
        "() => { const d = document.documentElement; return { vw: d.clientWidth, sw: d.scrollWidth }; }"
    )
    assert overflow["sw"] <= overflow["vw"] + 1, f"页面出现横向溢出：{overflow}"

    screenshot(ui.page, "edge-nodes-filters")
