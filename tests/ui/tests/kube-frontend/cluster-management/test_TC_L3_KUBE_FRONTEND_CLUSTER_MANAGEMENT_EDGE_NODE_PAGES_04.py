from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

EDGE_NODES = "/kapis/resources.kubesphere.io/v1alpha3/nodes?labelSelector=node-role.kubernetes.io%2Fedge&limit=-1"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODE_PAGES_04(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-04 边缘节点列表 · 添加边缘节点与接入命令。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", EDGE_NODES)
    assert status == 200, (status, body)
    existing = body.get("items") or []
    if not existing:
        pytest.skip("集群没有边缘节点，无法制造重名与重 IP")
    taken = existing[0]["metadata"]["name"]
    taken_ip = next(
        (addr["address"] for addr in (existing[0].get("status") or {}).get("addresses") or []
         if addr.get("type") == "InternalIP"),
        "",
    )
    if not taken_ip:
        pytest.skip("该边缘节点没有内网 IP，无法制造重 IP")
    before = len(existing)

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes")
    surface = ui.page.locator('[data-ai-id="edgenodes:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    add = ui.page.locator('[data-ai-id="edgenodes:add"]')
    expect(add).to_be_visible(timeout=20_000)
    add.click()
    dialog = ui.page.locator('[data-ai-id="edgenodes:add:surface"]')
    expect(dialog).to_be_visible(timeout=20_000)

    name_input = ui.page.locator('[data-ai-id="edgenodes:add:name"]')
    ip_input = ui.page.locator('[data-ai-id="edgenodes:add:ip"]')
    submit = ui.page.locator('[data-ai-id="edgenodes:add:submit"]')

    # 1. Local validation: required, then format. Both land on the field, not the dialog.
    name_input.fill("")
    submit.click()
    expect(ui.page.locator('[data-ai-id="edgenodes:add:name-error"]')).to_be_visible(timeout=10_000)

    name_input.fill("Invalid_Name")
    ip_input.fill("not-an-ip")
    submit.click()
    expect(ui.page.locator('[data-ai-id="edgenodes:add:name-error"]')).to_be_visible(timeout=10_000)
    expect(ui.page.locator('[data-ai-id="edgenodes:add:ip-error"]')).to_be_visible(timeout=10_000)

    # 2. The service's refusal is the check: a name/IP already in use comes back as
    #    `Node name … in use` / `Node IP … in use`, and the field must name it.
    name_input.fill(taken)
    ip_input.fill(taken_ip)
    submit.click()
    name_error = ui.page.locator('[data-ai-id="edgenodes:add:name-error"]')
    expect(name_error).to_be_visible(timeout=30_000)
    assert "in use" in name_error.inner_text().lower(), name_error.inner_text()
    # The form keeps what was typed: the reader changes one value, not both.
    assert name_input.input_value() == taken
    assert ip_input.input_value() == taken_ip

    screenshot(ui.page, "edge-node-add-conflict")

    # 3. A free name and IP produce the command. This issues no node: the command is only
    #    a bootstrap token, and the node appears once the command runs on the machine.
    free_name = "edgenode-uicheck"
    name_input.fill(free_name)
    ip_input.fill("172.27.19.98")
    submit.click()
    command = ui.page.locator('[data-ai-id="edgenodes:add:command"]')
    expect(command).to_be_visible(timeout=30_000)
    text = command.input_value()
    assert text.strip(), "命令为空"
    assert "keadm" in text, text[:200]
    expect(ui.page.locator('[data-ai-id="edgenodes:add:copy"]')).to_be_visible()
    screenshot(ui.page, "edge-node-add-command")

    ui.page.keyboard.press("Escape")
    expect(dialog).to_be_hidden(timeout=10_000)

    # No node was created by any of the above.
    status, body = ui.api.request("GET", EDGE_NODES)
    assert status == 200, (status, body)
    assert len(body.get("items") or []) == before, "接入校验改变了节点集合"
