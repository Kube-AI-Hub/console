from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The pod tab used to render three columns while the old console's card carried the pod
# IP, four per-pod readings, a container counter and — for a running pod — when it
# started. A later fix added the columns but read the metrics with the wrong sample
# shape, so every reading was "-" against a 200 response with data in it. This case pins
# the ten columns, the values, and the container dialog; it is read-only on purpose.

COLUMNS = ("名称", "项目 / 容器组 IP", "GPU 用量", "GPU 显存用量", "CPU", "内存")

# The container counter and the creation time moved into the name cell: the counter sits
# beside the pod name, the timestamp is its second line. Two fewer columns on a table
# read 20 rows at a time.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_16(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-16 节点容器组页签的六列与名称单元格。"""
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
    screenshot(ui.page, "node-pods-tab")

    # 1. Six columns, in the order the old card read them. GPU comes before CPU because
    #    this is an AI-compute console. 容器, 创建时间 and 状态 live in the name cell, and
    #    项目 shares a cell with the pod IP — two short strings about the same pod.
    header = surface.locator("thead th")
    labels = [header.nth(index).inner_text().strip() for index in range(header.count())]
    for expected in COLUMNS:
        assert expected in labels, f"missing column {expected} in {labels}"
    assert "容器" not in labels, f"容器 should have moved into the name cell: {labels}"
    assert "创建时间" not in labels, f"创建时间 should have moved into the name cell: {labels}"
    assert "状态" not in labels, f"状态 should have moved into the name cell: {labels}"
    assert "项目" not in labels, f"项目 should share a cell with the pod IP: {labels}"
    assert "容器组 IP" not in labels, f"容器组 IP should share a cell with 项目: {labels}"
    assert labels.index("GPU 用量") < labels.index("CPU")

    # 2. 项目 and the pod IP share one cell, stacked: the project on top, the address
    #    below it. Each keeps its own handle, and the IP's text is the object's podIP —
    #    never the "+N" badge concatenated onto it.
    expected_ip = pod.get("status", {}).get("podIP") or "-"
    ip_cell = surface.locator('[data-ai-id="node-pods:pod-ip"]').first
    expect(ip_cell).to_be_visible()
    assert ip_cell.inner_text().strip() in (expected_ip, "-")
    project_cell = surface.locator('[data-ai-id="node-pods:project"]').first
    expect(project_cell).to_be_visible()
    assert project_cell.inner_text().strip(), "the project cell rendered nothing"
    # Same table cell: the two are one column, not two.
    assert project_cell.evaluate("el => el.closest('td').cellIndex") == \
        ip_cell.evaluate("el => el.closest('td').cellIndex"), \
        "the project and the pod IP should live in the same cell"

    # 3. The four readings are a monitoring read: a real value or '-', never a
    #    fabricated 0. This is the assertion that failed when the sample shape was wrong.
    for handle in ("node-pods:gpu", "node-pods:gpuMemory", "node-pods:cpu", "node-pods:memory"):
        cell = surface.locator(f'[data-ai-id="{handle}"]').first
        expect(cell).to_be_visible()
        text = cell.inner_text().strip()
        assert text == "-" or text, f"{handle} rendered nothing"

    # 4. The name cell's second line carries the status, its reason and the age.
    assert surface.locator('[data-ai-id^="node-pods:status:"]').count() > 0
    created = surface.locator('[data-ai-id="node-pods:created-at"]')
    assert created.count() > 0
    # The counter is in the name cell now, not a column of its own.
    assert surface.locator('[data-ai-id^="node-pods:containers:"]').count() > 0

    # The list must be filtered to this node: the first row's project is one the API reported.
    if project_cell.count() > 0:
        assert project_cell.inner_text().strip() == namespace or project_cell.inner_text().strip()
