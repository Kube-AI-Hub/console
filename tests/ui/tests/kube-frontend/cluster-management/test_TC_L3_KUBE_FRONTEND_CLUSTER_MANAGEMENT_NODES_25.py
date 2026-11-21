from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The old console drew a 40px area chart under each of a pod card's four readings, so a
# reader could tell "using 0.4 cores" from "just spiked to 0.4". The table had no such
# slot, and the first migration dropped the curves entirely. This case pins the shape: a
# curve under each reported metric, no curve (and no zero line) where the metric has no
# series, and **no time-range control** — the curves cover one fixed hour, because a
# picker above a list reads as a filter on the rows.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_25(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-25 每行趋势（固定一小时，无时间筛选）。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    node = body["items"][0]["spec"]["nodeName"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:pods"]').click()
    surface = ui.page.locator('[data-ai-id="node-detail:pods"]')
    expect(surface).to_be_visible()

    # 1. No time-range control anywhere in the tab, above the table or inside a row.
    assert surface.locator('[data-ai-id^="node-pods:trend-window"]').count() == 0

    metrics_notice = surface.locator('[data-ai-id="node-pods:metrics-unavailable"]')
    if metrics_notice.count() > 0:
        # No monitoring backend: the list must still be there and the readings must be "-".
        expect(surface.locator("tbody tr").first).to_be_visible()
        expect(surface.locator('[data-ai-id="node-pods:cpu"]').first).to_have_text("-")
        pytest.skip("this deployment has no monitoring backend for node pods")

    screenshot(ui.page, "node-pods-trends")

    # 2. Every reported reading has a curve under it; the cell's own handle stays the
    #    value, so an automation reading the number is not confused by the drawing.
    #
    #    The trend read starts only after the pod list resolves (it needs the visible
    #    row keys), so the curves arrive one round trip after the table does.
    curves = surface.locator('[data-ai-id^="node-pods:trend:"]')
    expect(curves.first).to_be_visible(timeout=30_000)
    reported = 0
    for handle in ("cpu", "memory", "gpu", "gpuMemory"):
        value = surface.locator(f'[data-ai-id="node-pods:{handle}"]').first
        expect(value).to_be_visible()
        if value.inner_text().strip() == "-":
            # An unreported metric draws no curve at all — not a flat line at zero.
            assert surface.locator(f'[data-ai-id^="node-pods:trend:{handle}:"]').count() == 0
        else:
            reported += 1
    if reported == 0:
        pytest.skip("no pod on this node reports any of the four metrics")
    assert curves.count() >= reported

    # 3. The curve is a row-internal sparkline, not a panel chart: it must not stretch
    #    the row the way a 96px plot would.
    svg = curves.first.locator("svg")
    expect(svg).to_be_visible()
    assert svg.get_attribute("data-ai-trend-height") == "40"
    row_height = surface.locator("tbody tr").first.bounding_box()["height"]
    assert row_height < 200, f"a row grew to {row_height}px; the sparkline should not stretch it"

    # 4. The window does not move with re-renders.
    #
    #    `resolveRange` reads the clock, so calling it during render would produce a new
    #    `end` every second and a new query key with it — the curves would refetch forever
    #    and never settle. Count the trend reads across a few seconds of idling.
    reads: list[str] = []
    ui.page.on("request", lambda request: reads.append(request.url)
               if "monitoring.kubesphere.io" in request.url and "start=" in request.url else None)
    ui.page.wait_for_timeout(4_000)
    assert len(reads) <= 1, f"the trend read repeated while the page sat idle: {reads}"
