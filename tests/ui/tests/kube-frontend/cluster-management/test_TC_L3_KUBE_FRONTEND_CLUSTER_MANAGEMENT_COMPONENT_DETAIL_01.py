from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_COMPONENT_DETAIL_01(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-COMPONENT_DETAIL-01 系统组件详情与后端容器组。"""

    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/kapis/resources.kubesphere.io/v1alpha3/components")
    if status != 200:
        pytest.skip("无法读取系统组件")
    components = body if isinstance(body, list) else (body.get("items") or []) if isinstance(body, dict) else []
    if not components:
        pytest.skip("平台没有组件数据")

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/components")
    surface = ui.page.locator('[data-ai-id="components:surface"]').last
    expect(surface).to_be_visible(timeout=30_000)
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)

    # Enter through the real affordance, picking a component that **has** backends.
    # The first row is an unhealthy one by design (that is the point of the list), and a
    # stopped component legitimately has no pods to show.
    with_backends = [c for c in components if (c.get("totalBackends") or 0) > 0]
    if not with_backends:
        pytest.skip("平台没有带后端的组件，无法核对容器组")
    target = with_backends[0]
    link = ui.page.locator(f'[data-ai-id="components:link:{target["name"]}"]')
    if link.count() == 0:
        pytest.skip(f'{target["name"]} 不在首页')
    link.click()

    detail = ui.page.locator('[data-ai-id="component-detail"]').last
    expect(detail).to_be_visible(timeout=30_000)
    expect(detail).not_to_have_attribute("data-ai-state", "loading", timeout=60_000)
    expect(ui.page.get_by_role("heading", name=target["name"])).to_be_visible()

    # The attribute block carries the facts the old page's 属性区 carried, plus the
    # selector that explains which pods are this component's backends.
    for handle in [
        "component-detail:status",
        "component-detail:cluster",
        "component-detail:namespace",
        "component-detail:health",
        "component-detail:started-at",
        "component-detail:selector",
    ]:
        expect(ui.page.locator(f'[data-ai-id="{handle}"]')).to_be_visible()

    # 已停止 is a permitted state: neutral, never the danger tone.
    status_cell = ui.page.locator('[data-ai-id="component-detail:status"]')
    if (target.get("totalBackends") or 0) == 0:
        assert "danger" not in (status_cell.inner_html() or ""), "已停止的详情用了危险色"

    pods_table = ui.page.locator('[data-ai-id="component-pods"]')
    no_pods = ui.page.locator('[data-ai-id="component-detail:no-pods"]')
    expect(pods_table.or_(no_pods)).to_be_visible(timeout=30_000)
    if pods_table.count():
        headers = [t.strip() for t in pods_table.locator("thead th:visible").all_inner_texts() if t.strip()]
        for expected in ["名称", "项目 / 容器组 IP", "GPU 用量", "GPU 显存用量", "CPU", "内存"]:
            assert expected in headers, f"missing column {expected} in {headers}"
        # The table shell renders while the pod read is in flight; the row is the
        # arrival signal, not the table.
        expect(pods_table.locator("[data-ai-row]").first).to_be_visible(timeout=30_000)

        # The row expands into its containers, which is where logs and a terminal live.
        expand = pods_table.locator('button[aria-label="展开"]').first
        if expand.count():
            expand.click()
            containers = ui.page.locator('[data-ai-id="node-pods:containers:dialog"]')
            expect(containers).to_be_visible(timeout=20_000)
            assert containers.locator("[data-ai-row]").count() > 0

    screenshot(ui.page, "component-detail")
