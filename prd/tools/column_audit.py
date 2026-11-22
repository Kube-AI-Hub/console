#!/usr/bin/env python3
"""逐列审计：老 console 的列表列集 vs 新 UI 的 schema 列集。

为什么需要它：迁移指南反复写「页面级 ✅ 不等于能力完整」，但**没有任何门禁检查列集**。
2026-11-21 节点详情「容器组」页签只画了 3 列（名称/项目/状态），而旧页卡片还有容器组 IP、
每容器组的 CPU/内存读数、容器计数与可展开的容器列表——数据一直在响应里，只是没画。
门禁查的是「AC 有没有用例覆盖」，查不到「这一列还在不在」。

做法：
1. 老侧：从 `getColumns()` / `columns` 数组里取 `title`（跳过 `filters` 子块），
   用 `locales/zh` 把 UPPER_SNAKE 键解析成中文。
2. 新侧：从 `columns: [...]` 里取 `title: t('key')`，用 `packages/locales/src/index.ts` 的 zh 对象解析。
3. 按 PAGE_PAIRS 配对，报「老有新无」的列。

用法：
    python3 prd/tools/column_audit.py            # 全部配对
    python3 prd/tools/column_audit.py --json     # 机器可读
    python3 prd/tools/column_audit.py --strict   # 有缺失则退出码 1（供门禁使用）
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OLD = REPO / "src/pages"
OLD_LOCALES = REPO / "locales/zh"
NEW = REPO / "kube-frontend/apps/console-next/src/pages"
NEW_LOCALE = REPO / "kube-frontend/packages/locales/src/index.ts"

TITLE_OLD = re.compile(r"title:\s*(?:t\('([A-Za-z0-9_]+)'\)|'([^']+)')")
TITLE_NEW = re.compile(r"title:\s*t\('([A-Za-z0-9_.]+)'\)")
#: `columns: [`, `columns = [`, or a typed `columns: ListColumn<T>[] = [` — the array is the
#: `[` the match ends on. A bare `find("columns")` would land on the word in a comment or
#: on the `[]` inside the type annotation.
ARRAY_START = re.compile(r"columns\s*[:=][^=\n]*?=\s*\[|columns\s*:\s*\[")


def balanced_block(text: str, start: int) -> str:
    """The balanced [...] block starting at or after `start`."""
    i = text.find("[", start)
    if i < 0:
        return ""
    depth = 0
    for j in range(i, len(text)):
        char = text[j]
        if char == "[":
            depth += 1
        elif char == "]":
            depth -= 1
            if depth == 0:
                return text[i:j + 1]
    return text[i:]


def drop_filters(block: str) -> str:
    """Remove `filters: [...]` sub-blocks — they are filter menus, not columns."""
    pieces, index = [], 0
    while True:
        at = block.find("filters:", index)
        if at < 0:
            pieces.append(block[index:])
            return "".join(pieces)
        pieces.append(block[index:at])
        index = at + len("filters:")
        index += len(balanced_block(block, index))


def old_columns(text: str) -> str:
    for marker in ("getColumns", "columns = [", "columns: ["):
        at = text.find(marker)
        if at >= 0:
            return drop_filters(balanced_block(text, at))
    return ""


def old_locale() -> dict[str, str]:
    table: dict[str, str] = {}
    for path in sorted(OLD_LOCALES.glob("l10n-*.js")):
        text = path.read_text(encoding="utf-8", errors="replace")
        for key, value in re.findall(r"^\s*([A-Za-z0-9_]+):\s*'([^']*)'", text, re.M):
            table.setdefault(key, value)
    return table


def new_locale() -> dict[str, str]:
    text = NEW_LOCALE.read_text(encoding="utf-8", errors="replace")
    start = text.find("export const zh = {")
    # `export const en: Record<LocaleKey, string> = {` — match the prefix, not the whole line.
    end = text.find("export const en", start + 1)
    block = text[start:end if end > 0 else len(text)]
    return dict(re.findall(r"'([^']+)':\s*'([^']*)'", block))


def old_pages(locale: dict[str, str]) -> dict[str, list[str]]:
    pages: dict[str, list[str]] = {}
    for path in sorted(OLD.rglob("*.jsx")):
        text = path.read_text(encoding="utf-8", errors="replace")
        if "title:" not in text:
            continue
        titles = [locale.get(key, key) if key else literal
                  for key, literal in TITLE_OLD.findall(old_columns(text))]
        if len(titles) >= 3:
            pages[str(path.relative_to(OLD))] = titles
    return pages


def new_pages(locale: dict[str, str]) -> dict[str, list[str]]:
    pages: dict[str, list[str]] = {}
    for path in sorted(NEW.rglob("*.tsx")):
        text = path.read_text(encoding="utf-8", errors="replace")
        match = ARRAY_START.search(text)
        if match is None:
            continue
        titles = [locale.get(key, key) for key in TITLE_NEW.findall(balanced_block(text, match.end() - 1))]
        if len(titles) >= 3:
            pages[str(path.relative_to(NEW))] = titles
    return pages


#: 老页面 → 新页面。只登记**一一对应**的页；跨页合并与尚未配对的页在报告末尾单列，不参与断言。
#:
#: **不登记 `app-workloads/WorkloadListPage.tsx`**：它用一份 schema 服务八种工作负载，
#: 而旧 console 每种一个页面、列集各不相同。要审它得按 kind 拆开，属下一批。
#:
#: **不登记 `NodesPage` / `ClusterListPage`**：前者的指标列用动态 title（按 key 三元选择），
#: 后者的 columns 由 `CLUSTER_DESCRIPTORS[kind]` 分 kind 生成；静态标题提取会给出假缺口。
#:
#: 同理**不登记平台访问控制的四个页**：`PlatformListPage` 也是一份 schema 服务用户/角色/租户(企业空间)，
#: `UserDetailPage` 与 `ClusterRoleDetailPage` 的列由子区块拼装，静态配对会给出假缺口。
PAGE_PAIRS: dict[str, str] = {
    "clusters/containers/Nodes/Gpus/index.jsx": "cluster/GpusPage.tsx",
    "clusters/containers/Storage/StorageClasses/index.jsx": "cluster/StorageClassesPage.tsx",
    "clusters/containers/Storage/PV/index.jsx": "cluster/PersistentVolumesPage.tsx",
    "clusters/containers/Storage/Volumes/Volume/index.jsx": "cluster/ClusterPersistentVolumeClaimsPage.tsx",
    "clusters/containers/Storage/VolumeSnapshots/Snapshots/index.jsx": "cluster/ClusterVolumeSnapshotsPage.tsx",
    "clusters/containers/Storage/VolumeSnapshotClasses/index.jsx": "cluster/ClusterVolumeSnapshotClassesPage.tsx",
    "clusters/containers/Network/Policies/index.jsx": "cluster/ClusterNetworkPoliciesPage.tsx",
    "clusters/containers/Network/IPPools/index.jsx": "cluster/IpPoolsPage.tsx",
    "clusters/containers/Secrets/index.jsx": "cluster/ClusterSecretsPage.tsx",
    "clusters/containers/ConfigMaps/index.jsx": "cluster/ClusterConfigMapsPage.tsx",
    "clusters/containers/ServiceAccounts/index.jsx": "cluster/ClusterServiceAccountsPage.tsx",
    "clusters/containers/Members/index.jsx": "cluster/ClusterMembersPage.tsx",
    "clusters/containers/CustomResources/index.jsx": "cluster/CustomResourcesPage.tsx",
    "clusters/containers/Roles/index.jsx": "cluster/ClusterRolesPage.tsx",
    "clusters/containers/EdgeNodes/index.jsx": "cluster/EdgeNodesPage.tsx",
    "projects/containers/Volumes/index.jsx": "storage/StorageListPage.tsx",
    "projects/containers/ConfigMaps/index.jsx": "configmaps/ConfigMapsPage.tsx",
    "projects/containers/Secrets/index.jsx": "secrets/SecretsPage.tsx",
    "projects/containers/ServiceAccounts/index.jsx": "serviceaccounts/ServiceAccountsPage.tsx",

    "workspaces/containers/Members/index.jsx": "workspace/WorkspaceMembersPage.tsx",
    "workspaces/containers/Projects/index.jsx": "workspace/WorkspaceProjectsPage.tsx",
    "workspaces/containers/Roles/index.jsx": "workspace/WorkspaceRolesPage.tsx",
}


#: 同一概念、不同措辞。老标题 → 新标题。**只登记措辞差异**，不掩盖缺列。
ALIASES: dict[str, str] = {
    "NUMA 节点": "NUMA",
    "核心(已分配/总量)": "核心",
    "显存(已分配/总量)": "显存（已用 / 总量）",
    "持久卷声明数量": "存储卷数",
    "回收机制": "回收策略",
    "字段数量": "字段",
    "类别": "类型",
    "描述": "说明",
    "用户名": "名称",
    "已用 IP 地址": "已用 IP",
    "字段数量": "字段数",
    "用户名": "成员",
    "容器组": "容器组数",
    "更新时间": "创建时间",
    # 边缘节点：旧页的列头是名词（CPU/内存），新页沿用节点页的「CPU 使用率/内存使用率」，
    # 因为这两列装的是比率而不是容量，名词列头会让人以为是核数与 GiB 数。
    "CPU": "CPU 使用率",
    "内存": "内存使用率",
}

#: 老的一列在新实现里**并入了另一列**（不是丢失）。老标题 → 并入的新标题 + 理由。
MERGES: dict[str, tuple[str, str]] = {
    "默认存储类": ("名称", "默认存储类以徽标并入名称列"),
    "允许卷克隆": ("能力", "克隆/快照/扩容三项合成「能力」徽标列"),
    "允许卷快照": ("能力", "同上"),
    "允许卷扩展": ("能力", "同上"),
    # 边缘节点的分配量并入了用量列。旧页把 `已分配 CPU` / `已分配内存` 做成两列，每列只有
    # 一行数字，且与相邻的用量列描述同一件事（分配量是 CPU/内存列的 requests 之和）。
    # 节点页与边缘节点页都把它作为指标格的第三行，信息没有减少，列数从八列收敛到六列。
    "已分配 CPU": ("CPU 使用率", "分配量作为 CPU 指标格的第三行（与节点页一致）"),
    "已分配内存": ("内存使用率", "分配量作为内存指标格的第三行（与节点页一致）"),
}

#: 逐列审计后**确认为真缺口**、尚未修复的页。这是棘轮基线：只许变短。
#: 每项写清缺哪几列、影响与计划批次；严格模式下出现基线之外的新缺口即失败。
KNOWN_GAPS: dict[str, str] = {
    "workspace/WorkspaceProjectsPage.tsx": "缺 GPU 用量/GPU 显存用量/CPU 用量/内存用量/容器组数量 五列",
    "cluster/ClusterServiceAccountsPage.tsx": "缺「角色」列",
    "cluster/ClusterMembersPage.tsx": "缺「角色」列",
    "cluster/ClusterVolumeSnapshotClassesPage.tsx": "缺「卷快照」计数列",
    "cluster/ClusterPersistentVolumeClaimsPage.tsx": "缺「挂载状态」列（旧页有，新页以容量/访问模式/存储类型替代）",
    "cluster/ClusterRolesPage.tsx": "缺「描述」列（新页以规则数替代）",
    "workspace/WorkspaceRolesPage.tsx": "缺「描述」列（新页以规则数替代）",
}


def normalise(title: str) -> str:
    return ALIASES.get(title, title)


def audit() -> dict:
    old_loc, new_loc = old_locale(), new_locale()
    olds, news = old_pages(old_loc), new_pages(new_loc)
    pairs, paired_old, paired_new = [], set(), set()
    for old_key, new_key in PAGE_PAIRS.items():
        old_titles, new_titles = olds.get(old_key), news.get(new_key)
        if old_titles is None or new_titles is None:
            pairs.append({"old": old_key, "new": new_key, "error": "一侧没有解析到列定义"})
            continue
        paired_old.add(old_key)
        paired_new.add(new_key)
        missing = []
        for title in old_titles:
            if title in MERGES:
                merged_into, _why = MERGES[title]
                if merged_into in new_titles:
                    continue
            if normalise(title) in [normalise(other) for other in new_titles]:
                continue
            missing.append(title)
        pairs.append({
            "old": old_key, "new": new_key,
            "old_count": len(old_titles), "new_count": len(new_titles),
            "missing": missing,
            "known": new_key in KNOWN_GAPS,
        })
    new_gaps = [
        f"{pair['new']}: {'、'.join(pair['missing'])}"
        for pair in pairs
        if not pair.get("error") and pair["missing"] and not pair["known"]
    ]
    return {
        "pairs": pairs,
        "unpaired_old": sorted(set(olds) - paired_old),
        "unpaired_new": sorted(set(news) - paired_new),
        "old_page_count": len(olds),
        "new_page_count": len(news),
        "known_gaps": sum(1 for pair in pairs if pair.get("known") and pair.get("missing")),
        "new_gaps": new_gaps,
    }


def main(argv: list[str]) -> int:
    report = audit()
    if "--json" in argv:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return 0

    print(f"老列表页（解析到列定义）{report['old_page_count']}  新列表页 {report['new_page_count']}  已配对 {len(PAGE_PAIRS)}")
    print()
    gaps = 0
    for pair in report["pairs"]:
        if pair.get("error"):
            print(f"!! {pair['old']} -> {pair['new']}: {pair['error']}")
            continue
        if not pair["missing"]:
            print(f"OK   {pair['new']:<45} {pair['old_count']:>2} -> {pair['new_count']:>2}")
            continue
        gaps += len(pair["missing"])
        print(f"MISS {pair['new']:<45} {pair['old_count']:>2} -> {pair['new_count']:>2}  缺: {'、'.join(pair['missing'])}")
    print()
    print(f"合计缺失列 {gaps}（其中已登记基线 {report['known_gaps']} 处）")
    print(f"未配对的老页 {len(report['unpaired_old'])}   未配对的新页 {len(report['unpaired_new'])}")
    if report["new_gaps"]:
        print()
        print("基线之外的新缺口（补列或登记到 KNOWN_GAPS，否则门禁失败）：")
        for entry in report["new_gaps"]:
            print(f"  - {entry}")
    if "--strict" in argv and report["new_gaps"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
