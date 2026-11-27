# -*- coding: utf-8 -*-
"""逐卡检查字段完整性 → docs/persona_fields.md"""
import io, json, os, sys
sys.stdout.reconfigure(encoding="utf-8")
base = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
cards = json.load(io.open(os.path.join(base, "assets", "personas", "index.json"), encoding="utf-8"))

def txt(c, k):
    return str(c.get(k) or "").strip()

def lst(c, k):
    return [x for x in (c.get(k) or []) if str(x).strip()]

def rels(c):
    return [x for x in (c.get("relations") or []) if isinstance(x, dict) and str(x.get("name") or "").strip()]

def evidence_ok(c):
    ev = c.get("evidence")
    return isinstance(ev, dict) and (ev.get("lines") or 0) > 0

def people_ok(c):
    if c.get("solo") or c.get("quiet"):
        return True
    m = c.get("mentions")
    if not isinstance(m, dict):
        return False
    return bool(m.get("by") or m.get("references") or (m.get("narration") or 0))

def community_ok(c):
    com = c.get("community")
    return isinstance(com, dict) and bool(com.get("summary") or com.get("sources") or com.get("checked"))

FIELDS = [
    ("title", "身份", lambda c: txt(c, "title")),
    ("identity", "立场与职能", lambda c: txt(c, "identity")),
    ("story", "来历与处境", lambda c: txt(c, "story")),
    ("core", "内核", lambda c: txt(c, "core")),
    ("wants", "想要什么", lambda c: lst(c, "wants")),
    ("relations", "关系", rels),
    ("voice", "说话方式", lambda c: txt(c, "voice")),
    ("habits", "口癖", lambda c: lst(c, "habits")),
    ("toUser", "怎么称呼我", lambda c: txt(c, "toUser")),
    ("taboo", "不会做的事", lambda c: txt(c, "taboo")),
    ("samples", "台词样例", lambda c: lst(c, "samples")),
    ("evidence", "依据", evidence_ok),
    ("mentions", "人际", people_ok),
    ("community", "社区", community_ok),
]

rows, gaps = [], {}
for name, card in cards.items():
    marks = []
    for key, label, getter in FIELDS:
        try:
            ok = bool(getter(card))
        except Exception:
            ok = False
        marks.append((label, ok))
        if not ok:
            gaps.setdefault(label, []).append(name)
    rows.append((name, marks))

total = len(cards)
lines = ["# 人设卡字段完整性", "",
         "共 %d 张卡、%d 个字段。`✓` = 有内容，`—` = 空。" % (total, len(FIELDS)), "",
         "| 角色 | " + " | ".join(label for _, label, _ in FIELDS) + " |",
         "|" + "---|" * (len(FIELDS) + 1)]
for name, marks in rows:
    lines.append("| " + name + " | " + " | ".join("✓" if ok else "—" for _, ok in marks) + " |")
lines += ["", "## 缺项统计", ""]
if gaps:
    for label, who in sorted(gaps.items(), key=lambda kv: -len(kv[1])):
        lines.append("- **%s**：%d 张 —— %s" % (label, len(who), "、".join(who)))
else:
    lines.append("- 全部字段齐全。")
io.open(os.path.join(base, "docs", "persona_fields.md"), "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
print("cards=%d fields=%d gaps=%d" % (total, len(FIELDS), len(gaps)))
for label, who in sorted(gaps.items(), key=lambda kv: -len(kv[1])):
    print("  缺", label, len(who), "、".join(who[:5]))
