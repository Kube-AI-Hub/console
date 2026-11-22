from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

PODS = "/kapis/resources.kubesphere.io/v1alpha3/pods"
GPU_KINDS = "/kapis/config.kubesphere.io/v1alpha2/configs/gpu/kinds"


def _rows(ui) -> list[dict]:
    code, body = ui.api.request("GET", f"{PODS}?limit=-1")
    assert code == 200, f"读取容器组失败：{code}"
    return list(body.get("items") or [])


def _declares_resources(pod: dict) -> bool:
    for container in ((pod.get("spec") or {}).get("containers") or []):
        resources = container.get("resources") or {}
        if resources.get("limits") or resources.get("requests"):
            return True
    return False


def _resource_keys(pod: dict) -> set[str]:
    keys: set[str] = set()
    for container in ((pod.get("spec") or {}).get("containers") or []):
        resources = container.get("resources") or {}
        for kind in ("limits", "requests"):
            keys.update((resources.get(kind) or {}).keys())
    return keys


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_PODS_06(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_PODS-06 资源上限与资源预留（含加速卡）。"""
    ui = cluster_management_page
    assert ui.api is not None

    # The accelerator table is what the page resolves card names and units from.
    code, kinds_body = ui.api.request("GET", GPU_KINDS)
    kinds = list(kinds_body) if code == 200 and isinstance(kinds_body, list) else []
    by_resource = {k.get("resourceName"): k for k in kinds if isinstance(k, dict)}
    sub_resource = {}
    for kind in by_resource.values():
        for role in ("memoryName", "vcoresName"):
            if kind.get(role):
                sub_resource[kind[role]] = (kind, role)

    pods = _rows(ui)
    if not pods:
        pytest.skip("集群没有容器组")
    sized = next((pod for pod in pods if _declares_resources(pod)), None)
    bare = next((pod for pod in pods if not _declares_resources(pod)), None)
    if sized is None:
        pytest.skip("集群里没有声明资源的容器组")

    ui.open_pods()
    surface = ui.surface("cluster-pods")
    expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

    headers = [text.strip() for text in surface.locator("thead th:visible").all_inner_texts() if text.strip()]
    for expected in ("资源限制", "资源请求"):
        assert expected in headers, headers

    name = sized["metadata"]["name"]
    if surface.locator(f'tbody tr[data-ai-row="{name}"]').count() == 0:
        pytest.skip(f"{name} 不在当前页")

    # The accelerator table is a second read; wait for the resolved cell, not the skeleton.
    keys = _resource_keys(sized)
    accelerator_keys = [key for key in keys if key in by_resource]
    if accelerator_keys:
        expect(
            surface.locator(f'[data-ai-id="cluster-pods:requests:{name}:{accelerator_keys[0]}"]')
        ).to_be_visible(timeout=60_000)

    cells = [
        *surface.locator(f'[data-ai-id^="cluster-pods:requests:{name}:"]').all(),
        *surface.locator(f'[data-ai-id^="cluster-pods:limits:{name}:"]').all(),
    ]
    assert cells, "声明了资源的容器组没有任何资源单元格"
    for cell in cells:
        text = cell.inner_text().strip()
        handle = cell.get_attribute("data-ai-id") or ""
        key = handle.rsplit(":", 1)[-1]
        assert text, f"资源单元格 {handle} 不应为空"

        if key == "cpu":
            assert "核" in text, text
        elif key == "memory":
            # The largest unit that divides evenly: `1Gi`, never `1024Mi`.
            assert "1024Mi" not in text, text
        elif key in by_resource:
            kind = by_resource[key]
            # Model and vendor, plus a card count — not the raw key, not a truncated tail.
            assert "卡" in text, f"加速卡应带卡数单位：{text}"
            assert key not in text, f"不该显示原始资源键：{text}"
            model = str(kind.get("displayName") or "").split(" - ")[0]
            if model:
                assert model in text, f"应显示集群表里的型号 {model}：{text}"
        elif key in sub_resource:
            kind, role = sub_resource[key]
            model = str(kind.get("displayName") or "").split(" - ")[0]
            if model:
                assert model in text, f"子资源应归属到它的卡 {model}：{text}"
            # `%` is a share, not a size: printing 卡 or Gi here would be a unit the API
            # never claimed.
            if str(kind.get("memoryUnit") or "") == "%":
                assert "%" in text, f"占比子资源应带 %：{text}"
                assert "卡" not in text, f"占比子资源不该带卡：{text}"
        else:
            # A vendor key the cluster table does not know: keep it whole.
            assert key in text, f"未知厂商键应保留完整键名：{text}"

    screenshot(ui.page, "cluster-pods-resource-columns")

    # A pod that declares nothing shows `-`, not 0: "no limit" is not "a limit of zero".
    if bare is not None:
        bare_name = bare["metadata"]["name"]
        if surface.locator(f'tbody tr[data-ai-row="{bare_name}"]').count():
            assert surface.locator(f'[data-ai-id^="cluster-pods:requests:{bare_name}:"]').count() == 0
            assert surface.locator(f'[data-ai-id^="cluster-pods:limits:{bare_name}:"]').count() == 0
