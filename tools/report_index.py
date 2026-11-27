# -*- coding: utf-8 -*-
"""索引页：一屏看完 49 张卡各自的定位、材料档、台词量与关系数。"""
import io, json, os, sys
sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "tools"))
from lines_core import rows  # noqa: E402

cards = json.load(io.open(os.path.join(BASE, "assets", "personas", "index.json"), encoding="utf-8"))
roster = json.load(io.open(os.path.join(BASE, "assets", "personas", "roster.json"), encoding="utf-8")) \
    if os.path.exists(os.path.join(BASE, "assets", "personas", "roster.json")) else None

TIER = {"sourced": "词条+流程", "wiki": "词条", "video": "人物志", "inferred": "推演"}


def first_sentence(text, cap=44):
    """取第一句：只在引号外的句末标点处断，避免把「那么大人。 砍成半句。"""
    t = (text or "").strip().replace("\n", " ")
    depth = 0
    for i, ch in enumerate(t):
        if ch in "「『（(":
            depth += 1
        elif ch in "」』）)":
            depth = max(0, depth - 1)
        elif ch in "。；！？" and depth == 0 and 6 <= i < cap:
            return t[:i + 1]
    # 句子太长又卡在引号里：宁可截在引号之前，也不留半句引文
    for op in ("——「", "（「", "「"):
        k = t.find(op)
        if 12 < k < cap:
            return t[:k].rstrip("——（")
    return t[:cap] + ("…" if len(t) > cap else "")


rowsdata = []
for name, c in cards.items():
    n_lines = 0
    for t, m in rows(name):
        u = t.strip()
        if not u or u == "--" or m:
            continue
        if u.startswith(("name:", "sheet:", "tags:", "lines:", "title:", "aliases:", "[tags")):
            continue
        n_lines += 1
    rel = c.get("relations") or []
    quote = ""
    for r in rel:
        if r.get("quote"):
            quote = r["quote"]
            break
    if not quote:
        s = c.get("samples") or []
        quote = s[0] if s else ""
    rowsdata.append({
        "name": name,
        "title": c.get("title") or "",
        "core": first_sentence(c.get("core")),
        "tier": TIER.get((c.get("community") or {}).get("status"), "推演"),
        "lines": n_lines,
        "rel": len(rel),
        "quote": (quote or "").strip(),
        "tier_kind": (c.get("community") or {}).get("status") or "inferred",
    })

rowsdata.sort(key=lambda r: (-r["lines"], r["name"]))
out = ["# 人设卡索引", "",
       "49 张卡一屏看完：台词量、材料档、关系数，以及一句能立刻认出是谁的原话。按台词量降序。", "",
       "| 角色 | 称号 | 一句话 | 材料 | 可用行 | 关系 | 一句原话 |",
       "|---|---|---|---|---|---|---|"]
for r in rowsdata:
    q = r["quote"].replace("|", "／")
    if len(q) > 34:
        q = q[:34] + "…"
    out.append("| **%s** | %s | %s | %s | %d | %d | %s |" % (
        r["name"], r["title"].replace("|", "／"), r["core"].replace("|", "／"), r["tier"], r["lines"], r["rel"],
        ("「%s」" % q) if q else "—"))

counts = {}
for r in rowsdata:
    counts[r["tier_kind"]] = counts.get(r["tier_kind"], 0) + 1
out += ["", "---", "",
        "材料档合计：" + " · ".join("%s %d" % (TIER[k], counts.get(k, 0))
                                for k in ("sourced", "wiki", "video", "inferred") if counts.get(k)),
        "",
        "「可用行」= `docs/lines.html` 里未遮蔽、非 front matter 的行数（卡头那行『台词 N 行』是含遮蔽的总行数，两者相差的是被清洗掉的句子）。\n"
        "「关系」= 卡内 `relations` 条数，含单向与仅设定层。", ""]

target = os.path.join(BASE, "docs", "persona_index.md")
io.open(target, "w", encoding="utf-8", newline="\n").write("\n".join(out))
print("persona_index: %d rows -> %s  %s" % (len(rowsdata), os.path.basename(target),
      " ".join("%s=%d" % (k, counts.get(k, 0)) for k in ("sourced", "wiki", "video", "inferred"))))
