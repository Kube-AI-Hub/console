from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


def _read(ui, path: str) -> dict:
    status, body = ui.api.request("GET", path)
    assert status == 200, f"GET {path} -> {status}: {str(body)[:300]}"
    return body if isinstance(body, dict) else {}


def _project_with_quota(ui) -> str | None:
    """A project that has a `spec.hard` entry, so the quota block is not only empty state."""
    for item in _read(ui, "/kapis/resources.kubesphere.io/v1alpha3/namespaces?limit=-1").get("items") or []:
        name = str((item.get("metadata") or {}).get("name") or "")
        if not name:
            continue
        body = _read(ui, f"/kapis/resources.kubesphere.io/v1alpha2/namespaces/{name}/quotas")
        if (body.get("data") or {}).get("hard"):
            return name
    return None


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NAMESPACE_DETAIL_06(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NAMESPACE_DETAIL-06 配额页签（默认容器配额与项目配额）。"""
    ui = cluster_management_page
    namespace = _project_with_quota(ui)
    if namespace is None:
        pytest.skip("集群里没有设置了 ResourceQuota 的项目，配额行数与用量条无从对账")

    aggregate = _read(ui, f"/kapis/resources.kubesphere.io/v1alpha2/namespaces/{namespace}/quotas").get("data") or {}
    used = aggregate.get("used") or {}
    hard = aggregate.get("hard") or {}
    expected_rows = sorted(set(used) | set(hard))

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/namespaces/{namespace}?tab=quota")
    expect(ui.page.locator('[data-ai-id="namespace-detail:surface"]').last).not_to_have_attribute(
        "data-ai-state", "loading", timeout=120_000)

    # Default container quota: six readings, or the empty state when there is no LimitRange.
    default_block = ui.page.locator('[data-ai-id="namespace-detail:quota:default"]').last
    expect(default_block).to_be_visible(timeout=60_000)
    if ui.page.locator('[data-ai-id="namespace-detail:quota:default-empty"]').count():
        expect(ui.page.locator('[data-ai-id="namespace-detail:quota:default-empty"]').last).to_be_visible()
    else:
        for handle in ("cpu-request", "cpu-limit", "memory-request", "memory-limit"):
            expect(ui.page.locator(f'[data-ai-id="namespace-detail:quota:{handle}"]').last).to_be_visible()

    # Project quota: one row per resource the aggregate names, and a bar only where a cap exists.
    rows = ui.page.locator('[data-ai-id="namespace-detail:quota:list"] [data-ai-row]')
    expect(rows).to_have_count(len(expected_rows), timeout=30_000)
    for resource in expected_rows:
        expect(ui.page.locator(f'[data-ai-id="namespace-detail:quota:resource:{resource}"]').last).to_be_visible()
        value = ui.page.locator(f'[data-ai-id="namespace-detail:quota:value:{resource}"]').last
        if resource in hard:
            expect(ui.page.locator(f'[data-ai-id="namespace-detail:quota:bar:{resource}"]')).to_have_count(1)
            expect(value).to_contain_text(hard[resource])
        else:
            # No denominator, no bar — and the word says so instead of a 0%.
            expect(ui.page.locator(f'[data-ai-id="namespace-detail:quota:bar:{resource}"]')).to_have_count(0)
            expect(value).to_contain_text("无上限")

    screenshot(ui.page, "namespace-detail-quota")
