# -*- coding: utf-8 -*-
"""把 49 张人设卡摊成一页可搜索的 HTML（docs/personas.html）。

数据来源（都是仓库里已有的东西，不新增事实）：
  assets/personas/index.json   名字 → {sheet,title,core,voice,habits,toUser,taboo,confidence,lines,samples,sampleNote}
  assets/faces/manifest.json   名字 → {id,file,tier}
  assets/personas/refs.json    名字 → {episode,title,url}；外加 orphans（只有视频、没有脸）
  assets/lines/index.json      名字 → {count,...}（台词行数，缺了就用卡里的 lines）

用法：
  py tools/build_persona_viewer.py            # 写 docs/personas.html
  py tools/build_persona_viewer.py --dry      # 只统计，不写盘
"""
import argparse
import html
import io
import json
import os
from urllib.parse import quote

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERSONAS = os.path.join(BASE, "assets", "personas", "index.json")
FACES = os.path.join(BASE, "assets", "faces", "manifest.json")
REFS = os.path.join(BASE, "assets", "personas", "refs.json")
LINES = os.path.join(BASE, "assets", "lines", "index.json")
OUT = os.path.join(BASE, "docs", "personas.html")

TIER_LABEL = {"main": "主要", "sub": "次要", "foe": "敌人"}
CONF_LABEL = {"high": "有据可依", "medium": "中等", "low": "推演"}


def load(path, default):
    if not os.path.exists(path):
        return default
    with io.open(path, encoding="utf-8") as fh:
        return json.load(fh)


def esc(text):
    return html.escape(str(text if text is not None else ""), quote=True)


def _trad_n(text):
    """这一条里有几个 GB2312 编不出的汉字（≈ 繁体字）。

    GB2312 是简体字集，「會／時／對／殺／裡」这类都在表外。生僻简体（饕、餮）
    也会被数进来，但极少在同一条里连着出现三次。
    """
    n = 0
    for ch in text:
        if u"\u4e00" <= ch <= u"\u9fff":
            try:
                ch.encode("gb2312")
            except UnicodeEncodeError:
                n += 1
    return n


def _com_li(text, quoted=None):
    """社区栏的单条 <li>：原文条挂一个小标。

    第 195 轮改判据：原先数「GB2312 编不出的汉字 >= 3 个」就当原文，两个方向都会错——
    只抄了半句、繁体只剩两个字的是原文却漏标，我们自己用繁体写的归纳会被误标。
    现在读 builder 算好的 community.quoted（拿 tools/_reko_sections.json 的语料逐字核），
    命中才算原文条；没命中的是归纳条，一个字都不该是繁体。
    不转原文的字：转了就等于改写引文，第 87 轮那条「逐字能在词条里找到」的门会失去意义。
    """
    if quoted:
        return ('<li><span class="q" title="照抄社区词条的繁体原文，未改写">原文</span>%s</li>'
                % esc(text))
    return "<li>%s</li>" % esc(text)



def render_weak_section(rows):
    """证据最弱的几张：为什么只能留白（逐条给数字，不给评价）。"""
    lows = [r for r in rows if r.get("rank") == 1]
    if not lows:
        return ""
    items = []
    for r in lows:
        ev = r.get("evidence") or {}
        comm = r.get("community") or {}
        rels = r.get("relations") or []
        weak = sum(1 for x in rels if ((x.get("why") or {}).get("weak")))
        why = ["台词 %s 行、可用 %s 行" % (ev.get("lines", 0), ev.get("usable", 0)),
               ("没有检索到可引用的社区来源" if comm.get("status") != "sourced" else "有社区来源")]
        if rels:
            why.append("关系 %d 条，其中 %d 条无任何文字旁证" % (len(rels), weak))
        else:
            why.append("关系条目为空")
        if (ev.get("usable") or 0) <= 1:
            why.append("整份语料只有一句可用台词")
        items.append('<li><a href="?only=%s">%s</a> —— %s</li>'
                     % (quote(r["name"]), esc(r["name"]), esc("；".join(why))))
    return ('<section id="weakfive"><h2>证据最弱的 %d 张：为什么只能留白</h2>'
            '<p class="note">不是没写，而是能核对的材料就这么点。下面逐条列数字，不加修饰。</p>'
            '<ul class="weakfive">%s</ul></section>') % (len(lows), "".join(items))


def render_zero_section(rows):
    """第 79 轮：把「两边台词里从未同时出现」的关系单列成一节——这是结论，不是含糊的推断。
    第 103 轮：每条还要写出「共用标签」——它们是这条关系为何成立的具体依据。"""
    TERMS = {}
    for _r in rows:
        TERMS[str(_r.get("name") or "")] = set(
            str(t.get("term") or "") for t in (_r.get("worldterms") or []) if isinstance(t, dict))
    items = []
    total = 0
    withtag = 0
    for row in rows:
        mine = []
        for rel in (row.get("relations") or []):
            if not isinstance(rel, dict):
                continue
            if not ((rel.get("evidence") or {}).get("zero")):
                continue
            total += 1
            _other = str(rel.get("name") or "")
            _tie = str(rel.get("tie") or "（设定层没有写描述）")
            _shared = sorted(TERMS.get(str(row.get("name") or ""), set()) & TERMS.get(_other, set()))
            if _shared:
                withtag += 1
                _tag = '<span class="ztag">共用标签：%s</span>' % esc("、".join(_shared[:4]))
            else:
                _tag = '<span class="ztag ztag-none">没有共用的世界观词</span>'
            mine.append('<li><b>%s</b> —— %s %s</li>' % (esc(_other), esc(_tie), _tag))
        if mine:
            items.append('<li><a href="?only=%s">%s</a><ul class="zlist">%s</ul></li>'
                         % (quote(row["name"]), esc(row["name"]), "".join(mine)))
    if not total:
        return ""
    return ('<section id="zeros" data-withtag="%d"><h2>两边台词里从未同时出现的 %d 条关系</h2>'
            '<p class="note">这一节不是「推断不准」，而是把口径讲清楚：她自己的台词里没点名对方、'
            '对方的台词里也没点名她，两人也没有共享话题或头衔——'
            '这些关系只存在于设定层与剧情结构里。要补证据，得等这一侧或那一侧再多一句台词。</p>'
            '<ul class="zeros">%s</ul></section>') % (withtag, total, "".join(items))


def render_relation_map(rows):
    """关系网：把 76 条关系按「台词互称强度」排成一张表，每条都能点进对应角色。"""
    pairs = []
    for row in rows:
        for rel in (row.get("relations") or []):
            if not isinstance(rel, dict):
                continue
            said = int(rel.get("said") or 0)
            heard = int(rel.get("heard") or 0)
            pairs.append((said + heard, row["name"], rel, said, heard))
    pairs.sort(key=lambda x: -x[0])
    body = []
    for _strength, left, rel, said, heard in pairs:
        other = str(rel.get("name") or "")
        d = rel.get("direction") or ("both" if (said >= 2 and heard >= 2) else ("none" if (said + heard) == 0 else "oneway"))
        if d == "both":
            mark = '<span class="relsup">台词 %d/%d</span>' % (said, heard)
        elif d in ("oneway-out", "oneway-in"):
            mark = '<span class="relsup oneway">单向 %d/%d</span>' % (said, heard)
        else:
            basis = rel.get("basis") if rel.get("basis") in ("title", "community", "comention", "naming", "topic", "label", "tale", "mention") else "inferred"
            label = {"title": "仅设定·称号", "community": "仅设定·社区", "comention": "仅设定·共提",
                     "topic": "仅设定·话题", "label": "仅设定·阵营", "naming": "仅设定·同名", "tale": "仅设定·同源童话", "mention": "台词点名一次", "mention": "点名一次", "inferred": "仅设定·推断"}[basis]
            mark = '<span class="relsup setup">%s</span>' % label
        com = rel.get("comention") or []
        com_txt = "、".join("%s %s/%s" % (esc(str(c.get("name") or "")), c.get("said", 0), c.get("heard", 0))
                           for c in com if isinstance(c, dict)) or "—"
        body.append(
            '<tr><td><a href="?only=%s">%s</a></td><td><a href="?only=%s">%s</a></td>'
            '<td>%s</td><td class="num">%d</td><td class="num">%d</td><td>%s</td><td>%s</td></tr>'
            % (quote(left), esc(left), quote(other), esc(other), mark, said, heard, com_txt, esc(rel.get("tie") or "")))
    return (
        '<section id="relmap"><h2>关系网</h2>'
        '<p class="note">共 %d 条关系，按「台词互称次数」排序。'
        '「台词 a/b」＝ 她提到对方 a 次、对方提到她 b 次；「仅设定·称号/社区/同名/同源童话/共提/阵营/话题/推断」＝ 这句关系凭什么成立：'
        '称号或身份里写着、社区段里提到过、两人都提过同一个第三方、名字共用同一段实义、tie 里的阵营两边都成立、两边台词反复出现同一个世界观名词、还是只能算推断。'
        '点名字可以跳到那张卡。</p>'
        '<table class="relmap"><thead><tr><th>她</th><th>对方</th><th>支撑</th><th>她提到</th><th>被提到</th><th>共提</th><th>关系</th></tr></thead>'
        '<tbody>%s</tbody></table></section>'
        % (len(pairs), "".join(body))
    )


def evidence_rank(card):
    """证据强弱（1–5）：原话+上下文+来源 > 原话+上下文 > 原话/来源 > 强依据或互记 > 只剩留白。"""
    rels = [r for r in (card.get("relations") or []) if isinstance(r, dict)]
    has_ctx = any(r.get("quote") and (r.get("quoteBefore") or r.get("quoteAfter")) for r in rels)
    has_q = any(r.get("quote") for r in rels)
    sourced = bool(((card.get("community") or {}).get("sources") or []))
    strong = any(r.get("basis") in ("title", "community", "naming", "tale", "comention", "label", "topic") for r in rels)
    mutual = any(((r.get("why") or {}).get("mutual")) for r in rels)
    if has_ctx and sourced:
        return 5
    if has_ctx:
        return 4
    if has_q or sourced:
        return 3
    if strong or mutual:
        return 2
    return 1


def _ev_top(card):
    """第 80 轮：这张卡里最强的那条关系证据档（E4>E3>E2>E1），没有任何关系时给 E0。"""
    order = {"E4": 4, "E3": 3, "E2": 2, "E1": 1}
    best = 0
    for rel in (card.get("relations") or []):
        lv = str(((rel or {}).get("evidence") or {}).get("level") or "")
        best = max(best, order.get(lv, 0))
    return "E%d" % best if best else "E0"


def _graze_html(row):
    """第 82 轮：只提过一次的「擦肩而过」——两个方向各列两条，带可点的行号。

    原来的 mentions 只收 ≥2 次的互指，一次性的提及全被丢掉；这一块把它们捡回来，
    让「关系很少」的卡至少能看见自己在故事里被谁顺口提过一次。
    """
    def one(items, label, who, file_from_item=False):
        """who 是「这一行属于谁的那份台词档」；grazedBy 的每行属于对方档案，按条目取名。"""
        if not items:
            return ""
        lis = []
        for it in items[:2]:
            ln = int(it.get("l") or 0)
            if ln <= 0:
                continue
            owner = str(it.get("name") or "") if file_from_item else who
            href = "lines.html?n=%s&l=%d" % (quote(owner), ln)
            lis.append('<li><a href="%s">%s</a> —— %s <a class="cite gr-cite" href="%s">#L%d</a></li>'
                       % (href, esc(str(it.get("name") or "")), esc(str(it.get("t") or "")), href, ln))
        if not lis:
            return ""
        return '<dt>%s</dt><dd class="graze"><ul class="gr-list">%s</ul></dd>' % (label, "".join(lis))

    a = one(row.get("graze") or [], "她顺口提过谁（各一次）", row["name"])
    b = one(row.get("grazedBy") or [], "谁顺口提过她（各一次）", "", file_from_item=True)
    if not a and not b:
        return ""
    return a + b


def _weak_why(card):
    """第 81 轮：这张卡弱在哪——只描述数据本身，不下判断，也不猜。

    返回 [(理由短句, 机器可核的断言)]，最多三条；断言给闸门用，保证页面上的每一句
    都能由字段复算，而不是写死的文案。
    """
    reasons = []
    lines_n = int(card.get("lines") or 0)
    rels = card.get("relations") or []
    if lines_n < 30:
        reasons.append(("台词只有 %d 行" % lines_n, ("lines", lines_n)))
    if not rels:
        reasons.append(("没有记任何关系", ("rels", 0)))
    elif not any(str((r or {}).get("quote") or "").strip() for r in rels):
        reasons.append(("%d 条关系里没有一句原话" % len(rels), ("noquote", len(rels))))
    if rels and all(((r or {}).get("evidence") or {}).get("zero") for r in rels):
        reasons.append(("关系全部只存在于设定层", ("allzero", len(rels))))
    com = (card.get("community") or {})
    if str(com.get("status") or "") != "sourced":
        reasons.append(("社区侧只有%s" % ("人物志" if com.get("status") == "video" else "台词与设定"),
                        ("status", str(com.get("status") or "inferred"))))
    if len(card.get("voiceQuotes") or []) < 3:
        reasons.append(("口气原话不足 3 句", ("vq", len(card.get("voiceQuotes") or []))))
    return reasons[:3]


def _ev_counts(rows):
    """第 80 轮：筛选条上三档各有多少张卡。"""
    n_strong = sum(1 for r in rows if r.get("ev_top") in ("E4", "E3"))
    n_mid = sum(1 for r in rows if r.get("ev_top") == "E2")
    n_weak = sum(1 for r in rows if r.get("ev_top") in ("E1", "E0"))
    n_capped = sum(1 for r in rows if r.get("cap") == "capped")
    return {"n_strong": n_strong, "n_mid": n_mid, "n_weak": n_weak, "n_capped": n_capped}


def _quote_class(card):
    """她与谁的关系里带原话：quoted（有原话+上下文）/ quoted-hidden（有原话但上下文隐去/缺失）/ none"""
    best = "none"
    for r in (card.get("relations") or []):
        if not isinstance(r, dict) or not r.get("quote"):
            continue
        if (r.get("quoteBefore") or r.get("quoteAfter")):
            return "quoted"
        best = "quoted-hidden"
    return best


def build_rows():
    cards = load(PERSONAS, {})
    faces = load(FACES, {})
    refs_doc = load(REFS, {})
    refs = refs_doc.get("refs", {}) if isinstance(refs_doc, dict) else {}
    lines = load(LINES, {})

    # manifest 的正身是 {"version":2,"count":49,"portraits":[{id,name,tier,sheet,cell,note}]}
    face_by_label = {}
    portraits = faces.get("portraits") if isinstance(faces, dict) else None
    if isinstance(portraits, list):
        for item in portraits:
            if isinstance(item, dict) and item.get("name"):
                face_by_label[item["name"]] = item
    elif isinstance(faces, dict) and isinstance(faces.get("faces"), list):
        # 兼容更早的 {faces:[{label,file,tier}]} 形状
        for item in faces["faces"]:
            if isinstance(item, dict) and item.get("label"):
                face_by_label[item["label"]] = item

    rows = []
    for name, card in cards.items():
        if not isinstance(card, dict):
            continue
        face = face_by_label.get(name) or {}
        ffile = face.get("id") or face.get("file") or ""
        line_count = card.get("lines")
        entry = lines.get(name) if isinstance(lines, dict) else None
        if isinstance(entry, dict) and isinstance(entry.get("count"), int):
            line_count = entry["count"]
        ref = refs.get(name) if isinstance(refs, dict) else None
        rows.append({
            "name": name,
            "sheet": card.get("sheet", ""),
            "aliases": card.get("aliases") or [],
            # 第 202 轮：nameRule 是卡面字段，必须进 row，否则模板拿到空串
            "nameRule": card.get("nameRule") or "",
            "title": card.get("title", ""),
            "core": card.get("core", ""),
            "voice": card.get("voice", ""),
            "habits": card.get("habits") or [],
    "habitsProof": card.get("habitsProof") or [],
            "toUser": card.get("toUser", ""),
            "taboo": card.get("taboo", ""),
            "confidence": card.get("confidence", ""),
            "lines": line_count,
            "scenes": card.get("scenes") or [],
            "battle": card.get("battle", ""),
            "worldterms": card.get("worldterms") or [],
    "graze": card.get("graze") or [],
    "grazedBy": card.get("grazedBy") or [],
            "voiceQuotes": card.get("voiceQuotes") or [],
            "voiceLines": card.get("voiceLines") if isinstance(card.get("voiceLines"), list) else [],
            "evidence": card.get("evidence") or {},
            "samples": card.get("samples") or [],
            "sampleNote": card.get("sampleNote", ""),
            "sampleLines": card.get("sampleLines") if isinstance(card.get("sampleLines"), list) else [],
            "extraSamples": card.get("extraSamples") or [],
            "identity": card.get("identity", ""),
            "story": card.get("story", ""),
            "storyNote": str(card.get("storyNote") or ""),
            "storyBasis": card.get("storyBasis") or [],
            "coreBasis": card.get("coreBasis") or None,
    "toUserBasis": card.get("toUserBasis") or None,
    "toUserNote": str(card.get("toUserNote") or ""),
    "tabooBasis": card.get("tabooBasis") or None,
    "tabooNote": str(card.get("tabooNote") or ""),
            "coreNote": card.get("coreNote") or "",
            "cstatus": ((card.get("community") or {}).get("status") or ""),
            "wants": card.get("wants") or [],
        "wantsBasis": card.get("wantsBasis") or [],
        "battleBasis": card.get("battleBasis") or [],
        "battleNote": card.get("battleNote") or "",
        "identityBasis": card.get("identityBasis") or [],
            "relations": card.get("relations") or [],
            "mentions": card.get("mentions") if isinstance(card.get("mentions"), dict) else {},
            "keywords": card.get("keywords") if isinstance(card.get("keywords"), list) else [],
            "keywordsNote": card.get("keywordsNote") if isinstance(card.get("keywordsNote"), str) else "",
            "voiceQuotes": [str(x) for x in (card.get("voiceQuotes") or []) if str(x).strip()],
            "style": card.get("style") if isinstance(card.get("style"), dict) else None,
            "styleProof": card.get("styleProof") if isinstance(card.get("styleProof"), dict) else None,
            "quote_class": _quote_class(card),
            "rank": evidence_rank(card),
            "ev_top": _ev_top(card),
            "cap": ("capped" if 0 < int(card.get("lines") or 0) < 20 else "full"),
            "solo": bool(card.get("solo")),
            "quiet": bool(card.get("quiet")),
            "quietNote": str(card.get("quietNote") or ""),
            "solo_note": str(card.get("soloNote") or ""),
            "rel_class": ("spoken" if any((r or {}).get("direction") in ("both", "oneway-out", "oneway-in")
                                          for r in (card.get("relations") or []) if isinstance(r, dict))
                          else ("comention" if any((r or {}).get("comention")
                                                   for r in (card.get("relations") or []) if isinstance(r, dict))
                                else "setup")),
            "community": card.get("community") if isinstance(card.get("community"), dict) else None,
            "tier": (face.get("tier") or "sub"),
            "file": ffile,
            "ref": ref if isinstance(ref, dict) else None,
        })
    order = {"main": 0, "sub": 1, "foe": 2}
    rows.sort(key=lambda r: (order.get(r["tier"], 9), -(r["lines"] or 0), r["name"]))
    orphans = refs_doc.get("orphans") if isinstance(refs_doc, dict) else []
    return rows, (orphans or [])


CSS = """
:root{
  --ink:#e9d9cd; --ink-soft:#cbb3a7; --head:#e8c88a; --strong:#f6e4cf;
  --bg:#0a0406; --panel:rgba(30,10,14,.72); --line:rgba(200,60,90,.42);
  --rule:rgba(232,200,138,.28); --link:#ff9ccb;
}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);
  font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB",system-ui,sans-serif;}
body{padding:22px 26px 60px;}
h1{font-size:20px;color:var(--head);letter-spacing:.06em;margin:0 0 4px;}
.sub{color:var(--ink-soft);font-size:12px;margin-bottom:16px;}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:18px;
  position:sticky;top:0;background:linear-gradient(180deg,rgba(10,4,6,.96),rgba(10,4,6,.72));
  padding:10px 0;border-bottom:1px solid var(--rule);z-index:5;}
input[type=search]{background:rgba(42,10,16,.9);border:1px solid var(--line);color:var(--ink);
  border-radius:9px;padding:7px 11px;font-size:13px;min-width:240px;outline:none;}
input[type=search]:focus{border-color:var(--head);}
button{background:transparent;border:1px solid var(--line);color:var(--ink-soft);border-radius:999px;
  padding:5px 13px;font-size:12px;cursor:pointer;letter-spacing:.04em;}
button[aria-pressed=true]{background:rgba(200,60,90,.28);border-color:var(--head);color:#fff;}
.count{color:var(--ink-soft);font-size:12px;margin-left:auto;}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));}
.grid.one{grid-template-columns:minmax(0,660px);}
.bar.scenes{margin-top:-4px;}
.bar-label{font-size:11px;color:var(--ink-soft);letter-spacing:.08em;margin-right:2px;}
.bar.scenes button b{font-weight:600;color:var(--head);margin-left:2px;}
.evidence{font-size:11px;color:var(--ink-soft);}
.battle{color:var(--ink);opacity:.92;}
.tag.scene{opacity:.78;font-size:10px;}
.weakfive{list-style:none;padding:0;margin:6px 0 0;font-size:12.5px;line-height:1.9;color:#cbb3a8;}
.weakfive li{margin:2px 0 6px;}
.sub.solo{color:#c9a27f;font-style:italic;}
.sub.quiet{color:#c8b6a8;}
.st{color:#a89385;font-size:11px;margin:2px 0 0;}
.st-h{color:#8f7a6c;letter-spacing:.08em;margin-right:6px;}
.sp{margin:.2em 0 .6em;padding:.35em .5em;border-left:2px solid #3a2a2a;color:#c9b8ad;font-size:12.5px}
.sp-title{color:#8f7a6c;letter-spacing:.08em;display:block;margin-bottom:.15em}
.sp-row{display:flex;gap:.4em;align-items:baseline;margin:.1em 0}
.sp-h{color:#a8978d;flex:0 0 6.2em}
.sp-row ul{margin:0;padding-left:1em}
.sp-row li{margin:.05em 0}
.sp-p{display:inline-block;padding:0 .4em;margin-right:.35em;border:1px solid #4a3737;border-radius:.7em;color:#e6d2c8}
a.sp-cite{color:#ffd489;text-decoration:none;border-bottom:1px dotted #ffd489}
.kp{margin:.3em 0 .2em;padding:.3em .5em;border-left:2px solid #3a2a2a;color:#c9b8ad;font-size:12.5px}
.kp ul{margin:.1em 0 0;padding-left:1.1em}
.kp li{margin:.08em 0}
.kwterm{color:#e8c88a;margin-right:.35em}
a.kw-cite{color:#ffd489;text-decoration:none;border-bottom:1px dotted #ffd489}
.ctxlab{display:inline-block;margin-right:.3em;padding:0 .35em;border-radius:3px;background:rgba(120,60,80,.35);color:#e0c6b8;font-size:11px;font-style:normal}
.gr-list{margin:2px 0 6px;padding-left:18px}
.gr-list li{margin:2px 0;font-size:12.5px}
.weakwhy{margin:6px 0 0;font-size:12px;color:#c9a89e;border-left:2px solid #6b3038;padding-left:8px}
.evc{margin:2px 0 6px;color:#9f8f74;font-size:12.5px;letter-spacing:.02em}
.ztag{margin-left:6px;color:#b9a37a;font-size:12.5px}
.wts{margin-left:4px;padding:0 4px;border-radius:6px;font-size:11px;color:#8fd0b0;border:1px solid rgba(143,208,176,.45)}
.wts-all{color:#9a8f7d;border-color:rgba(154,143,125,.35)}
.ztag-none{opacity:.55}
.evc-none{opacity:.85}
.cbcore{margin-top:6px;padding-left:8px;border-left:2px solid rgba(196,176,120,.42);color:#d8cba8;font-size:13px;line-height:1.7}
.tob{margin-top:6px;padding-left:8px;border-left:2px solid rgba(196,176,120,.42);color:#d8cba8;font-size:13px;line-height:1.7}
.tobnone{opacity:.78}
.tbb{margin-top:6px;padding-left:8px;border-left:2px solid rgba(196,176,120,.42);color:#d8cba8;font-size:13px;line-height:1.7}
.tbbnone{opacity:.78}
.ibt{margin-top:6px;padding-left:8px;border-left:2px solid rgba(180,180,196,.42);color:#d6d2c0;font-size:13px;line-height:1.7}
.ibtnone{opacity:.78}
.bbt{margin-top:6px;padding-left:8px;border-left:2px solid rgba(196,120,120,.45);color:#d8c0b8;font-size:13px;line-height:1.7}
.bbtnone{opacity:.78}
.bb-note{margin-top:5px;padding-left:8px;border-left:2px solid rgba(157,138,132,.4);color:#9d8a84;font-size:11.5px;font-style:italic;line-height:1.65}
.wbt{margin-top:6px;color:#9c8f7a;font-size:12px;line-height:1.7}
.snote{margin-top:6px;padding:6px 9px;border-left:2px solid rgba(150,140,120,.42);background:rgba(150,140,120,.07);color:#c9c0ae;font-size:12.5px;line-height:1.75}
.hb{border:1px solid rgba(196,176,120,.5);border-radius:9px;padding:0 5px;font-size:11px;color:#d8cba8;white-space:nowrap}
.hbinf{border-color:rgba(160,140,150,.45);color:#b9a9b0}
.rd{margin-left:6px;font-size:10px;color:#9d8a84;border:1px solid rgba(160,140,150,.45);border-radius:8px;padding:0 4px;vertical-align:1px}
.cbc-why{opacity:.75}
.stb .cd-h{margin-top:6px}
.stb .list li{opacity:.92}
.relsup.call{background:rgba(90,70,30,.5);color:#efd7a6}
.relsup.ev{background:rgba(90,120,150,.18);color:#cfe0ee;border-color:rgba(140,180,210,.45)}
.relsup.ev .why75{margin-left:4px;font-size:9px;opacity:.6;font-style:italic}
.relsup.ev-E4{background:rgba(120,180,120,.22);color:#cfe8cf;border-color:rgba(150,210,150,.55)}
.relsup.ev-E3{background:rgba(150,170,120,.18);color:#e2e8c8;border-color:rgba(190,200,150,.45)}
.relsup.ev-E2{background:rgba(160,140,110,.14);color:#e6d6bc;border-color:rgba(190,170,140,.36)}
.relsup.ev-E1{background:rgba(120,110,120,.10);color:#c9bcc9;border-color:rgba(150,140,150,.3)}
.relsup.tone{background:rgba(60,50,80,.42);color:#cfc0e6;border-color:rgba(207,192,230,.42)}
.relsup.tone .why75{margin-left:4px;font-size:9px;opacity:.65;font-style:italic}
.relsup.tone.t-求人{background:rgba(40,70,60,.5);color:#bfe0cf;border-color:rgba(191,224,207,.45)}
.relsup.tone.t-命令{background:rgba(90,40,40,.5);color:#e6bcbc;border-color:rgba(230,188,188,.45)}
.relsup.tone.t-挑衅{background:rgba(100,36,60,.55);color:#f0bfd2;border-color:rgba(240,191,210,.45)}
.relsup.tone.t-客套{background:rgba(60,60,90,.45);color:#c6cbe6;border-color:rgba(198,203,230,.42)}
.relsup.tone.t-亲昵{background:rgba(90,70,40,.5);color:#f0dcb8;border-color:rgba(240,220,184,.45)}
.relsup.tone.t-试探{background:rgba(40,70,90,.5);color:#bcd8e6;border-color:rgba(188,216,230,.45)}
.st-n{color:#7d6a5e;}
.vq{color:#bda99b;font-size:11.5px;margin:2px 0 0;}
.vq-h{color:#c9a27f;font-size:10px;letter-spacing:.08em;}
.vq ul{margin:2px 0 0;padding-left:14px;}
.vq li{margin:1px 0;}
.relmap{width:100%;border-collapse:collapse;margin-top:10px;font-size:12px;}
.relmap th,.relmap td{border-bottom:1px solid rgba(160,120,120,.18);padding:5px 8px;text-align:left;}
.relmap th{color:#e8c88a;font-weight:600;}
.relmap td.num{text-align:right;color:#cbb;
}
.relmap a{color:#f2d9c8;text-decoration:none;border-bottom:1px dotted rgba(232,200,138,.45);}
.alias{font-size:10.5px;color:#b9a49a;margin-top:2px;}
.relsup{margin-left:6px;padding:0 5px;border-radius:6px;font-size:10px;color:#e8c88a;border:1px solid rgba(232,200,138,.45);}
.relsup.oneway{color:#d8a3a3;border-color:rgba(216,163,163,.45);}
.relsup.setup{color:#8a7f7a;border-color:rgba(138,127,122,.4);}
.relsup.com{color:#a8c6dc;border-color:rgba(168,198,220,.42);margin-left:5px;}
.relsup.topic{color:#c8b8dc;border-color:rgba(200,184,220,.42);margin-left:5px;}
.relsup.label{color:#dcc0a0;border-color:rgba(220,192,160,.42);margin-left:5px;}
.relsup.naming{color:#c0dcc8;border-color:rgba(192,220,200,.42);margin-left:5px;}
.relsup.ok{background:rgba(120,170,120,.16);border-color:rgba(150,200,150,.45);}
.relsup.mid{background:rgba(200,170,90,.14);border-color:rgba(220,190,110,.45);}
.relsup.low{background:rgba(200,90,90,.14);border-color:rgba(220,120,120,.45);}
.beyondnote,.mirrornote{display:block;margin-top:2px;font-size:11.5px;color:#c8a49a;}
.ow126{margin-left:8px;padding:0 6px;border-radius:8px;background:rgba(120,130,150,.16);color:#a8b4c8;font-size:12px}
.wk126{margin-left:8px;padding:0 6px;border-radius:8px;background:rgba(150,140,110,.16);color:#c4b48e;font-size:12px}
.ta128{margin-left:8px;padding:0 6px;border-radius:8px;font-size:12px}
.ta128.overclaim{background:rgba(190,90,90,.20);color:#e2a8a8}
.ta128.underclaim{background:rgba(110,140,170,.16);color:#a8c0d8}
.dvg{margin-left:8px;padding:0 6px;border-radius:8px;background:rgba(150,140,120,.18);color:#cbb98f;font-size:12px}
.mirror{display:block;margin:2px 0 2px 14px;color:#8d7a72;font-size:10.5px;font-style:italic;}
.rink{display:block;margin:3px 0 2px 14px;padding-left:8px;border-left:2px solid rgba(196,176,120,.42);color:#d8cba8;font-size:11.5px;line-height:1.6;}
.relquote{display:block;margin:3px 0 2px 14px;padding-left:8px;border-left:2px solid rgba(200,60,90,.34);color:#cbb3a8;font-size:11.5px;line-height:1.6;}
.relquote.ctx{color:#8d7a72;font-size:11px;margin-bottom:0;border-left-color:rgba(200,60,90,.16);}
.relquote.ctx.hidden-note{color:#7d6a63;font-style:normal;letter-spacing:.02em;}
.relsup.why{color:#9a8f88;border-color:rgba(154,143,136,.34);margin-left:5px;font-style:italic;}
.relsup.tale{color:#c9c2a6;border-color:rgba(201,194,166,.42);margin-left:5px;}
.card{border:1px solid var(--line);border-radius:14px;padding:12px 14px 13px;scroll-margin-top:104px;
  background:var(--panel);position:relative;}
.card::before{content:"";position:absolute;inset:0;border-radius:14px;pointer-events:none;
  background-image:radial-gradient(circle at 12% 18%,rgba(200,60,90,.10),transparent 42%);}
.head{display:flex;gap:11px;align-items:center;margin-bottom:9px;}
.face{width:56px;height:56px;flex:0 0 56px;border:2px solid var(--line);border-radius:10px;
  overflow:hidden;background:#170a0d;}
.face img{width:100%;height:100%;object-fit:cover;display:block;image-rendering:pixelated;}
.name{font-size:15px;color:var(--strong);letter-spacing:.03em;}
.sheet{font-size:11px;color:var(--ink-soft);letter-spacing:.02em;}
.title{font-size:12px;color:var(--head);margin:2px 0 0;}
.meta{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px;}
.tag{font-size:10px;border:1px solid var(--line);border-radius:999px;padding:1px 8px;
  color:var(--ink-soft);letter-spacing:.06em;}
.tag.hi{border-color:rgba(232,200,138,.6);color:var(--head);}
.tag.lo{border-color:rgba(150,120,120,.5);}
dl{margin:8px 0 0;font-size:12.5px;line-height:1.62;}
dt{color:var(--head);font-size:11px;letter-spacing:.08em;margin-top:6px;}
dd{margin:1px 0 0;color:var(--ink);}
.habits dd{color:var(--strong);}
.samples{margin:2px 0 0;padding-left:16px;color:var(--ink-soft);}
.samples li{margin:1px 0;}
.cite{color:#8d7a74;font-size:10.5px;font-family:ui-monospace,monospace;}
.list{margin:2px 0 0;padding-left:16px;color:var(--ink-soft);}
.list li{margin:1px 0;}
.list b{color:var(--ink);font-weight:600;}
.community{margin:8px 0 0;padding:7px 9px 5px;border-left:2px solid rgba(232,200,138,.35);
  background:rgba(232,200,138,.05);font-size:12px;line-height:1.6;}
.community dd{color:var(--ink-soft);}
.cb{display:inline-block;margin-left:7px;padding:0 6px 1px;border-radius:8px;font-size:10px;
  border:1px solid rgba(232,200,138,.45);color:#e8cfc4;vertical-align:1px;}
.cb.ok{border-color:rgba(120,200,140,.55);color:#bfe6c8;}
.cb.vid{border-color:rgba(140,180,220,.55);color:#c6dcf0;}
.cb.raw{border-color:rgba(200,120,120,.55);color:#e6c0c0;}
.cb.wiki{border-color:rgba(196,176,120,.55);color:#e8dcc0;}
.community dd.basis{margin-top:3px;color:#a9a09a;font-size:11px;}
.wt{display:inline-block;margin:0 6px 3px 0;padding:0 7px 1px;border-radius:8px;border:1px solid rgba(232,200,138,.4);background:rgba(232,200,138,.06);color:#e8cfc4;font-size:11px;}
.wt i{font-style:normal;opacity:.62;font-size:10px;margin-left:2px;}
.wg{margin:3px 0 0;}
.wg li{font-size:11px;color:var(--ink-soft);}
.wg b{color:#e8cfc4;font-weight:600;}
.kw{display:inline-block;margin:0 6px 3px 0;padding:0 7px 1px;border-radius:8px;border:1px solid rgba(200,60,90,.45);background:rgba(60,14,22,.5);color:#e8cfc4;font-size:11px;}
.kw b{color:#f0ded4;font-weight:600;}
.kw-s{display:inline-block;margin-left:4px;color:#b89a90;font-size:11px;}
.kw.kw-auto{border-style:dashed;opacity:.92;}
 .kwsc{font-style:normal;margin-left:5px;color:#a8948c;font-size:10.5px;}
.kw-n,.wt-n{color:#9d8a84;font-size:11.5px;font-style:italic;}
.vidlink{margin:2px 0 0;font-size:11.5px;}
.vid-h{display:inline-block;margin-right:4px;padding:0 6px 1px;border-radius:7px;border:1px solid rgba(232,200,138,.45);color:#e8c88a;font-size:10.5px;}
.vidlink a{color:#d9a0a8;}
.nt .cd-h{margin-top:8px}.nt .list li{opacity:.88}.cd-h{display:inline-block;margin:3px 0 1px;padding:0 5px;border-radius:4px;font-size:10px;letter-spacing:.08em;color:#e8c88a;background:rgba(232,200,138,.10);border:1px solid rgba(232,200,138,.28);}
/* 第 188 轮：玩法记录——遇到她 / 怎么打 / 掉什么，与「社区怎么评价她」分开摆 */
.mc{margin-top:2px}.mc .cd-h{color:#9fb8d0;background:rgba(159,184,208,.09);border-color:rgba(159,184,208,.26);}
.mc-n{margin-left:6px;font-size:11px;color:#8b939c;}
.mc .list li{opacity:.92}
/* 第 190 轮：社区栏里照抄整条繁体原文的，前面挂一个「原文」小标——
   不转字，只把「这句能拿去词条里核对」和「这句是我们的归纳」区分开 */
.q{display:inline-block;margin-right:5px;padding:0 4px;border-radius:3px;font-size:10px;
   letter-spacing:.04em;color:#9d8a84;background:rgba(157,138,132,.14);
   border:1px solid rgba(157,138,132,.3);vertical-align:1px;}
a{color:var(--link);text-decoration:none;border-bottom:1px dotted rgba(255,156,203,.5);}
.footer{margin-top:26px;color:var(--ink-soft);font-size:11.5px;line-height:1.7;
  border-top:1px solid var(--rule);padding-top:12px;}
.hidden{display:none !important;}
@media (max-width:520px){.grid{grid-template-columns:1fr;}}
"""


def _cite_href(row, line):
    """第 62 轮起：行号一律做成可点链接，跳到 lines.html 的对应行。"""
    if not line:
        return ""
    return "lines.html?n=%s&amp;l=%s" % (quote(str(row.get("name") or "")), int(line))


def _voice_quotes_html(row):
    pairs = [(str(q), (row.get("voiceLines") or [None] * 99)[i] if i < len(row.get("voiceLines") or []) else None)
             for i, q in enumerate(row.get("voiceQuotes") or []) if str(q).strip()][:3]
    if not pairs:
        return ""
    items = []
    for text, line in pairs:
        tail = ""
        if line:
            tail = ' <a class="cite vq-cite" href="%s">#L%d</a>' % (_cite_href(row, line), int(line))
        items.append('<li>「%s」%s</li>' % (esc(str(text).replace('\\$', '')), tail))
    return ('<dd class="vq"><span class="vq-h">口气原话</span><ul>%s</ul></dd>' % "".join(items))


def _style_html(row):
    st = row.get("style")
    if not isinstance(st, dict) or not st.get("lines"):
        return ""
    bits = ["平均 %.1f 字/句" % float(st.get("avgLen") or 0),
            "问句 %d%%" % int(st.get("ask") or 0)]
    if float(st.get("exclPerLine") or 0) > 0:
        bits.append("感叹号 %.2f/句" % float(st.get("exclPerLine") or 0))
    if str(st.get("pronoun") or "").strip():
        bits.append("自称「%s」" % esc(str(st["pronoun"])))
    if int(st.get("hearts") or 0) > 0:
        bits.append("♡ %d" % int(st["hearts"]))
    if int(st.get("notes") or 0) > 0:
        bits.append("♪ %d" % int(st["notes"]))
    head = '<dd class="st"><span class="st-h">句式</span>' + " · ".join(bits) + \
        '<span class="st-n">（%d 句可用台词统计）</span></dd>' % int(st.get("lines") or 0)
    return head + _style_proof_html(row)


def _proof_item(row, entry):
    text = str((entry or {}).get("t") or "").strip()
    line = (entry or {}).get("l") or 0
    if not text:
        return ""
    tail = ""
    if line:
        tail = ' <a class="cite sp-cite" href="%s">#L%d</a>' % (_cite_href(row, int(line)), int(line))
    return '<li>「%s」%s</li>' % (esc(text), tail)


def _style_proof_html(row):
    pf = row.get("styleProof")
    if not isinstance(pf, dict):
        return ""
    rows = []
    for key, label in (("longest", "最长的三句"), ("shortest", "最短的三句"),
                       ("asks", "问句三例"), ("exclaims", "带感叹号的三例")):
        items = "".join(_proof_item(row, e) for e in (pf.get(key) or []))
        if items:
            rows.append('<div class="sp-row"><span class="sp-h">%s</span><ul>%s</ul></div>'
                        % (esc(label), items))
    counts = [c for c in (pf.get("pronounCounts") or []) if int(c.get("n") or 0) >= 3]
    if counts:
        pills = "".join('<span class="sp-p">%s %d</span>' % (esc(str(c.get("w"))), int(c.get("n")))
                        for c in counts[:4])
        rows.append('<div class="sp-row"><span class="sp-h">自称次数</span>%s</div>' % pills)
    if not rows:
        return ""
    return ('<dd class="sp"><span class="sp-title">这几项统计是从这些句子里数出来的</span>%s</dd>'
            % "".join(rows))


def story_note_html(row):
    note = str(row.get("storyNote") or "").strip()
    if not note:
        return ""
    return '<div class="snote">%s</div>' % esc(note)


def taboo_basis_html(row):
    """第 93 轮：不会做的事——有禁令口气的原话就挂锚点，没有就写明这是设定层推断。"""
    b = row.get("tabooBasis")
    if isinstance(b, dict) and b.get("t"):
        return ('<div class="tbb">▏锚点：「%s」<a class="cite tb2-cite" href="%s">#L%s</a></div>'
                % (esc(b.get("t")), _cite_href(row, b.get("l")), esc(b.get("l"))))
    note = row.get("tabooNote") or ""
    if not note:
        return ""
    return '<div class="tbb tbbnone">没有可用的锚点：%s</div>' % esc(note)


def to_user_basis_html(row):
    """第 92 轮：「怎么称呼你」的出处——有原话就挂锚点，没有就写明原因。"""
    b = row.get("toUserBasis") or None
    if b and b.get("l"):
        href = _cite_href(row, b["l"])
        link = (' <a class="cite tb-cite" href="%s">#L%s</a>' % (href, b["l"])) if href else ""
        return '<div class="tob">锚点：「%s」%s</div>' % (esc(str(b.get("t") or "")), link)
    note = row.get("toUserNote") or ""
    if note:
        return '<div class="tob tobnone">没有可用的锚点：%s</div>' % esc(note)
    return ""


def core_basis_html(row):
    """第 90 轮：内核下面挂一句可点回原文的锚点，并写明它支撑内核的哪半句。"""
    it = row.get("coreBasis") or None
    if not it or not it.get("l"):
        note = str(row.get("coreNote") or "").strip()
        return ('<div class="cbcore cbnone">没有可用的锚点：%s</div>' % esc(note)) if note else ""
    return ('<div class="cbcore">锚点：%s <a class="cite cbc-cite" href="lines.html?n=%s&l=%d">#L%d</a>'
            '<br><span class="cbc-why">支撑的是内核里的「%s」</span></div>'
            % (esc(str(it.get("t", "")).replace("\\$", "")), quote(str(row["name"])), int(it["l"]), int(it["l"]),
               esc(it.get("supports", ""))))


def story_basis_html(row):
    """第 89 轮：只靠台词成立的卡（inferred / video），在「来历与处境」下面标出
    写那一段时依据的两句原文，带行号链接，让推断与引证分开。"""
    if row.get("cstatus") not in ("inferred", "video"):
        return ""
    items = row.get("storyBasis") or []
    if not items:
        return ""
    lis = "".join(
        '<li>%s %s</li>' % (
            esc(it.get("t", "")),
            ('<a class="cite stb-cite" href="lines.html?n=%s&l=%d">#L%d</a>'
             % (quote(str(row["name"])), int(it["l"]), int(it["l"]))) if it.get("l") else "")
        for it in items)
    return ('<dd class="stb"><span class="cd-h">写这段用的是这两句</span>'
            '<ul class="list">%s</ul></dd>' % lis)


def render_card(row):
    # 第 80 轮：证据筛选用的最强档，缺失时由关系条目现算（不同入口的 row 结构不完全一致）
    row.setdefault("ev_top", _ev_top({"relations": row.get("relations") or []}))
    face_html = ""
    if row["file"]:
        face_html = ('<div class="face"><img src="../assets/faces/%s.png" alt="%s" '
                     'loading="lazy"></div>') % (esc(row["file"]), esc(row["name"]))
    else:
        face_html = '<div class="face"></div>'
    tier = TIER_LABEL.get(row["tier"], row["tier"])
    conf = row["confidence"] or ""
    conf_html = ('<span class="tag %s">%s</span>' %
                 ("hi" if conf == "high" else ("lo" if conf == "low" else ""),
                  esc(CONF_LABEL.get(conf, conf or "未标注"))))
    lines_html = ('<span class="tag">台词 %s 行</span>' % esc(row["lines"])) if row["lines"] else ""
    scene_html = "".join('<span class="tag scene">%s</span>' % esc(t) for t in (row.get("scenes") or []))
    ref_html = ""
    if row["ref"] and row["ref"].get("episode"):
        ref_html = ('<a class="tag" href="%s" target="_blank" rel="noreferrer noopener">人物志 %s</a>'
                    % (esc(row["ref"].get("url", "#")), esc(row["ref"]["episode"])))

    def block(label, value, rd=False):
        value = (value or "").strip()
        head = esc(label) + ('<span class="rd">解读</span>' if rd else '')
        return '<dt>%s</dt><dd>%s</dd>' % (head, esc(value)) if value else ""

    def _ibt_html():
        ib = row.get("identityBasis") or []
        if not ib:
            return '<div class="ibt ibtnone">台词里没有自我介绍或自称的句子（她的身份只能从设定与关系读）</div>'
        return '<div class="ibt">%s</div>' % "".join(
            '<div>▏「%s」<a class="cite ib-cite" href="%s">#L%s</a></div>' % (esc(b.get("t")), _cite_href(row, b.get("l")), b.get("l"))
            for b in ib)

    def _bbt_html():
        bb = row.get("battleBasis") or []
        if not bb:
            _note = (row.get("battleNote") or "").strip()
            if _note:
                return '<div class="bbt bbtnone">%s</div>' % esc(_note)
            return '<div class="bbt bbtnone">台词里没有带杀气的句子可引（她说打的时候反而更平静）</div>'
        _html = '<div class="bbt">%s</div>' % "".join(
            '<div>▏「%s」<a class="cite bb-cite" href="%s">#L%s</a></div>' % (esc(b.get("t")), _cite_href(row, b.get("l")), b.get("l"))
            for b in bb)
        _note = (row.get("battleNote") or "").strip()
        if _note:
            _html += '<div class="bb-note">%s</div>' % esc(_note)
        return _html

    wants = ""
    if row["wants"]:
        _wb = row.get("wantsBasis") or []
        _hit = sum(1 for b in _wb if (b or {}).get("l"))
        _anchor = (row.get("coreBasis") or {}).get("l") or 0
        _foot = '<div class="wbt">%d 条里 %d 条能在台词里找到原句，其余是由内核推的%s</div>' % (
            len(row["wants"]), _hit,
            ('（内核锚点 <a class="cite wb-cite" href="%s">#L%d</a>）' % (_cite_href(row, _anchor), _anchor)) if _anchor else "（这张卡没有内核锚点）")
        wants = '<dt>想要什么<span class="rd">解读</span></dt><dd><ul class="list">%s</ul>%s</dd>' % (
            "".join("<li>%s</li>" % esc(x) for x in row["wants"]), _foot)

    _m = row.get("mentions") or {}
    _by = [x for x in (_m.get("by") or []) if isinstance(x, dict)]
    _refs = [x for x in (_m.get("references") or []) if isinstance(x, dict)]
    _narr = int(_m.get("narration") or 0)
    if row.get("solo"):
        _note = str(row.get("solo_note") or "").strip()
        mentions_html = ('<dd class="sub solo">她的台词里没有出现任何别的角色，也没有任何人的台词里出现过她——'
                         '这张卡的人际线索只有设定层的对应关系。</dd>')
        if _note:
            mentions_html += '<dd class="sub solo">%s</dd>' % esc(_note)
    elif _by:
        _txt = "、".join("%s（%d 次）" % (str(x.get("name") or ""), int(x.get("count") or 0)) for x in _by)
        mentions_html = "<dd>%s</dd>" % esc(_txt)
        if _narr:
            mentions_html += '<dd class="sub">另外旁白提到 %d 次。</dd>' % _narr
    elif row.get("quiet"):
        _qn = str(row.get("quietNote") or "").strip()
        mentions_html = '<dd class="sub quiet">%s</dd>' % esc(_qn or "台词里没有点到对方的名字，关系依据见上。")
        if _narr:
            mentions_html += '<dd class="sub">另外旁白提到 %d 次。</dd>' % _narr
    elif _narr:
        mentions_html = '<dd class="sub">没有别的角色在台词里叫过她的名字；旁白提到 %d 次。</dd>' % _narr
    else:
        mentions_html = '<dd class="sub">没有别的角色在台词里叫过她的名字。</dd>'
    _refs = [x for x in (_m.get("references") or []) if isinstance(x, dict)]
    if _refs:
        _rtxt = "、".join("%s（%d 次）" % (str(x.get("name") or ""), int(x.get("count") or 0)) for x in _refs)
        mentions_html += '<dd class="sub">她自己提到：%s。</dd>' % esc(_rtxt)

    relations = ""
    if row["relations"]:
        bits = []
        for r in row["relations"]:
            if not isinstance(r, dict):
                continue
            said_n = int(r.get("said") or 0)
            heard_n = int(r.get("heard") or 0)
            direction = r.get("direction") or ("both" if (said_n >= 2 and heard_n >= 2) else ("none" if (said_n + heard_n) == 0 else "oneway"))
            if direction == "both":
                mark = '<span class="relsup">台词 %d/%d</span>' % (said_n, heard_n)
            elif direction == "oneway-out":
                mark = '<span class="relsup oneway">单向：她提对方 %d 次</span>' % said_n
            elif direction == "oneway-in":
                mark = '<span class="relsup oneway">单向：对方提她 %d 次</span>' % heard_n
            else:
                b = r.get("basis") if r.get("basis") in ("title", "community", "comention", "naming", "topic", "label") else "inferred"
                label = {"title": "仅设定·称号", "community": "仅设定·社区",
                         "comention": "仅设定·共提", "topic": "仅设定·话题",
                         "label": "仅设定·阵营", "naming": "仅设定·同名",
                         "tale": "仅设定·同源童话", "mention": "点名一次", "inferred": "仅设定·推断"}[b]
                mark = '<span class="relsup setup">%s</span>' % label
            _ow126 = (r.get("onewayWhy") or None)
            if _ow126:
                mark += '<span class="ow126">%s</span>' % str(_ow126.get("text") or "")
            _wk127 = str(r.get("weakest") or "")
            if _wk127:
                mark += '<span class="wk126">最弱的一环：%s</span>' % _wk127
            _ta128 = (r.get("tieAlign") or {})
            if str(_ta128.get("kind") or "") in ("overclaim", "underclaim"):
                mark += '<span class="ta128 %s">%s</span>' % (str(_ta128.get("kind")), str(_ta128.get("text") or ""))
            _cb78 = (r.get("coBoth") or {})
            if int(_cb78.get("mine") or 0) or int(_cb78.get("theirs") or 0):
                mark += ('<span class="relsup cosc">同场 她 %d 段 / 对方 %d 段</span>'
                         % (int(_cb78.get("mine") or 0), int(_cb78.get("theirs") or 0)))
            _ev77 = (r.get("evidence") or {})
            if _ev77.get("zero"):
                mark += '<span class="relsup zero79">两边台词里没有同时出现</span>'
            if str(_ev77.get("level") or "").strip():
                _items77 = "·".join("%s %s" % (x.get("k"), x.get("w")) for x in (_ev77.get("items") or []))
                if not str(r.get("quote") or "").strip():
                    mark += ('<span class="relsup ev ev-%s">证据 %s<i class="why75">%s</i></span>'
                             % (esc(_ev77.get("level")), esc(_ev77.get("level")), esc(_items77 or "只有设定")))
            com = r.get("comention") or []
            if com:
                txt = "、".join("%s（%s/%s）" % (esc(str(c.get("name") or "")), c.get("said", 0), c.get("heard", 0))
                               for c in com if isinstance(c, dict))
                if txt:
                    prefix = "" if r.get("basis") == "comention" else "共提："
                    mark += '<span class="relsup com">%s%s</span>' % (prefix, txt)
            nm = str(r.get("naming") or "")
            if nm:
                mark += '<span class="relsup naming">同名：%s</span>' % esc(nm)
            labs = r.get("labels") or []
            if labs:
                mark += '<span class="relsup label">阵营：%s</span>' % "、".join(esc(str(x)) for x in labs)
            why = r.get("why") if isinstance(r.get("why"), dict) else None
            if why and r.get("basis") == "inferred":
                bits_w = []
                if why.get("mutual"):
                    bits_w.append("两边都记了这条")
                if len(why.get("tiers") or []) == 1:
                    bits_w.append("同%s" % {"main": "主角档", "sub": "次要档", "foe": "敌人档"}.get((why.get("tiers") or [""])[0], "档"))
                if why.get("scenes"):
                    bits_w.append("共有场景：" + "、".join(str(x) for x in why.get("scenes")[:2]))
                if why.get("external"):
                    bits_w = ["对方不在头像名录内（只按剧情结构判断）"]
                elif why.get("prose") in ("self", "other", "both"):
                    bits_w.append({"self": "她的卡面文字提到对方", "other": "对方卡面文字提到她", "both": "两边卡面文字互提"}[why["prose"]])
                if why.get("weak") and not why.get("external"):
                    bits_w = ["无互记 · 无共提 · 无共话题 · 卡面文字也未互提（只按剧情结构判断）"]
                if bits_w:
                    mark += '<span class="relsup why">推断自：%s</span>' % esc(" · ".join(bits_w))
            tls = (why or {}).get("tales") or []
            if tls:
                mark += '<span class="relsup tale">同源：%s</span>' % esc("、".join(str(x) for x in tls[:2]))
            tos = r.get("topics") or []
            if tos:
                tt = "、".join("%s（%s/%s）" % (esc(str(t.get("term") or "")), t.get("said", 0), t.get("heard", 0))
                              for t in tos if isinstance(t, dict))
                if tt:
                    prefix2 = "" if r.get("basis") == "topic" else "共话题："
                    mark += '<span class="relsup topic">%s%s</span>' % (prefix2, tt)
            mt = str(r.get("mirrorTie") or "").strip()
            if mt:
                ov = r.get("tieOverlap")
                view = str(r.get("tieView") or "")
                tag = ('<span class="relsup %s">两边写法 %.2f · %s</span>' %
                       ("ok" if view == "一致" else ("mid" if view == "两套说法" else "low"), float(ov), view)) if isinstance(ov, (int, float)) else ""
                ak = str(r.get("agreeKind") or "")
                if ak:
                    tag += '<span class="relsup %s">%s</span>' % ("ok" if ak == "互认·内容" else "mid", esc(ak))
                mark += tag + '<span class="mirror">对方写的是：%s</span>' % esc(mt)
                _dv = (r.get("divergence") or None)
                if _dv:
                    _dvk = {"same": "说法一致", "wording": "用词不同", "content": "内容不同"}.get(_dv.get("kind"), "")
                    mark += '<span class="dvg">重合 %.2f · %s</span>' % (float(_dv.get("ratio") or 0), _dvk)
                bn = str(r.get("beyondNote") or "").strip()
                if bn:
                    mark += '<span class="beyondnote">句式之外 · %s</span>' % esc(bn)
                mn = str(r.get("mirrorNote") or "").strip()
                if mn:
                    mark += '<span class="mirrornote">视角差 · %s</span>' % esc(mn)
            # 第 86 轮：rekowiki 小节里「两人同被提到」的原句，独立成块、不混进关系判断
            rk = str(r.get("rekoNote") or "").strip()
            if rk:
                mark += '<span class="rink">%s</span>' % esc(rk)
            q = str(r.get("quote") or "").strip()
            if q:
                qb = str(r.get("quoteBefore") or "").strip()
                qa = str(r.get("quoteAfter") or "").strip()
                _shape = r.get("quoteShape") or {}
                def _side75(text, kind, lead):
                    tag = {"dialogue": "台词", "narration": "旁白"}.get(str(kind or ""), "")
                    lab = ('<i class="ctxlab">%s%s</i>' % (lead, tag)) if tag else ('<i class="ctxlab">%s</i>' % lead)
                    return '%s<span class="relquote ctx">%s%s%s</span>' % (lab, "" if lead == "上文" else "", esc(text),
                                                                          "…" if lead == "上文" else "…")
                ctx = ""
                if qb:
                    ctx += _side75(qb, _shape.get("before"), "上文")
                _call = str(r.get("callName") or "").strip()
                if _call:
                    mark += '<span class="relsup call">她叫对方「%s」</span>' % esc(_call)
                _ev = (r.get("evidence") or {})
                if str(_ev.get("level") or "").strip():
                    _items = "·".join("%s %s" % (x.get("k"), x.get("w")) for x in (_ev.get("items") or []))
                    if not str(r.get("quote") or "").strip():
                        mark += ('<span class="relsup ev ev-%s">证据 %s<i class="why75">%s</i></span>'
                                 % (esc(_ev.get("level")), esc(_ev.get("level")), esc(_items or "只有设定")))
                _tone = str(r.get("tone") or "").strip()
                if _tone:
                    _w = str(r.get("toneWhy") or "").split(":")[0]
                    mark += '<span class="relsup tone t-%s">语气 · %s<i class="why75">%s</i></span>' % (
                        esc(_tone), esc(_tone), esc(_w))
                _ql = r.get("quoteLine")
                _qc = (' <a class="cite" href="lines.html?n=%s&l=%d">#L%d</a>' % (quote(str(row["name"])), _ql, _ql)
                       if isinstance(_ql, int) and _ql > 0 else "")
                ctx += '<span class="relquote">「%s」%s</span>' % (esc(q), _qc)
                if qa:
                    ctx += _side75(qa, _shape.get("after"), "下文")
                if r.get("quoteCtxHidden"):
                    note = "前后各有一句不宜展示，已隐去" if (qb and qa) else ("后一句不宜展示，已隐去" if qb else ("前一句不宜展示，已隐去" if qa else "前后文不宜展示，已隐去"))
                    ctx += '<span class="relquote ctx hidden-note">（%s）</span>' % note
                bits.append('<li><b>%s</b> —— %s%s%s</li>'
                            % (esc(r.get("name", "")), esc(r.get("tie", "")), mark, ctx))
            else:
                bits.append("<li><b>%s</b> —— %s%s</li>" % (esc(r.get("name", "")), esc(r.get("tie", "")), mark))
        items = "".join(bits)
        relations = '<dt>关系</dt><dd><ul class="list">%s</ul></dd>' % items
    if row["habits"]:
        proof = {str(x.get("w")): x for x in (row.get("habitsProof") or []) if x.get("w")}
        chips = []
        for h in row["habits"]:
            h = str(h)
            pr = proof.get(h) or {}
            if pr.get("src") == "line" and pr.get("l"):
                tag = ' <span class="hb">原句 ×%s</span> <a class="cite hb-cite" href="lines.html?n=%s&l=%d">#L%d</a>' % (
                    esc(pr.get("n") or 1), quote(str(row["name"])), int(pr["l"]), int(pr["l"]))
            else:
                tag = ' <span class="hb hbinf">推断</span>'
            chips.append("%s%s" % (esc(h), tag))
        habits = '<dt>口头用语</dt><dd>%s</dd>' % "、".join(chips)
    else:
        habits = ""
    samples = ""
    extra = ""
    if row["samples"]:
        lines58 = row.get("sampleLines") or []
        parts = []
        for idx, text in enumerate(row["samples"][:4]):
            line_no = lines58[idx] if idx < len(lines58) else None
            cite = (' <a class="cite" href="lines.html?n=%s&l=%d">#L%d</a>' % (quote(str(row["name"])), line_no, line_no)
                    if isinstance(line_no, int) and line_no > 0 else "")
            parts.append("<li>%s%s</li>" % (esc(text), cite))
        items = "".join(parts)
        note = "（%s）" % esc(row["sampleNote"]) if row["sampleNote"] else ""
        samples = '<dt>台词样例%s</dt><dd><ul class="samples">%s</ul></dd>' % (note, items)
    extra = ""
    if row.get("extraSamples"):
        parts2 = []
        for item in row["extraSamples"]:
            if not isinstance(item, dict):
                continue
            line_no = item.get("l")
            text = str(item.get("t") or "")
            cite2 = (' <a class="x-cite" href="lines.html?n=%s&l=%d">#L%d</a>' % (quote(str(row["name"])), line_no, line_no)
                     if isinstance(line_no, int) and line_no > 0 else "")
            parts2.append("<li>%s%s</li>" % (esc(text), cite2))
        if parts2:
            extra = ('<dt>更多台词<span class="rdx">全档分散取样</span></dt>'
                     '<dd><ul class="samples extra">%s</ul></dd>' % "".join(parts2))
    ev = row.get("evidence") or {}
    evidence = ""
    if ev:
        bits = ["台词 %d 行" % int(ev.get("lines") or 0)]
        if ev.get("usable") is not None:
            bits.append("可用 %d 行" % int(ev.get("usable") or 0))
        hits = int(ev.get("sampleHits") or 0)
        total = int(ev.get("samples") or 0)
        if hits:
            bits.append("样例 %d 条，其中 %d 条与原文逐字一致" % (total, hits))
        else:
            bits.append("样例 %d 条（手写改写，原文可依 %d 行）" % (total, int(ev.get("usable") or 0)))
        evidence = '<dt>依据</dt><dd class="evidence">%s</dd>' % esc(" · ".join(bits))
    keywords52 = ""
    _kw = row.get("keywords") or []
    if _kw:
        _chips = "".join(('<span class="kw%s"><b>%s</b> %d<i class="kwsc">%s</i></span>'
                          % (" kw-auto" if k.get("auto") else "", esc(str(k.get("term"))), int(k.get("count") or 0),
                             esc(" · ".join("%s %d" % (t, int(v)) for t, v in sorted((k.get("scenes") or {}).items(), key=lambda kv: -kv[1])))))
                         for k in _kw)
        _sample = next((str(k.get("sample") or "").strip() for k in _kw if str(k.get("sample") or "").strip()), "")
        _auto = any(k.get("auto") for k in _kw)
        _legend = ('<span class="kw-s">实线＝词表命中的世界观词；虚线＝台词里自动提的词</span>'
                   if _auto else '<span class="kw-s">这一排都是词表命中的世界观词</span>')
        # 第 74 轮：每个词挂最多两条实例句，行号可点回原文
        _rows74 = []
        for _k in _kw:
            for _ex in (_k.get("examples") or [])[:2]:
                _line = int(_ex.get("l") or 0)
                _text = str(_ex.get("t") or "").strip()
                if not _line or not _text:
                    continue
                _rows74.append('<li><span class="kwterm">%s</span>「%s」 %s</li>'
                               % (esc(str(_k.get("term"))), esc(_text),
                                  '<a class="cite kw-cite" href="lines.html?n=%s&l=%d">#L%d</a>'
                                  % (quote(str(row.get("name") or "")), _line, _line)))
        _proof74 = ('<div class="kp"><span class="sp-title">这些词各从哪句数出来（每词两条）</span><ul>%s</ul></div>'
                    % "".join(_rows74)) if _rows74 else ""
        keywords52 = ('<dt>她台词里的关键词</dt><dd class="keywords">%s%s%s%s</dd>'
                      % (_chips, ('<span class="kw-s">例：%s</span>' % esc(_sample)) if _sample else "", _legend, _proof74))
    elif str(row.get("keywordsNote") or "").strip():
        keywords52 = ('<dt>她台词里的关键词</dt><dd class="keywords">'
                      '<span class="kw-n">%s</span></dd>' % esc(row["keywordsNote"]))
    else:
        # 第 183 轮：空栏也要说话——不然读者分不清「她台词里就是没有」和「漏填」
        _u183 = int((row.get("evidence") or {}).get("usable") or 0)
        keywords52 = ('<dt>她台词里的关键词</dt><dd class="keywords">'
                      '<span class="kw-n">她可用的台词只有 %d 行，没有哪个主题词在台词里出现到两次以上'
                      '——这一栏空着不是漏填，是语料不够。</span></dd>' % _u183)
    # 第 71 轮：她台词里出现过的世界观专有名词（次数 + 一行解释，全部来自本作文本与通用设定）
    world = ""
    # 第 104 轮：先显示她独有的词，再显示全作通用的词
    _wt = sorted(row.get("worldterms") or [],
                 key=lambda t: (int(t.get("spread") or 49), -int(t.get("count") or 0)))
    if _wt:
        _wchips = "".join(
            '<span class="wt %s" title="%s"><b>%s</b> <i>%s</i> ×%d%s</span>'
            % (esc(str(t.get("kind") or "概念")), esc(str(t.get("gloss") or "")),
               esc(str(t.get("term"))), esc(str(t.get("kind") or "概念")), int(t.get("count") or 0),
               ('<span class="wts">独有</span>' if int(t.get("spread") or 0) == 1
                else '<span class="wts wts-all">%d 张通用</span>' % int(t.get("spread") or 0)))
            for t in _wt)
        _wlist = "".join('<li><b>%s</b> — %s</li>' % (esc(str(t.get("term"))), esc(str(t.get("gloss") or "")))
                         for t in _wt)
        world = ('<dt>她台词里的东西</dt><dd class="world">%s<ul class="list wg">%s</ul></dd>'
                 % (_wchips, _wlist))
    else:
        _u183w = int((row.get("evidence") or {}).get("usable") or 0)
        world = ('<dt>她台词里的东西</dt><dd class="world">'
                 '<span class="wt-n">她的 %d 行台词里，没有哪个世界观名词出现到两次以上'
                 '——这一栏空着不是漏填。</span></dd>' % _u183w)
    battle = ""
    if str(row.get("battle") or "").strip():
        battle = '<dt>战斗中的口气<span class="rd">解读</span></dt><dd class="battle">%s</dd>' % esc(row["battle"])
    community = ""
    _com = row["community"] or {}
    if _com and (_com.get("summary") or _com.get("notes") or _com.get("consensus")
                 or _com.get("dispute") or _com.get("mechanics")):
        _q195 = _com.get("quoted") or {}

        def _mk195(col, items):
            flags = list(_q195.get(col) or [])
            return "".join(_com_li(x, flags[i] if i < len(flags) else None)
                           for i, x in enumerate(items))

        cons = _mk195("consensus", _com.get("consensus") or [])
        disp = _mk195("dispute", _com.get("dispute") or [])
        # 第 188 轮：这些条目讲的是「怎么遇到她 / 怎么打 / 掉什么」，逐字可核但不是社区评价。
        # 原先混在「共识」里，读者点开「社区怎么看」看到的是攻略，所以单独成段。
        mech_li = _mk195("mechanics", _com.get("mechanics") or [])
        notes = "".join("<li>%s</li>" % esc(x) for x in _com.get("notes") or [])
        srcs = "".join(' <a href="%s" target="_blank" rel="noreferrer noopener">[来源 %d]</a>'
                       % (esc(u), i + 1) for i, u in enumerate(_com.get("sources") or []))
        cd = ''
        if cons or disp:
            # 第 85 轮：wiki 档可能只有共识、没有分歧——空的分歧标题不许出现，
            # 否则页面上会挂一个「分歧」下面却空空如也。
            cd = ('<dd class="cd"><span class="cd-h">共识</span><ul class="list">%s</ul>%s</dd>'
                  % (cons, ('<span class="cd-h">分歧</span><ul class="list">%s</ul>' % disp) if disp else ''))
        # 第 84 轮：观察笔记单独成段并带小标题，否则它紧跟在「分歧」条目后面、
        # 没有标签，读起来像是分歧的一部分（第 83 轮截图暴露）。
        notes_html = ('<dd class="nt"><span class="cd-h">补记</span><ul class="list">%s</ul></dd>'
                      % notes) if notes else ''
        mech_html = ('<dd class="mc"><span class="cd-h">玩法记录</span>'
                     '<span class="mc-n">怎么遇到她、怎么打、掉什么（不是评价）</span>'
                     '<ul class="list">%s</ul></dd>' % mech_li) if mech_li else ''
        # 第 70 轮：社区侧自证——先挂 status 徽标，末尾写「依据 / 查过」
        _badge = {"sourced": ("有词条来源", "ok"),
                  "wiki": ("有词条来源·无争议记录", "wiki"),
                  "video": ("只有人物志", "vid"),
                  "inferred": ("无来源·按台词与设定读", "raw")}
        _txt, _cls = _badge.get(_com.get("status"), _badge["inferred"])
        _basis = "、".join(_com.get("basis") or []) or "台词"
        _titles = "、".join((_com.get("checkedTitles") or [])[:4]) or "—"
        basis_html = ('<dd class="basis">依据：%s · 查过：%s</dd>'
                      % (esc(_basis), esc(_titles)))
        community = ('<dl class="community"><dt>社区怎么看<span class="cb %s">%s</span></dt>'
                     '<dd>%s%s</dd>%s%s%s%s</dl>'
                     % (_cls, esc(_txt), esc(_com.get("summary") or ""), srcs,
                        cd, mech_html, notes_html, basis_html))
    # 第 51 轮：人物志视频作为「社区侧有人做过这一集」的机械证据，与可引文字来源分开显示
    for _v in (_com.get("videos") or []):
        _line = ('<dd class="vidlink"><span class="vid-h">人物志 第 %s 集</span>'
                 ' <a href="%s" target="_blank" rel="noreferrer noopener">%s</a></dd>'
                 % (esc(str(_v.get("episode"))), esc(str(_v.get("url") or "")), esc(str(_v.get("title") or "视频"))))
        if community:
            community = community.replace("</dl>", _line + "</dl>")
        else:
            community = '<dl class="community video"><dt>社区怎么看</dt>%s</dl>' % _line
    checked = "、".join(_com.get("checked") or []) or "moegirl / 贴吧 / 百科"
    if _com.get("status") == "inferred" and community:
        community = community.replace(
            "</dl>",
            '<dd class="none">全文没有可引用的社区词条——查过哪些标题见上面「依据」一行；'
            '这段解读是按游戏文本与解包语料推的。</dd></dl>')
    if _com.get("status") == "video":
        community = community.replace(
            "</dl>",
            '<dd class="none">没有可引用的文字来源，但有人做过这一集人物志——点上面的链接可以直接看。</dd></dl>')
    if not community and _com.get("status") == "inferred":
        community = ('<dl class="community inferred"><dt>社区怎么看</dt>'
                     '<dd class="none">还没有检索到可引用的社区资料（查过 %s，没有独立词条，或只查到同名的别人）。'
                     '这一张的身份、来历与台词只依据游戏文本与解包语料。</dd></dl>' % esc(checked))
    # 第 88 轮：把「查过哪几个站、各自结果」逐条写出来——结论要能被复核，
    # 不许只留一句模糊的「没有检索到」。
    _srch = [x for x in (_com.get("searched") or []) if isinstance(x, dict) and x.get("site")]
    if _srch:
        rows = "".join('<li><b>%s</b> · %s → %s</li>'
                       % (esc(str(x.get("site") or "")), esc(str(x.get("tried") or "")),
                          esc(str(x.get("result") or ""))) for x in _srch)
        srch_html = ('<dd class="srch"><span class="cd-h">查过哪些站</span>'
                     '<ul class="list">%s</ul></dd>' % rows)
        if community.endswith("</dd></dl>"):
            community = community[:-len("</dd></dl>")] + srch_html + "</dl>"
        else:
            community = ('<dl class="community"><dt>社区怎么看</dt>%s</dl>' % srch_html)

    search = " ".join([row["name"], row["sheet"], row["title"], row["identity"], row["story"],
                       row["core"], row["voice"], " ".join(str(h) for h in row["habits"]),
                       " ".join(str(a) for a in (row.get("aliases") or [])),
                       str(row.get("nameRule") or ""),
                       " ".join(str(t.get("term") if isinstance(t, dict) else t)
                                for t in (row.get("worldterms") or []))]).lower()
    # 第 101 轮：把「这张卡里有几处逐字引文、几处解读」数出来，写在卡头下方
    def _evcount(html, row):
        cites = html.count('class="cite')
        rd = html.count('class="rd"')
        srch = html.count('class="srch"')
        _com = row.get("community") or {}
        srch_n = len(_com.get("searched") or [])
        parts = []
        if cites:
            parts.append("引文 %d 条" % cites)
        if rd:
            parts.append("解读 %d 处" % rd)
        if srch:
            parts.append("附检索清单 · 已查过 %d 站" % srch_n)
        _lines = int(row.get("lines") or 0)
        if cites and _lines:
            parts.append("每 10 行 %.1f 处" % (10.0 * cites / _lines))
        if 0 < _lines < 20:
            parts.append("语料上限 %d 行" % _lines)
        if not parts:
            return '<div class="evc evc-none">这张卡没有逐字引文，全部按设定与关系推</div>'
        return '<div class="evc">%s</div>' % " · ".join(parts)

    _ww = _weak_why(row) if str(row.get("ev_top") or "") in ("E1", "E0") else []
    weak_tokens = "|".join("%s:%s" % (k, v) for _t, (k, v) in _ww)
    weak_html = ('<div class="weakwhy">弱在哪 · %s</div>' % esc(" ▸ ".join(t for t, _kv in _ww))) if _ww else ""
    _html = """
<article class="card" data-tier="{tier_key}" data-ev="{ev_top}" data-weak="{weak_tokens}" data-q="{q}" data-cap="{cap}" data-scenes="{scenes_attr}" data-status="{com_status}" data-rel="{rel_class}" data-quote="{quote_class}" data-rank="{rank}">
  <div class="head">
    {face}
    <div>
      <div class="name">{name}</div>
      <div class="sheet">{sheet}</div>
      <div class="title">{title}</div>
      {aliases}{namerule}
    </div>
  </div>
  <div class="meta">
    <span class="tag">{tier}</span>{conf}{lines}{scenes}{ref}
  </div>{evcount}{weakwhy}
  <dl>
    {identity}{identitybasis}{story}{storynote}{storybasis}
    <dt>内核<span class="rd">解读</span></dt><dd>{core}{corebasis}</dd>
    {wants}{relations}
    <dt>台词里被谁提到</dt>
    {mentions}{graze}
    <dt>说话方式</dt><dd>{voice}</dd>{voicestyle}{voiceq}
    {habits}
    <dt>怎么称呼我</dt><dd>{toUser}{touserbasis}</dd>
    <dt>不会做的事</dt><dd>{taboo}{taboobasis}</dd>
    {samples}{extra}{battle}{battlebasis}{world}{evidence}{keywords52}
  </dl>
  {community}
</article>""".format(
        tier_key=esc(row["tier"]), q=esc(search), face=face_html, name=esc(row["name"]),
        ev_top=esc(row.get("ev_top") or "E0"), cap=esc(row.get("cap") or "full"), weak_tokens=esc(weak_tokens), weakwhy=weak_html,
        evcount=row.get("evcount_html") or "",
        scenes_attr=esc("|".join(row.get("scenes") or [])),
        rank=row.get("rank", 1),
        quote_class=esc(row.get("quote_class") or "none"),
        rel_class=esc(row.get("rel_class") or "setup"),
        com_status=esc(((row.get("community") or {}).get("status") or "inferred")),
        sheet=esc(row["sheet"]), title=esc(row["title"]), tier=esc(tier), conf=conf_html,
        graze=_graze_html(row),
        aliases=('<div class="alias">别名：%s</div>' % esc("、".join(row.get("aliases") or [])) if row.get("aliases") else ""),
        namerule=('<div class="namerule">名字取法：%s</div>' % esc(str(row.get("nameRule") or "")) if row.get("nameRule") else ""),
        lines=lines_html, scenes=scene_html, ref=ref_html,
        identity=block("身份与职能", row["identity"], rd=True), story=block("来历与处境", row["story"]), storybasis=story_basis_html(row), storynote=story_note_html(row),
        core=esc(row["core"]), wants=wants, relations=relations, voice=esc(row["voice"]),

        corebasis=core_basis_html(row),
            touserbasis=to_user_basis_html(row),
            taboobasis=taboo_basis_html(row),
        voiceq=_voice_quotes_html(row),
        voicestyle=_style_html(row),
        habits=habits, toUser=esc(row["toUser"]), taboo=esc(row["taboo"]), samples=samples, extra=extra, identitybasis=_ibt_html(), battlebasis=_bbt_html(), battle=battle, world=world, evidence=evidence,
        keywords52=keywords52,
        mentions=mentions_html, community=community)
    # 第 101 轮：数出这张卡里实际渲染了几处逐字引文 / 解读，写在卡头徽标行下方
    return _html.replace("  <dl>", _evcount(_html, row) + "\n  <dl>", 1)


def render_orphans(orphans):
    if not orphans:
        return ""
    items = []
    for item in orphans:
        if not isinstance(item, dict):
            continue
        items.append('<li>人物志 %s · %s —— <a href="%s" target="_blank" rel="noreferrer noopener">视频</a></li>'
                     % (esc(item.get("episode")), esc(item.get("label") or item.get("title") or ""),
                        esc(item.get("url", "#"))))
    return """
<h2 style="font-size:15px;color:var(--head);margin:30px 0 8px;letter-spacing:.06em;">
  有视频、但没有头像的角色（只作参考，不能选）</h2>
<ul class="samples" style="font-size:12.5px;">%s</ul>""" % "".join(items)


# 关系对齐的页面汇总（与 assets/personas/index.json 对账，由 check_data.mjs 守住）
def tie131_counts():
    """第 144 轮：徽标数字改为从数据现算，不再手写（关系条数一变就会过期）。"""
    data = json.load(io.open(os.path.join(BASE, "assets", "personas", "index.json"), encoding="utf-8"))
    rel = [x for c in data.values() for x in (c.get("relations") or [])]
    return {"all": len(rel),
            "over": sum(1 for x in rel if (x.get("tieAlign") or {}).get("kind") == "overclaim"),
            "under": sum(1 for x in rel if (x.get("tieAlign") or {}).get("kind") == "underclaim"),
            "e1": sum(1 for x in rel if str((x.get("evidence") or {}).get("level") or "") == "E1")}

TIE131 = {"all": 0, "over": 0, "under": 0, "e1": 0}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()
    global TIE131
    TIE131 = tie131_counts()
    rows, orphans = build_rows()
    cards = "".join(render_card(r) for r in rows)
    by_tier = {}
    scene_count = {}
    for r in rows:
        by_tier[r["tier"]] = by_tier.get(r["tier"], 0) + 1
        for t in r.get("scenes") or []:
            scene_count[t] = scene_count.get(t, 0) + 1
    rel_spoken = sum(1 for r in rows if r.get("rel_class") == "spoken")
    rel_comention = sum(1 for r in rows if r.get("rel_class") == "comention")
    rel_setup = sum(1 for r in rows if r.get("rel_class") == "setup")
    q_quoted = sum(1 for r in rows if r.get("quote_class") == "quoted")
    q_hidden = sum(1 for r in rows if r.get("quote_class") == "quoted-hidden")
    q_none = sum(1 for r in rows if r.get("quote_class") == "none")
    scene_buttons = "".join(
        '<button data-scene="%s">%s <b>%d</b></button>' % (esc(t), esc(t), n)
        for t, n in sorted(scene_count.items(), key=lambda kv: (-kv[1], kv[0])))

    doc = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>人设卡总览 · dsh-blacksouls</title>
<style>%s.alias, .namerule { font-size: 12px; color: #8a7a63; margin-top: 4px; }
.namerule { color: #6d6252; }
</style>
</head><body>

<h1>人设卡总览</h1>
<div class="sub tie131">关系对齐：<b>__TIE131_ALL__</b> 条全部与证据强度一致（说过头 __TIE131_OVER__ · 写轻了 __TIE131_UNDER__）· 其中 <b>__TIE131_E1__</b> 条只有设定层证据（E1），待补台词见 <code>docs/tie_pending.md</code></div>
<div class="sub">%d 位角色（主要 %d / 次要 %d / 敌人 %d）· 样例逐字可回原文 %d 张 · 数据来自
  <code>assets/personas/index.json</code>，头像来自 <code>assets/faces/</code>。
  这一页只陈列卡片本身，不参与运行时。</div>
<div class="bar">
  <input type="search" id="q" placeholder="搜索名字 / 身份 / 口吻 / 口癖…" autocomplete="off">
  <button data-tier="all" aria-pressed="true">全部</button>
  <button data-tier="main" aria-pressed="false">主要</button>
  <button data-tier="sub" aria-pressed="false">次要</button>
  <button data-tier="foe" aria-pressed="false">敌人</button>
  <span class="count" id="count"></span>
</div>
<div class="bar scenes" id="scenes">
  <span class="bar-label">按场景</span>
  <button data-scene="all" aria-pressed="true">全部</button>%s
</div>
<div class="bar srcs" id="srcs">
  <span class="bar-label">按来源</span>
  <button data-status="all" aria-pressed="true">全部</button>
  <button data-status="sourced">有社区来源 <b>%d</b></button>
  <button data-status="inferred">无来源（推演） <b>%d</b></button>
</div>
<div class="bar rels" id="rels">
  <span class="bar-label">按关系</span>
  <button data-rel="all" aria-pressed="true">全部</button>
  <button data-rel="spoken">有台词往来 <b>%d</b></button>
  <button data-rel="comention">只有共提 <b>%d</b></button>
  <button data-rel="setup">仅设定 <b>%d</b></button>
</div>
<div class="bar quotes" id="quotes">
  <span class="bar-label">按原话</span>
  <button data-quote="all" aria-pressed="true">全部</button>
  <button data-quote="quoted">有原话+上下文 <b>%d</b></button>
  <button data-quote="quoted-hidden">有原话·上下文隐去 <b>%d</b></button>
  <button data-quote="none">无原话 <b>%d</b></button>
</div>
<div class="bar evs" id="evs">
  <span class="bar-label">按证据</span>
  <button data-ev="all" aria-pressed="true">全部</button>
  <button data-ev="strong">强（E4/E3） <b>%d</b></button>
  <button data-ev="mid">中（E2） <b>%d</b></button>
  <button data-ev="weak">弱（E1/零证据） <b>%d</b></button>
</div>
<div class="bar caps" id="caps">
  <span class="bar-label">语料</span>
  <button data-cap="all" aria-pressed="true">全部</button>
  <button data-cap="capped">贴着语料上限 <b>%d</b></button>
</div>
<div class="bar sortbar" id="sortbar">
  <span class="bar-label">排序</span>
  <button data-sort="default" aria-pressed="true">默认（按名录）</button>
  <button data-sort="rank">证据优先</button>
  <span class="note inline">证据优先＝先放能引出原话+上下文的卡，再放有来源的，最后是只剩留白的</span>
</div>
<div class="grid" id="grid">%s</div>%s
%s
%s
%s

<div class="footer">
  带「解读」小标的段落是从台词与社区材料读出来的判断，段落里没有逐字原文；带 <code>#L</code> 的链接可直接跳到那句台词。<br>
口吻与口头用语是人设卡的<b>文本约束</b>，只在「点评浮窗」里生效（<code>POST /api/v1/recap</code> 的
  <code>recapSystemText()</code>）；主会话的回答不使用这些设定。<br>
「口头用语」这一栏的每一条都能在她的台词里逐字找到；找不到出处的说话习惯写在「口吻」里，不混进这一栏。<br>
  台词样例取自游戏内脚本抽取的语料，<code>台词 N 行</code> 是该角色在语料里的可用行数。<br>
  置信度：有据可依 = 官方/汉化文本或人物志可核对；推演 = 依据不足、按性格轮廓补写。
</div>
<script>
(function(){
  var grid=document.getElementById('grid'), count=document.getElementById('count');
  var input=document.getElementById('q'), buttons=[].slice.call(document.querySelectorAll('button[data-tier]'));
  var sceneButtons=[].slice.call(document.querySelectorAll('button[data-scene]'));
  var relButtons=[].slice.call(document.querySelectorAll('button[data-rel]'));
  var quoteButtons=[].slice.call(document.querySelectorAll('button[data-quote]'));
  var tier='all', scene='all', status='all', rel='all', quote='all', ev='all';
  var evButtons=[].slice.call(document.querySelectorAll('button[data-ev]'));
  var statusButtons=[].slice.call(document.querySelectorAll('button[data-status]'));
  var sortMode='default';
  var sortButtons=[].slice.call(document.querySelectorAll('button[data-sort]'));
  function applySort(){
    var cards=[].slice.call(document.querySelectorAll('.grid .card'));
    cards.forEach(function (card){
      var rk=parseInt(card.getAttribute('data-rank')||'1',10);
      if(sortMode==='rank'){ card.style.order=String(20-rk); } else { card.style.order=''; }
    });
    sortButtons.forEach(function(b){
      var on=b.getAttribute('data-sort')===sortMode;
      b.setAttribute('aria-pressed', on ? 'true':'false');
      b.classList.toggle('on', on);
    });
  }
  sortButtons.forEach(function(b){
    b.addEventListener('click', function(){ sortMode=b.getAttribute('data-sort')||'default'; applySort(); });
  });

  function apply(){
    var q=(input.value||'').trim().toLowerCase(), shown=0;
    [].slice.call(grid.children).forEach(function(card){
      var okTier = tier==='all' || card.getAttribute('data-tier')===tier;
      var okQ = !q || (card.getAttribute('data-q')||'').indexOf(q)>=0;
      var tags=(card.getAttribute('data-scenes')||'').split('|');
      var okScene = scene==='all' || tags.indexOf(scene)>=0;
      var cs = card.getAttribute('data-status') || 'inferred';
      var okStatus = status==='all' || cs===status;
      var cr = card.getAttribute('data-rel') || 'setup';
      var okRel = rel==='all' || cr===rel;
      var cq = card.getAttribute('data-quote') || 'none';
      var okQuote = quote==='all' || cq===quote;
      var cev = card.getAttribute('data-ev') || 'E0';
      var okEv = ev==='all' ? true
        : ev==='strong' ? (cev==='E4' || cev==='E3')
        : ev==='mid' ? (cev==='E2')
        : (cev==='E1' || cev==='E0');
      var on = okTier && okQ && okScene && okStatus && okRel && okQuote && okEv;
      card.classList.toggle('hidden', !on);
      if(on) shown++;
    });
    count.textContent = '显示 '+shown+' / '+grid.children.length;
    applySort();
    grid.classList.toggle('one', shown === 1);
  }
  evButtons.forEach(function(b){
    b.addEventListener('click', function(){
      ev=b.getAttribute('data-ev')||'all';
      evButtons.forEach(function(x){ x.setAttribute('aria-pressed', String(x===b)); x.classList.toggle('on', x===b); });
      apply();
    });
  });
  input.addEventListener('input', apply);
  buttons.forEach(function(b){ b.addEventListener('click', function(){
    tier=b.getAttribute('data-tier');
    buttons.forEach(function(x){ x.setAttribute('aria-pressed', String(x===b)); });
    apply();
  });});
  sceneButtons.forEach(function(b){ b.addEventListener('click', function(){
    scene=b.getAttribute('data-scene');
    sceneButtons.forEach(function(x){ x.setAttribute('aria-pressed', String(x===b)); });
    apply();
  });});
  statusButtons.forEach(function(b){ b.addEventListener('click', function(){
    status=b.getAttribute('data-status');
    statusButtons.forEach(function(x){ x.setAttribute('aria-pressed', String(x===b)); });
    apply();
  });});
  relButtons.forEach(function(b){ b.addEventListener('click', function(){
    rel=b.getAttribute('data-rel');
    relButtons.forEach(function(x){ x.setAttribute('aria-pressed', String(x===b)); });
    apply();
  });});
  /* 深链接：personas.html?only=渡渡 直接筛到那张卡（分享/截图用） */
  var only='', wantScene='';
  try {
    var qs=new URLSearchParams(location.search);
    only=(qs.get('only')||'').trim();
    wantScene=(qs.get('scene')||'').trim();
  } catch (e) { only=''; wantScene=''; }
  if (wantScene) {
    var hitBtn=sceneButtons.filter(function(b){ return b.getAttribute('data-scene')===wantScene; })[0];
    if (hitBtn) { hitBtn.click(); }
  }
  var wantRel='';
  try { wantRel=(new URLSearchParams(location.search).get('rel')||'').trim(); } catch (e) { wantRel=''; }
  if (wantRel) {
    var relHit=relButtons.filter(function(b){ return b.getAttribute('data-rel')===wantRel; })[0];
    if (relHit) { relHit.click(); }
  }
  if (only) { input.value=only; }
  apply();
  if (only) {
    var hit=[].slice.call(grid.children).filter(function(card){
      return !card.classList.contains('hidden');
    })[0];
    if (hit) { hit.scrollIntoView({block:'start'}); hit.setAttribute('data-focus','1'); }
  }
})();
</script>
</body></html>""" % (CSS, len(rows), by_tier.get("main", 0), by_tier.get("sub", 0),
                       by_tier.get("foe", 0), sum(1 for r in rows if int((r.get("evidence") or {}).get("sampleHits") or 0) > 0),
        scene_buttons,
                       sum(1 for r in rows if ((r.get("community") or {}).get("sources") or [])),
                       sum(1 for r in rows if not ((r.get("community") or {}).get("sources") or [])),
                       rel_spoken, rel_comention, rel_setup,
                       q_quoted, q_hidden, q_none,
                       _ev_counts(rows)["n_strong"], _ev_counts(rows)["n_mid"], _ev_counts(rows)["n_weak"],
                       _ev_counts(rows)["n_capped"],
                       cards, render_orphans(orphans), render_relation_map(rows), render_weak_section(rows), render_zero_section(rows))
    print("rows=%d orphans=%d bytes=%d" % (len(rows), len(orphans), len(doc.encode("utf-8"))))
    if args.dry:
        return
    doc = doc.replace("\\$", "")  # Ruby 控制码残留，别让它在页面上露出来
    with io.open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        doc = doc.replace("__TIE131_ALL__", str(TIE131["all"])).replace("__TIE131_OVER__", str(TIE131["over"])).replace("__TIE131_UNDER__", str(TIE131["under"])).replace("__TIE131_E1__", str(TIE131["e1"]))
        fh.write(doc)
    print("wrote", OUT)


if __name__ == "__main__":
    main()

