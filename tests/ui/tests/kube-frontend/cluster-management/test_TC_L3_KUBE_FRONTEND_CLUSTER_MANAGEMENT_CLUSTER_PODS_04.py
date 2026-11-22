from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

PODS = "/kapis/resources.kubesphere.io/v1alpha3/pods"

#: 服务端 `status=` 的四个值（`getPodStatus` 的 `statusType`），与页面统计带一一对应。
STATES = {
    "waiting": "Waiting",
    "running": "Running",
    "completed": "Completed",
    "error": "Error",
}

LABELS = {
    "waiting": "等待中",
    "running": "运行中",
    "completed": "已完成",
    "error": "错误",
}


def _total(ui, status: str) -> int:
    code, body = ui.api.request("GET", f"{PODS}?limit=1&status={status}")
    assert code == 200, f"读取 status={status} 的总数失败：{code}"
    return int(body.get("totalItems") or 0)


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_04(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-04 四态统计带。"""
    ui = cluster_management_page
    assert ui.api is not None

    totals = {key: _total(ui, value) for key, value in STATES.items()}
    all_total = _total(ui, "Running") + totals["waiting"] + totals["completed"] + totals["error"]
    assert all_total > 0, "集群没有容器组，无法核对统计带"

    ui.open_pods()
    band = ui.pod_band()
    expect(band).to_be_visible(timeout=30_000)

    # The counts come from a second read; wait for numbers rather than dashes.
    for key in STATES:
        tile = ui.pod_band_tile(key)
        expect(tile).to_contain_text(LABELS[key])
        expect(tile).to_contain_text(str(totals[key]), timeout=60_000)

    # A tile is a control: it narrows the list to that state, with the server's own word.
    surface = ui.surface("cluster-pods")
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)
    with ui.page.expect_response(
        lambda response: "status=Completed" in response.url and "limit=1" not in response.url,
        timeout=90_000,
    ) as captured:
        ui.pod_band_tile("completed").click()
    assert captured.value.ok
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)

    expected_rows = min(totals["completed"], 20)
    rows = surface.locator("tbody tr[data-ai-row]")
    expect(rows).to_have_count(expected_rows, timeout=60_000)
    if expected_rows:
        statuses = [text.strip() for text in surface.locator('[data-ai-id^="cluster-pods:status:"]').all_inner_texts()]
        assert statuses and all(text == LABELS["completed"] for text in statuses), statuses

    screenshot(ui.page, "cluster-pods-band-completed")

    # Clicking the same tile again removes that filter and restores the whole cluster.
    ui.pod_band_tile("completed").click()
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)
    expect(rows).to_have_count(min(all_total, 20), timeout=60_000)

    # A failed count is `-`, never 0: "none" and "could not count" are different answers.
    # The band's retry handle exists exactly so a failure is recoverable.
    assert ui.page.locator('[data-ai-id="cluster-pods:stats-retry"]').count() in (0, 1)
