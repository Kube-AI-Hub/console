from __future__ import annotations

import pytest

pytestmark = pytest.mark.ui

CARD_LABELS = [
    "健康状态",
    "节点",
    "显卡 ID",
    "序号",
    "型号",
    "厂商",
    "NUMA",
    "模式",
    "显存总量",
    "vGPU 模式",
]
NODE_LEVEL_LABELS = ["GPU 驱动版本", "GPU 引擎版本", "GPU 设备最大共享/切分数"]


@pytest.mark.point
def test_TC_L3_CLUSTER_GPU_GPU_CARD_DETAIL_01(gpu_page, screenshot):
    """TC-L3-CLUSTER-GPU-GPU_CARD-DETAIL-01 属性区列出卡自身与节点级字段。"""
    gpu_page.open_cluster()
    rows = gpu_page.cluster_rows
    assert rows, "集群显卡列表没有数据行"
    gpu_page.open_card(rows[0]["href"])

    attrs = gpu_page.card_attributes()
    assert attrs, "详情页没有渲染属性区"

    for label in CARD_LABELS:
        assert label in attrs, f"属性区缺少「{label}」，实际有 {list(attrs)}"
        assert attrs[label], f"属性「{label}」的值为空"

    # The card's own capacity, not the node's sum over every card. A node with eight
    # 24 GiB cards must still show 24 GiB here.
    api = gpu_page.gpu_api()
    card = next((item for item in api.get("items", []) if item.get("uuid") in rows[0]["href"]), None)
    if card and card.get("gpuMemoryTotal"):
        expected = float(card["gpuMemoryTotal"]) / 1024
        shown = attrs["显存总量"].replace("GiB", "").strip()
        assert abs(float(shown) - expected) < 0.01, (
            f"显存总量显示 {attrs['显存总量']}，按卡自身容量应为 {expected:.2f} GiB"
        )

    # The node-level rows are conditional: present only when the node reports them.
    present = [label for label in NODE_LEVEL_LABELS if label in attrs]
    for label in present:
        assert attrs[label], f"节点级属性「{label}」出现但值为空"

    screenshot(gpu_page.page, "gpu-detail-attributes")
