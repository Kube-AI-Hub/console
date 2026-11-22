from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_05(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-05 项目列表：名称与别名合并。"""

    ui = cluster_management_page
    assert ui.api is not None

    namespaces = ui.list_namespaces()
    if not namespaces:
        pytest.skip("集群没有项目")
    aliased = [
        item for item in namespaces
        if ((item.get("metadata") or {}).get("annotations") or {}).get("kubesphere.io/alias-name")
    ]
    plain = [
        item for item in namespaces
        if not ((item.get("metadata") or {}).get("annotations") or {}).get("kubesphere.io/alias-name")
    ]

    ui.open("namespaces")
    ui.wait_ready("namespaces")
    surface = ui.surface("namespaces")

    headers = ui.headers("namespaces")
    # One cell for both, which is why the old page's list fit: two columns for one object
    # made the reader match them by eye.
    assert "别名" not in headers, headers
    assert "名称" in headers, headers

    if aliased:
        target = aliased[0]
        name = target["metadata"]["name"]
        alias = target["metadata"]["annotations"]["kubesphere.io/alias-name"]
        link = surface.locator(f'[data-ai-id="projects:link:{name}"]')
        expect(link).to_be_visible(timeout=30_000)
        assert link.inner_text().strip() == f"{alias}({name})", link.inner_text()
    else:
        # mlu370 has no aliased project (0 of 31); the jsdom case covers this branch.
        pytest.skip("集群里没有带别名的项目")

    if plain:
        name = plain[0]["metadata"]["name"]
        link = surface.locator(f'[data-ai-id="projects:link:{name}"]')
        if link.count():
            assert link.inner_text().strip() == name, link.inner_text()

    screenshot(ui.page, "cluster-project-merged-name")
