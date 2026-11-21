from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# `InputSearch` only draws its clear button when it is given a label, and neither the pod
# tab nor the event tab passed one — so a typed query could only be removed by
# backspacing, while the node list's search box on the same screen had the button. The
# label now comes from the shared `filterLabels` object; this case pins the rendered
# control in both tabs and checks it against the page-level box it should match.


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_20(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-20 容器组与事件页签的搜索框可一键清空。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/pods")
    assert status == 200 and body["items"]
    pod = body["items"][0]
    node = pod["spec"]["nodeName"]
    fragment = pod["metadata"]["name"][:6]

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(node)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()

    def assert_clearable(kind: str, label: str) -> None:
        """Type, clear, and confirm the box and the button both go back to idle."""
        ui.page.locator(f'[data-ai-id="node-detail:tab:{kind}"]').click()
        search = ui.page.locator(f'[data-ai-id="node-{kind}:search"]')
        expect(search).to_be_visible()

        # Before typing there is nothing to clear, so the button must be absent — a
        # permanently visible button would also be wrong.
        assert ui.page.locator(f'[data-ai-id="node-{kind}:search:clear"]').count() == 0

        search.fill(fragment)
        clear = ui.page.locator(f'[data-ai-id="node-{kind}:search:clear"]')
        expect(clear).to_be_visible()
        # The accessible name is the translated sentence, not the library's default.
        assert clear.get_attribute("aria-label") == label
        screenshot(f"node-{kind}-search-clear")

        clear.click()
        expect(search).to_have_value("")
        assert ui.page.locator(f'[data-ai-id="node-{kind}:search:clear"]').count() == 0

    assert_clearable("pods", "清除按名称搜索")
    assert_clearable("events", "清除按名称搜索")

    # 3. The page-level search box on the node list is the reference the two tabs now
    #    match: same component, same clear affordance.
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes")
    page_search = ui.page.locator('[data-ai-id="nodes:search"]')
    if page_search.count() == 0:
        page_search = ui.page.get_by_role("searchbox").first
    expect(page_search).to_be_visible()
    page_search.fill(fragment)
    expect(ui.page.get_by_role("button", name="清除按名称或 IP 搜索")).to_be_visible()
