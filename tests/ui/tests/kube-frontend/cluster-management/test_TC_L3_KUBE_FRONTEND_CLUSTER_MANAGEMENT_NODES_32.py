from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# A node runs pods from a dozen projects, and a handful of them are the ones that are not
# running. Both questions used to need the search box and a name to type; the toolbar now
# has a project picker and a status picker. The list is read whole in one paged sweep, so
# both narrow what is already in the browser — the assertions are about the rows that
# remain, not about a request being sent.
#
# The pickers are ai-kit `Select`s, so their options are addressed by role, the same way
# every other Radix select in this suite is (`cluster-edit-info`, `cluster-list`).


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_32(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-32 容器组页签的项目与状态筛选。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    pod = body["items"][0]
    node = pod["spec"]["nodeName"]
    namespace = pod["metadata"]["namespace"]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:pods"]').click()
    surface = ui.page.locator('[data-ai-id="node-detail:pods"]')
    expect(surface).to_be_visible()

    project = surface.locator('[data-ai-id="node-pods:filter:project"]')
    status_picker = surface.locator('[data-ai-id="node-pods:filter:status"]')
    expect(project).to_be_visible()
    expect(status_picker).to_be_visible()
    expect(project).to_contain_text("全部项目")
    expect(status_picker).to_contain_text("全部状态")
    screenshot(ui.page, "node-pods-filters")

    # The pod list is its own read; the toolbar renders before it resolves.
    expect(surface.locator("tbody tr[data-ai-row]").first).to_be_visible(timeout=60_000)

    # 1. The project picker lists the projects this node's pods belong to, sorted, and
    #    picking one leaves that project's rows.
    # The options come from the rows, so they exist only after the read has landed.
    expect(surface.locator("tbody tr[data-ai-row] [data-ai-id='node-pods:project']").first).to_be_visible()
    project.click()
    options = ui.page.get_by_role("option")
    expect(options.first).to_be_visible()
    labels = [options.nth(index).inner_text().strip() for index in range(options.count())]
    assert namespace in labels, f"the first pod's project {namespace} is not offered: {labels}"
    real = [label for label in labels if not label.startswith("全部")]
    assert real == sorted(real), f"project options are not sorted: {labels}"
    ui.page.get_by_role("option", name=namespace, exact=True).first.click()

    expect(surface.locator('[data-ai-id="node-pods:filter:project"]')).to_contain_text(namespace)
    projects = surface.locator("tbody tr[data-ai-row] [data-ai-id='node-pods:project']")
    assert projects.count() > 0
    for index in range(projects.count()):
        assert projects.nth(index).inner_text().strip() == namespace, "a row from another project survived"
    screenshot(ui.page, "node-pods-filtered-project")

    # 2. Back to all projects, then the status picker narrows to one of the three states
    #    the column itself prints.
    project.click()
    ui.page.get_by_role("option", name="全部项目", exact=True).first.click()
    expect(surface.locator('[data-ai-id="node-pods:filter:project"]')).to_contain_text("全部项目")

    status_picker.click()
    state_options = ui.page.get_by_role("option")
    expect(state_options.first).to_be_visible()
    state_labels = [state_options.nth(index).inner_text().strip() for index in range(state_options.count())]
    for expected in ("运行中", "等待中", "已终止"):
        assert any(expected in label for label in state_labels), f"missing state {expected} in {state_labels}"
    ui.page.get_by_role("option", name="运行中", exact=True).first.click()
    expect(surface.locator('[data-ai-id="node-pods:filter:status"]')).to_contain_text("运行中")
    badges = surface.locator("tbody tr[data-ai-row] [data-ai-id^='node-pods:status:']")
    assert badges.count() > 0
    for index in range(badges.count()):
        assert badges.nth(index).inner_text().strip() == "运行中", "a row with another state survived"
    screenshot(ui.page, "node-pods-filtered-status")

    # 3. No match says so and offers a way back, rather than an empty table that reads as
    #    "this node has no pods".
    surface.locator('[data-ai-id="node-pods:search"]').fill("zzz-no-such-pod")
    expect(surface.locator('[data-ai-id="node-pods:search:clear"]')).to_be_visible()
    expect(surface.locator("tbody tr[data-ai-row]")).to_have_count(0)
    surface.locator('[data-ai-id="node-pods:search:clear"]').click()
    expect(surface.locator("tbody tr[data-ai-row]").first).to_be_visible()
