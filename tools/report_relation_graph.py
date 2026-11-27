# -*- coding: utf-8 -*-
"""关系图：谁被写得最多、谁没人回头写。

数据来自 assets/personas/index.json 的 relations[]：
  - 出度 outdeg = 这张卡写了几条关系（对方存在 r["name"]，不是 r["target"]）
  - 入度 indeg  = 有多少张卡的关系里点到了她

口径提醒：96 条里 86 条是「仅在设定层」，所以这里的度数只代表
「作者写了多少笔」，不代表她们在游戏里见过面。
"""
import io
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, "assets", "personas", "index.json")
OUT = os.path.join(BASE, "docs", "relation_graph.md")
TOP_N = 20


def cut(text, n=18):
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[:n] + "…"


def targets_of(rel):
    """r["name"] 可能是合并写法（如「赫伊尔 / 哈塔」），按分隔符拆成多个人名。"""
    raw = str(rel.get("name") or "")
    parts = [p.strip() for p in re.split(r"\s*/\s*", raw) if p.strip()]
    return parts or []


def main():
    data = json.load(io.open(DATA, encoding="utf-8"))
    names = set(data)

    outdeg = {n: 0 for n in data}
    indeg = {n: 0 for n in data}
    who = {n: [] for n in data}          # 谁写到了她：[(写的人, tie)]

    kinds = {}
    for name, card in data.items():
        for rel in (card.get("relations") or []):
            kind = rel.get("direction") or "none"
            kinds[kind] = kinds.get(kind, 0) + 1
            outdeg[name] += 1                      # 出度按「关系条数」算，一条合并写法只算一条
            for target in targets_of(rel):         # 入度按「被点名的人数」算，合并写法要拆开
                if target not in names:
                    continue
                indeg[target] += 1
                who[target].append((name, cut(rel.get("tie"), 18)))

    edges = sum(outdeg.values())
    with_out = sum(1 for v in outdeg.values() if v)
    with_in = sum(1 for v in indeg.values() if v)
    lonely = [n for n in data if indeg[n] == 0]

    ranked = sorted(data, key=lambda n: (-indeg[n], -outdeg[n], n))
    top = [n for n in ranked if indeg[n] > 0][:TOP_N]

    lines = []
    lines.append("# 关系图：谁被写得最多")
    lines.append("")
    lines.append(
        "49 张卡一共写了 **%d** 条关系（每张卡至少写 1 条，出度不为 0 的有 %d 张）；"
        "被别的卡写到过的有 **%d** 张，另有 %d 张没有任何人回头写她。"
        % (edges, with_out, with_in, len(lonely))
    )
    only_setup = kinds.get("none", 0)
    lines.append("")
    lines.append("> 口径：%d 条里 %d 条是「仅设定层」，所以这里的度数只代表**作者写了多少笔**，"
                 "不代表她们在游戏里见过面。关系对象写成「甲 / 乙」的，入度按拆开后的每个人各记一次。"
                 "要证据强度请看 `docs/community_status.md` 与卡内的 `evidence`。"
                 % (edges, only_setup))
    lines.append("")
    lines.append("## 被写得最多（前 %d）" % len(top))
    lines.append("")
    lines.append("| 角色 | 被写 | 写别人 | 谁写到了她 |")
    lines.append("| --- | --- | --- | --- |")
    for n in top:
        src = who[n][:3]
        if src:
            detail = "、".join("%s（%s）" % (s, t) for s, t in src)
            if len(who[n]) > 3:
                detail += " 等 %d 张" % len(who[n])
        else:
            detail = "—"
        lines.append("| **%s** | %d | %d | %s |" % (n, indeg[n], outdeg[n], detail))
    lines.append("")
    # 第 153 轮：薄关系 × 厚度分交叉。关系只写得出一条的卡，靠正文/术语能不能撑起来？
    def depth_score(card):
        n = lambda x: len(x) if isinstance(x, (list, str)) else 0
        prose = n(card.get("identity")) + n(card.get("story")) + n(card.get("core")) + n(card.get("voice")) + n(card.get("battle"))
        rel = n(card.get("relations"))
        cites = (n(card.get("samples")) + n(card.get("extraSamples")) + n(card.get("voiceQuotes"))
                 + sum(1 for r in (card.get("relations") or []) if r.get("quote")))
        terms = n(card.get("worldterms"))
        kws = n(card.get("keywords"))
        return prose + rel * 12 + cites * 6 + terms * 4 + kws * 4

    thin = [n for n in data if outdeg[n] <= 1]
    thin.sort(key=lambda n: (outdeg[n], depth_score(data[n]), n))
    scores = sorted(depth_score(c) for c in data.values())
    med = scores[len(scores) // 2]
    lines.append("## 关系只写得出一条的 %d 张（第 153 轮，附厚度分）" % len(thin))
    lines.append("")
    lines.append("口径：**出度 ≤1** 指这张卡的关系表里最多只有一条。关系少有两个来源——语料里没点名别人，"
                 "或者她本来就只跟一个人有来往；第 152 轮扫过一遍，这类卡在台词里确实没提到第三人。"
                 "厚度分中位数是 **%d**，低于它的说明「关系少，正文也没补上」。"
                 % med)
    lines.append("")
    lines.append("| 角色 | 出度 | 被写 | 厚度 | 可用行 | 正文 | 术语 |")
    lines.append("| --- | --- | --- | --- | --- | --- | --- |")
    for n in thin:
        c = data[n]
        usable = int((c.get("evidence") or {}).get("usable") or c.get("lines") or 0)
        nlen = lambda x: len(x) if isinstance(x, (list, str)) else 0
        prose = nlen(c.get("identity")) + nlen(c.get("story")) + nlen(c.get("core")) + nlen(c.get("voice")) + nlen(c.get("battle"))
        mark = "" if depth_score(c) >= med else " ⚠"
        lines.append("| **%s**%s | %d | %d | %d | %d | %d | %d |" % (
            n, mark, outdeg[n], indeg[n], depth_score(c), usable, prose, nlen(c.get("worldterms"))))
    lines.append("")
    lines.append("> ⚠ = 厚度低于中位数。这些是「关系真的少、正文也薄」的卡，下一轮优先补它们。")
    lines.append("")

    lines.append("## 没人回头写她的 %d 张" % len(lonely))
    lines.append("")
    lines.append("她写了别人，但没有任何一张卡的关系里出现她。这不是漏写——是语料里没有她对别人的"
                 "**反向**记载，也可能是她本身出场太少。")
    lines.append("")
    lines.append("| 角色 | 写别人 | 她写到的前三条 |")
    lines.append("| --- | --- | --- |")
    for n in sorted(lonely, key=lambda x: (-outdeg[x], x)):
        rels = (data[n].get("relations") or [])[:3]
        detail = "、".join(cut(r.get("name"), 12) for r in rels) or "—"
        lines.append("| **%s** | %d | %s |" % (n, outdeg[n], detail))
    lines.append("")
    io.open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines))

    print("relation_graph: thin(outdeg<=1) %d | under-median %d" % (
        len(thin), sum(1 for x in thin if depth_score(data[x]) < med)))
    print("relation_graph: edges %d | with_out %d | with_in %d | lonely %d | top %d -> %s"
          % (edges, with_out, with_in, len(lonely), len(top), os.path.basename(OUT)))
    print("top1: %s indeg=%d outdeg=%d" % (ranked[0], indeg[ranked[0]], outdeg[ranked[0]]))


if __name__ == "__main__":
    main()
