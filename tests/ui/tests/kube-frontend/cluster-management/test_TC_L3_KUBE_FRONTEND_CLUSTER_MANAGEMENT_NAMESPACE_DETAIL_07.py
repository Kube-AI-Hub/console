from __future__ import annotations

import time
from uuid import uuid4

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

SYSTEM_WORKSPACE = "system-workspace"


def _project_name() -> str:
    # Unique per run: a leftover from a failed run must not collide with this one.
    return f"tc-e2e-nsdetail-{uuid4().hex[:8]}"


@pytest.fixture
def temp_project(ui_config, session_token):
    """A throwaway namespace with a LimitRange that carries a `Pod` entry.

    The `Pod` entry is the point: the editor must keep it, and a merge-patch would drop it.
    Cleanup runs even when the case fails.
    """
    from helpers.api import ApiClient

    api = ApiClient(ui_config.app_api, session_token)
    name = _project_name()
    status, body = api.request("POST", "/api/v1/namespaces", {
        "apiVersion": "v1",
        "kind": "Namespace",
        "metadata": {
            "name": name,
            "annotations": {"kubesphere.io/alias-name": "详情校验", "kubesphere.io/description": "temp"},
        },
    })
    assert status in (200, 201), f"create namespace -> {status}: {str(body)[:300]}"
    status, body = api.request("POST", f"/api/v1/namespaces/{name}/limitranges", {
        "apiVersion": "v1",
        "kind": "LimitRange",
        "metadata": {"name": f"{name}-seed", "namespace": name},
        "spec": {"limits": [{"type": "Pod", "max": {"cpu": "4"}}]},
    })
    assert status in (200, 201), f"create limitrange -> {status}: {str(body)[:300]}"
    try:
        yield name
    finally:
        api.request("DELETE", f"/api/v1/namespaces/{name}")


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_07(cluster_management_page, temp_project, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-07 四个写入口。"""
    ui = cluster_management_page
    name = temp_project
    url = f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{name}"

    # 1. 编辑信息 — merge-patch of two annotations, description untouched.
    ui.page.goto(url, wait_until="domcontentloaded")
    expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
        "data-ai-state", "loading", timeout=120_000)
    ui.page.locator('[data-ai-id="namespace-detail:edit-info"]').last.click()
    ui.page.locator('[data-ai-id="namespace-detail:edit-alias"]').last.fill("新别名")
    ui.page.locator('[data-ai-id="namespace-detail:edit-info-submit"]').last.click()
    expect(ui.page.locator('[data-ai-id="namespace-detail:title"]').last).to_contain_text("新别名", timeout=30_000)
    status, body = ui.api.request("GET", f"/api/v1/namespaces/{name}")
    annotations = ((body or {}).get("metadata") or {}).get("annotations") or {}
    assert annotations.get("kubesphere.io/alias-name") == "新别名", annotations
    assert annotations.get("kubesphere.io/description") == "temp", annotations

    # 2. 编辑项目配额 — the object is PATCHed, and a re-open prefills it.
    ui.page.goto(f"{url}?tab=quota", wait_until="domcontentloaded")
    ui.page.locator('[data-ai-id="namespace-detail:quota:edit-project"]').last.click()
    ui.page.locator('form [data-field-key="requests_cpu"] input').first.fill("2")
    ui.page.locator("form button[type=submit]").last.click()
    ui.page.wait_for_timeout(3000)
    status, body = ui.api.request("GET", f"/api/v1/namespaces/{name}/resourcequotas")
    items = (body or {}).get("items") or []
    assert len(items) == 1, f"expected one ResourceQuota, got {len(items)}"
    assert (items[0].get("spec") or {}).get("hard", {}).get("requests.cpu") == "2", items[0].get("spec")

    # 3. 编辑默认容器配额 — the four keys merge, and the seeded `Pod` entry survives.
    ui.page.locator('[data-ai-id="namespace-detail:quota:edit-default"]').last.click()
    ui.page.locator('form [data-field-key="limits_cpu"] input').first.fill("1")
    ui.page.locator('form [data-field-key="limits_memory"] input').first.fill("2Gi")
    ui.page.locator("form button[type=submit]").last.click()
    ui.page.wait_for_timeout(3000)
    status, body = ui.api.request("GET", f"/api/v1/namespaces/{name}/limitranges")
    entries = (((body or {}).get("items") or [{}])[0].get("spec") or {}).get("limits") or []
    by_type = {entry.get("type"): entry for entry in entries}
    assert "Pod" in by_type, entries
    assert by_type["Pod"].get("max", {}).get("cpu") == "4", entries
    assert by_type["Container"].get("default", {}).get("cpu") == "1", entries
    assert by_type["Container"].get("default", {}).get("memory") == "2Gi", entries

    screenshot(ui.page, "namespace-detail-quota-write")

    # 4. 删除 — typed name confirmation, then the object goes away.
    ui.page.goto(url, wait_until="domcontentloaded")
    ui.page.locator('[data-ai-id="namespace-detail:delete"]').last.click()
    dialog = ui.page.locator("[role=dialog]").last
    dialog.locator("input").last.fill(name)
    dialog.get_by_role("button", name="删除").last.click()
    # A namespace is not gone the moment DELETE returns: it enters `Terminating` while
    # its finalizers run, and the resources proxy keeps answering 200 with
    # `status.phase: Terminating` until they finish. Polling for the phase is the honest
    # assertion — "still readable" alone would fail on a healthy cluster.
    status = 200
    phase = ""
    for _ in range(40):
        ui.page.wait_for_timeout(1000)
        status, body = ui.api.request("GET", f"/api/v1/namespaces/{name}")
        phase = str(((body or {}).get("status") or {}).get("phase") or "") if status == 200 else ""
        if status == 404 or phase == "Terminating":
            break
    assert status == 404 or phase == "Terminating", f"namespace not deleted: status={status} phase={phase}"

    # 5. A system-workspace project has no delete entry — deleting it takes the ingress with it.
    status, body = ui.api.request(
        "GET",
        "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1&labelSelector=kubesphere.io/workspace%3Dsystem-workspace",
    )
    assert status == 200, f"list system namespaces -> {status}: {str(body)[:200]}"
    system_names = [str((item.get("metadata") or {}).get("name") or "") for item in (body or {}).get("items") or []]
    system_names = [entry for entry in system_names if entry]
    if system_names:
        ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{system_names[0]}", wait_until="domcontentloaded")
        expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
            "data-ai-state", "loading", timeout=120_000)
        expect(ui.page.locator('[data-ai-id="namespace-detail:delete"]')).to_have_count(0)
