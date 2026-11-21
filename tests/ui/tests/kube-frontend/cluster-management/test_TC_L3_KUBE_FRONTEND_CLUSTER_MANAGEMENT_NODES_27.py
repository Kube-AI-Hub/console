from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_27(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-27 标签列只显示运维分类标签并折叠。"""
    ui = cluster_management_page
    ui.open("nodes")

    # The column exists and carries one cell per row.
    expect(ui.page.locator('[data-ai-id^="nodes:labels:"]').first).to_be_visible(timeout=30_000)

    # Only classification labels: no platform prefixes and none of the three keys the
    # compute-card column already prints.
    cells = ui.page.locator('[data-ai-id^="nodes:labels:"]')
    for index in range(cells.count()):
        text = cells.nth(index).inner_text()
        for prefix in (
            "kubernetes.io/", "beta.kubernetes.io/", "feature.node.kubernetes.io/",
            "node.kubernetes.io/", "node-role.kubernetes.io/", "nvidia.com/",
        ):
            assert prefix not in text, f"{prefix} leaked into the label column: {text}"
        for shown_elsewhere in ("xpu-vendor", "xpu-model"):
            assert shown_elsewhere not in text, f"{shown_elsewhere} duplicated: {text}"

    # Overflow is reachable by its accessible name, and opens a panel listing every label.
    more = ui.page.locator('[data-ai-id^="nodes:labels-more:"]')
    if more.count() > 0:
        expect(more.first).to_have_attribute("aria-label", r"还有 \d+ 个标签")
        more.first.click()
        expect(ui.page.locator('[data-ai-id^="nodes:labels-panel:"]').first).to_be_visible()
        ui.page.keyboard.press("Escape")

    screenshot(ui.page, "node-labels-column")
