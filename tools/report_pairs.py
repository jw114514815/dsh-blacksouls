# -*- coding: utf-8 -*-
"""第 21 轮：把 76 条关系的「台词支撑」摊成一张报告，标出单向与仅设定。"""
import io, json, os, sys
sys.stdout.reconfigure(encoding="utf-8")
BASE = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
cards = json.load(io.open(os.path.join(BASE, "assets", "personas", "index.json"), encoding="utf-8"))
rows = []
for a, c in cards.items():
    for r in c.get("relations") or []:
        rows.append((a, r))
rows.sort(key=lambda x: -((x[1].get("said") or 0) + (x[1].get("heard") or 0)))
label = {"both": "双向", "oneway-out": "单向（她提对方）", "oneway-in": "单向（对方提她）", "none": "仅设定"}
out = ["# 关系与台词支撑", "",
       "共 %d 条关系。`她提到 / 被提到` 是在解包台词里**逐字**数出来的次数（含别名）。" % len(rows),
       "「仅设定」= 台词里两边都没有互叫名字，只能靠设定支撑。", "",
       "| 角色 | 对方 | 关系 | 类型 | 她提到 | 被提到 |", "| --- | --- | --- | --- | --- | --- |"]
for a, r in rows:
    out.append("| %s | %s | %s | %s | %d | %d |" % (
        a, r.get("name", ""), (r.get("tie") or "").replace("|", "／"),
        label.get(r.get("direction") or "none", "仅设定"),
        int(r.get("said") or 0), int(r.get("heard") or 0)))
stat = {}
for _, r in rows:
    k = r.get("direction") or "none"
    stat[k] = stat.get(k, 0) + 1
out += ["", "合计：双向 %d 条、单向 %d 条、仅设定 %d 条。" % (
    stat.get("both", 0), stat.get("oneway-out", 0) + stat.get("oneway-in", 0), stat.get("none", 0)), ""]
path = os.path.join(BASE, "docs", "persona_pairs.md")
io.open(path, "w", encoding="utf-8", newline="\n").write("\n".join(out))
print("pairs=%d both=%d oneway=%d none=%d -> %s" % (
    len(rows), stat.get("both", 0), stat.get("oneway-out", 0) + stat.get("oneway-in", 0), stat.get("none", 0),
    os.path.basename(path)))
