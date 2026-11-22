from __future__ import annotations

import re

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

EDGE_NODES = "/api/v1/nodes?labelSelector=node-role.kubernetes.io%2Fedge"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODE_PAGES_01(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-01 边缘节点列表与详情。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", EDGE_NODES)
    assert status == 200, (status, body)
    names = [item["metadata"]["name"] for item in body.get("items") or []]
    if not names:
        pytest.skip("集群没有边缘节点")

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes")
    surface = ui.page.locator('[data-ai-id="edgenodes:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    rows = surface.locator("[data-ai-row]")
    expect(rows).to_have_count(len(names), timeout=20_000)
    rendered = [row.get_attribute("data-ai-row") for row in rows.all()]
    assert rendered, rendered
    # The regular node list excludes these nodes; this list is the only place they appear.
    assert set(rendered) == set(names), (rendered, names)

    name = rendered[0]
    node = next(item for item in body["items"] if item["metadata"]["name"] == name)

    # Six classes of column, each with representative content. Asserting only the header
    # would pass with an empty cell, which is exactly the regression this case exists for:
    # the first version of this page dropped role/CPU/memory/pods entirely.
    link = ui.page.locator(f'[data-ai-id="edgenodes:link:{name}"]')
    expect(link).to_be_visible(timeout=20_000)
    internal_ip = next(
        (addr["address"] for addr in (node.get("status") or {}).get("addresses") or [] if addr.get("type") == "InternalIP"),
        "",
    )
    row_text = rows.filter(has=link).first.inner_text()
    assert internal_ip in row_text, f"内网 IP {internal_ip} 不在行内：{row_text}"

    # Role badges: the edge label is what puts the node on this page, so it must be visible.
    roles = ui.page.locator(f'[data-ai-id="edgenodes:roles:{name}"]')
    expect(roles).to_be_visible(timeout=20_000)
    assert roles.inner_text().strip(), "角色列为空"

    # The three metric cells exist and carry a percentage or an explicit dash.
    for kind in ("cpu", "memory", "pods"):
        cell = ui.page.locator(f'[data-ai-id="edgenodes:metric:{kind}:{name}"]')
        expect(cell).to_be_visible(timeout=20_000)
        assert cell.inner_text().strip(), f"{kind} 指标格为空"

    # Created-at is formatted, not the raw RFC 3339 the API returns. A bare `T`/`Z` here
    # is the defect that shipped once: one cell reading `2026-11-14T19:05:02Z` on an
    # otherwise Chinese page.
    assert not re.search(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", row_text), f"创建时间未格式化：{row_text}"

    link.click()
    assert f"/edgenodes/{name}" in ui.page.url, ui.page.url
    detail = ui.page.locator('[data-ai-id="node-detail:surface"]').last
    expect(detail).to_be_visible(timeout=30_000)
    expect(detail).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)
    expect(ui.page.get_by_role("tab", name="运行状态")).to_be_visible(timeout=20_000)

    # The shared detail page must name the list the reader came from: 节点 would send an
    # edge-node reader to a page their node is deliberately absent from. The sidebar also
    # links to 边缘节点, so match the breadcrumb's own arrow-prefixed label.
    back = ui.page.get_by_role("link", name="← 边缘节点")
    expect(back).to_be_visible(timeout=20_000)
    screenshot(ui.page, "edge-nodes-detail")
    back.click()
    assert ui.page.url.rstrip("/").endswith("/edgenodes"), ui.page.url

    screenshot(ui.page, "edge-nodes")
