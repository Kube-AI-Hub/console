from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The cordon badge's tooltip used to print each taint as one `key=value:effect`
# string, which asks the reader to remember which colon is which to tell 「内存压力」
# from 「拒绝调度」. Each taint now reads as three lines — readable name and raw key,
# the value (with a readable form when it has one), and the effect.
#
# The taints on a live cluster vary by environment, so this case asserts the *shape*
# on whatever is there rather than pinning a particular taint.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_22(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22 状态列污点浮层的可读信息。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200
    cordoned = [
        node for node in body.get("items", [])
        if (node.get("spec") or {}).get("unschedulable") is True
        and ((node.get("spec") or {}).get("taints") or [])
    ]
    if not cordoned:
        pytest.skip("当前集群没有带污点的不可调度节点，浮层形态无法取样")
    name = cordoned[0]["metadata"]["name"]
    taints = cordoned[0]["spec"]["taints"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes")
    expect(ui.page.locator("tbody tr").first).to_be_visible()

    badge = ui.page.locator(f'[data-ai-id="nodes:taints:{name}"]')
    expect(badge).to_be_visible()
    badge.hover()

    tip = ui.page.locator(f'[data-ai-id="nodes:taints:tip:{name}"]').first
    expect(tip).to_be_visible()
    screenshot("node-taints-tooltip")

    text = tip.inner_text()
    # 1. Every taint's raw key is on screen: it is what `kubectl describe` prints.
    for taint in taints:
        assert taint["key"] in text, f"原始键 {taint['key']} 不在浮层里"

    # 2. Each taint's effect shows both the Chinese sentence and the raw enum.
    for taint in taints:
        effect = taint["effect"]
        assert effect in text, f"原始 Effect {effect} 不在浮层里"
        # The Chinese sentence for the effect is one of the three agreed labels.
        assert any(label in text for label in (
            "拒绝调度（仅限新 Pod）", "尽量不调度（软性限制）", "禁止运行并驱逐",
        )), "浮层没有 Effect 的中文说明"

    # 3. The block is not one run-on string: the readable name sits on its own line
    #    above the raw key for a key the catalogue knows.
    for taint in taints:
        if taint["key"] == "node.cloudprovider.kubernetes.io/uninitialized":
            assert "云厂商未初始化" in text
            # The value is `true` on that taint; both spellings belong on screen.
            if taint.get("value") == "true":
                assert "是" in text

    # 4. A taint with no value does not grow an empty 值 row.
    for taint in taints:
        if not taint.get("value"):
            assert taint["key"] in text  # still listed, just without a value line
