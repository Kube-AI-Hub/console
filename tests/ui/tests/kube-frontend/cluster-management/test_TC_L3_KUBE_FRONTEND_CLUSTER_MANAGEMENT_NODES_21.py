from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# `BackOff` and `FailedScheduling` are terse even to a reader who knows Kubernetes. The
# reason cell carries a Chinese sentence above the raw token; the token stays visible
# because that is what `kubectl describe` prints and what the reader searches for.
#
# The catalogue is closed: a reason with no entry shows only itself. That is asserted
# here rather than in a unit test because it is a rule about what the cell renders.

# Reasons the catalogue carries, so the two-line shape can be asserted without pinning
# a particular event that happens to exist on the node.
KNOWN = {"BackOff", "FailedScheduling", "Scheduled", "Pulled", "Created", "Started"}


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_21(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-21 事件原因列的中文说明与原始原因。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    node = body["items"][0]["spec"]["nodeName"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:events"]').click()

    surface = ui.page.locator('[data-ai-id="node-detail:events"]')
    expect(surface).to_be_visible()
    screenshot("node-events-reason")

    # The reason column: header order is 类型 / 原因 / 来源 / 消息 / 已发生时间.
    header = surface.locator("thead th")
    labels = [header.nth(index).inner_text().strip() for index in range(header.count())]
    assert "原因" in labels, f"missing 原因 column in {labels}"

    cells = surface.locator("tbody tr td:nth-child(2)")
    assert cells.count() > 0, "no event rows to read"
    screenshot("node-events-reason-cells")

    known_seen = False
    for index in range(min(cells.count(), 20)):
        text = cells.nth(index).inner_text().strip()
        token = text.split("\n")[-1].strip()
        if token in KNOWN:
            known_seen = True
            # Two lines, and the first one is not the token: a cell that only repeated
            # the token would satisfy "contains the token" but explain nothing.
            assert "\n" in text, f"{token} rendered without its sentence: {text!r}"
            assert text.split("\n")[0].strip() != token
            continue
        # Unknown reason: the token alone. A guessed sentence is worse than a token the
        # reader can look up, so the cell must not have grown a second line.
        assert text == token, f"unknown reason {token} rendered extra text: {text!r}"

    # Not every cluster emits a catalogued reason within the first page; the assertion
    # above still holds, but say so rather than passing silently on an empty sample.
    if not known_seen:
        pytest.skip("本节点第一页事件里没有目录内的原因，两行形态未能取样")
