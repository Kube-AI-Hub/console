from __future__ import annotations

import re
from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# A node's annotations are machine records: `hami.io/node-gpu-info` is 2877 characters of
# single-line JSON. The first version drew key and value in one flex-wrap row, so no two
# values started at the same x, and the long ones pushed the key off-screen. This case
# pins the two-column grid and the collapsed/expanded shapes; it is read-only.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_19(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-19 节点元数据的两列对齐与结构化值折叠。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    node = body["items"][0]
    name = node["metadata"]["name"]
    annotations = node["metadata"].get("annotations") or {}

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:metadata"]').click()

    # Values in one section share a left edge: a grid, not per-row wrapping.
    section = ui.page.locator('[data-ai-id="node-metadata:labels"]')
    values = section.locator('[data-ai-row] dd')
    if values.count() >= 2:
        first = values.nth(0).bounding_box()
        second = values.nth(1).bounding_box()
        assert first and second
        assert abs(first["x"] - second["x"]) < 2, (first, second)

    # A long annotation collapses to a summary and expands to indented JSON.
    long_key = next((key for key, value in annotations.items() if len(value) > 120), None)
    if long_key is not None:
        row = ui.page.locator(f'[data-ai-id="node-metadata:annotations"] [data-ai-row="{long_key}"]')
        expect(row).to_be_visible()
        # The collapsed text is a count, not a truncated prefix of the raw value. Objects
        # read 「N 个字段」 and arrays 「N 项」 (AC-19), so either is correct — the node
        # this case lands on decides which.
        expect(row).to_contain_text(re.compile(r"(项|个字段)"))
        toggle = row.locator('[data-ai-id="node-metadata:value:toggle"]')
        expect(toggle).to_have_text("展开")
        toggle.click()
        expanded = row.locator('[data-ai-id="node-metadata:value:json"]')
        expect(expanded).to_be_visible()
        text = expanded.inner_text()
        assert "\n" in text, text[:80]
        # Bounded height with internal scroll rather than pushing the page down.
        overflow = expanded.evaluate("el => getComputedStyle(el).overflowY")
        assert overflow in {"auto", "scroll"}, overflow
        expect(toggle).to_have_text("收起")

    screenshot(ui.page, "node-metadata-values")
