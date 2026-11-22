from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

#: The collection path these two metrics are actually served from. `/cluster` answers
#: `results: null` for them, which reads like "no project uses a GPU".
GPU_METRICS = "/kapis/monitoring.kubesphere.io/v1alpha3/namespaces?metrics_filter=namespace_gpu_usage$|namespace_gpu_memory_usage$&last=true"


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_PROJECTS_03(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-PROJECTS-03 项目列表：GPU 用量与显存。"""

    ui = cluster_management_page
    assert ui.api is not None

    status, body = ui.api.request("GET", GPU_METRICS, timeout=120)
    if status != 200 or not isinstance(body, dict):
        pytest.skip(f"monitoring 不可用（{status}），GPU 列降级")
    series: dict[str, dict[str, float]] = {}
    for result in body.get("results") or []:
        metric = result.get("metric_name")
        if metric not in ("namespace_gpu_usage", "namespace_gpu_memory_usage"):
            continue
        for sample in (result.get("data") or {}).get("result") or []:
            namespace = (sample.get("metric") or {}).get("namespace")
            if not namespace:
                continue
            try:
                value = float((sample.get("value") or [0, "0"])[1])
            except (TypeError, ValueError):
                continue
            series.setdefault(namespace, {})[metric] = value

    ui.open("namespaces")
    ui.wait_ready("namespaces")
    surface = ui.surface("namespaces")

    headers = ui.headers("namespaces")
    for column in ("GPU 用量", "GPU 显存用量"):
        assert column in headers, headers
    # Accelerators first, as on the old page.
    assert headers.index("GPU 用量") < headers.index("CPU 使用率"), headers

    # A project with a series shows a number; one without shows `-`, not `0 卡`.
    reported = [name for name, values in series.items() if values.get("namespace_gpu_usage") is not None]
    if reported:
        target = reported[0]
        cell = surface.locator(f'[data-ai-id="projects:gpu:{target}"]')
        expect(cell).to_be_visible(timeout=30_000)
        assert cell.inner_text().strip() not in ("", "-"), (target, cell.inner_text())

    all_names = set(ui.row_names("namespaces"))
    missing = [name for name in all_names if "namespace_gpu_usage" not in series.get(name, {})]
    if missing:
        cell = surface.locator(f'[data-ai-id="projects:gpu:{missing[0]}"]')
        if cell.count():
            assert cell.inner_text().strip() == "-", (missing[0], cell.inner_text())

    screenshot(ui.page, "cluster-project-gpu")
