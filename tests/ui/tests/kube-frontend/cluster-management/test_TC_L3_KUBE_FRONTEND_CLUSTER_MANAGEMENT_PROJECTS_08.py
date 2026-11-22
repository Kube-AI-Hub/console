from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def _unique(prefix: str) -> str:
    return f"{prefix}-{int(time.time()) % 100000}"


def _create_project(api, name: str, labels: dict[str, str] | None = None) -> None:
    metadata: dict = {"name": name}
    if labels:
        metadata["labels"] = labels
    status, body = api.request(
        "POST",
        "/api/v1/namespaces",
        {"apiVersion": "v1", "kind": "Namespace", "metadata": metadata},
    )
    assert status in (200, 201), (status, body)


def _role_bindings(api, namespace: str) -> list[dict]:
    status, body = api.request(
        "GET",
        f"/kapis/resources.kubesphere.io/v1alpha3/namespaces/{namespace}/rolebindings?limit=-1",
    )
    if status != 200:
        return []
    return (body or {}).get("items") or []


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_08(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-08 项目列表：行操作。"""

    ui = cluster_management_page
    assert ui.api is not None
    assigned = _unique("zz-e2e-assigned")
    unassigned = _unique("zz-e2e-free")
    created: list[str] = []

    # A workspace to assign to, and a real (non-admin) account to bind: using `admin`
    # would not distinguish "the binding worked" from "this account is a cluster admin".
    status, body = ui.api.request("GET", "/kapis/tenant.kubesphere.io/v1alpha2/workspaces?limit=-1")
    assert status == 200, (status, body)
    workspaces = [
        (item.get("metadata") or {}).get("name")
        for item in (body or {}).get("items") or []
        if (item.get("metadata") or {}).get("name") not in (None, "system-workspace")
    ]
    if not workspaces:
        pytest.skip("没有可分配的租户(企业空间)")
    workspace = workspaces[0]

    _status, members = ui.api.request(
        "GET",
        f"/kapis/iam.kubesphere.io/v1alpha2/workspaces/{workspace}/workspacemembers?limit=-1",
    )
    usernames = [
        item.get("username") or (item.get("metadata") or {}).get("name")
        for item in (members or {}).get("items") or []
    ]
    usernames = [name for name in usernames if name and name != "admin"]
    if not usernames:
        pytest.skip(f"租户(企业空间) {workspace} 没有可用于绑定的普通账号")
    username = usernames[0]

    try:
        _create_project(ui.api, assigned, {"kubesphere.io/workspace": workspace})
        created.append(assigned)
        _create_project(ui.api, unassigned)
        created.append(unassigned)

        ui.open("namespaces")
        ui.wait_ready("namespaces")
        surface = ui.surface("namespaces")

        def open_menu(name: str) -> None:
            row = surface.locator(f'[data-ai-row="{name}"]')
            expect(row).to_have_count(1, timeout=60_000)
            row.get_by_role("button", name="更多操作").click()
            expect(ui.page.get_by_role("menu")).to_be_visible(timeout=10_000)

        def item(label: str):
            return ui.page.get_by_role("menuitem", name=label)

        # --- menu contents per row state ------------------------------------------
        open_menu(assigned)
        expect(item("编辑信息")).to_be_visible()
        expect(item("编辑配额")).to_be_visible()
        expect(item("删除")).to_be_visible()
        # Already assigned: assigning again is not offered (old page: `!record.workspace`).
        expect(item("分配租户(企业空间)")).to_have_count(0)
        ui.page.keyboard.press("Escape")

        open_menu(unassigned)
        expect(item("分配租户(企业空间)")).to_be_visible()
        ui.page.keyboard.press("Escape")

        # --- 编辑信息: merge-patch of the two annotations --------------------------
        open_menu(assigned)
        item("编辑信息").click()
        expect(ui.page.locator("#ai-field-alias")).to_be_visible(timeout=10_000)
        ui.page.locator("#ai-field-alias").fill("E2E改名")
        ui.page.get_by_role("button", name="确定").last.click()
        ui.page.wait_for_timeout(2000)
        expect(surface.locator(f'[data-ai-id="projects:link:{assigned}"]')).to_have_text(
            f"E2E改名({assigned})"
        )

        # --- 编辑配额: read on demand, then upsert --------------------------------
        open_menu(assigned)
        item("编辑配额").click()
        expect(ui.page.locator("#ai-field-requests_cpu")).to_be_visible(timeout=15_000)
        ui.page.locator("#ai-field-requests_cpu").fill("2")
        ui.page.get_by_role("button", name="确定").last.click()
        ui.page.wait_for_timeout(2500)
        quota_status, quota_body = ui.api.request("GET", f"/api/v1/namespaces/{assigned}/resourcequotas")
        assert quota_status == 200, (quota_status, quota_body)
        hard: dict = {}
        for entry in (quota_body or {}).get("items") or []:
            hard.update(((entry.get("spec") or {}).get("hard")) or {})
        assert hard.get("requests.cpu") == "2", hard

        # --- 分配租户(企业空间): two writes, and the RoleBinding must exist -------------
        open_menu(unassigned)
        item("分配租户(企业空间)").click()
        workspace_field = ui.page.locator("#ai-field-workspace")
        expect(workspace_field).to_be_visible(timeout=15_000)
        # The administrator picker has nothing to offer until a workspace is chosen.
        expect(ui.page.locator("#ai-field-username")).to_be_disabled()

        workspace_field.click()
        ui.page.get_by_role("option", name=workspace).click()
        username_field = ui.page.locator("#ai-field-username")
        expect(username_field).to_be_enabled(timeout=15_000)
        username_field.click()
        ui.page.get_by_role("option", name=username).click()
        ui.page.get_by_role("button", name="确定").last.click()
        ui.page.wait_for_timeout(3000)

        _status, project = ui.api.request("GET", f"/api/v1/namespaces/{unassigned}")
        labels = ((project or {}).get("metadata") or {}).get("labels") or {}
        # The first write: the workspace label, merged with whatever labels existed.
        assert labels.get("kubesphere.io/workspace") == workspace, labels

        bindings = _role_bindings(ui.api, unassigned)
        bound = [
            entry for entry in bindings
            if any(
                subject.get("kind") == "User" and subject.get("name") == username
                for subject in (entry.get("subjects") or [])
            )
        ]
        # The second write is the one a label-only implementation loses.
        assert bound, f"{username} 在 {unassigned} 没有 RoleBinding：{bindings}"
        assert any(((entry.get("roleRef") or {}).get("name")) == "admin" for entry in bound), bound

        screenshot(ui.page, "cluster-project-row-actions")

        # --- 删除: typed confirmation --------------------------------------------
        open_menu(unassigned)
        item("删除").click()
        confirm = ui.page.get_by_role("button", name="删除").last
        expect(confirm).to_be_disabled(timeout=10_000)
        ui.page.get_by_label("请输入").fill(unassigned)
        expect(confirm).to_be_enabled()
        confirm.click()
        ui.page.wait_for_timeout(3000)
        gone_status, _gone = ui.api.request("GET", f"/api/v1/namespaces/{unassigned}")
        assert gone_status == 404, gone_status
        created.remove(unassigned)
    finally:
        for name in created:
            ui.api.request("DELETE", f"/api/v1/namespaces/{name}")
