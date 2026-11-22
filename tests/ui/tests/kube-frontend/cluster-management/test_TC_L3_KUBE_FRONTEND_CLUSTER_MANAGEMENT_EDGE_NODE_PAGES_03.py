from __future__ import annotations

import time

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

EDGE_NODES = "/kapis/resources.kubesphere.io/v1alpha3/nodes?labelSelector=node-role.kubernetes.io%2Fedge&limit=-1"
NODE_WRITE = "/api/v1/nodes"


def wait_until(condition, *, page=None, timeout_ms: int = 20_000, interval_ms: int = 250, message: str = "") -> None:
    """Poll `condition` until it is truthy.

    This Playwright build has no `expect.poll`, and a fixed `wait_for_timeout` before an
    assertion is the pattern the weak-assertion gate rejects: it either flakes on a slow
    response or sleeps for nothing. Polling keeps the wait tied to the fact being asserted.

    `page` is not optional in spirit: a synchronous `time.sleep` blocks the driver's event
    loop, so events that arrive *during* the wait (a websocket opening, a response landing)
    are never dispatched and the condition can never become true. Passing the page makes
    the wait pump that loop.
    """
    waited = 0
    while waited <= timeout_ms:
        if condition():
            return
        if page is not None:
            page.wait_for_timeout(interval_ms)
        else:
            time.sleep(interval_ms / 1000)
        waited += interval_ms
    raise AssertionError(message or f"condition not met within {timeout_ms}ms")


def _edge_nodes(api) -> list[dict]:
    status, body = api.request("GET", EDGE_NODES)
    assert status == 200, (status, body)
    return body.get("items") or []


def _unschedulable(api, name: str) -> bool:
    status, body = api.request("GET", f"{NODE_WRITE}/{name}")
    assert status == 200, (status, body)
    return ((body.get("spec") or {}).get("unschedulable")) is True


def _set(api, name: str, value: bool) -> int:
    status, _ = api.request("PATCH", f"{NODE_WRITE}/{name}", {"spec": {"unschedulable": value}},
                            "application/merge-patch+json")
    return status


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_EDGE_NODE_PAGES_03(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-EDGE_NODE_PAGES-03 边缘节点列表 · 停止调度、污点与终端。"""

    ui = cluster_management_page
    assert ui.api is not None
    nodes = _edge_nodes(ui.api)
    ready = [
        node for node in nodes
        if any(c.get("type") == "Ready" and c.get("status") == "True"
               for c in (node.get("status") or {}).get("conditions") or [])
    ]
    if not ready:
        pytest.skip("集群没有 Ready 的边缘节点")
    name = ready[0]["metadata"]["name"]
    original = ((ready[0].get("spec") or {}).get("unschedulable")) is True

    sockets: list[str] = []
    ui.page.on("websocket", lambda socket: sockets.append(socket.url))

    try:
        if original:
            assert _set(ui.api, name, False) in (200, 201)

        ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/edgenodes")
        surface = ui.page.locator('[data-ai-id="edgenodes:surface"]').last
        expect(surface).to_be_visible(timeout=30_000)
        expect(surface).not_to_have_attribute("data-ai-state", "loading", timeout=90_000)

        row = surface.locator(f'[data-ai-row="{name}"]')
        expect(row).to_be_visible(timeout=30_000)

        # Cordon: the write must land, and the row must switch to the other action.
        row.locator('button[aria-haspopup="menu"]').click()
        ui.page.get_by_role("menuitem", name="停止调度", exact=True).click()
        wait_until(lambda: _unschedulable(ui.api, name), page=ui.page, timeout_ms=30_000, message="停止调度后 spec.unschedulable 不是 true")
        # The list shows the cordon two ways: the status badge reads 无法调度 (the server's
        # `unschedulable` state) and the row action flips to 启动调度. The standalone
        # 「已停止调度」 caption lives on the detail page, not in the list.
        expect(row.get_by_text("无法调度")).to_be_visible(timeout=30_000)

        row.locator('button[aria-haspopup="menu"]').click()
        labels = [item.strip() for item in ui.page.get_by_role("menuitem").all_inner_texts()]
        assert "启动调度" in labels and "停止调度" not in labels, labels
        ui.page.get_by_role("menuitem", name="启动调度", exact=True).click()
        wait_until(lambda: not _unschedulable(ui.api, name), page=ui.page, timeout_ms=30_000, message="启动调度后 spec.unschedulable 仍为 true")

        # Three row actions: the two schedule directions are exclusive, the other two
        # are always present. The action list is derived from the row, so it flips only
        # after the page's own refetch resolves.
        expect(row.get_by_text("运行中")).to_be_visible(timeout=30_000)
        row.locator('button[aria-haspopup="menu"]').click()
        labels = [item.strip() for item in ui.page.get_by_role("menuitem").all_inner_texts()]
        for expected in ("停止调度", "编辑污点", "打开终端"):
            assert expected in labels, f"{expected} 不在行操作里：{labels}"
        ui.page.keyboard.press("Escape")

        # Terminal: the node terminal, not a container exec. Opened before the bulk
        # selection so the menu is not competing with an open dialog for the click.
        #
        # Close whatever the action check left open, then open exactly once: clicking the
        # trigger while the menu is still animating is what made an earlier version retry
        # into a detached node.
        ui.page.keyboard.press("Escape")
        expect(ui.page.get_by_role("menu")).to_have_count(0, timeout=10_000)
        row.locator('button[aria-haspopup="menu"]').click()
        terminal_item = ui.page.get_by_role("menuitem", name="打开终端", exact=True)
        expect(terminal_item).to_be_visible(timeout=20_000)
        terminal_item.click()
        terminal = ui.page.locator('[data-ai-id="edge-node:terminal"]')
        expect(terminal).to_be_visible(timeout=30_000)
        # The socket URL is the contract; wait for it rather than for a fixed delay.
        wait_until(lambda: any(f"/nodes/{name}/exec" in url for url in sockets), page=ui.page, timeout_ms=30_000,
                   message=f"没有指向节点终端的 WebSocket，已见到：{sockets}")
        # And wait for the shell to actually connect, so the screenshot is evidence of a
        # working terminal rather than of a dialog that merely opened.
        expect(terminal).to_have_attribute("data-ai-state", "ready", timeout=60_000)
        screenshot(ui.page, "edge-node-terminal")
        # Esc belongs to the terminal (it must reach the shell, not dismiss the dialog);
        # closing is the dialog's own close control.
        ui.page.locator('[data-ai-id="edge-node:terminal-close"]').click()
        expect(terminal).to_be_hidden(timeout=20_000)

        # Batch taints: enabled only once a row is selected. The list's selection cells are
        # native checkboxes (select-all, then one per row), not Radix buttons.
        bulk = ui.page.locator('[data-ai-id="edgenodes:bulk-taints"]')
        if bulk.count():
            expect(bulk).to_be_disabled()
        surface.locator('tbody input[type="checkbox"]').first.check()
        if bulk.count():
            expect(bulk).to_be_enabled(timeout=10_000)
    finally:
        # The case cordons a real node; leaving it cordoned would silently change what the
        # next case sees.
        _set(ui.api, name, original)
