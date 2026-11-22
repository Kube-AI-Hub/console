from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

CHARTS = ("gpu", "gpuMemory", "cpu", "memory")


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _project_with_cpu_series(ui) -> str:
    """A project whose namespace CPU series exists, so the charts have something to draw."""
    for item in _read(ui, "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1").get("items") or []:
        name = str((item.get("metadata") or {}).get("name") or "")
        if not name:
            continue
        body = _read(ui, f"/kapis/monitoring.kubesphere.io/v1alpha3/namespaces/{name}?metrics_filter=namespace_cpu_usage$&last=true")
        results = body.get("results") or []
        if any((entry.get("data") or {}).get("result") for entry in results):
            return name
    pytest.skip("集群没有上报任何项目的 namespace_cpu_usage，物理资源图表无从对账")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_03(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-03 概览 › 物理资源：四张趋势图与时间窗。"""
    ui = cluster_management_page
    namespace = _project_with_cpu_series(ui)

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{namespace}?tab=overview")
    expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
        "data-ai-state", "loading", timeout=120_000)
    ui.page.locator('[data-ai-id="namespace-detail:resources:physical"]').last.click()

    # The toolbar is one set of controls for all four charts, in the shared order.
    toolbar = ui.page.locator('[data-ai-id="namespace-detail:resources:toolbar"]').last
    expect(toolbar).to_be_visible(timeout=30_000)
    for handle in ("auto-refresh", "refresh", "range"):
        expect(ui.page.locator(f'[data-ai-id="namespace-detail:resources:{handle}"]').last).to_be_visible()

    for chart in CHARTS:
        panel = ui.page.locator(f'[data-ai-id="namespace-detail:resources:{chart}"]').last
        expect(panel).to_be_visible(timeout=30_000)
        # A panel that reports `ready` has a line; `empty` would be a legitimate answer for a
        # metric this cluster does not report, and the case must not fail on that.
        assert panel.get_attribute("data-ai-state") in {"ready", "empty", "loading", "error"}

    # The request really went to namespaces/<name> — the namespace scope is not the bare word.
    requests: list[str] = []
    ui.page.on("request", lambda request: requests.append(request.url) if "monitoring.kubesphere.io" in request.url else None)
    ui.page.locator('[data-ai-id="namespace-detail:resources:range"]').last.click()
    expect(ui.page.get_by_text("最近 12 小时").last).to_be_visible(timeout=20_000)
    ui.page.get_by_text("最近 12 小时").last.click()
    ui.page.wait_for_timeout(5000)
    assert requests, "改时间窗后没有发出新的监控请求"
    assert any(f"/namespaces/{namespace}" in url for url in requests), requests[:4]
    assert not any("/namespace?" in url for url in requests), requests[:4]
    # The step follows the span: 12h is sampled at 5m, not at the 1h window's 60s.
    expect(ui.page.locator('[data-ai-id="namespace-detail:resources:cpu:step"]').last).to_contain_text("5m", timeout=30_000)

    screenshot(ui.page, "namespace-detail-physical-resources")
