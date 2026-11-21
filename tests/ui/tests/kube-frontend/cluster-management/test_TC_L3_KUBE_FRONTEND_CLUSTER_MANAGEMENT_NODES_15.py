from __future__ import annotations

from urllib.parse import parse_qs, quote, urlparse

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# One auto-refresh interval plus slack: the timer fires at 30s and the read has to
# land before the next assertion. Kept above the interval so the tick is not raced.
TICK_MS = 38_000


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_15(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-15 共享时间范围与自动刷新。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    name = body["items"][0]["metadata"]["name"]

    # Every range read the page issues, so "the window moved" is measured on the wire
    # rather than guessed from a label.
    reads: list[dict[str, list[str]]] = []

    def record(request):
        if "monitoring.kubesphere.io/v1alpha3/nodes/" in request.url and "start=" in request.url:
            reads.append(parse_qs(urlparse(request.url).query))

    ui.page.on("request", record)
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:monitor"]').click()
    monitor = ui.page.locator('[data-ai-id="node-detail:monitor"]')
    expect(monitor).to_have_attribute("data-ai-state", "ready", timeout=60_000)

    # One set of controls, and the plots carry none of their own.
    toolbar = ui.page.locator('[data-ai-id="node-detail:monitor:toolbar"]')
    expect(toolbar).to_be_visible()
    expect(toolbar.locator('[data-ai-id="node-detail:monitor:range"]')).to_have_count(1)
    expect(toolbar.locator('[data-ai-id="node-detail:monitor:auto-refresh"]')).to_have_count(1)
    expect(toolbar.locator('[data-ai-id="node-detail:monitor:refresh"]')).to_have_count(1)
    assert ui.page.locator('[data-ai-id^="node-detail:chart:"][data-ai-id$=":range"]').count() == 0, \
        "十九张图不得各自出现第二个时间范围选择器"

    auto = toolbar.locator('[data-ai-id="node-detail:monitor:auto-refresh"]')
    expect(auto).to_have_attribute("aria-pressed", "true")

    # The timer moves the window: a second read arrives whose `end` is later.
    first = len(reads)
    assert first > 0, "打开监控页签应先发出一次范围读取"
    before_end = int(reads[-1]["end"][0])
    ui.page.wait_for_timeout(TICK_MS)
    assert len(reads) > first, "自动刷新每 30 秒应再读一次"
    after_end = int(reads[-1]["end"][0])
    assert after_end > before_end, f"滚动窗口应向前移动：{before_end} → {after_end}"
    # The tick must not veil: a veil here would strobe every 30 seconds.
    assert ui.page.locator('[data-ai-id^="node-detail:chart:"][data-ai-id$=":refreshing"]').count() == 0, \
        "自动刷新不得显示刷新遮罩"
    # Nor may it fall back to the first-load skeleton.
    assert ui.page.locator('[data-ai-id^="node-detail:chart:"][data-ai-id$=":loading"]').count() == 0, \
        "自动刷新不得闪回首屏骨架"
    screenshot(ui.page, "node-monitor-auto-refresh")

    # A reader's refresh keeps the curves and veils them while it runs.
    cpu_chart = ui.page.locator('[data-ai-id="node-detail:chart:cpu:chart"]')
    expect(cpu_chart).to_be_visible()
    toolbar.locator('[data-ai-id="node-detail:monitor:refresh"]').click()
    expect(ui.page.locator('[data-ai-id="node-detail:chart:cpu:refreshing"]')).to_be_visible(timeout=15_000)
    expect(cpu_chart).to_be_visible()
    expect(ui.page.locator('[data-ai-id="node-detail:chart:cpu:refreshing"]')).to_have_count(0, timeout=30_000)

    # Pausing stops the timer.
    auto.click()
    expect(auto).to_have_attribute("aria-pressed", "false")
    paused_at = len(reads)
    ui.page.wait_for_timeout(TICK_MS)
    assert len(reads) == paused_at, "暂停后不应再发范围读取"
    auto.click()
    expect(auto).to_have_attribute("aria-pressed", "true")

    # A preset moves the window; every chart follows it (one shared selection).
    toolbar.locator('[data-ai-id="node-detail:monitor:range"]').click()
    ui.page.get_by_role("option", name="最近 10 分钟").click()
    expect(toolbar.locator('[data-ai-id="node-detail:monitor:range"]')).to_contain_text("10 分钟")
    # Wait for the read the new selection triggers rather than for a fixed delay: the
    # assertion is "the window was re-read", and a sleep races both the request and the
    # 30-second tick that may land inside it.
    ui.page.wait_for_function(
        """() => performance.getEntriesByType('resource')
          .filter((e) => e.name.includes('/nodes/') && e.name.includes('start='))
          .some((e) => {
            const q = new URL(e.name).searchParams;
            return Number(q.get('end')) - Number(q.get('start')) === 600;
          })""",
        timeout=30_000,
    )

    # The switch and the selection survive a tab round trip.
    ui.page.locator('[data-ai-id="node-detail:tab:status"]').click()
    ui.page.locator('[data-ai-id="node-detail:tab:monitor"]').click()
    expect(ui.page.locator('[data-ai-id="node-detail:monitor"]')).to_have_attribute("data-ai-state", "ready", timeout=60_000)
    expect(ui.page.locator('[data-ai-id="node-detail:monitor:auto-refresh"]')).to_have_attribute("aria-pressed", "true")
    expect(ui.page.locator('[data-ai-id="node-detail:monitor:range"]')).to_contain_text("10 分钟")

    for width in (1024, 1280):
        ui.page.set_viewport_size({"width": width, "height": 1000})
        # Measured after the chart library re-lays out; see the note in NODES-14.
        ui.page.wait_for_function(
            "() => document.documentElement.scrollWidth <= window.innerWidth", timeout=5_000)
        screenshot(ui.page, f"node-monitor-controls-{width}")
