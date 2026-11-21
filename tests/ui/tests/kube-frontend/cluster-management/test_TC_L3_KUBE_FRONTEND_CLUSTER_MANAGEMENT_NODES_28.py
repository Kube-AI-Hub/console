from __future__ import annotations

from urllib.parse import parse_qs, urlparse

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_28(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-28 标签筛选挂在列头，走服务端选择器。"""
    ui = cluster_management_page
    ui.open("nodes")

    # The control lives on the label column's header, not in the toolbar.
    header = ui.page.locator("th", has_text="标签").first
    control = header.locator('[data-ai-id="nodes:filter:labels"]')
    expect(control).to_be_visible(timeout=30_000)

    # Same shape as the other header filters on this page.
    for other in ("nodes:filter:vendor", "nodes:filter:status", "nodes:filter:role"):
        reference = ui.page.locator(f'[data-ai-id="{other}"]').first
        expect(reference).to_be_visible()
        assert reference.bounding_box()["width"] == control.bounding_box()["width"], (
            f"{other} and the label filter differ in width"
        )

    # Picking a label narrows the list through the server, as `key in (value)`.
    control.click()
    options = ui.page.get_by_role("checkbox")
    expect(options.first).to_be_visible()
    first = options.first
    label = first.get_attribute("aria-label") or ""
    with ui.page.expect_response(lambda response: "/nodes?" in response.url and "labelSelector" in response.url) as response:
        first.click()
    ui.page.keyboard.press("Escape")

    selector = parse_qs(urlparse(response.value.url).query)["labelSelector"][0]
    key = label.split("=")[0]
    assert f"{key} in (" in selector, selector
    # The mandatory edge-node exclusion survives.
    assert "!node-role.kubernetes.io/edge" in selector

    # Clearing restores the unfiltered list.
    clear = ui.page.locator('[data-ai-id="nodes:filter:labels:clear"]').first
    if clear.count() > 0:
        clear.click()
        expect(ui.page.locator('[data-ai-id="nodes:filter:labels"][data-active="true"]')).to_have_count(0)

    screenshot(ui.page, "node-labels-filter")
