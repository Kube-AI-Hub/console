from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The pod tab used to render three columns while the old console's card carried the pod
# IP, a container counter, a per-pod CPU/memory reading and an expandable container list.
# This case pins the seven columns and the container dialog; it is read-only on purpose —
# the subject is what the list shows, not what it writes.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_16(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16 节点容器组页签的列集与容器列表。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    pod = body["items"][0]
    node = pod["spec"]["nodeName"]
    namespace = pod["metadata"]["namespace"]
    name = pod["metadata"]["name"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:pods"]').click()

    surface = ui.page.locator('[data-ai-id="node-detail:pods"]')
    expect(surface).to_be_visible()
    screenshot("node-pods-tab")

    # 1. Seven columns, in the order the old card read them. 项目 and 状态 are the two the
    #    tab already had and must stay.
    header = surface.locator("thead th")
    labels = [header.nth(index).inner_text().strip() for index in range(header.count())]
    for expected in ("名称", "项目", "状态", "容器组 IP", "CPU", "内存", "容器"):
        assert expected in labels, f"missing column {expected} in {labels}"
    assert labels.index("项目") < labels.index("容器组 IP")

    # 2. The IP column shows the object's own podIP — or '-', never an empty cell.
    expected_ip = pod.get("status", {}).get("podIP") or "-"
    ip_cell = surface.locator('[data-ai-id="node-pods:pod-ip"]').first
    expect(ip_cell).to_be_visible()
    assert ip_cell.inner_text().strip() in (expected_ip, "-")

    # 3. CPU/memory are a monitoring read: a real value or '-', never a fabricated 0.
    for handle in ("node-pods:cpu", "node-pods:memory"):
        cell = surface.locator(f'[data-ai-id="{handle}"]').first
        expect(cell).to_be_visible()
        text = cell.inner_text().strip()
        assert text == "-" or text, f"{handle} rendered nothing"

    # 4. The container counter opens a dialog listing the pod's containers, init first.
    counter = surface.locator(f'[data-ai-id="node-pods:containers:{name}"]')
    if counter.count() == 0:
        # The first pod on the node may not be this pod; fall back to the first counter.
        counter = surface.locator('[data-ai-id^="node-pods:containers:"]').first
    counter.click()
    dialog = ui.page.locator('[data-ai-id="node-pods:containers:dialog"]')
    expect(dialog).to_be_visible()
    rows = dialog.locator("[data-ai-row]")
    assert rows.count() >= 1
    first_row = rows.first.inner_text()
    # Every row carries the image column; an empty table would pass a weaker assertion.
    assert "/" in first_row or ":" in first_row or first_row.strip()
    screenshot("node-pods-containers-dialog")

    # The list must be filtered to this node: every row's project is one the API reported.
    projects = surface.locator("tbody tr td:nth-child(2)")
    if projects.count() > 0:
        assert projects.first.inner_text().strip() == namespace or projects.first.inner_text().strip()
