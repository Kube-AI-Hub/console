"""页面对象：显卡列表（集群页 / 节点运行状态页 / 单卡详情）。

选择器集中在这里，规格与用例不写 CSS。
"""

from __future__ import annotations

from typing import Any

from helpers.config import UiConfig

CLUSTER_PAGE = "gpus"
NODE_STATUS_PAGE = "nodes/{node}/status"

HEALTHY_TEXT = "健康"
SUB_HEALTHY_TEXT = "亚健康"

# The status cell of the cluster table is column index 3 (节点/序号/UUID/状态).
CLUSTER_STATUS_COLUMN = 3
# The node status page table has no node column, so status is index 2.
NODE_STATUS_COLUMN = 2


class GpuCardsPage:
    def __init__(self, page: Any, config: UiConfig) -> None:
        self.page = page
        self.config = config

    # ---- navigation -----------------------------------------------------
    def open_cluster(self) -> None:
        self.page.goto(self.config.cluster_url(CLUSTER_PAGE), wait_until="domcontentloaded")
        self.wait_ready()

    def open_node_status(self, node: str) -> None:
        url = self.config.cluster_url(NODE_STATUS_PAGE.format(node=node))
        self.page.goto(url, wait_until="domcontentloaded")
        self.wait_ready()

    def wait_ready(self) -> None:
        """Wait until the GPU card table has both its header and its rows.

        `networkidle` is unusable here: the node status page keeps monitoring
        queries polling (the resource charts auto-refresh), so the network never
        goes idle and every call times out at 30s.

        Waiting for a generic `tbody tr` is not enough either — the resource
        totals table renders first, so a generic wait resolves before the GPU
        table exists and callers see zero rows. The header appears before the
        rows, so wait for the header first, then for at least one data row.
        """
        self.page.wait_for_selector("thead th:has-text('显卡 ID')", timeout=30_000)
        self.page.wait_for_function(
            """
            () => {
              const table = Array.from(document.querySelectorAll('table')).find((t) =>
                Array.from(t.querySelectorAll('thead th')).some(
                  (th) => th.textContent.trim() === '显卡 ID'
                )
              )
              return !!table && table.querySelectorAll('tbody tr').length > 0
            }
            """,
            timeout=30_000,
        )

    @property
    def content_selector(self) -> str:
        return ".ks-page-main"

    @property
    def body_text(self) -> str:
        return self.page.evaluate("() => document.body.innerText")

    # ---- cluster table --------------------------------------------------
    @property
    def cluster_headers(self) -> list[str]:
        return self.page.evaluate(
            "() => Array.from(document.querySelectorAll('thead th')).map((th) => th.textContent.trim())"
        )

    @property
    def cluster_rows(self) -> list[dict]:
        """One entry per row: uuid, status text, and the single-card detail link.

        The UUID cell wraps its text in a Tooltip, which renders the content twice
        (once for the trigger, once for the tooltip body). Read the anchor's own
        text instead of the cell's `textContent`.

        The node column is also a link (`.../nodes/<node>/status`), so the card
        link has to come from the UUID cell specifically, not from `row a`.
        """
        return self.page.evaluate(
            """
            (statusIndex) => Array.from(document.querySelectorAll('tbody tr')).map((row) => {
              const cells = Array.from(row.querySelectorAll('td'))
              const text = (i) => (cells[i] ? cells[i].textContent.trim() : '')
              const link = cells[2] ? cells[2].querySelector('a') : null
              return {
                uuid: link ? link.textContent.trim() : text(2),
                status: text(statusIndex),
                href: link ? link.getAttribute('href') : '',
                cells: cells.map((c) => c.textContent.trim()),
              }
            })
            """,
            CLUSTER_STATUS_COLUMN,
        )

    # ---- node status card -----------------------------------------------
    def gpu_card_rows(self, node: str) -> list[dict]:
        """Rows of the node page's 显卡列表 table.

        The node status page renders several tables (resource totals, GPU cards,
        RDMA ports, the topology matrix). Identify the GPU table by its header
        (it is the only one with a 显卡 ID column) rather than by a panel title:
        the panel wrapper has no stable class, and the topology matrix alone has
        16 rows, so counting rows would pick the wrong table.
        """
        return self.page.evaluate(
            """
            (statusIndex) => {
              const table = Array.from(document.querySelectorAll('table')).find((t) =>
                Array.from(t.querySelectorAll('thead th')).some(
                  (th) => th.textContent.trim() === '显卡 ID'
                )
              )
              if (!table) return []
              return Array.from(table.querySelectorAll('tbody tr')).map((row) => {
                const cells = Array.from(row.querySelectorAll('td'))
                const text = (i) => (cells[i] ? cells[i].textContent.trim() : '')
                const link = cells[1] ? cells[1].querySelector('a') : null
                return {
                  uuid: link ? link.textContent.trim() : text(1),
                  status: text(statusIndex),
                  cells: cells.map((c) => c.textContent.trim()),
                }
              })
            }
            """,
            NODE_STATUS_COLUMN,
        )

    # ---- single card detail ---------------------------------------------
    def open_card(self, href: str) -> None:
        self.page.goto(self.config.url(href.lstrip("/")), wait_until="domcontentloaded")
        # Same reason as wait_ready: the detail page polls monitoring data, so
        # wait for the attribute panel instead of network idle.
        self.page.wait_for_selector("text=显卡 ID", timeout=30_000)

    # ---- detail page structure ------------------------------------------
    def card_attributes(self) -> dict[str, str]:
        """Every label/value pair in the left attribute column, in document order.

        Read from the panel's own handle rather than from a class name: the two detail
        pages share their styling, so a class selector would also match the node page's
        column. `dt`/`dd` are the semantic pair the component renders.
        """
        return self.page.evaluate(
            """
            () => {
              const panel = document.querySelector('[data-ai-id="gpu-detail:basic"]')
              if (!panel) return {}
              const out = {}
              panel.querySelectorAll('dt').forEach((dt) => {
                const dd = dt.nextElementSibling
                out[dt.innerText.trim()] = dd ? dd.innerText.trim() : ''
              })
              return out
            }
            """
        )

    def card_tabs(self) -> list[str]:
        """The tab labels in order, and which one is selected."""
        return self.page.evaluate(
            """
            () => [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.innerText.trim())
            """
        )

    def selected_tab(self) -> str:
        return self.page.evaluate(
            """
            () => {
              const tab = [...document.querySelectorAll('[role="tab"]')]
                .find((node) => node.getAttribute('aria-selected') === 'true')
              return tab ? tab.innerText.trim() : ''
            }
            """
        )

    def open_tab(self, label: str) -> None:
        self.page.get_by_role("tab", name=label, exact=True).click()
        self.page.wait_for_timeout(1_500)

    def summary_values(self) -> dict[str, str]:
        """The three summary tiles on 运行状态, keyed by their handle suffix."""
        return self.page.evaluate(
            """
            () => {
              const out = {}
              document.querySelectorAll('[data-ai-id^="gpu-detail:summary:"]').forEach((node) => {
                out[node.getAttribute('data-ai-id').split(':').pop()] = node.innerText.replace(/\\s+/g, ' ').trim()
              })
              return out
            }
            """
        )

    def metric_values(self) -> dict[str, str]:
        """The five switchable metric tiles, keyed by their handle suffix."""
        return self.page.evaluate(
            """
            () => {
              const out = {}
              document.querySelectorAll('[data-ai-id^="gpu-detail:usage:"]').forEach((node) => {
                const id = node.getAttribute('data-ai-id')
                if (!/^gpu-detail:usage:[a-z]+$/.test(id)) return
                out[id.split(':').pop()] = node.innerText.replace(/\\s+/g, ' ').trim()
              })
              return out
            }
            """
        )

    def selected_metric(self) -> str:
        return self.page.evaluate(
            """
            () => {
              const node = [...document.querySelectorAll('[data-ai-id^="gpu-detail:usage:"]')]
                .find((entry) => entry.getAttribute('aria-pressed') === 'true')
              return node ? node.getAttribute('data-ai-id').split(':').pop() : ''
            }
            """
        )

    def chart_title(self) -> str:
        return self.page.evaluate(
            """
            () => {
              const panel = document.querySelector('[data-ai-id="gpu-detail:usage-chart"]')
              const heading = panel ? panel.querySelector('h3') : null
              return heading ? heading.innerText.trim() : ''
            }
            """
        )

    def highlighted_topology_device(self) -> str:
        """The device name currently locked in the interconnect matrix.

        `NodeTopology` keeps its selection in React state and marks the lit row/column
        with colour classes rather than an attribute, so the only stable signal is the
        row that owns the selected device. The matrix is shared with the node page, which
        is why the handles say `node-detail` even here.
        """
        return self.page.evaluate(
            """
            () => {
              const row = document.querySelector('[data-ai-id="gpu-detail:topology"] tr[data-ai-device]')
              if (!row) return ''
              // The selected device is the one whose cell was clicked last; the page keeps
              // no attribute for it, so read it from the accent-coloured label instead.
              const lit = [...document.querySelectorAll('[data-ai-id="gpu-detail:topology"] tr[data-ai-device]')]
                .find((entry) => entry.className.includes('text-ai-accent'))
              return lit ? lit.getAttribute('data-ai-device') : ''
            }
            """
        )

    @property
    def card_status(self) -> str:
        """The value next to the 状态 attribute in the side panel.

        The attribute list renders each pair as "状态:" followed by the value, and
        the markup nests both inside wrappers whose class names are shared with
        other panels, so read it from the panel's text instead of a class selector.
        """
        return self.page.evaluate(
            """
            () => {
              const text = document.body.innerText
              const match = /状态[:：]\\s*\\n?\\s*(健康|亚健康)/.exec(text)
              return match ? match[1] : ''
            }
            """
        )

    # ---- API ------------------------------------------------------------
    def gpu_api(self, node: str | None = None) -> dict:
        """Call the same kapis endpoint the page uses."""
        return self.page.evaluate(
            """
            async (nodeName) => {
              const token = localStorage.getItem('kah_token') || localStorage.getItem('token')
              const conditions = nodeName ? `?conditions=nodeName=${encodeURIComponent(nodeName)}` : ''
              const response = await fetch(`/kapis/gpu.kubesphere.io/v1alpha1/gpus${conditions}`, {
                headers: { Authorization: `Bearer ${token}` },
              })
              return response.ok ? await response.json() : { items: [], totalItems: 0, status: response.status }
            }
            """,
            node,
        )

    def node_register(self, node: str) -> dict:
        """Read the device plugin's register annotation straight from the Node object."""
        return self.page.evaluate(
            """
            async (nodeName) => {
              const token = localStorage.getItem('kah_token') || localStorage.getItem('token')
              const response = await fetch(`/kapis/resources.kubesphere.io/v1alpha3/nodes/${nodeName}`, {
                headers: { Authorization: `Bearer ${token}` },
              })
              if (!response.ok) return {}
              const body = await response.json()
              const annotations = body.annotations || (body.metadata && body.metadata.annotations) || {}
              const out = {}
              Object.keys(annotations).forEach((key) => {
                if (key.startsWith('hami.io/node-') && key.endsWith('-register')) {
                  try {
                    out[key] = JSON.parse(annotations[key])
                  } catch (e) {
                    out[key] = null
                  }
                }
              })
              return out
            }
            """,
            node,
        )
