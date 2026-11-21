from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The catalogue the page renders, in the order it renders it. Written out rather than
# scraped from the DOM: a test that reads the expected list from the page cannot fail
# when a chart goes missing.
GROUPS = {
    "gpu": ["gpu", "gpuMemory", "gpuAllocated", "gpuAllocationRate", "gpuPower", "gpuTemperature"],
    "cpu": ["cpu", "load", "pods"],
    "memory": ["memory"],
    "disk": ["disk", "diskInode", "diskIops", "diskThroughput"],
    "network": ["network"],
    "rdma": ["rdmaThroughput", "rdmaPorts", "rdmaErrors", "rdmaCongestion"],
}


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_14(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-14 监控页签六组十九图与空态。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    # A GPU node is where most of these charts have data; fall back to the first node
    # so the case still exercises the grouping on a CPU-only cluster.
    nodes = body["items"]
    gpu = [node for node in nodes if any(key.startswith(("nvidia.com/gpu", "cambricon.com/mlu"))
                                        for key in node["status"].get("capacity", {}))]
    node = (gpu or nodes)[0]
    name = node["metadata"]["name"]
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:monitor"]').click()
    monitor = ui.page.locator('[data-ai-id="node-detail:monitor"]')
    expect(monitor).to_have_attribute("data-ai-state", "ready", timeout=60_000)

    # Six groups, in catalogue order, and every chart inside its own group.
    groups = monitor.locator('[data-ai-id^="node-detail:monitor:group:"]')
    expect(groups).to_have_count(len(GROUPS), timeout=30_000)
    assert [groups.nth(index).get_attribute("data-ai-id").split(":")[-1] for index in range(groups.count())] == list(GROUPS)
    for group, keys in GROUPS.items():
        block = ui.page.locator(f'[data-ai-id="node-detail:monitor:group:{group}"]')
        for key in keys:
            expect(block.locator(f'[data-ai-id="node-detail:chart:{key}"]')).to_be_visible()
    total = sum(len(keys) for keys in GROUPS.values())
    expect(ui.page.locator('[data-ai-id^="node-detail:chart:"][data-ai-id$=":step"]')).to_have_count(total)

    # A chart with data draws a curve. `path` without `L` is a straight line or nothing.
    drawn = 0
    for key in ("cpu", "memory", "disk"):
        path = ui.page.locator(f'[data-ai-id="node-detail:chart:{key}"] svg path').first
        if path.count() and path.get_attribute("d") and "L" in path.get_attribute("d"):
            drawn += 1
    assert drawn > 0, "CPU/内存/磁盘至少有一张图应画出曲线"

    # The load chart is one plot with three lines, each with its own legend entry.
    load = ui.page.locator('[data-ai-id="node-detail:chart:load"]')
    expect(load.locator("[data-ai-chart-legend] li")).to_have_count(3)

    # Multi-line charts carry the series their metric family reports.
    for key, expected in (("diskIops", 2), ("diskThroughput", 2), ("network", 2), ("rdmaThroughput", 2)):
        legend = ui.page.locator(f'[data-ai-id="node-detail:chart:{key}"] [data-ai-chart-legend] li')
        if legend.count():
            expect(legend).to_have_count(expected)

    # On a GPU node, power and temperature draw one line per card.
    if gpu:
        cards = node["status"].get("nodeInfo", {}).get("cardCount")
        if cards:
            for key in ("gpuPower", "gpuTemperature"):
                legend = ui.page.locator(f'[data-ai-id="node-detail:chart:{key}"] [data-ai-chart-legend] li')
                if legend.count():
                    expect(legend).to_have_count(int(cards))
                    # The legend names the card, not a 40-character uuid.
                    assert "卡" in legend.first.inner_text() or "Card" in legend.first.inner_text()

    # A metric this node does not report says so instead of drawing a zero line.
    empty = ui.page.locator('[data-ai-id="node-detail:chart:rdmaThroughput:empty"]')
    if not gpu:
        expect(empty).to_have_count(1)

    for width in (1024, 1280, 1600):
        ui.page.set_viewport_size({"width": width, "height": 1000})
        # A resize is measured after the drawing library has re-laid out: recharts'
        # ResponsiveContainer keeps its previous width for one frame, so measuring
        # immediately reports the old (wider) SVG and looks like a layout overflow
        # that is not there. The assertion is about the settled layout.
        expect(ui.page.locator('[data-ai-id="node-detail:chart:cpu"]')).to_be_visible()
        ui.page.wait_for_function(
            "() => document.documentElement.scrollWidth <= window.innerWidth", timeout=5_000)
        screenshot(ui.page, f"node-monitor-groups-{width}")
