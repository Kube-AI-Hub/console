from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

PODS = "/kapis/resources.kubesphere.io/v1alpha3/pods"

#: The four-state words the column and the filter share.
STATE_LABELS = ("等待中", "运行中", "已完成", "错误")


def _rows(ui, status: str) -> list[dict]:
    code, body = ui.api.request("GET", f"{PODS}?limit=20&status={status}")
    assert code == 200, f"读取 status={status} 失败：{code}"
    return list(body.get("items") or [])


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_05(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-05 状态词表与原因。"""
    ui = cluster_management_page
    assert ui.api is not None

    completed = _rows(ui, "Completed")
    if not completed:
        pytest.skip("集群里没有已完成的容器组")
    finished_name = completed[0]["metadata"]["name"]

    ui.open_pods()
    surface = ui.surface("cluster-pods")
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

    # Narrow to the state the object is in, so the row is on the page.
    with ui.page.expect_response(
        lambda response: "status=Completed" in response.url and "limit=1" not in response.url,
        timeout=90_000,
    ):
        ui.pod_band_tile("completed").click()
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)

    if surface.locator(f'tbody tr[data-ai-row="{finished_name}"]').count() == 0:
        pytest.skip(f"{finished_name} 不在当前页")

    # A Succeeded pod is 已完成. `已终止` would be a word the filter never sends, and
    # `Succeeded` would be a raw API enum inside a Chinese table.
    status_text = ui.pod_status_cell(finished_name).inner_text().strip()
    assert status_text == "已完成", f"已完成状态的容器组显示为 {status_text!r}"
    assert status_text in STATE_LABELS, status_text

    # Every rendered status cell uses that vocabulary — no row may print an enum.
    for text in surface.locator('[data-ai-id^="cluster-pods:status:"]').all_inner_texts():
        assert text.strip() in STATE_LABELS, text

    screenshot(ui.page, "cluster-pods-status-vocabulary")

    # A waiting row, when there is one, carries the condition control.
    waiting = _rows(ui, "Waiting")
    if not waiting:
        return
    name = waiting[0]["metadata"]["name"]
    with ui.page.expect_response(
        lambda response: "status=Waiting" in response.url and "limit=1" not in response.url,
        timeout=90_000,
    ):
        ui.pod_band_tile("waiting").click()
    expect(surface).not_to_have_attribute("aria-busy", "true", timeout=90_000)
    if surface.locator(f'tbody tr[data-ai-row="{name}"]').count() == 0:
        return
    assert ui.pod_status_cell(name).inner_text().strip() == "等待中"
    expect(ui.page.locator(f'[data-ai-id="cluster-pods:conditions:{name}"]')).to_be_visible()
    screenshot(ui.page, "cluster-pods-waiting-conditions")
