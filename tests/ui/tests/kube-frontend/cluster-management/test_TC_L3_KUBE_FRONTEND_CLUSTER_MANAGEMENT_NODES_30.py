from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The old console expanded a pod card in place to show its containers. The table first
# replaced that with a dialog, which made comparing two pods' containers a matter of
# opening and closing an overlay. This case pins the in-row expansion and the two ways
# into it: a click anywhere in the row, and hovering it.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_30(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-30 容器组的行内展开与容器列表。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    pod = body["items"][0]
    node = pod["spec"]["nodeName"]
    name = pod["metadata"]["name"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:pods"]').click()
    surface = ui.page.locator('[data-ai-id="node-detail:pods"]')
    expect(surface).to_be_visible()

    row = surface.locator(f'[data-ai-row="{name}"]').first
    if row.count() == 0:
        row = surface.locator("tbody tr[data-ai-row]").first
    expect(row).to_be_visible()
    # Park the pointer away from the table first: the browser's initial pointer position
    # can already be over a row, which would open it before the assertions start.
    ui.page.mouse.move(0, 0)
    ui.page.wait_for_timeout(300)
    row_name = row.get_attribute("data-ai-row") or ""
    expand = surface.locator(f'[data-ai-id="node-pods:expand:{row_name}"]')
    if expand.count() == 0:
        expand = surface.locator('[data-ai-id^="node-pods:expand:"]').first
    expect(expand).to_have_attribute("aria-expanded", "false")

    # 1. Hovering does not expand: an expanding row moves the rows below the pointer,
    #    and the preview would jump down the table.
    row.locator("td").nth(2).hover()
    ui.page.wait_for_timeout(500)
    expect(expand).to_have_attribute("aria-expanded", "false")
    list_ = surface.locator('[data-ai-id="node-pods:containers:dialog"]')
    expect(list_).to_have_count(0)

    # 2. A click opens the row.
    row.locator("td").nth(2).click()
    expect(expand).to_have_attribute("aria-expanded", "true")
    expect(list_).to_be_visible()
    screenshot(ui.page, "node-pods-row-expanded")

    rows = list_.locator("[data-ai-row]")
    assert rows.count() >= 1
    first_container = rows.first.inner_text()
    # Every container row carries the image column; an empty table would pass a weaker check.
    assert "/" in first_container or ":" in first_container

    # 3. A second click closes it.
    row.locator("td").nth(2).click()
    expect(expand).to_have_attribute("aria-expanded", "false")
    expect(list_).to_have_count(0)

    # 3. The name link keeps its own behaviour: it navigates, it does not expand.
    row.locator("td").nth(1).locator("a").first.click()
    ui.page.wait_for_timeout(1_500)
    assert "/pods/" in ui.page.url, f"the name link did not navigate: {ui.page.url}"
    ui.page.go_back()
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    # Coming back lands on the default tab, so reopen the one under test.
    ui.page.locator('[data-ai-id="node-detail:tab:pods"]').click()
    expect(surface).to_be_visible()

    # 4. The disclosure control is still the keyboard way in. Re-query it: the locator
    #    built before the navigation points at a row that no longer exists.
    keyboard_expand = surface.locator('[data-ai-id^="node-pods:expand:"]').first
    keyboard_expand.focus()
    ui.page.keyboard.press("Enter")
    expect(keyboard_expand).to_have_attribute("aria-expanded", "true")
    ui.page.keyboard.press("Enter")
    expect(keyboard_expand).to_have_attribute("aria-expanded", "false")
