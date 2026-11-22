from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

COMPONENTS = "/kapis/resources.kubesphere.io/v1alpha3/components"


def _components(ui) -> list[dict]:
    assert ui.api is not None
    status, body = ui.api.request("GET", COMPONENTS)
    if status != 200:
        pytest.skip("无法读取系统组件")
    # This endpoint answers a bare array rather than `{ items }`; accept both so the
    # case does not silently compare against an empty list.
    return body if isinstance(body, list) else (body.get("items") or []) if isinstance(body, dict) else []


def _state(component: dict) -> str:
    """The three states, matching `componentStatus` and the old `getComponentStatus`."""
    total = component.get("totalBackends") or 0
    healthy = component.get("healthyBackends") or 0
    if total == 0:
        return "stopped"
    return "healthy" if healthy == total else "warning"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENTS_01(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENTS-01 系统组件：模块计数、三态与双时间列。"""

    ui = cluster_management_page
    components = _components(ui)
    if not components:
        pytest.skip("平台没有组件数据，无法核对列表")

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/components")
    surface = ui.page.locator('[data-ai-id="components:surface"]')
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=120_000)

    headers = [t.strip() for t in surface.locator("thead th:visible").all_inner_texts() if t.strip()]
    required = ["名称", "状态", "健康后端", "运行时间", "启动时间"]
    positions = [headers.index(label) for label in required if label in headers]
    assert len(positions) == len(required), f"missing columns: {set(required) - set(headers)}"
    assert positions == sorted(positions), f"columns out of order: {headers}"

    # The list pages client-side at 20 rows (2026-11-19); the pager carries the real total.
    assert surface.locator("[data-ai-row]").count() == min(len(components), 20), (
        f"行数 {surface.locator('[data-ai-row]').count()} 与首页期望 {min(len(components), 20)} 不一致"
    )

    labels = {"healthy": "健康", "warning": "异常", "stopped": "已停止"}
    by_name = {c["name"]: c for c in components}

    # The status column is three-valued, and each value must match the numbers.
    for name, component in list(by_name.items())[:20]:
        cell = surface.locator(f'[data-ai-id="components:status:{name}"]')
        if cell.count() == 0:
            continue
        expected = labels[_state(component)]
        assert cell.inner_text().strip() == expected, (
            f"{name}: {component.get('healthyBackends')}/{component.get('totalBackends')} "
            f"显示为 {cell.inner_text().strip()}，期望 {expected}"
        )
        # 已停止 is a permitted state: neutral, never the danger tone.
        if expected == "已停止":
            assert "danger" not in (cell.inner_html() or ""), f"{name} 的已停止用了危险色"

    # 运行时间 is a duration; 启动时间 is an absolute timestamp.
    uptime = surface.locator('[data-ai-id^="components:uptime:"]').first
    started = surface.locator('[data-ai-id^="components:started:"]').first
    if uptime.count() and started.count():
        uptime_text = uptime.inner_text().strip()
        assert any(unit in uptime_text for unit in ("天", "小时", "分钟", "秒")), uptime_text
        assert ":" in started.inner_text(), started.inner_text()

    # One tile per installed module, plus 全部组件. 服务网格 is off on mlu370
    # (`status.configz.servicemesh=false`), so it must not be offered.
    tiles = surface.locator('[data-stat-key]')
    assert tiles.count() >= 3, "模块块缺失"

    monitoring_tile = surface.locator('[data-stat-key="monitoring"]').first
    if monitoring_tile.count():
        monitoring_count = sum(c.get("namespace") == "kubesphere-monitoring-system" for c in components)
        assert str(monitoring_count) in monitoring_tile.inner_text()

    # **The exception count counts `warning` only.** A module whose only non-healthy
    # components are stopped (0/0) must not show an exception badge — the old page's
    # `exceptionCount` incremented on `Warning` alone, and a stopped component is
    # allowed to be stopped.
    for group_key, namespace in [
        ("kubeaihub", "kubesphere-system"),
        ("kubernetes", "kube-system"),
        ("monitoring", "kubesphere-monitoring-system"),
        ("logging", "kubesphere-logging-system"),
        ("devops", "kubesphere-devops-system"),
    ]:
        warnings = sum(
            1 for c in components
            if c.get("namespace") == namespace and _state(c) == "warning"
        )
        badge = surface.locator(f'[data-ai-id="components:stats:unhealthy:{group_key}"]')
        if warnings == 0:
            assert badge.count() == 0, f"{group_key} 没有异常组件，却显示了异常数"
        else:
            assert badge.count() == 1, f"{group_key} 有 {warnings} 个异常组件，却没显示异常数"
            assert str(warnings) in badge.inner_text(), f"{group_key} 异常数应为 {warnings}，实际 {badge.inner_text()}"

    # A module tile filters the list to its namespace.
    if monitoring_tile.count():
        monitoring_tile.click()
        expect(surface.locator("[data-ai-row]")).to_have_count(
            min(sum(c.get("namespace") == "kubesphere-monitoring-system" for c in components), 20)
        )
        surface.locator('[data-stat-key="all"]').first.click()
        expect(surface.locator("[data-ai-row]")).to_have_count(min(len(components), 20))

    # Default order is 异常 → 已停止 → 健康. A stopped component must never sit above
    # a warning one: "is anything broken" is the first question.
    warnings = [c["name"] for c in components if _state(c) == "warning"]
    stopped = [c["name"] for c in components if _state(c) == "stopped"]
    if warnings and stopped:
        rows = [row.get_attribute("data-ai-row") for row in surface.locator("[data-ai-row]").all()]
        first_warning = next((i for i, n in enumerate(rows) if n in warnings), None)
        first_stopped = next((i for i, n in enumerate(rows) if n in stopped), None)
        if first_warning is not None and first_stopped is not None:
            assert first_warning < first_stopped, (
                f"已停止的组件排在了异常组件之前：{rows}"
            )

    screenshot(ui.page, "cluster-components")
