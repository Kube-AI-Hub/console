#!/usr/bin/env python3
"""跨视口 / 主题 / 语言的边缘节点页巡检。

为什么单独一个脚本：单测与 E2E 都跑在默认深色中文 1280 下。工作区规则要求
UI 改动逐项核对布局、对齐与可读性，而主题（`data-theme` × `data-accent`）与
窄屏组合只在真实渲染里暴露问题——例如浅色下 `text-ai-fg-faint` 的可读性、
1024 下表格是否撑宽页面、英文文案是否比中文长而换行错位。

用法：
    KA_TOKEN=... python3 tests/ui/tools/shots_edge_nodes.py
    KA_TOKEN=... python3 tests/ui/tools/shots_edge_nodes.py --only light

退出码非 0 表示某个组合出现横向溢出、错误态或未翻译的键。
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = os.environ.get("KA_APP_URL", "http://127.0.0.1:5180").rstrip("/")
CLUSTER = os.environ.get("KA_CLUSTER", "host")
OUT = Path(__file__).resolve().parents[1] / "artifacts" / "edge-nodes-sweep"

#: `data-theme` × `data-accent`. The console ships two modes and three accents.
COMBOS = [
    ("dark", "default", "深色默认"),
    ("light", "default", "浅色默认"),
    ("dark", "violet", "深色紫"),
    ("light", "violet", "浅色紫"),
    ("dark", "green", "深色绿"),
    ("light", "green", "浅色绿"),
]
VIEWPORTS = [(1024, 800, "1024"), (1280, 900, "1280"), (1600, 900, "1600")]


def token() -> str:
    value = os.environ.get("KA_TOKEN", "").strip()
    if value:
        return value
    raise SystemExit("KA_TOKEN is required (mint one from /kapis/oauth.kubesphere.io/v1alpha1/login)")


def sign_in(page, tok: str) -> None:
    page.goto(f"{APP}/kube-frontend/login", wait_until="domcontentloaded")
    page.evaluate("t => localStorage.setItem('kah_token', t)", tok)


def problems(page, locale: str) -> list[str]:
    """Everything this sweep refuses to accept, read from the live DOM."""
    return page.evaluate(
        """(locale) => {
          const out = [];
          const de = document.documentElement;
          if (de.scrollWidth > de.clientWidth + 1) {
            out.push(`横向溢出 ${de.scrollWidth} > ${de.clientWidth}`);
          }
          const surface = document.querySelector('[data-ai-id="edgenodes:surface"]');
          if (!surface) out.push('缺少 edgenodes:surface');
          else if (surface.getAttribute('data-ai-state') === 'error') out.push('列表进入 error 态');
          // A raw catalogue key reads as `cluster.edgeNodes.title`.
          const text = document.body.innerText || '';
          for (const match of text.matchAll(/\\b[a-z]+(?:\\.[a-z][A-Za-z0-9]+){2,}\\b/g)) {
            out.push(`疑似未翻译键 ${match[0]}`);
          }
          // An English status enum in a Chinese page is the defect; in the English page it
          // is the correct label, so the check only applies to `zh`.
          if (locale === 'zh' && /\\b(?:Running|Warning|Unschedulable)\\b/.test(text)) {
            out.push('状态列显示英文枚举');
          }
          return out;
        }""",
        locale,
    )


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="substring filter on the combo label")
    args = parser.parse_args(argv)

    tok = token()
    OUT.mkdir(parents=True, exist_ok=True)
    failures: list[str] = []
    runs = 0

    with sync_playwright() as play:
        browser = play.chromium.launch(channel=os.environ.get("KA_BROWSER_CHANNEL", "chrome"), headless=True)
        for theme, accent, theme_label in COMBOS:
            if args.only and args.only not in theme_label:
                continue
            for locale, locale_label in (("zh", "中文"), ("en", "英文")):
                for width, height, size_label in VIEWPORTS:
                    # English at 1024 is the tightest case for the new columns; Chinese at
                    # 1600 is the widest. Everything else is a spot check.
                    if locale == "en" and size_label == "1600":
                        continue
                    if locale == "zh" and size_label == "1280" and theme != "dark":
                        continue
                    page = browser.new_page(viewport={"width": width, "height": height})
                    label = f"{theme_label}-{locale_label}-{size_label}"
                    try:
                        sign_in(page, tok)
                        page.evaluate(
                            """([theme, accent, locale]) => {
                              localStorage.setItem('ai-kit-theme', theme);
                              localStorage.setItem('ai-kit-accent', accent);
                              localStorage.setItem('kube-frontend-locale', locale);
                            }""",
                            [theme, accent, locale],
                        )
                        page.goto(f"{APP}/kube-frontend/clusters/{CLUSTER}/edgenodes", wait_until="domcontentloaded")
                        page.wait_for_selector('[data-ai-id="edgenodes:surface"]', timeout=60_000)
                        page.wait_for_function(
                            """() => {
                              const el = document.querySelector('[data-ai-id="edgenodes:surface"]');
                              return el && el.getAttribute('data-ai-state') !== 'loading';
                            }""",
                            timeout=60_000,
                        )
                        page.wait_for_timeout(600)
                        found = problems(page, locale)
                        page.screenshot(path=str(OUT / f"{label}.png"), full_page=True)
                        runs += 1
                        if found:
                            failures.append(f"{label}: {'; '.join(sorted(set(found)))}")
                    except Exception as error:  # noqa: BLE001 - reported, not swallowed
                        failures.append(f"{label}: {type(error).__name__}: {error}")
                    finally:
                        page.close()
        browser.close()

    print(json.dumps({"runs": runs, "failures": failures}, ensure_ascii=False, indent=1))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
