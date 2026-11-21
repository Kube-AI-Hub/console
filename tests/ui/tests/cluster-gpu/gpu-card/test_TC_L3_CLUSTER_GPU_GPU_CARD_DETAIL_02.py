from __future__ import annotations

import pytest

pytestmark = pytest.mark.ui

TAB_ORDER = ["运行状态", "监控", "容器组", "事件"]


@pytest.mark.point
def test_TC_L3_CLUSTER_GPU_GPU_CARD_DETAIL_02(gpu_page, screenshot):
    """TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-02 页签顺序与按需加载。"""
    gpu_page.open_cluster()
    rows = gpu_page.cluster_rows
    assert rows, "集群显卡列表没有数据行"

    # Count pod-list requests before the detail page mounts, so "no eager read" is
    # measured rather than assumed.
    pod_requests: list[str] = []
    gpu_page.page.on(
        "request",
        lambda request: pod_requests.append(request.url)
        if "/pods" in request.url and "gpuUuid" in request.url
        else None,
    )

    gpu_page.open_card(rows[0]["href"])

    tabs = gpu_page.card_tabs()
    assert tabs == TAB_ORDER, f"页签顺序为 {tabs}，应为 {TAB_ORDER}"
    assert gpu_page.selected_tab() == "运行状态", "默认页签不是「运行状态」"

    assert not pod_requests, f"首屏就请求了容器组：{pod_requests}"

    # The attribute column lives beside the tabs, so it survives a tab switch.
    before = gpu_page.card_attributes()
    gpu_page.open_tab("容器组")
    after = gpu_page.card_attributes()
    assert before == after, "切换页签后属性区内容发生变化，说明它被放在了页签内"

    assert pod_requests, "打开容器组页签后没有发起带 gpuUuid 的请求"

    screenshot(gpu_page.page, "gpu-detail-pods-tab")
