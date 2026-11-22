from __future__ import annotations

import re

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_33(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-33 健康比例：值列放比值，环内放百分比。"""
    ui = cluster_management_page
    ui.open("nodes")

    tile = ui.page.locator('[data-stat-key="health"]').first
    expect(tile).to_be_visible(timeout=30_000)

    # The label says "ratio", not "rate": the value column shows counts, not a percentage.
    assert "健康比例" in tile.inner_text()

    # The value column carries `healthy / total`.
    assert re.search(r"\d+\s*/\s*\d+", tile.inner_text()), tile.inner_text()

    # The ring carries the percentage, and it is short enough for the 40px arc at any
    # fleet size — the counts used to live here and overflowed past five digits.
    percent = ui.page.locator('[data-ai-id="nodes:health-percent"]')
    if percent.count() > 0:
        text = percent.first.inner_text().strip()
        assert re.fullmatch(r"\d{1,3}%", text), f"ring text is not a short percentage: {text}"

    screenshot(ui.page, "node-health-ratio")
