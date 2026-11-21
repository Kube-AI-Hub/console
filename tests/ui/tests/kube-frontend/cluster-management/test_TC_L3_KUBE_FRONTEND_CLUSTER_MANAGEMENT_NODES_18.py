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
    ui.page.keyboard.press("Escape")

    # The key field is a combobox, not a select: a taint key is free text and most
    # taints an administrator adds are their own. It also suggests the keys Kubernetes
    # writes, each shown as a readable name above the raw key.
    key = ui.page.locator('[data-ai-id="node-taints:common:key:0"]')
    expect(key).to_have_attribute("role", "combobox")
    key.fill("")
    key.type("dedicated")
    assert key.input_value() == "dedicated"

    key.fill("")
    key.click()
    suggestions = ui.page.get_by_role("option")
    texts = [suggestions.nth(index).inner_text() for index in range(suggestions.count())]
    assert any("node.kubernetes.io/memory-pressure" in text for text in texts), texts
    # Both halves of the label: the reader recognises one and pastes the other.
    assert any("内存压力" in text and "node.kubernetes.io/memory-pressure" in text for text in texts), texts

    key.type("内存")
    filtered = ui.page.get_by_role("option")
    assert filtered.count() >= 1
    assert "node.kubernetes.io/memory-pressure" in filtered.first.inner_text()

    filtered.first.click()
    assert key.input_value() == "node.kubernetes.io/memory-pressure"

    screenshot(ui.page, "node-taint-editor")
    ui.page.keyboard.press("Escape")
    ui.page.locator('[data-ai-id="node-taints-bulk:close"]').click()
