from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# Two editors used to write the same field: the list opened a structured row editor,
# the detail page a YAML textarea. This case pins that both now open the same dialog,
# and that the effect control stays on one line — the screenshot that prompted the fix
# showed "阻止调度并驱逐现有 / 容器组" wrapped across two lines in a 176px field.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_18(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-18 节点污点编辑器统一与 Effect 文案。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    name = body["items"][0]["metadata"]["name"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:metadata"]').click()
    ui.page.locator('[data-ai-id="node-detail:edit-taints"]').click()

    # Same surface the node list opens for a single node.
    surface = ui.page.locator('[data-ai-id="node-taints-bulk:surface"]')
    expect(surface).to_be_visible()

    effect = ui.page.locator('[data-ai-id="node-taints:common:effect:0"]')
    if effect.count() == 0:
        # No taint yet: add a row so the control exists, then read it.
        ui.page.locator('[data-ai-id="node-taints:common:add"]').click()
        effect = ui.page.locator('[data-ai-id="node-taints:common:effect:0"]')

    # One line, not two: `whitespace-nowrap` on the trigger is what makes the inner
    # `truncate` elide instead of the button wrapping.
    assert effect.evaluate("el => getComputedStyle(el).whiteSpace") == "nowrap"
    box = effect.bounding_box()
    assert box is not None
    # A single row of 11-13px text with padding stays well under 40px; two lines would not.
    assert box["height"] < 40, box

    effect.click()
    options = ui.page.get_by_role("option")
    labels = [options.nth(index).inner_text() for index in range(options.count())]
    assert "拒绝调度（仅限新 Pod）" in labels, labels
    assert "尽量不调度（软性限制）" in labels, labels
    assert "禁止运行并驱逐" in labels, labels

    screenshot(ui.page, "node-taint-editor")
    ui.page.keyboard.press("Escape")
    ui.page.locator('[data-ai-id="node-taints-bulk:close"]').click()
