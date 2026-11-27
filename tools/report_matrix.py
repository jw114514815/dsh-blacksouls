# -*- coding: utf-8 -*-
"""第 41 轮：把 49 张卡的全部证据收成一张总表。只读既有数据，不新增判断。"""
import io, json, sys
sys.stdout.reconfigure(encoding="utf-8")
BASE = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
cards = json.load(io.open(BASE + r"\assets\personas\index.json", encoding="utf-8"))
man = json.load(io.open(BASE + r"\assets\faces\manifest.json", encoding="utf-8"))
tier_of = {p["name"]: p.get("tier", "") for p in man.get("portraits", [])}
TIER_ZH = {"main": "主要", "sub": "次要", "foe": "敌人"}
BASIS_ORDER = ["title", "community", "naming", "tale", "comention", "label", "topic", "mention", "inferred"]
BASIS_ZH = {"title": "称号", "community": "社区", "naming": "同名", "tale": "童话", "comention": "共提",
            "label": "阵营", "topic": "话题", "mention": "点名一次", "inferred": "推断"}

def rank_of(c, srcs, best):
    rels = [r for r in (c.get("relations") or []) if isinstance(r, dict)]
    has_q = any(str(r.get("quote") or "").strip() for r in rels)
    has_ctx = any(str(r.get("quote") or "").strip() and (str(r.get("quoteBefore") or "").strip() or str(r.get("quoteAfter") or "").strip()) for r in rels)
    mutual = any(isinstance(r.get("why"), dict) and r["why"].get("mutual") for r in rels)
    if has_ctx and srcs: return 5, "5 原话+上下文+来源"
    if has_ctx: return 4, "4 原话+上下文"
    if has_q or srcs: return 3, "3 原话或来源"
    if best != "inferred" or mutual: return 2, "2 强依据/互记"
    return 1, "1 只剩留白"

def card_facts(name):
    c = cards[name]
    ev = c.get("evidence") or {}
    srcs = len([x for x in ((c.get("community") or {}).get("sources") or []) if str(x).startswith("https://")])
    rels = [r for r in (c.get("relations") or []) if isinstance(r, dict)]
    best = "inferred"
    for r in rels:
        b = str(r.get("basis") or "inferred")
        if BASIS_ORDER.index(b) < BASIS_ORDER.index(best):
            best = b
    rk, rl = rank_of(c, srcs, best)
    return {"c": c, "ev": ev, "srcs": srcs, "rels": rels, "best": best, "rk": rk, "rl": rl}

facts = {name: card_facts(name) for name in cards}
order = sorted(cards, key=lambda n: (-facts[n]["rk"], -int(facts[n]["ev"].get("usable") or 0), n))

HEAD = ("| 角色 | 档位 | 台词可用 | 样例逐字 | 社区来源 | 关系最强依据 | 关系原话 | 人际 | 证据等级 |\n"
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n")
rows, cnt = [], {}
for name in order:
    f = facts[name]; c = f["c"]; ev = f["ev"]; srcs = f["srcs"]; rels = f["rels"]; best = f["best"]
    usable, hits, total = int(ev.get("usable") or 0), int(ev.get("sampleHits") or 0), int(ev.get("samples") or 0)
    quotes = len([r for r in rels if str(r.get("quote") or "").strip()])
    if c.get("solo"):
        people = "独处（设定层）"
    elif c.get("quiet"):
        people = "台词未点名"
    else:
        m = c.get("mentions") or {}
        people = ("被 %d 人提及" % len(m.get("by") or [])) if (m.get("by") or []) else (("旁白 %d 次" % int(m.get("narration") or 0)) if m.get("narration") else "无人提及")
    rk, rl = f["rk"], f["rl"]
    cnt[rk] = cnt.get(rk, 0) + 1
    rows.append((rl, name, TIER_ZH.get(tier_of.get(name, ""), "—"), usable, "%d/%d" % (hits, total),
                 ("%d" % srcs) if srcs else "—", BASIS_ZH.get(best, best), ("%d" % quotes) if quotes else "—", people))

lines = ["# 人设卡证据总表", "",
         "共 %d 张卡，按「证据等级」降序排列。等级：**5** 原话+上下文+社区来源 / **4** 原话+上下文 / **3** 原话或来源 / "
         "**2** 强依据或互记 / **1** 只剩留白。列含义：**台词可用**＝过清洗闸的台词行数；**样例逐字**＝能回原文逐字命中的样例数；"
         "**社区来源**＝引用过的 https 来源条数；**关系最强依据**＝该卡所有关系里最强的一档；**关系原话**＝带原话语录的关系条数；"
         "**人际**＝台词层面她被谁提到。本表由 `tools/report_matrix.py` 生成。" % len(rows), ""]
lines.append("等级分布：" + "、".join("%d 级 %d 张" % (k, cnt.get(k, 0)) for k in (5, 4, 3, 2, 1)))
lines += [HEAD.rstrip("\n"), ""]
for r in rows:
    lines.append("| " + " | ".join([r[1], r[2], str(r[3]), r[4], r[5], r[6], r[7], r[8], r[0]]) + " |")
lines.append("")
io.open(BASE + r"\docs\persona_matrix.md", "w", encoding="utf-8", newline="\n").write("\n".join(lines))
print("rows", len(rows), "dist", cnt, "bytes", len("\n".join(lines).encode("utf-8")))
