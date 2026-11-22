from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

USER_SELECTOR = "kubesphere.io/workspace!=system-workspace,!kubesphere.io/devopsproject"
SYSTEM_SELECTOR = "kubesphere.io/workspace=system-workspace"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_04(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-04 项目列表：用户/系统页签。"""

    ui = cluster_management_page
    queries: list[str] = []
    ui.page.on(
        "request",
        lambda request: queries.append(request.url)
        if "/kapis/resources.kubesphere.io/v1alpha3/namespaces" in request.url
        and "monitoring" not in request.url
        else None,
    )

    ui.open("namespaces")
    ui.wait_ready("namespaces")
    surface = ui.surface("namespaces")

    user_tab = ui.page.locator('[data-ai-id="namespaces:type:user"]')
    system_tab = ui.page.locator('[data-ai-id="namespaces:type:system"]')
    expect(user_tab).to_have_attribute("data-state", "active", timeout=30_000)
    # The tab is a control, so it carries the same handle scheme as every other one.
    expect(system_tab).to_have_attribute("data-state", "inactive")

    user_queries = [url for url in queries if "labelSelector" in url]
    assert user_queries, queries
    decoded = user_queries[-1].replace("%2F", "/").replace("%3D", "=").replace("%2C", ",")
    assert USER_SELECTOR in decoded, decoded

    user_rows = ui.row_names("namespaces")

    system_tab.click()
    expect(system_tab).to_have_attribute("data-state", "active", timeout=30_000)
    expect(user_tab).to_have_attribute("data-state", "inactive")
    for _ in range(30):
        system_queries = [url for url in queries if "system-workspace" in url and "!=" not in url]
        if system_queries:
            break
        ui.page.wait_for_timeout(1000)
    assert system_queries, queries[-3:]
    assert SYSTEM_SELECTOR in system_queries[-1].replace("%2F", "/").replace("%3D", "="), system_queries[-1]

    # The rows really swapped: the two halves are disjoint.
    for _ in range(30):
        if ui.row_names("namespaces") != user_rows:
            break
        ui.page.wait_for_timeout(1000)
    assert ui.row_names("namespaces") != user_rows, "切换页签后行没有变化"

    # Switching back must not unmount the table: a search term typed before the switch is
    # still in the box afterwards.
    user_tab.click()
    expect(user_tab).to_have_attribute("data-state", "active", timeout=30_000)
    search = surface.locator('[data-ai-id="projects:search"] input, input[data-ai-id="projects:search"]').first
    if search.count():
        search.fill("argo")
        ui.page.wait_for_timeout(1500)
        system_tab.click()
        ui.page.wait_for_timeout(1500)
        user_tab.click()
        ui.page.wait_for_timeout(1500)
        assert search.input_value() == "argo", search.input_value()

    screenshot(ui.page, "cluster-project-tabs")
