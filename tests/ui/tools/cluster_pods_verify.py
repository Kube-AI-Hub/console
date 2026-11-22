"""Screenshot and measure the cluster pods page in an isolated browser context.

The IDE browser tab is shared with a parallel worker that keeps navigating it, so this
script drives its own Chromium: one login, then the page at three widths, with the
geometry the migration guide asks for (band/tile positions, column widths, scroll).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://localhost:5174"
OUT = Path("/tmp/cluster-pods-shots")
OUT.mkdir(exist_ok=True)


def login(page) -> None:
    response = page.request.post(
        f"{BASE}/kube-frontend/kapis/oauth.kubesphere.io/v1alpha1/login",
        data={"username": "admin", "password": "Kah@2025"},
    )
    token = response.json()["token"]
    page.goto(f"{BASE}/kube-frontend/login")
    page.evaluate("(token) => localStorage.setItem('kah_token', token)", token)


def main() -> int:
    with sync_playwright() as pw:
        # The Playwright browser bundle is not downloadable on this machine; the system
        # Chrome is the same engine, and this script only needs screenshots and geometry.
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = context.new_page()
        errors: list[str] = []
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        login(page)

        page.goto(f"{BASE}/kube-frontend/clusters/host/pods")
        page.wait_for_selector('[data-ai-id="cluster-pods:surface"]', timeout=60_000)
        page.wait_for_function(
            "() => document.querySelector('[data-ai-id=\"cluster-pods:surface\"]')?.getAttribute('data-ai-state') !== 'loading'",
            timeout=90_000,
        )
        # The band is a second read; wait for a number rather than a dash.
        page.wait_for_function(
            "() => { const band = document.querySelector('[data-ai-id=\"cluster-pods:stats\"]');"
            " return band && /[0-9]/.test(band.innerText); }",
            timeout=90_000,
        )
        page.wait_for_timeout(600)

        report: dict[str, object] = {"consoleErrors": [e for e in errors if "favicon" not in e]}

        for width in (1600, 1280, 1024):
            page.set_viewport_size({"width": width, "height": 1000})
            page.wait_for_timeout(500)
            geometry = page.evaluate(
                """() => {
                  const surface = document.querySelector('[data-ai-id="cluster-pods:surface"]');
                  const band = document.querySelector('[data-ai-id="cluster-pods:stats"]');
                  const table = surface?.querySelector('table');
                  const scroller = surface?.querySelector('.overflow-x-auto');
                  const h1 = document.querySelector('h1');
                  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
                    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
                  return {
                    h1: box(h1),
                    band: box(band),
                    table: box(table),
                    scroller: scroller ? { clientW: scroller.clientWidth, scrollW: scroller.scrollWidth,
                      canScroll: scroller.scrollWidth > scroller.clientWidth } : null,
                    tiles: band ? [...band.querySelectorAll('[data-stat-key]')]
                      .filter((el) => el.getAttribute('data-ai-state') !== null)
                      .map((el) => ({ key: el.getAttribute('data-stat-key'), text: el.innerText.replace(/\\n/g, '|'), ...box(el) })) : [],
                    headers: table ? [...table.querySelectorAll('thead th')].map((th) => th.innerText.trim()).filter(Boolean) : [],
                    visibleHeaders: table ? [...table.querySelectorAll('thead th')]
                      .filter((th) => th.getBoundingClientRect().width > 0).map((th) => th.innerText.trim()).filter(Boolean) : [],
                    rows: surface ? surface.querySelectorAll('[data-ai-row]').length : 0,
                  };
                }"""
            )
            report[str(width)] = geometry
            page.screenshot(path=str(OUT / f"cluster-pods-{width}.png"), full_page=False)

        # The project filter narrows the request through the namespace segment.
        page.set_viewport_size({"width": 1600, "height": 1000})
        page.wait_for_timeout(300)
        trigger = page.locator('[data-ai-id="cluster-pods:filter:project"]')
        report["projectFilterVisible"] = trigger.is_visible()
        if trigger.is_visible():
            with page.expect_response(
                lambda response: "/namespaces/" in response.url
                and "/pods" in response.url
                and "limit=1" not in response.url,
                timeout=60_000,
            ) as captured:
                trigger.click()
                page.get_by_role("option").filter(has_text="csghub").first.click()
            report["projectFilterUrl"] = captured.value.url
            page.wait_for_timeout(800)
            page.screenshot(path=str(OUT / "cluster-pods-project-filter.png"))
            # Clear it again so the page is left in its default state.
            page.locator('[data-ai-id="cluster-pods:filter:project:clear"]').first.click()
            page.wait_for_timeout(500)

        # A status tile narrows the list to that state, with the server's own value.
        completed = page.locator('[data-ai-id="cluster-pods:stats"] button', has_text="已完成").first
        with page.expect_response(
            lambda response: "status=Completed" in response.url and "limit=1" not in response.url,
            timeout=60_000,
        ) as tile_captured:
            completed.click()
        report["tileFilterUrl"] = tile_captured.value.url
        page.wait_for_timeout(900)
        report["tileFilterRows"] = page.locator('[data-ai-id="cluster-pods:surface"] [data-ai-row]').count()
        report["tileFilterStatuses"] = page.evaluate(
            """() => [...document.querySelectorAll('[data-ai-id^="cluster-pods:status:"]')]
              .map((el) => el.innerText.trim())"""
        )
        page.screenshot(path=str(OUT / "cluster-pods-status-tile.png"))

        # Row menu: 编辑 YAML / 删除, as the old list offers.
        page.locator('[data-ai-id="cluster-pods:stats"] button', has_text="已完成").first.click()
        page.wait_for_timeout(700)
        row = page.locator('[data-ai-id="cluster-pods:surface"] [data-ai-row]').first
        row.locator('button[aria-label="更多操作"]').click()
        page.wait_for_timeout(300)
        report["rowMenu"] = page.locator('[role="menuitem"]').all_inner_texts()
        page.screenshot(path=str(OUT / "cluster-pods-row-menu.png"))

        print(json.dumps(report, ensure_ascii=False, indent=1))
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
