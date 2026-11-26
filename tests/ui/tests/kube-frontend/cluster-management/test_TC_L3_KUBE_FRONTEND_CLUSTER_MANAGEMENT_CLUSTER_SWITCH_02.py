from __future__ import annotations

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_CLUSTER_SWITCH_02(cluster_fleet_page, ui_config, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-CLUSTER_SWITCH-02 左侧导航按作用域切换。"""

    ui = cluster_fleet_page
    cluster = ui_config.cluster

    # ---- 平台页：平台导航，当前项高亮 ----
    #
    # The fleet list belongs to the platform, not to a project. Before this, the sidebar
    # here listed 配置/工作负载/… with nothing highlighted, and clicking one silently moved
    # the reader into the `default` project.
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters")
    expect(ui.page.locator('[data-ai-id="clusters:surface"]').last).to_be_visible(timeout=30_000)
    platform_nav = ui.side_nav()
    for label in ("集群管理", "访问控制", "平台设置"):
        assert label in platform_nav, platform_nav
    # 配置字典是项目资源，平台级菜单里不该出现。
    assert "配置字典" not in platform_nav, platform_nav
    # Project areas must not be on offer here.
    for label in ("工作负载", "存储", "项目设置"):
        assert label not in platform_nav, platform_nav
    assert ui.active_nav() is None or "clusters" in (ui.active_nav() or ""), ui.active_nav()

    # ---- 平台页（访问控制）：同一份平台导航，高亮当前项 ----
    ui.page.goto(f"{ui.base_url}/kube-frontend/access/users")
    expect(ui.page.locator('[data-ai-id="users:surface"]').last).to_be_visible(timeout=30_000)
    assert "访问控制" in ui.side_nav(), ui.side_nav()
    highlighted = ui.page.locator('aside a[aria-current="page"]').first.inner_text().strip()
    assert highlighted == "访问控制", highlighted

    # ---- 集群页：集群菜单 + 切换器 ----
    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{cluster}/nodes")
    expect(ui.page.locator('[data-ai-id="nodes:surface"]').last).to_be_visible(timeout=30_000)
    cluster_nav = ui.side_nav()
    # 顶部不归组：概览是入口。其余按 2026-11-26 的菜单树分组折叠。
    for label in ("集群概览", "节点", "项目 Namespace", "系统组件"):
        assert label in cluster_nav, cluster_nav
    assert ui.active_nav() == "nodes", ui.active_nav()
    # The switcher scopes everything the menu lists, so it sits above it.
    expect(ui.page.locator('[data-ai-id="shell:cluster-switcher"]').first).to_be_visible()

    # ---- 集群菜单分组：四十页平铺读不过来，按产品分组折叠 ----
    # 分组标题是折叠触发器（button），不是链接，所以单独取。
    group_labels = [
        text.strip() for text in ui.page.locator("aside button").all_inner_texts() if text.strip()
    ]
    for label in ("算力资源", "监控告警", "日志与审计", "项目与负载", "配置", "存储", "网络与入口", "集群管理"):
        assert label in group_labels, f"集群菜单缺少分组 {label}: {group_labels}"
    # kubectl 只从概览快捷入口和头部工具箱进入，不是常驻菜单项。
    assert "Kubectl 终端" not in cluster_nav, cluster_nav
    # DevOps 工程已从集群菜单移除（路由保留）。
    assert "DevOps 工程" not in cluster_nav, cluster_nav
    # 集群级配置三页（保密字典/配置字典/服务账号）只读、带「项目」列并跳回项目页：
    # 决策在 design/kube-frontend/cluster-management/_index.md 的 DEC-04，此处按现状断言。
    assert "配置字典 ConfigMap" not in cluster_nav, "未展开的分组却渲染了子项"
    # 概览是入口，不归入任何分组，始终可见。
    assert "集群概览" in cluster_nav, cluster_nav
    # 当前页在「算力资源」组里，所以该组默认展开、同组兄弟可见。
    for sibling in ("节点", "算力卡", "边缘节点"):
        assert sibling in cluster_nav, f"当前页所在分组未展开，缺少 {sibling}: {cluster_nav}"
    # 其它组默认折叠：展开「存储」后才出现该组的页。这也证明分组确实可折叠。
    assert "存储类" not in cluster_nav, f"未展开的分组却渲染了子项: {cluster_nav}"
    ui.page.locator("aside button", has_text="存储").first.click()
    ui.page.wait_for_timeout(500)
    assert "存储类" in ui.side_nav(), ui.side_nav()

    # 配置组同样可展开，且三个集群级配置页都在（DEC-04 推翻了「集群不做配置页」的旧决策）。
    ui.page.locator("aside button", has_text="配置").first.click()
    ui.page.wait_for_timeout(500)
    for page_label in ("保密字典 Secret", "配置字典 ConfigMap", "服务账号"):
        assert page_label in ui.side_nav(), f"配置组缺少 {page_label}: {ui.side_nav()}"

    # ---- 三个页签组：侧栏一行，页内页签条 ----
    # 应用负载 / 任务 / 卷快照 各占一行；点进去后页签条切换组内的页面。
    for path, group, tabs in (
        ("deployments", "应用负载", ("部署", "有状态副本集", "守护进程集")),
        ("jobs", "任务", ("任务", "定时任务")),
        ("volume-snapshots", "卷快照", ("快照", "快照类", "快照内容")),
    ):
        ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{cluster}/{path}")
        ui.page.wait_for_timeout(1000)
        assert group in ui.side_nav(), f"{group} 不在侧栏: {ui.side_nav()}"
        strip = ui.page.locator('[data-ai-id^="cluster-tabs:"]').first
        expect(strip).to_be_visible()
        for tab in tabs:
            expect(strip.get_by_role("link", name=tab, exact=True)).to_be_visible()
        # 组内任一页签高亮同一个侧栏行（入口就是组内第一页）。
        assert ui.active_nav() == path, ui.active_nav()

    screenshot(ui.page, "cluster-sidebar-scope")
