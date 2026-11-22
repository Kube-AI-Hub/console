from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

EDGE_NODES = "/kapis/resources.kubesphere.io/v1alpha3/nodes?labelSelector=node-role.kubernetes.io%2Fedge&limit=-1"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODE_PAGES_05(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-05 边缘节点列表 · 统计带口径。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", EDGE_NODES)
    assert status == 200, (status, body)
    nodes = body.get("items") or []
    if not nodes:
        pytest.skip("集群没有边缘节点")
    expected_total = len(nodes)
    # The same health rule the server uses: no condition outside its expected value and
    # not cordoned. Kept local so the case does not depend on `/stats` answering.
    expected_healthy = sum(
        1 for node in nodes
        if not (node.get("spec") or {}).get("unschedulable")
        and all(
            (condition.get("type") != "Ready" or condition.get("status") == "True")
            for condition in (node.get("status") or {}).get("conditions") or []
        )
    )

    # What the whole cluster reports, so "edge-scoped" can be distinguished from "all".
    status, all_body = ui.api.request("GET", "/kapis/resources.kubesphere.io/v1alpha3/nodes?limit=-1")
    assert status == 200, (status, all_body)
    all_total = len(all_body.get("items") or [])

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes")
    surface = ui.page.locator('[data-ai-id="edgenodes:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    stats = ui.page.locator('[data-ai-id="edgenodes:stats"]')
    expect(stats).to_be_visible(timeout=20_000)
    # `data-stat-key` appears twice per tile by design: `Statistics` puts it on the button
    # and on the value span (a known duplication the handle-uniqueness contract allowlists
    # for this component). Scope to the button so the assertions address one element.
    total_tile = stats.locator('button[data-stat-key="total"]')
    expect(total_tile).to_be_visible(timeout=20_000)
    assert str(expected_total) in total_tile.inner_text(), total_tile.inner_text()
    if all_total != expected_total:
        # The page is about edge nodes; showing the fleet's count here would describe a
        # different population above a one-row list.
        assert str(all_total) not in total_tile.inner_text() or str(all_total) == str(expected_total), \
            f"统计带用了全集群节点数 {all_total}，边缘集合是 {expected_total}"

    ratio = ui.page.locator('[data-ai-id="edgenodes:health-ratio"]')
    expect(ratio).to_be_visible(timeout=20_000)
    assert ratio.inner_text().strip() == f"{expected_healthy}/{expected_total}", ratio.inner_text()

    # Narrowing the list must not move the statistics: they answer "what is in this
    # cluster's edge set", not "what is on screen".
    ui.page.locator('[data-ai-id="edgenodes:search"]').fill("zzz-no-such-edge-node")
    expect(surface.locator("[data-ai-row]")).to_have_count(0, timeout=30_000)
    expect(total_tile).to_be_visible()
    assert str(expected_total) in total_tile.inner_text(), total_tile.inner_text()
    assert ratio.inner_text().strip() == f"{expected_healthy}/{expected_total}", ratio.inner_text()
    screenshot(ui.page, "edge-nodes-stats-filtered")

    # The total tile is the way back: it clears every condition.
    total_tile.click()
    expect(surface.locator("[data-ai-row]")).to_have_count(expected_total, timeout=30_000)
    assert ui.page.locator('[data-ai-id="edgenodes:search"]').input_value() == ""
