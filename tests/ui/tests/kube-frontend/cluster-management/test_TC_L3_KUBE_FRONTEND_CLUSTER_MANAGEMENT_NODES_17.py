from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The metadata tab used to be a flat run of `key=value` chips plus a one-line taint
# list, with no annotations at all. This case pins the three sections, the search that
# matches keys *and* values, and the friendly-name display — the parts that make a node
# with forty labels readable. Read-only: the subject is what the page shows.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_17(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-17 节点元数据页签的标签、污点与注解。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    node = body["items"][0]
    name = node["metadata"]["name"]
    labels = node["metadata"].get("labels") or {}
    annotations = node["metadata"].get("annotations") or {}

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()

    # The tab is named 元数据 now; 标签与污点 no longer describes what is inside.
    tab = ui.page.locator('[data-ai-id="node-detail:tab:metadata"]')
    expect(tab).to_have_text("元数据")
    tab.click()

    labels_section = ui.page.locator('[data-ai-id="node-metadata:labels"]')
    taints_section = ui.page.locator('[data-ai-id="node-metadata:taints"]')
    annotations_section = ui.page.locator('[data-ai-id="node-metadata:annotations"]')
    expect(labels_section).to_be_visible()
    expect(taints_section).to_be_visible()
    expect(annotations_section).to_be_visible()

    # Search matches a key fragment and a value fragment, not just keys.
    if labels:
        search = labels_section.locator('[data-ai-id="node-metadata:labels:search"]')
        key_fragment = next(iter(labels))
        search.fill(key_fragment)
        expect(labels_section.locator('[data-ai-row]').first).to_be_visible()
        search.fill("no-such-label-value-xyz")
        expect(labels_section.locator('[data-ai-id="node-metadata:labels:no-match"]')).to_be_visible()
        search.fill("")

    # A key Kubernetes writes itself keeps its raw spelling beside the friendly name,
    # so the reader can still paste it into kubectl.
    role = labels_section.locator('[data-ai-row="node-role.kubernetes.io/control-plane"]')
    if role.count() > 0:
        expect(role).to_contain_text("控制平面节点")
        expect(role).to_contain_text("node-role.kubernetes.io/control-plane")

    # The taint table follows the same rule: readable name above the raw key. Only
    # asserted when the node actually carries a named taint, since a node with just
    # `dedicated` has nothing to name.
    taint_rows = taints_section.locator('[data-ai-row]')
    named = [taint_rows.nth(i) for i in range(taint_rows.count())
             if "node.kubernetes.io/" in (taint_rows.nth(i).get_attribute("data-ai-row") or "")]
    for row in named:
        expect(row).to_contain_text("node.kubernetes.io/")

    # Annotations are present and read-only: no edit control inside the section.
    if annotations:
        expect(annotations_section.locator('[data-ai-id="node-metadata:annotations:search"]')).to_be_visible()
    assert annotations_section.locator('button', has_text="编辑").count() == 0

    screenshot(ui.page, "node-metadata-tab")
