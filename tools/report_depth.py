# -*- coding: utf-8 -*-
"""内容厚度审计 -> docs/depth_audit.md

厚度分 = 正文字数 + 关系×12 + 可核句×6 + 术语×4 + 关键词×4。
只当工作量视图用：薄不等于差，多数薄卡的台词档本来就只有几行。
"""
import io, json, os, sys
sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(io.open(os.path.join(BASE, "assets", "personas", "index.json"), encoding="utf-8"))

def n(x):
    return len(x) if isinstance(x, (list, str)) else 0

rows = []
for name, c in d.items():
    prose = n(c.get("identity")) + n(c.get("story")) + n(c.get("core")) + n(c.get("voice")) + n(c.get("battle"))
    rel = n(c.get("relations"))
    lines = int((c.get("evidence") or {}).get("usable") or c.get("lines") or 0)
    cites = (n(c.get("samples")) + n(c.get("extraSamples")) + n(c.get("voiceQuotes"))
             + sum(1 for r in (c.get("relations") or []) if r.get("quote")))
    terms = n(c.get("worldterms"))
    kws = n(c.get("keywords"))
    rows.append(dict(name=name, prose=prose, rel=rel, cites=cites, terms=terms, kws=kws,
                     lines=lines, score=prose + rel * 12 + cites * 6 + terms * 4 + kws * 4))

rows.sort(key=lambda r: (-r["score"], r["name"]))
total = len(rows)
# 第 203 轮：卡数从 49 变 50 后，「中位数」的两种取法第一次分歧——
# 这份报表取降序第 total//2 个，check_data.mjs 取升序 scores[floor(len/2)]，
# 奇数张时两者同值，偶数张时差一位（547 vs 553），第 143 轮闸门当场红。
# 以闸门为准：改成升序 len//2，两边同一个数。
med = sorted(r["score"] for r in rows)[total // 2]
short = sorted([r for r in rows if r["lines"] < 20], key=lambda r: r["lines"])

def table(rs):
    L = ["| 角色 | 厚度 | 正文 | 关系 | 可核句 | 术语 | 关键词 | 可用行 |",
         "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    for r in rs:
        L.append("| **%s** | %d | %d | %d | %d | %d | %d | %d |" % (
            r["name"], r["score"], r["prose"], r["rel"], r["cites"], r["terms"], r["kws"], r["lines"]))
    return L

L = []
L.append("# 内容厚度：谁写得厚，谁还薄")
L.append("")
L.append("%d 张卡按「正文 + 关系 + 可核句 + 世界观词 + 关键词」折算一个厚度分：**正文n字 + 关系×12 + 可核句×6 + 术语×4 + 关键词×4**。中位数 **%d**。这是**工作量视图**，不是质量评分——薄不等于差，很多薄卡的台词档本来就只有几行。" % (total, med))
L.append("")
L.append("## 最厚的 15 张")
L.append("")
L.extend(table(rows[:15]))
L.append("")
L.append("## 最薄的 15 张")
L.append("")
L.extend(table(rows[-15:]))
L.append("")
L.append("## 薄的真正原因：可用行不足 20（%d 张）" % len(short))
L.append("")
L.append("这些卡的厚度分低，不是因为没写，而是**台词档里能引的句子本来就只有这么点**——每一张都已在卡上写明「语料上限」或「没有可用的锚点」。")
L.append("")
L.append("| 角色 | 可用行 | 厚度 | 正文 | 可核句 |")
L.append("| --- | --- | --- | --- | --- |")
for r in short:
    L.append("| **%s** | %d | %d | %d | %d |" % (r["name"], r["lines"], r["score"], r["prose"], r["cites"]))
L.append("")
# 第 153 轮：按可用行分箱，让「还能补正文」和「补不了」分得开
BINS = [(0, 19, "0–19 行：补不了正文"), (20, 39, "20–39 行：材料偏少"),
        (40, 69, "40–69 行：材料够，看铺没铺满"), (70, 10**9, "70 行以上：材料充足")]
L.append("## 按可用行分箱（第 153 轮）")
L.append("")
L.append("| 区间 | 张数 | 厚度中位 | 厚度最低 | 厚度最高 |")
L.append("| --- | --- | --- | --- | --- |")
for lo, hi, label in BINS:
    seg = sorted([r for r in rows if lo <= r["lines"] <= hi], key=lambda r: r["score"])
    if not seg:
        L.append("| %s | 0 | – | – | – |" % label)
        continue
    L.append("| %s | %d | %d | %d（%s） | %d（%s） |" % (
        label, len(seg), seg[len(seg) // 2]["score"],
        seg[0]["score"], seg[0]["name"], seg[-1]["score"], seg[-1]["name"]))
L.append("")
under = sorted([r for r in rows if r["lines"] >= 40 and r["score"] < med], key=lambda r: r["score"])
L.append("## 材料够、但还在中位数以下（%d 张，第 153 轮新增）" % len(under))
L.append("")
L.append("这些卡的台词档够写（≥40 行可用），分数却低于中位数 %d——它们才是「下一个还能再补」的名单。" % med)
L.append("")
if under:
    L.append("| 角色 | 厚度 | 可用行 | 正文 | 关系 | 可核句 | 术语 | 关键词 |")
    L.append("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in under:
        L.append("| **%s** | %d | %d | %d | %d | %d | %d | %d |" % (
            r["name"], r["score"], r["lines"], r["prose"], r["rel"], r["cites"], r["terms"], r["kws"]))
else:
    L.append("（没有——可用行 ≥40 的卡都过了中位数。）")
L.append("")
L.append("> 读法：正文 ≥150 字、关系 ≥2、可核句 ≥3、可用行 ≥40 的卡算「材料够用」。可用行 <20 的卡不必再补正文——**写长了就是编**；要变厚只能等语料变多。")
L.append("")
io.open(os.path.join(BASE, "docs", "depth_audit.md"), "w", encoding="utf-8", newline="\n").write("\n".join(L) + "\n")
bins_summary = " / ".join("%d-%d:%d" % (lo, (hi if hi < 10**9 else 999), len([r for r in rows if lo <= r["lines"] <= hi])) for lo, hi, _ in BINS)
print("depth_audit: bins %s | under-median-with-40+ lines %d" % (bins_summary, len(under)))
print("depth_audit: cards %d | median %d | short(<20 lines) %d | top %s %d | bottom %s %d" % (
    total, med, len(short), rows[0]["name"], rows[0]["score"], rows[-1]["name"], rows[-1]["score"]))
