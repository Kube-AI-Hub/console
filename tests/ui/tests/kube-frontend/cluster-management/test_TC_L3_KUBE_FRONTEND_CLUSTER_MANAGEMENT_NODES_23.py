from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The hardware tab: the card table and the interconnect matrix.
#
# Three facts are asserted, each one a defect that shipped:
#   - the table had six of the ten columns the old console has, so the four that say
#     how a card is *configured* (vendor, mode, vGPU, core) were missing;
#   - the card id was clipped to `12013010-2153-0000-0000-00000…`, leaving the tooltip
#     as the only way to tell two cards on the same node apart;
#   - the topology printed `NV12` / `PXB` / `NODE` with no way to read them, so "which
#     cards are on the fast link" needed the reader to know NVIDIA's token vocabulary.

EXPECTED_COLUMNS = [
    "序号",
    "显卡 ID",
    "状态",
    "型号",
    "NUMA 节点",
    "厂商",
    "模式",
    "vGPU",
    "核心(已分配/总量)",
    "显存(已分配/总量)",
]


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_23(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-23 物理显卡表与互联拓扑。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    node = body["items"][0]["spec"]["nodeName"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:hardware"]').click()

    cards = ui.page.locator('[data-ai-id="node-detail:cards"]')
    expect(cards).to_be_visible()

    header = cards.locator("thead th")
    labels = [header.nth(index).inner_text().strip() for index in range(header.count())]
    assert labels == EXPECTED_COLUMNS, f"column set drifted: {labels}"
    screenshot("node-hardware-cards")

    # The id must be whole. A `max-w-*` cap cannot do that — the table distributes width
    # across ten columns, so the cap was never the binding constraint; `whitespace-nowrap`
    # lets the column ask for what 36 characters need.
    uuid_cell = cards.locator("tbody tr").first.locator("td:nth-child(2)")
    uuid_text = uuid_cell.inner_text().strip()
    assert len(uuid_text) >= 32, f"card id clipped to {len(uuid_text)} chars: {uuid_text!r}"

    # The health summary sits in the header, right-aligned like the RDMA block's.
    summary = cards.locator("header").last.locator("span").last
    assert "正常" in summary.inner_text(), summary.inner_text()
    rdma_summary = ui.page.locator('[data-ai-id="node-detail:rdma"] header span').last
    if rdma_summary.count() > 0:
        cards_right = summary.bounding_box()["x"] + summary.bounding_box()["width"]
        rdma_right = rdma_summary.bounding_box()["x"] + rdma_summary.bounding_box()["width"]
        assert abs(cards_right - rdma_right) <= 2, f"headers not aligned: {cards_right} vs {rdma_right}"

    topology = ui.page.locator('[data-ai-id="node-detail:topology"]')
    expect(topology).to_be_visible()
    heading = topology.locator("h2").first.inner_text().strip()
    assert heading == "节点内显卡互联拓扑", heading
    screenshot("node-hardware-topology")

    # The legend names the four speed classes; without it the colours are decoration.
    legend = topology.locator('[data-ai-id="node-detail:topology-legend"]')
    legend_text = legend.inner_text()
    for label in ("NVLink", "PCIe", "跨桥", "自身"):
        assert label in legend_text, f"legend missing {label}: {legend_text!r}"

    cells = topology.locator("[data-link-kind]")
    assert cells.count() > 0, "topology matrix is empty"
    kinds = {
        cells.nth(index).get_attribute("data-link-kind")
        for index in range(cells.count())
    }
    # A single-colour matrix would mean the classification collapsed.
    assert len(kinds) >= 2, f"only one link class rendered: {kinds}"

    # Hover lights the row and fades the rest, which is what makes a 7x9 matrix
    # traceable without following both axes by eye.
    first_row = topology.locator("tbody tr").first
    first_row.hover()
    opacity = first_row.locator("[data-link-kind]").first.evaluate("node => getComputedStyle(node).opacity")
    assert float(opacity) == 1, f"hovered row is dimmed: {opacity}"
