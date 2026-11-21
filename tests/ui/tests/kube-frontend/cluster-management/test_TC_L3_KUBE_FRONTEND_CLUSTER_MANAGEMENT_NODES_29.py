from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_29(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-29 筛选项由服务端聚合，节点选择器服务端搜索。"""
    ui = cluster_management_page
    page = ui.page

    requests: list[str] = []
    page.on("request", lambda request: requests.append(request.url))

    ui.open("nodes")
    expect(page.locator('[data-ai-id^="nodes:labels:"]').first).to_be_visible(timeout=30_000)

    # No full-collection read: a node is ~34 KB, so `limit=-1` at scale is hundreds of
    # megabytes parsed on the main thread.
    assert not any("/nodes" in url and "limit=-1" in url and "/stats" not in url for url in requests), (
        "the node list still reads every node"
    )
    # The options come from the stats response instead.
    assert any("/nodes/stats" in url for url in requests), "stats was not requested"

    # The options render from that response, and in a stable order across reloads.
    header = page.locator("th", has_text="标签").first
    header.locator('[data-ai-id="nodes:filter:labels"]').click()
    first = page.get_by_role("checkbox").all_inner_texts()
    page.keyboard.press("Escape")
    ui.open("nodes")
    expect(page.locator('[data-ai-id^="nodes:labels:"]').first).to_be_visible(timeout=30_000)
    header.locator('[data-ai-id="nodes:filter:labels"]').click()
    second = page.get_by_role("checkbox").all_inner_texts()
    page.keyboard.press("Escape")
    assert first == second, f"options reordered between reloads: {first} vs {second}"

    screenshot(page, "node-facets-server-side")
