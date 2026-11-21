from __future__ import annotations

import pytest

pytestmark = pytest.mark.ui

METRIC_LABELS = ["利用率", "显存使用量", "分配率", "功率", "温度"]


@pytest.mark.point
def test_TC_L3_CLUSTER_GPU_GPU_CARD_DETAIL_03(gpu_page, screenshot):
    """TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-03 运行状态的摘要、指标与拓扑高亮。"""
    gpu_page.open_cluster()
    rows = gpu_page.cluster_rows
    assert rows, "集群显卡列表没有数据行"
    gpu_page.open_card(rows[0]["href"])

    summary = gpu_page.summary_values()
    assert set(summary) == {"core", "memory", "vgpu"}, f"摘要卡为 {sorted(summary)}"
    # A zero denominator is "not applicable", never "0% used".
    for key, text in summary.items():
        if text.strip().endswith("-"):
            continue
        assert "/" in text or "GiB" in text, f"摘要卡 {key} 的值 {text!r} 不像一个已用/总量"

    metrics = gpu_page.metric_values()
    assert set(metrics) == {"utilisation", "memory", "allocation", "power", "temperature"}, (
        f"指标卡为 {sorted(metrics)}"
    )
    for label in METRIC_LABELS:
        assert any(label in text for text in metrics.values()), f"缺少指标「{label}」"

    # The memory sample is bytes; a raw byte count printed as GiB is the defect this
    # assertion exists to catch.
    memory_text = metrics["memory"]
    assert "GiB" in memory_text, f"显存指标没有单位：{memory_text}"
    number = float(memory_text.split("GiB")[0].split()[-1])
    assert number < 100_000, f"显存指标 {memory_text} 明显是未换算的字节数"

    assert gpu_page.selected_metric() == "utilisation", "默认选中的不是 GPU 利用率"
    gpu_page.page.get_by_role("button", name="GPU 功率").click()
    gpu_page.page.wait_for_timeout(1_000)
    assert "功率" in gpu_page.chart_title(), f"切换后曲线标题是 {gpu_page.chart_title()!r}"
    assert gpu_page.selected_metric() == "power", "切换后选中的不是 GPU 功率"

    # The matrix lights the card's own device by default.
    index = gpu_page.card_attributes().get("序号", "0").strip()
    lit = gpu_page.highlighted_topology_device()
    assert lit, "拓扑矩阵没有高亮任何设备"
    assert index in lit or lit.endswith(index), f"高亮的是 {lit}，与卡序号 {index} 不符"

    screenshot(gpu_page.page, "gpu-detail-status-tab")
