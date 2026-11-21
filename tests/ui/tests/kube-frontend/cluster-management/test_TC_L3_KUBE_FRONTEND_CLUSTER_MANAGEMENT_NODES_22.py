from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# The event table's status and time columns.
#
# Two things are asserted that a text-only reading would miss:
#   - the status column speaks the reader's language, not `Normal` / `Warning`;
#   - the time column carries the repeat count inside the same cell, because "× 9"
#     beside a timestamp says nothing about whether the nine happened in a minute or
#     a week. There is deliberately no separate 次数 column.
#
# The absolute timestamp is kept in the cell's `title`, so "when exactly" is still one
# hover away when a reader is lining an event up with a log line.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_22(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-22 事件状态与时间列。"""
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
    screenshot("node-events-status-time")

    header = surface.locator("thead th")
    labels = [header.nth(index).inner_text().strip() for index in range(header.count())]
    assert "状态" in labels, f"missing 状态 column in {labels}"
    assert "已发生时间" in labels, f"missing 已发生时间 column in {labels}"
    # The count lives inside the time cell; a column of its own would be the shape
    # this case exists to rule out.
    assert "次数" not in labels, f"a separate 次数 column came back: {labels}"

    status_index = labels.index("状态") + 1
    time_index = labels.index("已发生时间") + 1

    rows = surface.locator("tbody tr")
    assert rows.count() > 0, "no event rows to read"

    raw_types = {"Normal", "Warning"}
    for index in range(min(rows.count(), 20)):
        row = rows.nth(index)

        shown = row.locator(f"td:nth-child({status_index})").inner_text().strip()
        assert shown not in raw_types, f"event type printed raw: {shown!r}"

        cell = row.locator(f"td:nth-child({time_index})")
        text = cell.inner_text().strip()
        # A relative age ("3 分钟前") or an age plus the repeat span
        # ("42 秒前（近 3 天发生 9 次）") — never a bare clock time, which is what the
        # column showed before it answered "is this recent".
        assert "前" in text, f"time cell is not a relative age: {text!r}"
        assert cell.get_attribute("title"), "time cell lost its absolute timestamp"

    # A repeated event is where the merged shape is visible. Not every cluster has one
    # on the first page; say so rather than passing on an empty sample.
    repeated = [
        rows.nth(index).locator(f"td:nth-child({time_index})").inner_text().strip()
        for index in range(rows.count())
        if "发生" in rows.nth(index).locator(f"td:nth-child({time_index})").inner_text()
    ]
    if not repeated:
        pytest.skip("本节点第一页事件都是单次发生，合并形态未能取样")
    assert "近" in repeated[0] and "次" in repeated[0], repeated[0]
