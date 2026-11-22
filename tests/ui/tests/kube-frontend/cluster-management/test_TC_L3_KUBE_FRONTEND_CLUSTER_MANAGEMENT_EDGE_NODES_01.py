from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODES_01(
    cluster_management_page, screenshot
):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODES-01 边缘节点详情的打开终端。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200
    names = []
    for node in body.get("items") or []:
        labels = (node.get("metadata") or {}).get("labels") or {}
        if "node-role.kubernetes.io/edge" not in labels:
            continue
        conditions = (node.get("status") or {}).get("conditions") or []
        ready = any(
            condition.get("type") == "Ready" and condition.get("status") == "True"
            for condition in conditions
        )
        if ready:
            names.append(node["metadata"]["name"])
    if not names:
        pytest.skip("集群没有 Ready 的边缘节点")
    name = names[0]

    sockets: list[str] = []
    ui.page.on("websocket", lambda socket: sockets.append(socket.url))

    # The new console's edge detail shares the node detail page; the terminal is a header
    # action there, not the legacy sidebar's 「更多」 menu.
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes/{name}")
    detail = ui.page.locator('[data-ai-id="node-detail:surface"]').last
    expect(detail).to_be_visible(timeout=30_000)
    expect(detail).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    button = ui.page.locator('[data-ai-id="node-detail:terminal-open"]')
    expect(button).to_be_visible(timeout=20_000)
    expect(button).to_be_enabled(timeout=20_000)
    expect(button).to_have_text("打开终端")
    button.click()

    terminal = ui.page.locator('[data-ai-id="node:terminal"]')
    expect(terminal).to_be_visible(timeout=30_000)
    ui.page.wait_for_timeout(2_000)
    matched = [url for url in sockets if f"/nodes/{name}/exec" in url]
    assert matched, f"node exec socket missing, saw {sockets}"
    screenshot(ui.page, "edge-node-terminal")
