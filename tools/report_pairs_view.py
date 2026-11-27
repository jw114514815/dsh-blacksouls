# -*- coding: utf-8 -*-
"""第 49 轮：把 22 对关系连同「视角差 / 句式之外」注解摊成一页。"""
import io, json, sys
from collections import Counter
sys.stdout.reconfigure(encoding="utf-8")
BASE = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
d = json.load(io.open(BASE + r"\assets\personas\index.json", encoding="utf-8"))
rows = []
for name, c in d.items():
    for r in (c.get("relations") or []):
        if not str(r.get("mirrorTie") or "").strip():
            continue
        rows.append({
            "ov": float(r.get("tieOverlap") if isinstance(r.get("tieOverlap"), (int, float)) else -1),
            "view": str(r.get("tieView") or ""), "kind": str(r.get("agreeKind") or ""),
            "a": name, "b": str(r.get("name") or ""),
            "ta": str(r.get("tie") or ""), "tb": str(r.get("mirrorTie") or ""),
            "note": str(r.get("mirrorNote") or "").strip(),
            "beyond": str(r.get("beyondNote") or "").strip(),
        })
rows.sort(key=lambda x: (x["ov"], x["a"]))
cnt = Counter(x["view"] for x in rows)
kinds = Counter(x["kind"] for x in rows if x["kind"])
L = ["# 双向关系对照（22 对）", "",
     "每行是一对「两边都写了」的关系。`重叠` 是两句两字片段集合的重合度（0–1）："
     "**≥0.25 一致** / **0.10–0.25 两套说法** / **<0.10 几乎不重叠**。", "",
     "分布：一致 **%d**（其中互认·内容 %d、互认·措辞 %d）、两套说法 **%d**、几乎不重叠 **%d**。"
     % (cnt.get("一致", 0), kinds.get("互认·内容", 0), kinds.get("互认·措辞", 0),
        cnt.get("两套说法", 0), cnt.get("几乎不重叠", 0)), "",
     "> 「几乎不重叠」不等于矛盾，是两个人站在各自立场描述同一件事——见「视角差」列；",
     "> 「一致」里的「互认·措辞」只共用同一个句式，去掉句式后各说什么——见「句式之外」列。", "",
     "| 重叠 | 判定 | 分级 | 她 | 对方 | 她这边怎么写 | 对方怎么写 | 视角差 / 句式之外 |",
     "| --- | --- | --- | --- | --- | --- | --- | --- |"]
def esc(x):
    return str(x).replace("|", "／").replace("\n", " ")
for x in rows:
    note = x["note"] or x["beyond"] or ""
    L.append("| %.2f | %s | %s | %s | %s | %s | %s | %s |" % (
        x["ov"], x["view"], x["kind"] or "—", esc(x["a"]), esc(x["b"]),
        esc(x["ta"]), esc(x["tb"]), esc(note) or "—"))
L.append("")
out = "\n".join(L)
io.open(BASE + r"\docs\persona_pairs_view.md", "w", encoding="utf-8", newline="\n").write(out)
print("pairs", len(rows), "dist", dict(cnt), "notes", sum(1 for x in rows if x["note"] or x["beyond"]), "bytes", len(out.encode("utf-8")))
