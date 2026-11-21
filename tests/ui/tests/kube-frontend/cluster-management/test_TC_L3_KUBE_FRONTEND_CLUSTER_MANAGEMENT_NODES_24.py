from __future__ import annotations

from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# Member-cluster node writes used to be refused in the browser: `coreWritePath` threw
# "the core group has no member-cluster form" and the dialog showed a platform-limitation
# message. That conclusion came from measuring two URLs that were not the member form
# (`/api/v1/clusters/<c>/...` → 404, `/kapis/...` → 405). The real form is
# `/api/clusters/<c>/v1/...`, which ks-apiserver serves for reads and writes; the old
# console had been using it all along. This case pins the write end to end, including
# the console's own proxy rule for that prefix — without it the browser receives
# `index.html` and reports "Not Found".


def _member_nodes(api) -> list[str]:
    status, body = api.request("GET", "/kapis/cluster.kubesphere.io/v1alpha1/clusters")
    if status != 200:
        return []
    names = [item["metadata"]["name"] for item in body.get("items") or []]
    return [name for name in names if name != "host"]


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_24(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-24 成员集群节点污点写入。"""
    ui = cluster_management_page
    assert ui.api is not None

    members = _member_nodes(ui.api)
    if not members:
        pytest.skip("该环境没有成员集群，无法验收成员集群写入")
    member = members[0]

    status, body = ui.api.request("GET", f"/api/clusters/{member}/v1/nodes")
    assert status == 200 and body["items"], f"{member} 没有可读节点"
    node = next((item for item in body["items"] if (item.get("spec") or {}).get("taints")), body["items"][0])
    name = node["metadata"]["name"]
    original = (node.get("spec") or {}).get("taints") or []

    try:
        # Seed one taint through the same path the console uses, so the case has
        # something to clear regardless of how the cluster is configured.
        seed = [{"key": "probe.kube-ai-hub.io/member-write", "value": "", "effect": "NoSchedule"}]
        status, _ = ui.api.request(
            "PATCH",
            f"/api/clusters/{member}/v1/nodes/{quote(name)}",
            body={"metadata": {"resourceVersion": node["metadata"]["resourceVersion"]}, "spec": {"taints": seed}},
            content_type="application/merge-patch+json",
        )
        assert status == 200, f"无法通过成员路径写入：{status}"

        ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{member}/nodes/{quote(name)}")
        expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible(timeout=60_000)

        # The console's own proxy must forward this prefix, not answer it with the SPA
        # shell. Without the rule the browser parses `index.html` as JSON and reports
        # "Not Found" while the API server could have performed the write.
        proxy = ui.page.evaluate(
            """async (path) => {
              const token = localStorage.getItem('kah_token');
              const response = await fetch(path, { headers: { Authorization: 'Bearer ' + token } });
              return { status: response.status, type: response.headers.get('content-type') || '' };
            }""",
            f"/kube-frontend/api/clusters/{member}/v1/nodes/{quote(name)}",
        )
        assert proxy["status"] == 200, proxy
        assert "application/json" in proxy["type"], proxy

        ui.page.locator('[data-ai-id="node-detail:tab:metadata"]').click()
        ui.page.locator('[data-ai-id="node-detail:edit-taints"]').click()
        surface = ui.page.locator('[data-ai-id="node-taints-bulk:surface"]')
        expect(surface).to_be_visible(timeout=60_000)
        expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

        # Clear every taint: the operation that used to fail with the member-cluster note.
        while ui.page.locator('[data-ai-id^="node-taints:common:row:"]').count():
            ui.page.locator('button[aria-label="删除该污点"]').first.click()

        ui.page.locator('[data-ai-id="node-taints-bulk:submit"]').click()
        result = ui.page.locator('[data-ai-id="node-taints-bulk:result"]')
        expect(result).to_contain_text("已更新", timeout=60_000)
        expect(result).not_to_contain_text("成员集群")
        expect(result).not_to_contain_text("无法从控制台写入")

        status, after = ui.api.request("GET", f"/api/clusters/{member}/v1/nodes/{quote(name)}")
        assert status == 200
        assert not (after.get("spec") or {}).get("taints"), after.get("spec")

        screenshot(ui.page, "node-taints-member-write")
    finally:
        status, current = ui.api.request("GET", f"/api/clusters/{member}/v1/nodes/{quote(name)}")
        if status == 200:
            ui.api.request(
                "PATCH",
                f"/api/clusters/{member}/v1/nodes/{quote(name)}",
                body={"metadata": {"resourceVersion": current["metadata"]["resourceVersion"]},
                      "spec": {"taints": original}},
                content_type="application/merge-patch+json",
            )
