# -*- coding: utf-8 -*-
"""第 135 轮：社区侧材料三档对照表 -> docs/community_status.md

四档口径（与 build_personas.py 一致）：
  sourced  有词条 + 流程（有分歧记录）
  wiki     有词条，条目本身没记争议
  video    只有人物志（B 站），没词条
  inferred 都没有，靠台词与设定反读
每一行写清：结论口径、查过哪些标题、材料数量，以及这条解读的摘要首句。
"""
import io, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textsan

BASE = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
IDX = os.path.join(BASE, "assets", "personas", "index.json")
OUT = os.path.join(BASE, "docs", "community_status.md")

ORDER = [
    ("sourced", "有词条 + 流程（条目里也记了分歧）"),
    ("wiki", "有词条，但条目本身没记争议"),
    ("video", "只有人物志（B 站），没有词条"),
    ("inferred", "都没有，靠台词与设定反读"),
]


EXTRA_MASK = ("異裝癖", "异裝癖", "同性戀", "同性恋")


def cut(s, n=52):
    s = " ".join(str(s or "").split())
    return s if len(s) <= n else s[:n].rstrip() + "…"


def main():
    d = json.load(io.open(IDX, encoding="utf-8"))
    rows = {}
    for name, card in d.items():
        com = card.get("community") or {}
        st = str(com.get("status") or "inferred")
        rows.setdefault(st, []).append((name, card, com))
    lines = ["# 社区侧材料对照表（四档）", ""]
    total = sum(len(v) for v in rows.values())
    lines.append("50 张卡按「材料到哪一档」分成四组，共 **%d** 张。"
                 "每行末的「材料」是该档实际拿到的条目/视频数量；"
                 "「查过」是当时真跑过检索的标题（不是打算查的）。" % total)
    lines.append("")
    for key, label in ORDER:
        group = sorted(rows.get(key, []), key=lambda x: x[0])
        lines.append("## %s · %d 张 —— %s" % (key, len(group), label))
        lines.append("")
        if not group:
            lines.append("（空）")
            lines.append("")
            continue
        lines.append("| 角色 | 结论 | 查过 | 材料 | 解读首句 |")
        lines.append("|---|---|---|---|---|")
        for name, card, com in group:
            srcs = com.get("sources") or []
            vids = com.get("videos") or []
            mat = "%d 词条" % len(srcs) if srcs else ""
            if vids:
                mat = (mat + " + " if mat else "") + "%d 人物志" % len(vids)
            if not mat:
                mat = "无"
            checked = com.get("checkedTitles") or com.get("checked") or []
            line = "| %s | %s | %s | %s | %s |" % (
                name, "/".join(com.get("basis") or []) or "—",
                "、".join(checked[:3]) or "—", mat, cut(com.get("summary")))
            if textsan.has_banned(line) or any(w in line for w in EXTRA_MASK):
                line = "| %s | %s | %s | %s | （原文含不宜转述的身份描述，已隐去；见词条） |" % (
                    name, "/".join(com.get("basis") or []) or "—",
                    "、".join(checked[:3]) or "—", mat)
            lines.append(line)
        lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("口径来源：`assets/personas/index.json` 的 `community.status`。"
                 "四档由数据推导（有没有词条、有没有人物志），不手写；"
                 "`check_data.mjs` 第 134 轮闸门保证 status 与它声称的来源一致。")
    io.open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
    print("community_status: %d cards -> %s" % (total, os.path.basename(OUT)),
          " ".join("%s=%d" % (k, len(rows.get(k, []))) for k, _ in ORDER))


if __name__ == "__main__":
    main()
