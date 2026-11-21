from __future__ import annotations

import json
from urllib.parse import quote

import pytest
from playwright.sync_api import expect

pytestmark = pytest.mark.ui

# Changing one label's value or dropping a temporary label used to mean opening the
# label dialog, finding the row among forty, editing, submitting, waiting and closing.
# Neither operation touches the *key* — which is the field that has to be unique — so
# both moved onto the row itself, and the dialog keeps the job it is good at: adding a
# new key with suggestions and duplicate detection. This case writes, then restores the
# label through the dialog so the node is left as it was found.
#
# Every edit re-reads the node first: kubelet rewrites `status` on a loop and each write
# bumps `resourceVersion`, so the version the page loaded is stale within seconds and a
# patch with it is refused as `the object has been modified`. The reads and patches are
# counted from the network here, because "it happened to work" would also pass if the
# dialog used the page's version and kubelet happened not to write in that window.

LABEL_KEY = "kube-ai-hub.dev/ui-case-31"
LABEL_VALUE = "from-v1"
LABEL_NEXT = "to-v2"


def _node_reads_and_patches(page, name: str):
    """Record this node's GET versions and PATCH bodies as the page makes them."""
    reads: list[str] = []
    patches: list[dict] = []

    def on_response(response):
        if f"/nodes/{name}" not in response.url:
            return
        if response.request.method == "GET":
            try:
                reads.append(str(response.json().get("metadata", {}).get("resourceVersion")))
            except Exception:  # noqa: BLE001 - a non-JSON answer is simply not a read
                pass
        elif response.request.method == "PATCH":
            try:
                patches.append(json.loads(response.request.post_data or "{}"))
            except Exception:  # noqa: BLE001
                pass

    page.on("response", on_response)
    return reads, patches


@pytest.mark.point
def test_TC_L3_KUBE_FRONTEND_CLUSTER_MANAGEMENT_NODES_31(cluster_management_page, screenshot):
    """TC-L3-KUBE-FRONTEND-CLUSTER_MANAGEMENT-NODES-31 元数据页签内改标签值与删标签。"""
    ui = cluster_management_page
    assert ui.api is not None
    status, body = ui.api.request("GET", "/api/v1/nodes")
    assert status == 200 and body["items"]
    node = body["items"][0]
    name = node["metadata"]["name"]

    # A previous run that failed midway can leave the label behind, and the next run
    # would then be refused as a duplicate when it tries to create it. Start from a
    # known state rather than depending on the last run having cleaned up.
    existing = node["metadata"].get("labels") or {}
    if LABEL_KEY in existing:
        status, current = ui.api.request("GET", f"/api/v1/nodes/{quote(name)}")
        assert status == 200
        status, _ = ui.api.request(
            "PATCH", f"/api/v1/nodes/{quote(name)}",
            {"metadata": {"resourceVersion": current["metadata"]["resourceVersion"],
                          "labels": {LABEL_KEY: None}}},
            content_type="application/merge-patch+json")
        assert status in (200, 201), status

    ui.page.goto(f"{ui.base_url}/kube-frontend/clusters/{ui.cluster}/nodes/{quote(name)}")
    expect(ui.page.locator('[data-ai-id="node-detail:basic"]')).to_be_visible()
    ui.page.locator('[data-ai-id="node-detail:tab:metadata"]').click()
    labels_section = ui.page.locator('[data-ai-id="node-metadata:labels"]')
    expect(labels_section).to_be_visible()

    # Adding stays in the dialog: the key is what must be unique, and only the dialog
    # can refuse a duplicate before the write. Create the row this case will edit.
    labels_section.locator('[data-ai-id="node-detail:edit-labels"]').click()
    dialog = ui.page.locator('[role="dialog"]')
    expect(dialog).to_be_visible()
    # The dialog re-reads before it can be edited: the skeleton first, then the rows.
    expect(dialog.locator('[data-ai-id="node-metadata-edit:labels"]')).to_have_attribute("data-ai-state", "ready")
    dialog.locator('[data-ai-id="node-labels:add"]').click()
    rows = dialog.locator('[data-ai-id^="node-labels:row:"]')
    last = rows.last
    last.locator("input").first.fill(LABEL_KEY)
    last.locator("input").nth(1).fill(LABEL_VALUE)
    dialog.locator('[data-ai-id="node-metadata-edit:labels:submit"]').click()
    expect(dialog).to_have_count(0)

    row = labels_section.locator(f'[data-ai-row="{LABEL_KEY}"]')
    expect(row).to_be_visible()
    expect(row).to_contain_text(LABEL_VALUE)

    # Annotations stay read-only: the two row controls exist on labels only.
    annotations = ui.page.locator('[data-ai-id="node-metadata:annotations"]')
    expect(annotations.locator('[data-ai-id^="node-metadata:labels:delete:"]')).to_have_count(0)
    expect(annotations.locator('[data-ai-id^="node-metadata:labels:value:edit:"]')).to_have_count(0)

    reads, patches = _node_reads_and_patches(ui.page, name)

    # 1. Editing the value opens a dialog, which reads the node before it renders the
    #    field. The table stays still: the row keeps its height and its delete button.
    heights_before = labels_section.locator('[data-ai-row]').evaluate_all(
        "rows => rows.map(row => Math.round(row.getBoundingClientRect().height))")
    row.locator(f'[data-ai-id="node-metadata:labels:value:edit:{LABEL_KEY}"]').click()
    value_dialog = ui.page.locator('[role="dialog"]')
    expect(value_dialog).to_be_visible()
    surface = value_dialog.locator('[data-ai-id="node-metadata:value:dialog"]')
    expect(surface).to_have_attribute("data-ai-state", "ready")
    expect(value_dialog).to_contain_text(LABEL_KEY)
    heights_after = labels_section.locator('[data-ai-row]').evaluate_all(
        "rows => rows.map(row => Math.round(row.getBoundingClientRect().height))")
    assert heights_before == heights_after, f"the dialog reflowed the table: {heights_before} -> {heights_after}"
    expect(row.locator("input")).to_have_count(0)
    expect(row.locator(f'[data-ai-id="node-metadata:labels:delete:{LABEL_KEY}"]')).to_be_visible()
    field = value_dialog.locator('[data-ai-id="node-metadata:value:input"]')
    expect(field).to_have_value(LABEL_VALUE)
    field_box = field.bounding_box()
    assert field_box is not None and field_box["width"] >= 300, f"the dialog field is too narrow: {field_box}"
    # Opening the dialog read the node: that read is what the write will use. Captured
    # now, because the page's own detail query may also refetch while the dialog is open.
    assert reads, "the value dialog did not re-read the node before editing"
    open_version = reads[-1]

    # 2. The value field suggests the flag spellings, each with its readable word.
    field.click()
    options = ui.page.locator('[data-ai-autocomplete-list] [role="option"]')
    expect(options).to_have_count(4)
    for spelling in ("true", "false", "on", "off"):
        expect(options.filter(has_text=spelling).first).to_be_visible()
    ui.page.keyboard.press("Escape")

    # 3. An invalid value is refused locally: the API answers 422 naming no field, and
    #    with forty labels the reader could not tell which one it was.
    field.fill("not a valid value")
    value_dialog.locator('[data-ai-id="node-metadata:value:submit"]').click()
    expect(value_dialog.locator('[data-ai-id="node-metadata:value:error"]')).to_be_visible()
    expect(value_dialog).to_be_visible()
    assert not patches, "an invalid value must not reach the API"

    # 4. A valid value saves, carrying the version from this open's read.
    field.fill(LABEL_NEXT)
    value_dialog.locator('[data-ai-id="node-metadata:value:submit"]').click()
    expect(value_dialog).to_have_count(0)
    expect(row).to_contain_text(LABEL_NEXT)
    assert patches, "the value edit sent no patch"
    assert patches[-1]["metadata"]["resourceVersion"] == open_version, (
        f"the patch used {patches[-1]['metadata']['resourceVersion']}, "
        f"but the dialog read {open_version} — the page's stale version would be refused as a conflict")
    screenshot(ui.page, "node-label-value-dialog")

    # 5. Cancel discards: reopen, type, cancel, and the saved value is still there.
    row.locator(f'[data-ai-id="node-metadata:labels:value:edit:{LABEL_KEY}"]').click()
    value_dialog = ui.page.locator('[role="dialog"]')
    expect(value_dialog).to_be_visible()
    value_dialog.locator('[data-ai-id="node-metadata:value:input"]').fill("discarded")
    value_dialog.locator('[data-ai-id="node-metadata:value:cancel"]').click()
    expect(value_dialog).to_have_count(0)
    expect(row).to_contain_text(LABEL_NEXT)

    # 5. Delete asks first, and the confirmation names the pair — "are you sure" alone
    #    cannot prove the reader picked the row they meant.
    row.locator(f'[data-ai-id="node-metadata:labels:delete:{LABEL_KEY}"]').click()
    confirm = ui.page.locator('[data-ai-id="node-metadata:labels:delete:dialog"]')
    expect(confirm).to_be_visible()
    expect(confirm).to_have_attribute("data-ai-state", "ready")
    expect(confirm).to_contain_text(LABEL_KEY)
    expect(confirm).to_contain_text(LABEL_NEXT)
    screenshot(ui.page, "node-label-delete-confirm")
    ui.page.locator('[data-ai-id="node-metadata:labels:delete:cancel"]').click()
    expect(row).to_be_visible()

    patch_count = len(patches)
    ui.page.locator(f'[data-ai-id="node-metadata:labels:delete:{LABEL_KEY}"]').click()
    confirm = ui.page.locator('[data-ai-id="node-metadata:labels:delete:dialog"]')
    expect(confirm).to_have_attribute("data-ai-state", "ready")
    delete_version = reads[-1]
    ui.page.locator('[data-ai-id="node-metadata:labels:delete:confirm"]').click()
    expect(labels_section.locator(f'[data-ai-row="{LABEL_KEY}"]')).to_have_count(0)
    # The delete re-read too, and wrote the version it read — not the one from the
    # value edit that preceded it.
    assert len(patches) == patch_count + 1, patches
    assert patches[-1]["metadata"]["resourceVersion"] == delete_version, (patches[-1], delete_version)
    assert patches[-1]["metadata"]["labels"] == {LABEL_KEY: None}

    # 6. The node really lost the label, and the dialog still refuses duplicates: the
    #    page never took over adding, so dedup and key suggestions are still enforced.
    status, after = ui.api.request("GET", f"/api/v1/nodes/{quote(name)}")
    assert status == 200
    assert LABEL_KEY not in (after["metadata"].get("labels") or {})

    labels_section.locator('[data-ai-id="node-detail:edit-labels"]').click()
    dialog = ui.page.locator('[role="dialog"]')
    expect(dialog).to_be_visible()
    expect(dialog.locator('[data-ai-id="node-metadata-edit:labels"]')).to_have_attribute("data-ai-state", "ready")
    first_key = (node["metadata"].get("labels") or {}).keys()
    if first_key:
        duplicate = next(iter(first_key))
        dialog.locator('[data-ai-id="node-labels:add"]').click()
        last = dialog.locator('[data-ai-id^="node-labels:row:"]').last
        last.locator("input").first.fill(duplicate)
        expect(dialog.locator('[role="alert"]').first).to_be_visible()
    # The dialog's value field offers the same flag spellings as the row dialog.
    value_field = dialog.locator('[data-ai-id^="node-labels:value:"]').first
    value_field.click()
    expect(ui.page.locator('[data-ai-autocomplete-list] [role="option"]')).to_have_count(4)
    ui.page.keyboard.press("Escape")
    # Escape is not the way out here: focus sits in the key combobox, whose own Escape
    # closes the suggestion list first. Leave through the dialog's cancel button.
    dialog.locator('[data-ai-id="node-metadata-edit:labels:cancel"]').click()
    expect(dialog).to_have_count(0)
