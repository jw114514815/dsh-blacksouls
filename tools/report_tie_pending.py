# -*- coding: utf-8 -*-
"""第 131 轮：把只有设定层证据（E1）的关系摊成一张「待补台词」清单。"""
import io, json, sys
from collections import Counter
sys.stdout.reconfigure(encoding="utf-8")
BASE = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
sys.path.insert(0, BASE + r"\\tools")
import lines_core as LC
d = json.load(io.open(BASE + r"\assets\personas\index.json", encoding="utf-8"))

def ev_of(r):
    return str((r.get("evidence") or {}).get("level") or "")



def hits(owner, target):
    """在 owner 的台词档里找提到 target 的行号（最多两条）。"""
    try:
        rows = LC.rows(owner)
    except Exception:
        return []
    out = []
    for idx, item in enumerate(rows, 1):
        text, masked = item[0], item[1]
        if masked:
            continue
        if target and target in text:
            out.append(idx)
            if len(out) >= 2:
                break
    return out

rows = []
for name, c in d.items():
    for r in (c.get("relations") or []):
        if ev_of(r) != "E1":
            continue
        dirn = str(r.get("direction") or "none")
        if dirn == "oneway-out":
            need = "对方台词里出现她一次，这条就能升到 E2"
        elif dirn == "oneway-in":
            need = "她的台词里点名对方一次，这条就能升到 E2"
        elif str(r.get("quote") or "").strip():
            need = "两人同场一段对白，这条就能升到 E3"
        else:
            need = "任意一方在台词里点到对方名字，这条就能从设定层脱出来"
        other = str(r.get("name") or "")
        mine = hits(name, other)
        theirs = hits(other, name) if other in d else []
        mark = " · ".join(["她 #L%d" % i for i in mine] + ["对方 #L%d" % i for i in theirs]) or "两边都没有"
        rows.append((name, other, str(r.get("tie") or ""), dirn, need, mark))

rows.sort(key=lambda x: (x[0], x[1]))
cnt = Counter(x[2] and "dir" for x in rows)
L = ["# 待补台词的关系（%d 条）" % len(rows), "",
     "这些关系**只存在于设定层**（E1）：她自己的台词里没点名对方、对方的台词里也没点名她、"
     "两人既没有同场对白，也没有共享的头衔或话题。它们不是错的，只是「再要一句台词就能变硬」的那一类。", "",
     "| 她 | 对方 | 现在怎么写的 | 方向 | 现有提及 | 补什么能升级 |",
     "| --- | --- | --- | --- | --- | --- |"]
for a, b, tie, dirn, need, mark in rows:
    e = lambda s: str(s).replace("|", "／")
    L.append("| %s | %s | %s | %s | %s | %s |" % (e(a), e(b), e(tie), e(dirn), e(mark), e(need)))
L.append("")
out = "\n".join(L)
io.open(BASE + r"\docs\tie_pending.md", "w", encoding="utf-8", newline="\n").write(out)
print("pending", len(rows), "bytes", len(out.encode("utf-8")))
