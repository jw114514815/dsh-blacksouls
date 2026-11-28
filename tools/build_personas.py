# -*- coding: utf-8 -*-
"""把 personas_src.json（人工底稿）+ 台词档 合成 assets/personas/index.json 与 docs/personas.md。

用法：py build_personas.py [--src FILE] [--lines DIR] [--roster FILE] [--out-dir DIR] [--doc FILE]
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textsan as TS

try:
    import lines_core as LC
except Exception:  # 行号真源不在时退化为 None
    LC = None

has_banned = TS.has_banned
looks_suggestive = TS.looks_suggestive

DEFAULT_SRC = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\tools\personas_src.json"
DEFAULT_LINES = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
DEFAULT_ROSTER = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\tools\faces_roster.json"
DEFAULT_OUT = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\assets\personas"
DEFAULT_DOC = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\docs\personas.md"

HEAD = re.compile(r"^---\s*$(.*?)^---\s*$", re.S | re.M)
CTRL = re.compile(r"\\[a-zA-Z]+\[[0-9]*\]|\\[.!|<>{}^]")
# 乱码特征：Shift-JIS/UTF-8 互读后常见的字
MOJI = re.compile(r"[縺繝繧譁蜿郢髢吝｣ｺ蝣ｴ]")
CJK = re.compile(r"[\u4e00-\u9fff\u3040-\u30ff]")

# ── 第 195 轮：三栏条目是「照抄词条」还是「我们的归纳」，拿语料判，不数繁体字 ──
# 第 190 轮的判据是「GB2312 编不出的汉字 >= 3 个就算原文」，两个方向都会错：
# 只抄了半句、繁体只剩两个字的是原文却漏标（崔德尔／希夏／母亲爱丽丝／海因 4 条），
# 而我们自己用繁体写的归纳会被误标成原文（比尔／赫伊尔 2 条）。改成拿
# tools/_reko_sections.json 的 lines 逐字核：剥空白与标点后能在语料里找到 = 原文条
# （一个字都不转，挂了标就是要人能拿去词条里核对），找不到 = 归纳条（必须写简体）。
# 判定结果写进 index 的 community.quoted，页面的「原文」标与第 195 轮闸门都读它。
QUOTE_PUNC = u" \u3000,，.。;；:：!！?？、·・~～…‥「」『』()（）[]【】<>《》\"'“”‘’-—ー"
REKO_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_reko_sections.json")
COLS195 = ("consensus", "dispute", "mechanics")
# 第 198 轮：语料是用 wiki 的中文标题当键的，有两处对不上卡名。
# 「罗莉娜」是 harvest_reko.py 里给心脏女王写的中文键（wiki 标题是「心臟女王羅麗娜」），
# 卡名却是「罗丽娜」；不接这一层，女王的三栏条目就只能靠全库回退命中，
# 「本卡逐字命中」与「跨卡命中」分不开（第 195 轮的分类账会少算本卡 3 条）。
# 另一头「普利凯特」第 203 轮起有了自己的卡（第 50 张），映射改成同名；
# 以前登记成空值是因为 49 张卡里没有对应角色，别让它变成假命中。
REKO_KEY_198 = {"罗莉娜": "罗丽娜", "普利凯特": "普利凯特"}
_REKO_CACHE = {}


def norm_quote(text):
    return "".join(ch for ch in str(text) if ch not in QUOTE_PUNC)


def reko_lines():
    """(按卡的正规化行表, 全库行表)；语料缺失时返回 ({}, [])。"""
    if "per_card" in _REKO_CACHE:
        return _REKO_CACHE["per_card"], _REKO_CACHE["all"]
    per_card, allx = {}, []
    try:
        with io.open(REKO_PATH, encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception:
        data = {}
    for key, val in (data or {}).items():
        if not isinstance(val, dict):
            continue
        lines = [norm_quote(x) for x in (val.get("lines") or []) if str(x).strip()]
        card = REKO_KEY_198.get(key, key)
        if card:
            per_card.setdefault(card, []).extend(lines)
        allx.extend(lines)
    _REKO_CACHE["per_card"] = per_card
    _REKO_CACHE["all"] = allx
    return per_card, allx


def quoted_flags(name, items):
    """每条三栏条目：能不能在抓到的词条里逐字找到（本卡的优先，退到全库）。"""
    per_card, allx = reko_lines()
    own = per_card.get(name) or []
    flags = []
    for item in items:
        n = norm_quote(item)
        flags.append(bool(n) and (any(n in line for line in own) or any(n in line for line in allx)))
    return flags



META_PREFIX = re.compile(r"^(?:`[^`]*`\s*)+")
BRACKET = re.compile(r"^[\u300c\u300e]+|[\u300d\u300f]+$")

# 台词样例里不许出现色情词汇；维多利亚与三月兔（赫伊尔）是用户指定豁免。
# 敏感词表、豁免名单、暗示判定都来自 tools/textsan.py（唯一真源）。
# 以前每个脚本各抄一份，改一处漏两处；2026-11-26 起统一到那里。
BANNED = TS.BANNED
ALLOW_ADULT = TS.ALLOW_ADULT
MOAN = TS.MOAN
has_banned = TS.has_banned
looks_suggestive = TS.looks_suggestive
is_erotic = TS.is_erotic
has_hard = TS.has_hard


# 别名：台词里别人提起她时用的另一个说法（只收台词里真的出现过的叫法）
# 第 25 轮：共话题 —— 只认世界观里的具体名词，避免「什么/不是」这类噪音
# 第 26 轮：阵营/体系标签 —— 用来核对「同为……之一」这类说法是否两边都成立
LABELS = ["四大噩梦", "茶会", "红城", "白之城", "白之地下街", "处刑", "图书馆", "混沌迷宫",
          "舞台", "童话", "不死者", "梦灵", "狂灵", "誓约", "魔女", "骑士团"]

# 第 30 轮：童话对应（只收「卡面文字里真写了」的对应关系，靠出现在双方卡面来判定）
TALES = [
    "爱丽丝梦游仙境", "镜中奇遇", "爱丽丝", "小红帽", "白雪公主", "灰姑娘", "睡美人",
    "绿野仙踪", "胡桃夹子", "青鸟", "金鹅", "狮与独角兽", "纸牌", "红心女王", "柴郡猫",
    "疯帽匠", "三月兔", "假海龟", "蛋头先生", "特威德", "茶会", "童话",
]

TOPICS = [
    "茶会", "帽子", "爱丽丝", "童话", "迷宫", "白之城", "白之地下街", "誓约", "灵魂", "sen",
    "梦境", "梦灵", "狂灵", "噩梦", "王", "女王", "骑士", "公主", "魔女", "猎手",
    "血", "刀", "剑", "火", "钟", "月", "兔子", "猫", "老鼠", "鸟", "蛇", "龙",
    "图书馆", "舞台", "剧院", "车站", "房间", "钥匙", "门", "灰烬", "不死者",
]

ALIASES = {
    "爱丽丝·利德尔": [],
    "渡渡": ["瓦尔佛格尔", "笨鸟"],
    # 第 157 轮：台词里写「伊迪丝」（丝），档案名用「伊迪斯」（斯），不接上就永远数不出来
    "伊迪斯（三女）": ["伊迪丝"],
    "罗莉娜（长女）": ["罗丽娜姐姐"],
}

# 第 158 轮：需要带护栏的别名只参与计数，不进展示与搜索串
ALIAS_PATTERNS = {
    "爱丽丝·利德尔": ["(?<![妹母儿女])(?<!人偶)爱丽丝(?!·利德尔)"],
}



def shared_naming(a, b):
    """第 27 轮：两个名字共享的实义片段（≥3 字）。「同名」是可核对的事实，不是推断。"""
    def strip(x):
        x = re.sub(r"[（(].*?[）)]", "", str(x))
        return re.sub(r"[\\s·・/]+", "", x)
    sa, sb = strip(a), strip(b)
    if not sa or not sb:
        return ""
    if sa in sb:
        return sa
    if sb in sa:
        return sb
    best = ""
    for i2 in range(len(sa)):
        for j2 in range(i2 + 3, len(sa) + 1):
            piece = sa[i2:j2]
            if piece in sb and len(piece) > len(best):
                best = piece
    return best


_VIDEO_INDEX = None


def video_index():
    """人物志视频索引：{角色名: {episode, title, url}}，来自 assets/personas/refs.json。

    这是「社区侧有人专门做过这一集」的机械证据，和 community.sources（可引用的文字来源）
    分开记：视频能看，但不等于我能引用其中的分析结论。
    """
    global _VIDEO_INDEX
    if _VIDEO_INDEX is not None:
        return _VIDEO_INDEX
    out = {}
    path = os.path.join(os.path.dirname(DEFAULT_OUT), "personas", "refs.json")
    try:
        raw = json.loads(io.open(path, encoding="utf-8").read())
    except Exception as error:                      # 不静默：索引坏了要看得见
        print("WARN video_index: %s (%s)" % (path, error))
        _VIDEO_INDEX = {}
        return _VIDEO_INDEX
    for name, ref in (raw.get("refs") or {}).items():
        ep = ref.get("episode")
        url = str(ref.get("url") or "")
        if isinstance(ep, int) and ep >= 1 and url.startswith("https://"):
            out[str(name)] = {"episode": ep, "title": str(ref.get("title") or ""), "url": url}
    _VIDEO_INDEX = out
    return out


def first_mention_line(text, target, owner=None, limit=48):
    """第 82 轮：在 owner 的台词档里找第一次提到 target 的「行号 + 那一行正文」。

    行号**直接来自 tools/lines_core.py 的 rows(owner)**，不自己数——之前用 text 自己的
    行号（text 已去掉 front matter）会整体偏几行，闸门当场抓到这件事。
    """
    if not owner or LC is None:
        return None
    needle = [str(target)]
    pats = []
    for extra in list(ALIASES.get(str(target), [])) + list(ALIAS_PATTERNS.get(str(target), [])):
        if not extra:
            continue
        if str(extra).startswith("(?"):
            pats.append(str(extra))          # 第 158 轮：护栏别名只用于匹配，不进 needle 字面量
        elif extra not in needle:
            needle.append(extra)
    META = ("--", "name:", "sheet:", "tags:", "lines:")
    for idx, (body, redacted) in enumerate(LC.rows(owner), start=1):
        if redacted:
            continue          # 过不了闸的句子不进「擦肩而过」，页面上它只会显示成遮蔽标记
        body = str(body or "").strip()
        if not body or body.startswith(META):
            continue          # 第 159 轮：档案头（--/name:/sheet:/tags:/lines:）不是台词
        if any(n in body for n in needle) or any(re.search(pt, body) for pt in pats):
            return (idx, body[:limit])
    return None


def count_name(text, name, names):
    """数某段文本里提到了多少个「name」——正名 + 别名。"""
    if not text:
        return 0
    total = text.count(name)
    for alias in list(ALIASES.get(name, [])) + list(ALIAS_PATTERNS.get(name, [])):
        if alias.startswith("(?"):
            total += len(re.findall(alias, text))
        else:
            total += text.count(alias)
    return total


def strip_meta(text):
    """去掉 `xxx` 形式的来源标注与「「」」包裹。"""
    text = META_PREFIX.sub("", text)
    text = text.replace("\u300c\u300c", "\u300c").replace("\u300d\u300d", "\u300d")
    text = BRACKET.sub("", text.strip())
    return text.strip()


def read_lines(path, allow_adult=False):
    raw = io.open(path, encoding="utf-8").read()
    m = HEAD.search(raw)
    body = raw[m.end():] if m else raw
    items = []
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith("- "):
            continue
        text = re.sub(r"^`[^`]+`\s*", "", line[2:].strip())
        text = CTRL.sub("", strip_meta(text)).strip()
        if not text or MOJI.search(text):
            continue
        if not allow_adult and (has_banned(text) or looks_suggestive(text)):
            continue
        if len(CJK.findall(text)) < 2:
            continue
        if len(text) > 70:
            continue
        items.append(text)
    return list(dict.fromkeys(items))


SCENE_TAG = re.compile(r"^`([^`]{1,12})`")


def read_scenes(path):
    """台词档里的场景标签：front matter 的 tags 与逐行 `标签` 计数，按出现次数降序。"""
    if not os.path.exists(path):
        return []
    raw = io.open(path, encoding="utf-8").read()
    counts, order = {}, []
    m = HEAD.search(raw)
    body = raw[m.end():] if m else raw
    if m:
        for tag in re.findall(r"tags:\s*\[([^\]]*)\]", m.group(1)):
            for one in tag.split(","):
                one = one.strip()
                if one:
                    counts[one] = counts.get(one, 0)
                    if one not in order:
                        order.append(one)
    for line in body.splitlines():
        hit = SCENE_TAG.match(line.strip()[2:] if line.strip().startswith("- ") else "")
        if not hit:
            continue
        tag = hit.group(1).strip()
        if not tag or " " in tag:
            continue
        counts[tag] = counts.get(tag, 0) + 1
        if tag not in order:
            order.append(tag)
    ranked = sorted(order, key=lambda t: (-counts.get(t, 0), order.index(t)))
    return ranked[:6]


def pick_samples(items, repeated, allow_adult=False, pool=None):
    """pool 可由调用方预先算好传入（第 191 轮：sampleNote 里的「候选池 N 行」要同一个数）。"""
    picks = []
    for phrase, _count in repeated:
        clean = CTRL.sub("", phrase).strip()
        if 4 <= len(clean) <= 30 and not MOJI.search(clean) and clean in "".join(items) and (allow_adult or not (has_banned(clean) or looks_suggestive(clean))):
            picks.append(clean)
        if len(picks) >= 1:
            break

    if pool is None:
        pool = [x for x in items if 8 <= len(x) <= 34]
        if not allow_adult:
            pool = [x for x in pool if not (has_banned(x) or looks_suggestive(x))]
        if not pool:
            pool = items[:]
    if pool:
        mid = pool[len(pool) // 3]
        if mid not in picks:
            picks.append(mid)
    for cand in sorted(pool, key=len, reverse=True)[:6]:
        if cand not in picks:
            picks.append(cand)
        if len(picks) >= 3:
            break
    return picks[:3]


def mentioned_keywords(name, texts, names, limit=3):
    """别人提到她时常伴随的词：只在「包含她名字（或别名）」的行里数 TOPICS 词。"""
    hits = {n: [] for n in names if n != name}
    terms = {}
    for other, text in texts.items():
        if other in (name, "旁白", "_其他角色"):
            continue
        for raw in text.splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if re.match(r"^[A-Za-z_][A-Za-z0-9_]*\s*:", line):
                continue
            body = line[2:] if line.startswith("- ") else line
            body = re.sub(r"`[^`]*`", "", body).strip()
            if not body or len(body) < 6 or len(body) > 90:
                continue
            if not count_name(body, name, names):
                continue
            if has_banned(body) or looks_suggestive(body) or is_erotic(body):
                continue
            for term in TOPICS:
                if any(term in known for known in names):
                    continue
                if term in body:
                    terms.setdefault(term, []).append(body)
    out = []
    for term, samples in terms.items():
        if len(samples) < 2:
            continue
        out.append((len(samples), term, samples[0]))
    out.sort(reverse=True)
    return [{"term": t, "count": n, "sample": smp} for n, t, smp in out[:limit]]


STOPWORDS = set("""
的 了 是 我 你 她 他 它 们 这 那 有 没 不 就 都 也 还 又 再 要 会 能 可 很 太 更 最 被 把 给 让 和 与 而 但 却 只 才 已 曾 正 在 一 二 三 四 五 六 七 八 九 十
什么 怎么 为什么 因为 所以 但是 如果 这样 那样 这么 那么 现在 已经 还是 就是 不是 没有 什么 一个 一样 自己 大家 这里 那里 时候 东西 事情 真的 好像 觉得 知道
啊 呀 呢 吧 哦 嗯 呃 诶 喂 唉 呀 嘛 啦 咯 嘿 哈 哇 唔 咦 呵 嘻 嗒 咕 叽 啪 咚 咻 扑
""".split())

def tagged_lines(text):
    """第 56 轮：返回 [(清洗后的句子, 场景标记)]，场景取自行内的 `剧情` / `战斗` 标签。"""
    rows = []
    for raw in str(text or "").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*\s*:", line):
            continue
        tag = ""
        if "`剧情`" in line:
            tag = "剧情"
        elif "`战斗`" in line:
            tag = "战斗"
        body = line.lstrip("- ").strip().replace("`剧情`", "").replace("`战斗`", "").strip()
        if not body or has_banned(body) or looks_suggestive(body) or is_erotic(body):
            continue
        rows.append((body, tag))
    return rows


def scene_split(lines, term, mode="substring"):
    """第 56 轮：一个词在剧情 / 战斗里各出现几次（只统计出现过的场景）。

    `mode="token"` 用与 auto_terms 相同的 2–4 字切词口径计数，避免「子串出现次数 > 词频」。
    """
    out = {}
    for body, tag in lines:
        if mode == "token":
            n = re.findall(r"[\u4e00-\u9fa5]{2,4}", body).count(term)
        else:
            n = body.count(term)
        if n and tag:
            out[tag] = out.get(tag, 0) + n
    return out


def auto_terms(text, names, min_count=2, limit=3):
    """第 55 轮：TOPICS 没命中时，退回「她台词里反复出现的两字词」，仍然要求可核对。"""
    clean = tagged_lines(text)
    shorts = set()
    for full in names:
        if not full:
            continue
        shorts.add(full)
        head = re.split(r"[·・（(]", full)[0]
        if len(head) >= 2:
            shorts.add(head)
    kept = [(body, tag) for body, tag in clean if not any(sh and sh in body for sh in shorts)]
    counter = {}
    line_hits = {}
    for body, tag in kept:
        for tok in re.findall(r"[\u4e00-\u9fa5]{2,4}", body):
            if tok in STOPWORDS or len(tok) < 2:
                continue
            if any(n and (n in tok or tok in n) for n in names):
                continue
            if any(t in tok or tok in t for t in TOPICS):
                continue
            counter[tok] = counter.get(tok, 0) + 1
            line_hits.setdefault(tok, []).append(body)
    ranked = [(c, t) for t, c in counter.items() if c >= min_count and len(line_hits.get(t, [])) >= 2]
    ranked.sort(key=lambda x: (-x[0], x[1]))
    out = []
    for c, t in ranked[:limit]:
        sample = next((ln for ln in line_hits[t] if 6 <= len(ln) <= 40), "")
        out.append({"term": t, "count": c, "sample": sample, "scenes": scene_split(kept, t, mode="token")})
    return out


GLOSSARY_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "glossary.json")
_glossary_cache = None


def glossary():
    global _glossary_cache
    if _glossary_cache is None:
        _glossary_cache = json.loads(io.open(GLOSSARY_PATH, encoding="utf-8-sig").read())["terms"]
    return _glossary_cache


def world_terms(name, body, own_names, limit=6):
    """第 71 轮：她台词里出现过的世界观专有名词。

    只数她自己的档案（front matter 之后），排除她自己的名字与其他角色的名字
    （那些走关系段），出现 ≥2 次才算，按次数降序取前 limit 个。"""
    terms = glossary()
    text = body
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end > 0:
            text = text[end + 4:]
    out = []
    for term, meta in terms.items():
        if term in own_names:
            continue
        n = text.count(term)
        if n < 2:
            continue
        out.append({"term": term, "count": n, "kind": meta.get("kind") or "概念",
                    "gloss": meta.get("gloss") or ""})
    out.sort(key=lambda x: (-x["count"], x["term"]))
    return out[:limit]


def _final_filter_140(card):
    """第 140 轮：extraSamples 定稿。生成时看不到 build 后期才挂上的 relations[].quote，
    所以最后再按「最终字段」去一次重——与样例、原话、口气原话完全同句的丢掉。"""
    def _n(x):
        return str(x).strip().strip("「」『』“”\"'… ")

    used = set()
    for x in card.get("samples") or []:
        used.add(_n(x))
    for x in card.get("voiceQuotes") or []:
        used.add(_n(x))
    for r in card.get("relations") or []:
        if isinstance(r, dict):
            used.add(_n(r.get("quote") or ""))
    used.discard("")
    keep = []
    for it in card.get("extraSamples") or []:
        if not isinstance(it, dict):
            continue
        if _n(it.get("t") or "") in used:
            continue
        keep.append(it)
    card["extraSamples"] = keep
    return card


def extra_samples_140(name, rows, used, deny, k=5):
    """第 140 轮：样例之外再给 k 句「别处看不到」的台词，全部带行号。
    取未遮蔽、6–60 字、不与 samples/voiceQuotes/quote 重合的句子，按位置分层抽样，
    保证分散在整份档的不同段落，而不是全挤在开头。"""
    def _norm(x):
        return str(x).strip().strip("「」『』“”\"'… ")

    used_keys = {_norm(u) for u in (used or []) if _norm(u)}
    pool = []
    for i, (text, masked) in enumerate(rows or [], 1):
        t = (text or "").strip()
        if not t or t == "--" or masked:
            continue
        if t.startswith(("name:", "sheet:", "tags:", "lines:", "title:", "aliases:", "[tags")):
            continue
        if not (6 <= len(t) <= 60):
            continue
        if _norm(t) in used_keys:
            continue
        if any(d and d in t for d in (deny or ())):
            continue
        head = _norm(t)[:12]
        if any(head and head in u for u in used_keys):
            continue
        pool.append((i, t))
    if not pool:
        return []
    seen, picked = set(), []
    step = max(1, len(pool) // max(1, k))
    for pos in range(0, len(pool), step):
        i, t = pool[pos]
        if t in seen:
            continue
        seen.add(t)
        picked.append({"l": i, "t": t})
        if len(picked) >= k:
            break
    for i, t in pool:
        if len(picked) >= k:
            break
        if t in seen:
            continue
        seen.add(t)
        picked.append({"l": i, "t": t})
    return picked[:k]


def sample_lines(text, samples):
    """第 58 轮：每条样例在台词档里的行号（找不到给 None），供页面标注 #L42。"""
    rows = []
    cleaned = []
    for line in str(text or "").splitlines():
        body = re.sub(r"^\s*-\s*", "", line)
        body = re.sub(r"`[^`]*`", "", body).strip()
        cleaned.append(body)
    for sample in samples or []:
        key = re.sub(r"\s+", "", str(sample or ""))[:12]
        hit = None
        if key:
            for idx, body in enumerate(cleaned, start=1):
                if key in re.sub(r"\s+", "", body):
                    hit = idx
                    break
        rows.append(hit)
    return rows


def sample_spans(text, samples):
    """第 192 轮：样例三条在台词档里的分布，返回 (行号, 跨度, 总行数)。

    与 sample_lines 的区别是**从全等开始**：先找 `body == key` 的整行，找不到才退化成包含。
    sample_lines 只拿前 12 字做子串匹配，会撞到前置的相似句（第 172 轮的坑），
    所以那个字段能用于页面标注，不能用于判断「三条挤不挤」。
    """
    rows = []
    for line in str(text or "").splitlines():
        body = re.sub(r"^\s*-\s*", "", line)
        body = re.sub(r"`[^`]*`", "", body).strip()
        rows.append(re.sub(r"\s+", "", body))
    total = len(rows)
    lns = []
    for sample in samples or []:
        key = re.sub(r"\s+", "", str(sample or ""))
        hit = None
        if key:
            for idx, body in enumerate(rows, start=1):
                if body == key:
                    hit = idx
                    break
            if hit is None:
                for idx, body in enumerate(rows, start=1):
                    if key in body:
                        hit = idx
                        break
        if hit:
            lns.append(hit)
    if len(lns) < 2:
        return None
    lns = sorted(lns)
    return lns, max(lns) - min(lns), total


QUOTE_CHARS = u"\u300c\u300d\u300e\u300f\u201c\u201d\u0022\u0027"


def _strip_quotes(s):
    """剥掉直角引号与双引号：第 176 轮起样例一律不带引号，原文里却常带。"""
    return u"".join(ch for ch in s if ch not in QUOTE_CHARS)


def sample_verbatim(text, samples):
    """第 193 轮：每条样例是不是台词档里的**整行**，返回 all / some / none。

    归一比 sample_spans 多一步：**把成对与单边的直角引号、双引号都剥掉**。
    理由——第 176 轮已经全库把台词样例的引号去掉（「不许把标点当引用」），
    所以卡片上的样例本来就不带引号，原文里却有；不剥的话「幽灵猎人卡纳奇 会继续活下 去」
    这种句会被判成「不是原文」，而我们其实一个字都没改。

    剥引号之后仍然只认全等：包含匹配能证明「她说过这几个字」，
    证明不了「这句是原文」——样例比原文少一个波浪号、或者从连呼里截了半句，
    那种截短就该被判成 some。
    """
    if not samples:
        return None
    rows = []
    for line in str(text or "").splitlines():
        body = re.sub(r"^\s*-\s*", "", line)
        body = re.sub(r"`[^`]*`", "", body).strip()
        rows.append(_strip_quotes(re.sub(r"\s+", "", body)))
    hit = 0
    for sample in samples:
        key = _strip_quotes(re.sub(r"\s+", "", str(sample or "")))
        if key and any(body == key for body in rows):
            hit += 1
    if hit == len(samples):
        return "all"
    if hit == 0:
        return "none"
    return "some"


# 第 76 轮：把那句原话按「语气」分档。判据全是句式特征，可以逐条复算；
# why 存的是命中的规则名，闸门会去原话里找那条规则的关键字，找不到就算错。
TONE76_RULES = (
    ("求人", "ask", ("请", "求你", "拜托", "帮帮", "救救我", "饶了", "ください", "くれ", "お願い")),
    ("命令", "imperative", ("しろ", "せよ", "やめろ", "来い", "行け", "住手", "别动", "闭嘴", "滚", "退下", "なさい")),
    ("挑衅", "sneer", ("丑陋", "肮脏", "也敢", "就凭", "算什么", "弱者", "废物", "蠢", "垃圾", "奴才", "拔下来")),
    ("客套", "polite", ("ございます", "いたします", "です", "ます", "さま", "さん", "君", "大人", "先生", "小姐",
                        "夫人", "殿", "阁下", "失礼")),
    ("亲昵", "warm", ("呢", "哟", "哦", "呀", "嘛", "啦", "好久不见")),
)

TONE76_ASKWORDS = ("为什么", "怎么", "难道", "什么样", "哪儿", "哪里")


def co_paragraphs77(text):
    """第 77 轮：把台词档切成「段落」——连续非空行算一段。

    行号与 tools/lines_core.py 完全同源（splitlines 一律占号，空行也占号但不切段落边界），
    所以页面上挂的 #L 能直接点到原文页那一行。
    返回 [(行号, 该行正文)] 的段落列表：[ [[(l, text), ...], ...] ]
    """
    paras = []
    cur = []
    for idx, raw in enumerate(str(text or "").splitlines(), start=1):
        line = raw.strip()
        if line.startswith("- "):
            line = line[2:].strip()
        line = re.sub(r"`[^`]*`", "", line).strip()
        if not line or line in {"---", "--"}:
            if cur:
                paras.append(cur)
                cur = []
            continue
        cur.append((idx, line))
    if cur:
        paras.append(cur)
    return paras


def co_scene77(target, text, aliases=None, limit=3):
    """第 77 轮：她自己的台词档里，有几段同时出现「对方的名字」——段落级同场证据。

    只数「同一段里她把对方名字放了进去」这种情况；返回 {count, hits:[{l,t}]}，
    t 是那一段里点到对方名字的那一行（截 60 字）。
    """
    base = str(target).split(" / ")[0].strip()
    needle = [base]
    for extra in (aliases or {}).get(base, []):
        if extra and extra not in needle:
            needle.append(extra)
    needle = [n for n in needle if n]
    if not needle or not str(text or "").strip():
        return {"count": 0, "hits": []}
    count = 0
    hits = []
    for para in co_paragraphs77(text):
        hit = None
        for num, line in para:
            if any(n in line for n in needle):
                # 第 149 轮：同场证据也不许带硬词或撒娇符号（♡ 行多半是呻吟）
                if has_hard(line) or "♡" in line or "♥" in line:
                    continue
                hit = (num, line)
                break
        if hit:
            count += 1
            if len(hits) < limit:
                hits.append({"l": hit[0], "t": hit[1][:60]})
    return {"count": count, "hits": hits}


def co_both78(name, target, texts, aliases=None, limit=2):
    """第 78 轮：双向段落比对——她档案里的一段提到对方 / 对方档案里的一段提到她。

    两边各自用 co_scene77 数段落，返回 {mine, theirs, both, hits:[{side,l,t}]}：
      mine   = 她的段落里出现对方名字的段数
      theirs = 对方段落里出现她名字的段数
      both   = 两边都 ≥1（这才算双向同段）
    hits 里 side 用 "her"/"her2" 区分，行号各自对各自的原文页有效。
    """
    mine = co_scene77(target, texts.get(name, ""), aliases, limit=limit)
    theirs = co_scene77(name, texts.get(target, ""), aliases, limit=limit)
    hits = []
    for h in (mine.get("hits") or [])[:limit]:
        hits.append({"side": "her", "l": h.get("l"), "t": h.get("t")})
    for h in (theirs.get("hits") or [])[:limit]:
        hits.append({"side": "her2", "l": h.get("l"), "t": h.get("t")})
    return {"mine": int(mine.get("count") or 0), "theirs": int(theirs.get("count") or 0),
            "both": bool(mine.get("count")) and bool(theirs.get("count")), "hits": hits}


def tone76(quote):
    text = str(quote or "").strip()
    if not text:
        return "", ""
    for tone, rule, marks in TONE76_RULES:
        for mark in marks:
            if mark not in text:
                continue
            # 亲昵这一类要求句子里同时带感叹号，否则「呢」这种助词太容易误判
            if rule == "warm" and "！" not in text and "!" not in text:
                continue
            return tone, rule + ":" + mark
    for word in TONE76_ASKWORDS:
        if word in text:
            return "试探", "askword:" + word
    if "？" in text or "?" in text:
        return "试探", "question"
    # 第 144 轮：原先返回「自述」，但闸门的语气词表里没有这一档；
    # 与其给词表加档，不如把它并入「陈述」——以「我」开头的自述句本来就是在陈述自己。
    if text.startswith("我") or "我是" in text or "我会" in text or "我的" in text:
        return "陈述", "none"
    return "陈述", "none"


def call_name75(target, lines):
    """第 75 轮：她在台词里实际怎么称呼这个人（紧贴名字、最多夹两个字的称谓，可核对）。"""
    suffixes = ("小姐", "大人", "君", "桑", "殿下", "前辈", "老师", "姐姐", "妹妹", "哥哥", "弟弟",
                "夫人", "先生", "女王", "王子", "公主", "骑士", "院长", "老爷", "同学", "笨蛋", "蠢货", "姐", "哥")
    prefixes = ("笨蛋", "蠢货")   # 小/大 会误命中「小心山眠」这类句子，不要
    tgt = str(target or "").strip()
    if not tgt:
        return ""
    best = ""
    for body, _ in lines:
        if tgt not in body:
            continue
        for suf in suffixes:
            for m in re.finditer(re.escape(tgt) + r".{0,2}?" + re.escape(suf), body):
                cand = m.group(0)
                if len(cand) <= len(tgt) + 4 and (not best or len(cand) < len(best)):
                    best = cand
        for pre in prefixes:
            for m in re.finditer(re.escape(pre) + r".{0,1}?" + re.escape(tgt), body):
                cand = m.group(0)
                if len(cand) <= len(tgt) + 3 and (not best or len(cand) < len(best)):
                    best = cand
    return best


def card_keywords(text, names, limit=5):
    """第 52 轮：她自己的台词里反复出现的世界观名词（只数 TOPICS、排除角色名、需 ≥2 次）。"""
    clean = tagged_lines(text)
    hits = []
    for term in TOPICS:
        if any(term in known for known in names):
            continue
        cnt = sum(body.count(term) for body, _ in clean)
        if cnt >= 2:
            sample = ""
            for body, _ in clean:
                if term in body and 6 <= len(body) <= 40:
                    sample = body
                    break
            hits.append((cnt, term, sample))
    hits.sort(key=lambda x: (-x[0], x[1]))
    return [{"term": t, "count": c, "sample": s, "scenes": scene_split(clean, t)} for c, t, s in hits[:limit]]


DENY89 = ("生殖", "交尾", "繁殖", "裸", "身體", "身体", "床上", "房間", "房间", "胸", "腿",
          "腰", "吻", "淫", "乳", "侵犯", "交配", "侍奉", "相愛", "相爱", "本番", "發情", "发情",
          "肉块", "肉塊", "交缠", "交纏")


VERIFY174 = []  # 第 172 轮：被复核修正/丢弃的锚点行号（只在构建日志里出现）


# 第 172 轮：锚点专用的「不许引」表。
# 检测器看不见全角数字与字母混排的写法（如「搞５Ｐ」：red=False、looks_suggestive=False、
# is_erotic=False），所以锚点这里另立一张显式表——锚点是要贴在卡片上的句子，
# 宁可少一条，也不能把性玩笑贴到「怎么称呼你」旁边。
ANCHOR172 = ("５Ｐ", "5P", "搞５", "交配", "性交",
             "做爱", "肉便", "发情", "媚肉", "股间",
             "淫", "肉棒", "爱液", "肉壶", "怀孕", "受孕", "Play", "プレイ")

TU92_MARKS = ("你", "您", "阁下", "大人", "先生", "小姐",
              "君", "客人", "勇者", "旅人", "前辈",
              "老师", "宝宝", "笨蛋", "喂")


def anchor_ok172(t):
    """这句话能不能当锚点贴到卡片上（第 172 轮）。"""
    body = str(t or "")
    return not any(w in body for w in ANCHOR172)


def tu_blocked72(quotes):
    """台词里有带称呼的句子，但都因为涉性被挡在锚点外——用于把 note 写准。"""
    out = []
    for t in (quotes or []):
        t = str(t or "").strip()
        if not (6 <= len(t) <= 60):
            continue
        if not any(m in t for m in TU92_MARKS):
            continue
        if not anchor_ok172(t):
            out.append(t)
    return out


def basis_line_172(name, t, l):
    """第 172 轮：锚点的行号必须真的指向这句话。

    LC.find() 只做「前 12 字子串」匹配，遇到前 12 字互为前缀的两句相似台词
    （如 #L94「听说你和贾布加布大人搞好关系了～？」与 #L104「你和贾布加布
    大人搞好关系了么？」），后一句会被前一句的行抢走。这里按
    「整行相等 → 该行包含 t → 丢弃」三级复核，绝不返回一个凑出来的行号。
    """
    try:
        rows172 = LC.rows(name)
    except Exception:
        return None
    if not rows172:
        return None
    nt = re.sub(r"\s+", "", str(t or ""))

    def _n(s):
        return re.sub(r"\s+", "", str(s or ""))

    if isinstance(l, int) and 1 <= l <= len(rows172) and nt and nt in _n(rows172[l - 1][0]):
        return l
    for idx, (body, _red) in enumerate(rows172, start=1):
        if nt and _n(body) == nt:
            return idx
    for idx, (body, _red) in enumerate(rows172, start=1):
        if nt and nt in _n(body):
            return idx
    return None


def story_basis_89(name, quotes, lines, need=2):
    """只靠台词成立的卡：从她自己的口气原话里挑 need 句作「本段依据」。
    要求：有行号、不含成人向词、开头不重复。"""
    out, seen = [], set()
    for q, l in zip(quotes or [], lines or []):
        if not q or not l:
            continue
        t = str(q).strip()
        if len(t) < 6 or any(w in t for w in DENY89):
            continue
        head = t[:8]
        if head in seen:
            continue
        fixed = basis_line_172(name, t, l) if name else int(l)
        if not fixed:
            continue
        if fixed != l:
            VERIFY174.append(("story-basis-line", name, int(l), fixed))
        seen.add(head)
        out.append({"l": int(fixed), "t": t})
        if len(out) >= need:
            break
    return out


def core_basis_90(core, quotes, lines, name=None):
    """第 90 轮：给「内核」配一句可点回原文的锚点。
    - 优先认内核正文里那几个「」引文：它本来就是写内核时引的句子，逐字回查得到行号，
      锚点与内核天然对应（第 172 轮加）；
    - 否则取她自己的口气原话里第一条有行号、不含成人向词、长度 ≥6 的句子；
    - supports 说明它支撑内核里的哪一小句（取核心句的第一个短句），绝不由人写。"""
    core_txt = str(core or "").strip()
    if not core_txt:
        return None
    clause = ""
    for ch in ("，", "。", "；", "——"):
        if ch in core_txt:
            clause = core_txt.split(ch)[0].strip()
            break
    clause = clause or core_txt[:16]
    if len(clause) < 4:
        clause = core_txt[:16]

    if name:
        for t0 in re.findall(r"[「『]([^」』]{6,60})[」』]", core_txt):
            t0 = t0.strip()
            if any(w in t0 for w in DENY89):
                continue
            if looks_suggestive(t0) or is_erotic(t0):
                continue
            if not anchor_ok172(t0):
                continue
            l0 = basis_line_172(name, t0, LC.find(name, t0) if LC else None)
            if l0:
                return {"l": int(l0), "t": t0, "supports": clause}

    for q, l in zip(quotes or [], lines or []):
        if not q or not l:
            continue
        t = str(q).strip()
        if len(t) < 6 or any(w in t for w in DENY89):
            continue
        if looks_suggestive(t) or is_erotic(t):
            continue
        if not anchor_ok172(t):
            continue
        l = basis_line_172(name, t, l) if name else int(l)
        if not l:
            continue
        return {"l": int(l), "t": t, "supports": clause}
    return None


def to_user_basis_92(to_user, quotes, lines, deny=(), name=None):
    """第 92 轮：「怎么称呼你」这句是哪来的——挑一句她真的对着第二人称说的原话。
    第 172 轮：行号按这句话本身复核，不再信任与 quotes 平行的那张行号表。"""
    den = set(deny) | set(DENY89)
    marks = TU92_MARKS
    for q in (quotes or []):
        t = str(q or "").strip()
        if not (6 <= len(t) <= 60):
            continue
        if any(w in t for w in den):
            continue
        if looks_suggestive(t) or is_erotic(t):
            continue
        if not anchor_ok172(t):
            continue
        if not any(m in t for m in marks):
            continue
        if name:
            ln = basis_line_172(name, t, LC.find(name, t) if LC else None)
        else:
            ln = None
        if not ln:
            continue
        return {"l": int(ln), "t": t}
    return None


# 只认「拒绝/禁止」这两种口气：一句「再也不会分开了」不是禁令，不能当锚点
TABOO93_SELF = ("我不会", "我可不会", "我绝不", "我决不", "我不想",
                "我不去", "我不给", "我不愿", "我不会再", "我不许")
TABOO93_CMD = ("别想", "不许", "休想", "少来", "不准", "别碰", "别过来", "别靠近")


_PUNCT94 = " \u3000。，、！？!?…～~♪♡♥「」『』・-—:：;；（）()[]【】"


def _norm94(text):
    return "".join(ch for ch in str(text or "") if ch not in _PUNCT94)


def habits_proof_94(habits, rows, name_of="", deny=()):
    """把每条口癖落到台词里：命中逐字原句标 line 并带行号，否则标 inferred。"""
    out = []
    clean = []
    for item in (rows or []):
        t = item[0] if item else ""
        red = bool(item[1]) if len(item) > 1 else False
        if red or not t or t == "--":
            continue
        if any(d in t for d in (deny or ())):
            continue
        clean.append(t)
    for w in (habits or []):
        w = str(w).strip()
        if not w:
            continue
        hit_i = None
        n = 0
        for t in clean:
            if w in t:
                n += t.count(w)
                if hit_i is None:
                    hit_i = t
        # 归一化匹配只多救回 1 条（渡渡「听我说！」），且会让「原句」徽标名不副实，
        # 所以不做——宁可标成推断。
        if hit_i is None:
            out.append({"w": w, "n": 0, "l": None, "t": "", "src": "inferred"})
        else:
            ln = LC.find(name_of, hit_i) if (LC and name_of) else None
            out.append({"w": w, "n": n, "l": ln, "t": hit_i[:80], "src": "line" if ln else "inferred"})
    return out


def _habits_final_95(habits, rows, name_of="", deny=()):
    """口癖定稿：有原句的排前面，并给出「几条能对上课文」的说明。"""
    proof = habits_proof_94(habits, rows, name_of, deny)
    order = sorted(range(len(proof)), key=lambda i: (0 if proof[i].get("src") == "line" else 1, i))
    ordered = [proof[i] for i in order]
    return ordered


def taboo_basis_93(quotes, lines, deny=(), rows=None):
    """从她自己的台词里找第一句「禁令 / 否定」口气的话，作为「不会做的事」的锚点。

    优先扫整份台词档（rows 是 LC.rows 的二元组列表），再退回口气原话样本——
    禁令句常常不在被采样的三句里。
    """
    for idx, item in enumerate(rows or [], start=1):
        t = str((item or [""])[0] or "").strip()
        red = bool(item[1]) if len(item) > 1 else False
        if red or not t or t == "--":
            continue
        if not (6 <= len(t) <= 60):
            continue
        if any(w in t for w in (deny or ())):
            continue
        if any(w in t for w in TABOO93_SELF + TABOO93_CMD):
            return {"l": idx, "t": t}
    for t, ln in zip(quotes or [], lines or []):
        t = str(t or "").strip()
        if not (6 <= len(t) <= 60) or not ln:
            continue
        if any(w in t for w in (deny or ())):
            continue
        if any(w in t for w in TABOO93_SELF + TABOO93_CMD):
            return {"l": int(ln), "t": t}
    return None


WANT122_STOP = set("自己 别人 一直 什么都 想要 什么 一个 那些 这些 有人 不是 就是 让人 让对方".split())


def _wkeys122(text):
    """从一句「想要什么」里取关键词：剥标点后按 2–3 字滑窗，按出现顺序取前 8 个。"""
    import re as _re
    body = _re.sub(r"[「」『』（）()、，。；：！？…·\-—/\s]+", "", str(text or ""))
    keys = []
    for n in (3, 2):
        for i in range(0, max(0, len(body) - n + 1)):
            k = body[i:i + n]
            if k in WANT122_STOP or k in keys:
                continue
            keys.append(k)
    return keys[:8]


def wants_basis_122(wants, rows):
    """每条 wants 找一句台词当依据；找不到就标 inferred（不硬凑）。"""
    out = []
    clean = [(i + 1, t) for i, (t, red) in enumerate(rows) if not red and t != "--"]
    for w in (wants or []):
        hit = None
        for k in _wkeys122(w):
            for ln, t in clean:
                if k in t:
                    hit = {"k": k, "l": ln, "t": t[:48]}
                    break
            if hit:
                break
        out.append(hit or {"k": "", "l": 0, "t": "", "src": "inferred"})
    return out


BATTLE123 = ("死", "杀", "血", "斩", "砍", "刺", "战", "痛", "逃", "滚")


def battle_basis_123(rows, limit=2):
    """从她自己的干净台词里挑带杀气的句子，给「战斗中的口气」当样本。"""
    out = []
    for i, (t, red) in enumerate(rows):
        if red or t == "--":
            continue
        if str(t).strip().startswith(("name:", "tags:", "lines:", "sheet:", "title:", "[tags", "aliases:")):
            continue
        if not (6 <= len(t) <= 80):
            continue
        if has_hard(t):
            continue
        if any(k in t for k in BATTLE123):
            out.append({"l": i + 1, "t": t[:48]})
            if len(out) >= limit:
                break
    return out


IDENT124 = ("我是", "我乃", "我叫", "我叫做", "我的名字", "在下", "本人", "本大爷",
             "老夫", "妾身", "咱家", "吾乃", "报上名来", "以骑士之名", "全名是")


def identity_basis_124(rows, limit=1):
    """从她自己的干净台词里挑一句自我介绍/自称，给「身份与职能」当锚点。"""
    out = []
    for i, (t, red) in enumerate(rows):
        if red or t == "--":
            continue
        if str(t).strip().startswith(("name:", "tags:", "lines:", "sheet:", "title:", "[tags", "aliases:")):
            continue
        if not (6 <= len(t) <= 90):
            continue
        if has_hard(t):
            continue
        if any(x in t for x in ("我是不知道", "我不是", "我没", "我不", "我不认为")):
            continue
        if any(k in t and t.strip().startswith(k) or k in t[:6] for k in IDENT124):
            out.append({"l": i + 1, "t": t[:52]})
            if len(out) >= limit:
                break
    return out


DVG125_PUNCT = "，。、；：！？\u201c\u201d\u2018\u2019（）()「」『』…—·,.;:!? \t"


def divergence_125(mine, theirs):
    """把「她说 X / 对方说 Y」并排成机器可核的差异档：字二元重合率 + 归类。"""
    a = str(mine or "").strip()
    b = str(theirs or "").strip()
    if not a or not b:
        return None
    ca = [c for c in a if c not in DVG125_PUNCT]
    cb = [c for c in b if c not in DVG125_PUNCT]
    if len(ca) < 2 or len(cb) < 2:
        return None
    ga = {ca[i] + ca[i + 1] for i in range(len(ca) - 1)}
    gb = {cb[i] + cb[i + 1] for i in range(len(cb) - 1)}
    inter = len(ga & gb)
    ratio = round(inter / float(len(ga | gb)), 2) if ga | gb else 0.0
    kind = "same" if ratio >= 0.55 else ("wording" if ratio >= 0.2 else "content")
    return {"ratio": ratio, "kind": kind, "mine": a[:60], "theirs": b[:60]}


def annotate_oneway_126(cards):
    """给单向关系补「为什么是单向」的可核说明：两边各提几次、对方卡里有没有这条。

    第 196 轮：这里原来拿 `coBoth`的段落数当「次」写进可见文字，而 `coBoth`
    还被 `limit=2` 截断，于是卡页上出现「她提对方 1 次」而 `said` 写着 49 的
    自相矛盾（共 27 条）。次数就用 `said`/`heard`（名字出现次数），段落数留给
    `coBoth` 自己的「同场 N 段」小标；另外 `other` 可能是斜杠并写的一组名字，
    往回查对方卡得逐个查。"""
    pairs = {}
    for name, card in cards.items():
        for rel in (card.get("relations") or []):
            pairs[(name, rel.get("name"))] = True
    for name, card in cards.items():
        for rel in (card.get("relations") or []):
            if not str(rel.get("direction") or "").startswith("oneway"):
                continue
            mine = int(rel.get("said") or 0)
            theirs = int(rel.get("heard") or 0)
            other = rel.get("name") or ""
            back = any(bool(pairs.get((str(part).strip(), name)))
                       for part in str(other).split("/") if str(part).strip())
            if not back:
                text = "她提对方 %d 次、对方提她 %d 次；对方那张卡里没有这段关系的条目" % (mine, theirs)
            else:
                text = "她提对方 %d 次、对方提她 %d 次；对方卡里有这条，但方向相反" % (mine, theirs)
            rel["onewayWhy"] = {"mine": mine, "theirs": theirs, "mirrorEntry": back, "text": text}
    return cards


WEAK127_KIND = {
    "台词原话": "已有台词原话支撑（最硬）",
    "双向同段": "两人在同一段里都出场过",
    "同段共现": "只有同段共现，没有对白",
    "被对方提到": "只有对方提到她",
    "共同话题": "只共享一个写定的话题标签",
}


def weakest_link_127(rel):
    """给「仅设定·推断」的关系写一句「最弱的一环」（字符串）。"""
    ev = rel.get("evidence") or {}
    items = [i for i in (ev.get("items") or []) if isinstance(i, dict)]
    kinds = [str(i.get("k") or "") for i in items]
    if bool(ev.get("zero")) or int(ev.get("score") or 0) == 0:
        return "只存在于设定层：两边台词里既没互指、也没同场对白，只能按剧情结构推"
    if not kinds:
        return "没有任何证据项（evidence.items 为空）"
    if all(k == "共同话题" for k in kinds):
        t = ""
        for i in items:
            if str(i.get("k")) == "共同话题" and i.get("t"):
                t = str(i["t"]); break
        return "只共享一个写定的话题标签%s，两人并未在台词里互指" % ("（%s）" % t if t else "")
    if all(k == "被对方提到" for k in kinds):
        return "只有对方在台词里提到她，她自己没回应"
    if "台词原话" in kinds:
        return "已有台词原话，但只有单向一句"
    return "最强的证据只到「%s」" % kinds[0]



def weakest_link_132(rel):
    """E2 以上：证据更强，但每条仍有「最弱的一环」——写清它强在哪、边界在哪。"""
    ev = rel.get("evidence") or {}
    items = [i for i in (ev.get("items") or []) if isinstance(i, dict)]
    kinds = [str(i.get("k") or "") for i in items]
    lvl = str(ev.get("level") or "")
    n_quote = kinds.count("台词原话")
    co = 0
    for i in items:
        if str(i.get("k")) == "双向同段":
            try:
                co = int(i.get("n") or 0)
            except Exception:
                co = co or 1
    if co and n_quote:
        return "%s：有双向同段 %d 处、台词原话 %d 条，但两人只有在那一场里真正对上话" % (lvl, co, n_quote)
    if co:
        return "%s：只有 %d 段同场，场景之外的往来没有对白支撑" % (lvl, co)
    if n_quote >= 2:
        return "%s：台词原话 %d 条，但都是单向叙述，没有第二个人在场" % (lvl, n_quote)
    if n_quote == 1:
        return "%s：只有一条台词原话，且只有单方面提及" % lvl
    if kinds:
        return "%s：证据只到「%s」，没有台词原话" % (lvl, kinds[0])
    return "%s：证据项为空" % lvl

def annotate_weak127(cards):
    n = 0
    for name, card in cards.items():
        if not isinstance(card, dict):
            continue
        for rel in (card.get("relations") or []):
            ev = rel.get("evidence") or {}
            if str(ev.get("level") or "") != "E1":
                rel.pop("weakest", None)
                continue
            rel["weakest"] = weakest_link_127(rel)
            n += 1
    return n


# 第 196 轮：去掉「当面」「同行」——它们说的是说话方式与职业相同，不是「互相称呼过」。
TIE128_MUTUAL = ("互为", "互相", "彼此", "斗嘴", "旧识", "老相识",
                 "各自都提过", "两边台词里都留过", "都留过对方", "互相点过名")
TIE128_HEDGE = ("台词里没有", "没有对白", "没有互指", "没提过", "没叫过", "没有交集", "没有往来", "写在设定", "只在设定", "是设定", "设定上")
TIE128_STRONG = ("台词原话", "双向同段")
TIE130_DECL = ("点名过一次", "点名过", "只在她的台词", "单方面", "没有照面", "一次没喊", "一次也没回", "对方台词里没有")


def tie_alignment_128(rel):
    """看 tie 写的是「互动」还是「单向」，再对照证据里有没有对应支撑。"""
    tie = str(rel.get("tie") or "")
    ev = rel.get("evidence") or {}
    kinds = [str(i.get("k") or "") for i in (ev.get("items") or []) if isinstance(i, dict)]
    mutual_word = [w for w in TIE128_MUTUAL if w in tie]
    hedged = [h for h in TIE128_HEDGE if h in tie]
    declared = [d for d in TIE130_DECL if d in tie]
    hedged = hedged + declared
    # 第 196 轮：「台词原话」只能证明一侧开口，不能证明互相。
    # 只有两边都提过（said/heard 都 >= 1）或同段双向时，台词证据才算支持互动说法。
    two_sided = (int(rel.get("said") or 0) >= 1 and int(rel.get("heard") or 0) >= 1) \
        or bool((rel.get("coBoth") or {}).get("both"))
    if two_sided:
        strong = [k for k in kinds if k in TIE128_STRONG]
    else:
        strong = [k for k in kinds if k == "双向同段"]
    if mutual_word and not strong and not hedged:
        return {"kind": "overclaim", "word": mutual_word[0],
                "text": "归纳用了「%s」这类互动说法，但证据里没有台词原话或双向同段" % mutual_word[0]}
    if not mutual_word and strong and not hedged:
        return {"kind": "underclaim", "word": "",
                "text": "已有%s，归纳却只写成单向措辞" % "、".join(strong)}
    return {"kind": "ok", "word": (mutual_word[0] if mutual_word else ""), "text": ""}


def annotate_tie128(cards):
    stat = {"overclaim": 0, "underclaim": 0, "ok": 0}
    for name, card in cards.items():
        if not isinstance(card, dict):
            continue
        for rel in (card.get("relations") or []):
            a = tie_alignment_128(rel)
            stat[a["kind"]] = stat.get(a["kind"], 0) + 1
            rel["tieAlign"] = a
    return stat


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--lines", default=DEFAULT_LINES)
    ap.add_argument("--roster", default=DEFAULT_ROSTER)
    ap.add_argument("--out-dir", default=DEFAULT_OUT)
    ap.add_argument("--doc", default=DEFAULT_DOC)
    args = ap.parse_args()

    src = json.load(io.open(args.src, encoding="utf-8"))

    # 第 144 轮：把底稿里的 aliases 并进 ALIASES。
    # 之前 ALIASES 只有手写的「渡渡→瓦尔佛格尔/笨鸟」两条，于是 count_name 认不出
    # 「白兔」「公爵夫人」「利德尔」这类被别的角色真这么叫过的别称，
    # 关系证据被压成 setup（例如 小红帽→诺登）。别名表以底稿为准，避免两处各写一份。
    for _n, _card in (src or {}).items():
        _al = _card.get("aliases") if isinstance(_card, dict) else None
        if isinstance(_al, list):
            _cur = ALIASES.setdefault(_n, [])
            for _a in _al:
                if isinstance(_a, str) and _a.strip() and _a.strip() not in _cur:
                    _cur.append(_a.strip())
    src.pop("_meta", None)
    stats_path = os.path.join(os.path.dirname(args.src), "_persona_stats.json")
    stats = json.load(io.open(stats_path, encoding="utf-8")) if os.path.exists(stats_path) else {}
    roster = json.load(io.open(args.roster, encoding="utf-8"))["portraits"]

    os.makedirs(args.out_dir, exist_ok=True)
    index = {}
    report = []
    bad_samples = []
    prose_hits = []

    # 为了算「台词里被谁提到」，先把所有台词档读进内存（约一万行，够小）
    names = [entry["name"] for entry in roster]
    # 第 28 轮：推断关系的「依据」需要档位与场景
    tiers = {entry["name"]: str(entry.get("tier") or "") for entry in roster}
    scenes_of = {}
    for one in names:
        scenes_of[one] = read_scenes(os.path.join(args.lines, one + ".md"))
    # 谁在关系里写了谁（用于判断「双向条目」）
    rel_index = {}
    for who, persona_one in src.items():
        if not isinstance(persona_one, dict):
            continue
        for rel_one in (persona_one.get("relations") or []):
            if not isinstance(rel_one, dict):
                continue
            for piece in str(rel_one.get("name") or "").split("/"):
                piece = piece.strip()
                if piece:
                    rel_index.setdefault(piece, set()).add(who)
    def body_only(raw):
        """只留 `--` 元数据块之后的正文；卡名写在头部不该算作"提及"。"""
        parts = raw.split("\n--\n")
        return parts[-1] if len(parts) >= 2 else raw

    texts = {}
    for one in names:
        path_one = os.path.join(args.lines, one + ".md")
        if os.path.exists(path_one):
            texts[one] = body_only(io.open(path_one, encoding="utf-8").read())
    # 旁白与其他角色的台词档也要算进「提到次数」，但它们不是人设卡
    for extra in ("旁白", "_其他角色"):
        path_extra = os.path.join(args.lines, extra + ".md")
        if os.path.exists(path_extra):
            texts[extra] = body_only(io.open(path_extra, encoding="utf-8").read())

    for entry in roster:
        name = entry["name"]
        persona = src.get(name)
        if not persona:
            report.append((name, "NO_SRC", 0))
            continue
        path = os.path.join(args.lines, name + ".md")
        allow_adult = name in ALLOW_ADULT
        items = read_lines(path, allow_adult) if os.path.exists(path) else []
        repeated = stats.get(name, {}).get("repeated", [])

        # 手写样例：同样要过同一道闸，被拦下的记进 bad_samples
        hand = [x for x in (persona.get("samples") or []) if isinstance(x, str) and x.strip()]
        samples, hand_ok = [], []
        for line in hand:
            text = CTRL.sub("", strip_meta(line)).strip()
            if not text:
                continue
            if not allow_adult and (has_banned(text) or looks_suggestive(text)):
                bad_samples.append((name, text))
                continue
            hand_ok.append(text)
        # 第 191 轮：候选池条数与样例取自同一个 pool 口径，note 里的数字才核得动
        sample_pool = [x for x in items if 8 <= len(x) <= 34]
        if not allow_adult:
            sample_pool = [x for x in sample_pool if not (has_banned(x) or looks_suggestive(x))]
        if not sample_pool:
            sample_pool = items[:]
        if hand_ok:
            samples = hand_ok[:3]
        elif items:
            samples = pick_samples(items, repeated, allow_adult, pool=sample_pool)

        joined = "\n".join(items)
        raw_lines = 0
        if os.path.exists(path):
            body_text = io.open(path, encoding="utf-8").read()
            raw_lines = sum(1 for ln in body_text.splitlines() if ln.strip().startswith("- "))

        rel_list = []
        for rel in (persona.get("relations") or []):
            if not isinstance(rel, dict):
                continue
            other = str(rel.get("name") or "").strip()
            community19 = persona.get("community") if isinstance(persona.get("community"), dict) else {}
            if not other:
                continue
            parts = [x.strip() for x in str(other).split("/") if x.strip()] or [str(other)]
            mine_cnt = sum(count_name(texts.get(name, ""), p, names) for p in parts)
            their_cnt = count_name(" ".join(texts.get(p, "") for p in parts), name, names)
            support = "spoken" if (mine_cnt + their_cnt) >= 2 else "setup"
            if mine_cnt >= 2 and their_cnt >= 2:
                direction = "both"
            elif mine_cnt >= 2:
                direction = "oneway-out"
            elif their_cnt >= 2:
                direction = "oneway-in"
            else:
                direction = "none"
            # 第 22 轮：这条关系的「依据」从哪来 —— 可机械核对的只有两种，其余如实标为推断
            their_persona = src.get(other) if isinstance(src, dict) else None
            parts_personas = [(src.get(p) or {}) for p in parts] if isinstance(src, dict) else []
            my_titles = " ".join([str(persona.get("title") or ""), str(persona.get("identity") or ""),
                                  " ".join(ALIASES.get(name, []))])
            their_titles = " ".join([str((their_persona or {}).get("title") or ""),
                                     str((their_persona or {}).get("identity") or ""),
                                     " ".join(ALIASES.get(other, []))])
            my_comm = " ".join([str((community19 or {}).get("summary") or ""),
                                " ".join(str(x) for x in ((community19 or {}).get("notes") or []))])
            if other in my_titles or name in their_titles:
                basis = "title"
            elif other in my_comm:
                basis = "community"
            else:
                basis = "inferred"
            # 第 23 轮：共提第三方 —— 两人都在自己台词里提到过的同一个名字，说明至少共享一个话题
            comention = []
            my_text = texts.get(name, "")
            their_text = texts.get(other, "")
            shared = []
            for third in names:
                if third in (name, other):
                    continue
                a_n = count_name(my_text, third, names)
                b_n = count_name(their_text, third, names)
                if a_n >= 1 and b_n >= 1:
                    shared.append((min(a_n, b_n), a_n, b_n, third))
            shared.sort(reverse=True)
            for _, a_n, b_n, third in shared[:2]:
                comention.append({"name": third, "said": a_n, "heard": b_n})
            # 共话题：两边台词里都出现过的世界观名词
            topic_hits = []
            for term in TOPICS:
                if any(term in known for known in names):   # 名字本身不算话题
                    continue
                a_n = my_text.count(term)
                b_n = their_text.count(term)
                if a_n >= 2 and b_n >= 2:
                    topic_hits.append((min(a_n, b_n), a_n, b_n, term))
            topic_hits.sort(reverse=True)
            topics_out = [{"term": t, "said": a_n, "heard": b_n} for _, a_n, b_n, t in topic_hits[:2]]
            # 阵营标签核对：tie 里若声称「同为 X」，两边卡面文本里都必须真的出现 X
            tie_txt = str(rel.get("tie") or "")
            label_hits = []
            my_blob = " ".join([str(persona.get(k) or "") for k in ("title", "identity", "story", "core", "voice")])
            their_blob = " ".join([str((pp or {}).get(k) or "") for pp in parts_personas for k in ("title", "identity", "story", "core", "voice")])
            if not parts_personas:
                their_blob = " ".join([str((their_persona or {}).get(k) or "") for k in ("title", "identity", "story", "core", "voice")])
            my_blob = my_blob + " " + my_comm
            their_c = (src.get(other) or {}).get("community") if isinstance(src.get(other), dict) else None
            if parts_personas and all(isinstance(pp, dict) and isinstance(pp.get("community"), dict) for pp in parts_personas):
                merged_notes = []
                merged_sum = []
                for pp in parts_personas:
                    merged_sum.append(str((pp.get("community") or {}).get("summary") or ""))
                    merged_notes.extend(str(x) for x in ((pp.get("community") or {}).get("notes") or []))
                their_c = {"summary": " ".join(merged_sum), "notes": merged_notes}
            their_comm = ""
            if isinstance(their_c, dict):
                their_comm = " ".join([str(their_c.get("summary") or ""), " ".join(str(x) for x in (their_c.get("notes") or []))])
            their_blob = their_blob + " " + their_comm
            part_blobs = []
            for pp in (parts_personas or []):
                blob = " ".join([str((pp or {}).get(k) or "") for k in ("title", "identity", "story", "core", "voice")])
                cm = (pp or {}).get("community")
                if isinstance(cm, dict):
                    blob += " " + str(cm.get("summary") or "") + " " + " ".join(str(x) for x in (cm.get("notes") or []))
                part_blobs.append(blob)
            if not part_blobs:
                part_blobs = [their_blob]
            for lab in LABELS:
                if lab in tie_txt and lab in my_blob and all(lab in b for b in part_blobs):
                    label_hits.append(lab)
            naming = ""
            pieces = [shared_naming(name, part) for part in parts]
            if pieces and all(len(x) >= 2 for x in pieces):   # 组合目标要求每一部分都对上
                naming = min(pieces, key=len)
            # 推断链：这条「仅设定」凭什么是这么写的（可核对，不含推断内容）
            my_scenes = set(scenes_of.get(name) or [])
            their_scenes = set()
            for p2 in parts:
                their_scenes |= set(scenes_of.get(p2) or [])
            mutual = bool(set(parts) & set(rel_index.get(name, set())))
            # 第 29 轮：单向推断再补两层可核对的事实（对方是否在名录内、双方卡面散文有没有互提）
            external = not any(p2 in names for p2 in parts)

            def prose_blob(who):
                card_one = src.get(who) or {}
                fields = [card_one.get(k) for k in ("title", "identity", "story", "core", "voice", "toUser", "habits")]
                return " ".join(str(x) for x in fields if x)

            hit_self = any(count_name(prose_blob(name), p2, names) >= 1 for p2 in parts)
            hit_other = count_name(" ".join(prose_blob(p2) for p2 in parts), name, names) >= 1
            prose_side = "both" if (hit_self and hit_other) else "other" if hit_other else "self" if hit_self else "none"
            # 第 30 轮：双方卡面都写到的同一个童话/原型名词
            tales_out = []
            my_tale_blob = prose_blob(name) + " " + str((src.get(name) or {}).get("story") or "") + " " + str(((src.get(name) or {}).get("community") or {}).get("summary") or "")
            their_tale_blob = " ".join(
                prose_blob(p2) + " " + str((src.get(p2) or {}).get("story") or "") + " " + str(((src.get(p2) or {}).get("community") or {}).get("summary") or "")
                for p2 in parts
            )
            for tale in TALES:
                if tale in my_tale_blob and tale in their_tale_blob:
                    tales_out.append(tale)
            tales_out = tales_out[:2]
            # 证据优先级（前面的更强）：称号 > 社区 > 同名 > 同源童话 > 共提 > 阵营 > 话题
            if basis == "inferred" and naming:
                basis = "naming"
            elif basis == "inferred" and tales_out:
                basis = "tale"
            elif basis == "inferred" and comention:
                basis = "comention"
            elif basis == "inferred" and label_hits:
                basis = "label"
            elif basis == "inferred" and topics_out:
                basis = "topic"
            why = {
                "mutual": mutual,
                "tiers": sorted({tiers.get(name, ""), *[(tiers.get(p2) or "") for p2 in parts]} - {""}),
                # 第 194 轮：交集是 set，直接迭代的顺序随 PYTHONHASHSEED 变，同一份底稿两次构建
                # 会在 index.json 里抖出「剧情/战斗」互换。改按她自己的台词档里出现顺序取。
                "scenes": [x for x in dict.fromkeys(scenes_of.get(name) or []) if x in (my_scenes & their_scenes)][:3],
                "tieNames": any(p2 in tie_txt for p2 in parts),
                "external": external,
                "prose": prose_side,
                # 无互记、无共提、无共话题、卡面也没互提 —— 只剩剧情结构可依
                "tales": tales_out,
                "weak": (not mutual) and prose_side == "none" and not comention and not topics_out and not naming and not label_hits and not tales_out,
            }
            # 第 31 轮：她说过的、提到这个人的一句原话（可核对、已过滤）
            quote = ""
            quote_before = ""
            quote_after = ""
            quote_ctx_hidden = False
            quote_shape75 = {"before": "", "after": ""}
            quote_line = None
            if mine_cnt:
                my_text = texts.get(name, "")
                lines_clean = []
                for raw_line in my_text.splitlines():
                    line = raw_line.strip()
                    if not line or line.startswith("#"):
                        lines_clean.append("")
                        continue
                    # front matter（name:/title:/tags:/…) 不算台词
                    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*\s*:", line):
                        lines_clean.append("")
                        continue
                    line = line.lstrip("- ").strip()
                    line = line.replace("`剧情`", "").replace("`战斗`", "").strip()
                    lines_clean.append(line)

                CTX_DENY = ("做", "睡", "抱", "亲", "脱", "裸", "胸", "腿", "腰", "吻", "身", "床上", "房间")

                def safe_ctx(candidate):
                    cand = str(candidate or "").strip()
                    if not (6 <= len(cand) <= 60):
                        return ""
                    if cand.startswith("#"):
                        return ""
                    if has_banned(cand) or looks_suggestive(cand) or is_erotic(cand):
                        return ""
                    if any(word in cand for word in CTX_DENY):   # 上下文宁可留白，也不放擦边句
                        return ""
                    return cand

                quote_before = ""
                quote_after = ""
                quote_ctx_hidden = False
                for idx, line in enumerate(lines_clean):
                    if len(line) < 6 or len(line) > 60:
                        continue
                    if not any(count_name(line, p2, names) >= 1 for p2 in parts):
                        continue
                    if has_banned(line) or looks_suggestive(line) or is_erotic(line):
                        continue
                    quote = line
                    quote_line = (LC.find(name, line) if LC is not None else idx)
                    # 第 32 轮：把前后各一句也带上（同样过闸），引文不至于孤零零
                    prev_line = next((lines_clean[k] for k in range(idx - 1, -1, -1) if lines_clean[k]), "")
                    next_line = next((lines_clean[k] for k in range(idx + 1, len(lines_clean)) if lines_clean[k]), "")
                    quote_before = safe_ctx(prev_line)
                    quote_after = safe_ctx(next_line)
                    # 第 33 轮：邻居句被拦下了也要说出来（存在但被隐去）
                    quote_ctx_hidden = bool(
                        (prev_line and not quote_before) or (next_line and not quote_after)
                    )
                    # 第 75 轮：给上下文标「旁白 / 对白」——对白以「开头，其余算旁白，纯机械判定
                    def _kind75(text):
                        t = str(text or "").strip()
                        if not t:
                            return ""
                        return "dialogue" if t.startswith("「") else "narration"
                    quote_shape75 = {"before": _kind75(quote_before), "after": _kind75(quote_after)}
                    break
            tie_overlap45 = None
            tie_view45 = ""
            mirror_tie44 = ""
            _their44 = index.get(other) if isinstance(other, str) else None
            if isinstance(_their44, dict):
                for _r44 in (_their44.get("relations") or []):
                    if not isinstance(_r44, dict):
                        continue
                    _parts44 = [str(x).strip() for x in str(_r44.get("name") or "").split(" / ")]
                    if name in _parts44:
                        mirror_tie44 = str(_r44.get("tie") or "").strip()
                        break
            if mirror_tie44:
                def _grams45(txt45):
                    t45 = re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", str(txt45 or ""))
                    return {t45[i:i + 2] for i in range(len(t45) - 1)}
                _ga, _gb = _grams45(str(rel.get("tie") or "")), _grams45(mirror_tie44)
                if _ga and _gb:
                    tie_overlap45 = round(len(_ga & _gb) / min(len(_ga), len(_gb)), 2)
                    tie_view45 = ("一致" if tie_overlap45 >= 0.25 else
                                  ("两套说法" if tie_overlap45 >= 0.10 else "几乎不重叠"))
            # 第 47 轮：把「一致」拆成「内容互认 / 措辞重合 / 单向记录」
            agree_kind47 = ""
            if tie_view45 == "一致":
                both47 = bool(set(str(other).split(" / ")) & set(rel_index.get(name, set()))) if "rel_index" in dir() else None
                skel47 = bool(re.search(r"同为|一个[^，。]{0,8}一个|互相", str(rel.get("tie") or "") + mirror_tie44))
                if both47 is False:
                    agree_kind47 = "单向记录"
                elif skel47:
                    agree_kind47 = "互认·措辞"
                else:
                    agree_kind47 = "互认·内容"
            # 第 48 轮：句式之外还剩什么（只对「互认·措辞」算）
            beyond_mine = beyond_mirror = ""
            if agree_kind47 == "互认·措辞":
                def _strip_skel48(txt48):
                    t48 = str(txt48 or "").strip()
                    t48 = re.sub(r"^(同为|都是)[^，。]{0,12}[，。]?", "", t48)
                    t48 = re.sub(r"^一个[^，。]{0,10}[，。]?", "", t48)
                    return t48.strip("，。 ")
                beyond_mine = _strip_skel48(rel.get("tie"))
                beyond_mirror = _strip_skel48(mirror_tie44)
            rel_list.append({"name": other, "tie": str(rel.get("tie") or "").strip(), "quote": quote, "quoteLine": quote_line,
                             "agreeKind": agree_kind47,
                             "beyondMine": beyond_mine, "beyondMirror": beyond_mirror,
                             "beyondNote": str(rel.get("beyondNote") or ""),
                             "quoteBefore": quote_before, "quoteAfter": quote_after,
                             "quoteShape": quote_shape75,
                             "callName": call_name75(other, tagged_lines(texts.get(name, ""))),
                             "tone": tone76(quote)[0], "toneWhy": tone76(quote)[1],
                             "coScene": co_scene77(other, texts.get(name, ""), ALIASES),
                             "coBoth": co_both78(name, other, texts, ALIASES),
                             "quoteCtxHidden": quote_ctx_hidden, "why": why,
            "divergence": divergence_125(rel.get("tie"), mirror_tie44),
            "mirrorTie": mirror_tie44,
                             "mirrorNote": str(rel.get("mirrorNote") or ""),
                             "rekoNote": str(rel.get("rekoNote") or ""),
            "tieOverlap": tie_overlap45,
            "tieView": tie_view45,
                             "support": support, "direction": direction, "basis": basis,
                             "said": mine_cnt, "heard": their_cnt, "comention": comention,
                             "topics": topics_out, "labels": label_hits,
                             "naming": naming})

        # 第 37 轮：她在台词里点名过、但次数 <2 的人——按「点名一次」补进关系，附原话
        known = {str(r.get("name") or "").split(" / ")[0].strip() for r in (persona.get("relations") or []) if isinstance(r, dict)}
        for p2 in names:
            if p2 == name or p2 in known:
                continue
            hit = count_name(texts.get(name, ""), p2, names)
            if hit < 1 or hit >= 2:
                continue
            q37 = ""
            for raw_line in texts.get(name, "").split("\n"):
                line = raw_line
                if not line.strip() or line.lstrip().startswith("#") or re.match(r"^[A-Za-z_]\w*:", line.strip()):
                    continue
                line = re.sub(r"^\s*-\s*", "", line)
                line = re.sub(r"`[^`]*`", "", line).strip()
                if len(line) < 6 or len(line) > 90 or p2 not in line:
                    continue
                if TS.has_banned(line) or TS.looks_suggestive(line) or TS.is_erotic(line):
                    continue
                q37 = line
                break
            # 第 60 轮：这条分支早于「行号」那一轮，用与 sample_lines 相同的口径补行号，
            # 否则「有原话却没出处」的 17 条永远补不上。
            q37_line = (LC.find(name, q37) if LC is not None else (sample_lines(texts.get(name, ""), [q37]) or [None])[0]) if q37 else None
            rel_list.append({
                "name": p2, "tie": "（她的台词里点名过一次）", "why": {"mutual": False, "tiers": [], "scenes": [], "tieNames": False,
                "external": False, "prose": "self", "weak": not q37},
                "support": "setup", "direction": "none", "basis": "mention",
                "said": hit, "heard": 0, "comention": [], "topics": [], "labels": [], "naming": "",
                "quote": q37, "quoteLine": q37_line,
                "quoteBefore": "", "quoteAfter": "", "quoteCtxHidden": False,
            "quoteShape": {"before": "", "after": ""},
         "tone": tone76(q37)[0], "toneWhy": tone76(q37)[1],
                "coScene": co_scene77(other, texts.get(name, ""), ALIASES),
            })

        # 第 43 轮：句式统计 —— 平均句长 / 问句占比 / 感叹号密度 / 自称
        lines43 = []
        for raw43 in (texts.get(name, "") or "").splitlines():
            line43 = raw43.strip()
            if not line43.startswith("- "):
                continue
            body43 = re.sub(r"^`[^`]*`\s*", "", line43[2:].strip())
            if not body43 or has_banned(body43) or looks_suggestive(body43) or is_erotic(body43):
                continue
            lines43.append(body43)
        style43 = None
        if len(lines43) >= 8:
            n43 = len(lines43)
            avg43 = round(sum(len(x) for x in lines43) / n43, 1)
            q43 = sum(1 for x in lines43 if x.rstrip("」』）) ").endswith(("？", "?")))
            ex43 = round(sum(x.count("！") + x.count("!") for x in lines43) / n43, 2)
            PRON43 = ["妾身", "本人", "老夫", "老子", "咱", "俺", "人家", "我"]
            pron_counts43 = [(w43, "".join(lines43).count(w43)) for w43 in PRON43]
            pron43 = ""
            for w43, c43 in pron_counts43:
                if c43 >= max(3, n43 // 5):
                    pron43 = w43
                    break
            style43 = {"lines": n43, "avgLen": avg43, "ask": round(100.0 * q43 / n43),
                       "exclPerLine": ex43, "pronoun": pron43,
                       "hearts": sum(x.count("♡") + x.count("♥") for x in lines43),
                       "notes": sum(x.count("♪") for x in lines43)}

            # 第 73 轮：把统计口径摊开 —— 每个指标各抽三条具体句子，带行号，可点回原文核对
            def _proof73(texts73):
                rows73 = {}
                try:
                    for i73, item73 in enumerate(LC.rows(name) if LC else [], start=1):
                        # rows() 返回 (正文, 是否遮蔽) 二元组，正文先取出来再比
                        text73 = item73[0] if isinstance(item73, (tuple, list)) else item73
                        rows73.setdefault(str(text73).strip()[:12], i73)
                except Exception:
                    rows73 = {}
                def pick73(items73):
                    out73 = []
                    for t73 in items73:
                        key73 = t73.strip()[:12]
                        out73.append({"l": rows73.get(key73, 0), "t": t73})
                    return out73
                # 样本句只挑「摆到页面上也干净」的：避开成人向语境的邻词，并控制在 80 字内
                DENY73 = ("生殖", "交尾", "繁殖", "裸", "身体", "床上", "房间", "胸", "腿", "腰", "吻")
                pool73 = [x for x in lines43 if not any(w73 in x for w73 in DENY73)]
                ask73 = [x for x in pool73 if x.rstrip("」』）) ").endswith(("？", "?"))]
                exl73 = [x for x in pool73 if ("！" in x or "!" in x)]
                longest73 = sorted(pool73, key=len, reverse=True)[:3]
                shortest73 = sorted(pool73, key=len)[:3]
                return {"longest": pick73(longest73), "shortest": pick73(shortest73),
                        "asks": pick73(ask73[:3]), "exclaims": pick73(exl73[:3]),
                        "pronounCounts": [{"w": w73, "n": c73} for w73, c73 in pron_counts43 if c73]}
            style_proof73 = _proof73(lines43)

        # 第 42 轮：口气原话 —— 从她自己的台词里挑最能代表「怎么说话」的句子
        habits42 = [str(h) for h in (persona.get("habits") or []) if str(h).strip()]
        tu42 = str(persona.get("toUser") or "").strip()
        voice42 = str(persona.get("voice") or "")
        m42 = re.search(r"第一人称[「『](.{1,3}?)[」』]", voice42)
        mine42 = m42.group(1) if m42 else ""
        voice_q42, seen42 = [], set(str(x)[:12] for x in samples)
        scored42 = []
        for raw42 in (texts.get(name, "") or "").splitlines():
            line42 = raw42.strip()
            if not line42.startswith("- "):
                continue
            body42 = line42[2:].strip()
            body42 = re.sub(r"^`[^`]*`\s*", "", body42)
            if not (8 <= len(body42) <= 40):
                continue
            if has_banned(body42) or looks_suggestive(body42) or is_erotic(body42):
                continue
            if body42[:12] in seen42:
                continue
            score42 = sum(3 for h in habits42 if h and h in body42)
            if tu42 and tu42 in body42:
                score42 += 2
            if mine42 and mine42 in body42:
                score42 += 1
            scored42.append((score42, body42))
        scored42.sort(key=lambda x: -x[0])
        for score42, body42 in scored42:
            if len(voice_q42) >= 3:
                break
            if body42[:12] in seen42:
                continue
            seen42.add(body42[:12])
            voice_q42.append(body42)
        # 第 72 轮：给每句口气原话补台词行号（与样例同一套行表，保证能点回原文）
        # 第 172 轮：底稿可以手写 voiceQuotes——自动挑句不会判断「这句是不是玩笑式的
        # 露骨台词」，遇到 `#L94`/`#L104`（「搞５Ｐ」）这种通过 has_banned 的句子，
        # 只能靠人在底稿里点名要哪两句。
        vq42 = [str(x).strip() for x in (persona.get("voiceQuotes") or []) if str(x).strip()]
        if not vq42:
            vq42 = voice_q42
        # 第 172 轮：称呼/禁令这类锚点要扫到「手写 + 自动」的并集，手写两句不该把覆盖变窄
        pool72 = list(vq42) + [x for x in voice_q42 if x not in vq42]
        voice_lines72 = []
        for body42 in vq42:
            try:
                voice_lines72.append(LC.find(name, body42) if LC else None)
            except Exception:
                voice_lines72.append(None)

        keywords = card_keywords(texts.get(name, ""), names)
        if not keywords:
            keywords = [dict(item, auto=True) for item in auto_terms(texts.get(name, ""), names)]
        # 第 74 轮：每个关键词挂最多两条实例句（带行号），并标清来源是词表命中还是自动提词
        KW_DENY = ("生殖", "交尾", "繁殖", "裸", "身体", "床上", "房间", "胸", "腿", "腰", "吻")
        clean74 = tagged_lines(texts.get(name, ""))
        for kw in keywords:
            term = kw.get("term") or ""
            picked = []
            for body, _ in clean74:
                if len(picked) >= 2:
                    break
                if term not in body:
                    continue
                if any(w in body for w in KW_DENY):
                    continue
                if len(body) < 4 or len(body) > 80:
                    continue
                if body in [x["t"] for x in picked]:
                    continue
                line74 = LC.find(name, body) if LC else None
                if not line74:
                    continue
                picked.append({"l": line74, "t": body})
            kw["examples"] = picked
            kw["source"] = "auto" if kw.get("auto") else "topics"
        # 第 77 轮：关系的证据强度（E1–E4）——只由前面已经算出来的可核字段加权，不引入任何新判断
        for rel77 in rel_list:
            items77 = []
            if str(rel77.get("quote") or "").strip():
                items77.append({"k": "台词原话", "w": 3})
            if (rel77.get("coBoth") or {}).get("both"):
                items77.append({"k": "双向同段", "w": 2})
            elif (int(((rel77.get("coBoth") or {}).get("mine")) or 0) > 0
                  or int(((rel77.get("coBoth") or {}).get("theirs")) or 0) > 0
                  or int(((rel77.get("coScene") or {}).get("count")) or 0) > 0):
                # 单侧也算：她提过对方，或者只有对方的档案里提过她，都算「同场」的弱证据
                items77.append({"k": "同段共现", "w": 1})
            if int(rel77.get("heard") or 0) >= 2:
                items77.append({"k": "被对方提到", "w": 1})
            if rel77.get("topics"):
                items77.append({"k": "共同话题", "w": 1})
            if str(rel77.get("naming") or "").strip():
                items77.append({"k": "同名或头衔", "w": 1})
            score77 = sum(x["w"] for x in items77)
            level77 = "E4" if score77 >= 5 else ("E3" if score77 >= 4 else ("E2" if score77 >= 2 else "E1"))
            rel77["evidence"] = {"level": level77, "score": score77, "items": items77,
                                 "zero": score77 == 0}

        index[name] = {
            # 第 91 轮：底稿 aliases（语料实测 + 设定本名）优先，缺失时退回硬编码表
            "aliases": list(dict.fromkeys(
                [str(x) for x in (persona.get("aliases") or []) if str(x).strip()]
                + list(ALIASES.get(name, [])))),
            # 第 202 轮：卡名取哪套写法，写进卡面而不是只写在 notes 里。
            # 伊迪斯/伊迪丝、罗莉娜/罗丽娜 这两组，卡名与台词档正文用字不同，
            # 读者在页面上看不出「为什么这张卡叫这个」——给一张卡一条 nameRule。
            "nameRule": str(persona.get("nameRule") or "").strip()[:200],
            "sheet": entry.get("sheet") or "",
            "title": str(persona.get("title") or "").strip(),
            "identity": str(persona.get("identity") or "").strip(),
            "story": str(persona.get("story") or "").strip(),
            "storyNote": str(persona.get("storyNote") or "").strip()[:200],
        "wantsBasis": wants_basis_122([str(x) for x in (persona.get("wants") or []) if str(x).strip()], LC.rows(name)),
        "battleBasis": persona.get("battleBasisSrc") or battle_basis_123(LC.rows(name)),
        "battleNote": str(persona.get("battleNote") or "").strip()[:200],
        "identityBasis": identity_basis_124(LC.rows(name)),
            "core": str(persona.get("core") or "").strip(),
            "wants": [str(x) for x in (persona.get("wants") or []) if str(x).strip()],
            "relations": rel_list,
            "voice": str(persona.get("voice") or "").strip(),
            "habits": [x["w"] for x in _habits_final_95(
            [str(h) for h in (persona.get("habits") or []) if str(h).strip()],
            LC.rows(name) if LC else [], name, DENY89)],
        "habitsProof": _habits_final_95(
            [str(x) for x in (persona.get("habits") or []) if str(x).strip()],
            LC.rows(name) if LC else [], name, DENY89),
            "toUser": str(persona.get("toUser") or "").strip(),
            "taboo": str(persona.get("taboo") or "").strip(),
            "confidence": str(persona.get("confidence") or "medium"),
            "lines": len(items),
            "scenes": read_scenes(path),
            "samples": samples,
            # 第 191 轮：sampleNote 里「候选池 N 行」的 N 就是这个数，闸门拿它核
            "samplePool": len(sample_pool),
            # 第 140 轮：样例之外再给 5 句，分散在整份台词档里，全部带行号
            "extraSamples": extra_samples_140(
                name,
                LC.rows(name) if LC else [],
                list(samples or []) + [str(x) for x in (voice_q42 or []) if isinstance(x, str)]
                + [str((r.get("quote") or "")) for r in (persona.get("relations") or []) if isinstance(r, dict)],
                DENY89,
            ),
            "voiceQuotes": vq42,
            "voiceLines": voice_lines72,
            # 第 89 轮：只靠台词成立的卡，标出「本段依据的两句原文」，把推断与引证分开
            "storyBasis": story_basis_89(name, vq42, voice_lines72),
        "storyBasisNote": str(persona.get("storyBasisNote") or ""),
            # 第 90 轮：内核也得有锚点——一句原文 + 它支撑内核的哪一小句
            "coreBasis": core_basis_90(persona.get("core"), vq42, voice_lines72, name),
            # 第 90 轮：锚点缺失时写清原因（台词档里没有可用句），不留空白
            "coreNote": ("" if core_basis_90(persona.get("core"), vq42, voice_lines72, name)
                         else "台词档里没有可用作锚点的句子（太短、或整条都过不了清洗闸）"),
            # 第 92 轮：「怎么称呼你」也标出处——有原话就挂锚点，没有就写原因
            "toUserBasis": to_user_basis_92(tu42, pool72, [], name=name),
            "toUserNote": ("" if to_user_basis_92(tu42, pool72, [], name=name)
                           else ("台词档里带称呼的句子都涉及性方面的玩笑，按规矩不引"
                    if tu_blocked72(pool72)
                    else "台词档里没有直接称呼「你」的句子（多数台词是对第三人或自言自语）")),
            # 第 93 轮：「不会做的事」也标出处——有禁令口气的原话就挂锚点
            "tabooBasis": taboo_basis_93(vq42, voice_lines72, DENY89, LC.rows(name) if LC else []),
            "tabooNote": ("" if taboo_basis_93(vq42, voice_lines72, DENY89, LC.rows(name) if LC else [])
                          else "台词档里没有明确的禁令口气的话（多数是叙述、自嘲或反问）。"),
            "style": style43,
        "styleProof": style_proof73,
            "evidence": {
                "lines": raw_lines,
                "usable": len(items),
                "samples": len(samples),
                "sampleHits": sum(1 for x in samples if x[:12] and x[:12] in joined),
                "source": "台词档" if raw_lines else "无台词档",
            },
        }
        if str(persona.get("battle") or "").strip():
            index[name]["battle"] = str(persona["battle"]).strip()

        # 「台词里被谁提到」：只看真人设卡之间的互指，旁白/其他角色另计
        by, narr = [], 0
        for other in names:
            if other == name or other not in texts:
                continue
            cnt = count_name(texts[other], name, names)
            if cnt < 2:
                continue
            by.append({"name": other, "count": cnt})
        by.sort(key=lambda x: -x["count"])
        # 旁白 / 其他角色不在 names 里，要单独统计
        for key in ("旁白", "_其他角色"):
            if key in texts:
                narr += count_name(texts[key], name, names)
        # 反向：她自己提到谁（同一批台词档，方向相反）
        mine = texts.get(name, "")
        refers = []
        for other in names:
            if other == name:
                continue
            cnt = count_name(mine, other, names)
            if cnt >= 2:
                refers.append({"name": other, "count": cnt})
        refers.sort(key=lambda x: -x["count"])
        index[name]["mentions"] = {"by": by[:20], "narration": narr, "references": refers[:20]}
        # 第 82 轮：只提过一次的「擦肩而过」——她顺口提过谁一次 / 谁顺口提过她一次
        graze, grazed_by = [], []
        for other in names:
            if other == name:
                continue
            if other in texts:
                cnt_b = count_name(texts[other], name, names)
                if cnt_b == 1:
                    ln = first_mention_line(texts[other], name, other)
                    if ln:
                        grazed_by.append({"name": other, "l": ln[0], "t": ln[1]})
            cnt_a = count_name(mine, other, names)
            if cnt_a == 1:
                ln = first_mention_line(mine, other, name)
                if ln:
                    graze.append({"name": other, "l": ln[0], "t": ln[1]})
        index[name]["graze"] = graze[:4]
        index[name]["grazedBy"] = grazed_by[:4]
        index[name]["keywords"] = keywords
        if not keywords:
            index[name]["keywordsNote"] = (
                "她的台词里没有反复出现的世界观名词（关键词表 44 个词零命中），"
                "所以这一栏空着——不是没填，是她的台词不谈这些。")
        # 第 38 轮：独处角色——两边台词互不提及、关系全落在推断上
        index[name]["solo"] = bool(
            not by and not refers
            and all((r.get("basis") == "inferred") for r in index[name].get("relations") or [])
        )
        # 第 39 轮：独处角色补一句「设定层」——把已有的 tie 原样读出来，不新造关系
        if index[name]["solo"]:
            base_label = {"title": "称号里写着", "community": "社区段提到过", "naming": "名字同源",
                          "tale": "同源童话", "comention": "共提同一个第三人", "label": "同阵营",
                          "topic": "反复提到同一个词", "mention": "台词点名过一次", "inferred": "只有设定层对应"}
            bits39 = []
            for r39 in (index[name].get("relations") or [])[:3]:
                if not isinstance(r39, dict):
                    continue
                b39 = str(r39.get("basis") or "inferred")
                bits39.append("%s（%s）" % (str(r39.get("name") or ""), base_label.get(b39, "设定层")))
            index[name]["soloNote"] = ("设定层：" + "、".join(bits39)) if bits39 else "设定层也没有登记任何关系"

        # 第 40 轮：quiet —— 台词里没点到任何名字（<2 次不进 references），但关系里有非推断的依据
        _m40 = index[name].get("mentions") or {}
        _mention40 = bool(_m40.get("by") or _m40.get("references") or (_m40.get("narration") or 0))
        _strong40 = [r for r in (index[name].get("relations") or [])
                     if str(r.get("basis") or "inferred") != "inferred"]
        if not index[name].get("solo") and not _mention40 and _strong40:
            index[name]["quiet"] = True
            index[name]["quietNote"] = ("台词里没有点到对方的名字（%d 次以内不计），关系依据见上：%s"
                                        % (1, "、".join(str(r.get("name")) for r in _strong40[:3])))

        community = persona.get("community")
        if isinstance(community, dict):
            srcs = [str(x) for x in (community.get("sources") or []) if str(x).startswith("https://")]
            _summary = str(community.get("summary") or "")
            # 第 85 轮：新增 wiki 档——有百科条目可引，但条目本身没记争议。
            # 硬编一条分歧就是造假，所以单独成一档，页面照实写「无争议记录」。
            _declared = str(community.get("status") or "")
            _status = ("wiki" if (_declared == "wiki" and srcs)
                       else "sourced" if srcs
                       else ("video" if name in video_index() else "inferred"))
            # 第 70 轮：社区侧要能自证——status 决定「依据什么」，checkedTitles 记「查过哪些标题」
            _basis = (["词条", "流程"] if _status in ("sourced", "wiki")
                      else ["人物志", "台词"] if _status == "video"
                      else (["台词", "设定", "玩家讨论"] if _summary.startswith("社区") else ["台词", "设定"]))
            _checked = [str(x) for x in (community.get("checked") or []) if str(x).strip()]
            for _t in ("BLACK SOULS", "BLACK SOULS II", "%s(BLACK SOULS)" % name):
                if _t not in _checked:
                    _checked.append(_t)
            # 第 197 轮：checkedTitles 原来是 list(_checked)，于是这一栏里 82 条「标题」其实是
            # 站点名与说明句（rekowiki / 百度贴吧 / 已剔除成年向原文段…），而底稿里手写的
            # 39 条带来源标记的条目标题（…（rekowiki）／…（2DFan）／…（cvNNN））一条都没进
            # 产物 —— 页面上「查过：」显示的是站点名，不是条目名。改成只由底稿的
            # community.checkedTitles 加三条固定标题组成；站点名与说明句留在 checked 里。
            _titles = [str(x) for x in (community.get("checkedTitles") or []) if str(x).strip()]
            for _t in ("BLACK SOULS", "BLACK SOULS II", "%s(BLACK SOULS)" % name):
                if _t not in _titles:
                    _titles.append(_t)
            index[name]["community"] = {
                "summary": _summary,
                "notes": [str(x) for x in (community.get("notes") or []) if str(x).strip()],
                "consensus": [str(x) for x in (community.get("consensus") or []) if str(x).strip()],
                "dispute": [str(x) for x in (community.get("dispute") or []) if str(x).strip()],
                # 第 188 轮：把「怎么遇到她 / 怎么打 / 掉什么」从共识栏拆出来。
                # 这些条目都是词条原文，逐字可核，但答的不是「社区怎么评价她」。
                "mechanics": [str(x) for x in (community.get("mechanics") or []) if str(x).strip()],
                "checked": _checked,
                "checkedTitles": _titles,
                "basis": _basis,
                "sources": srcs,
                "videos": ([video_index()[name]] if name in video_index() else []),
                "status": _status,
                # 第 88 轮：仍未拿到词条的卡，写清「查过哪些站、结果如何」
                "searched": [x for x in (community.get("searched") or [])
                             if isinstance(x, dict) and x.get("site") and x.get("result")],
                # 第 195 轮：三栏逐条标出「这条能在词条里逐字找到」，页面挂「原文」标靠它
                "quoted": {_col: quoted_flags(name, [str(x) for x in (community.get(_col) or [])
                                                      if str(x).strip()])
                           for _col in COLS195},
            }
        else:
            index[name]["community"] = {"summary": "", "notes": [], "consensus": [], "dispute": [],
                                        "mechanics": [],
                                        "checked": ["BLACK SOULS", "BLACK SOULS II", "%s(BLACK SOULS)" % name],
                                        "checkedTitles": ["BLACK SOULS", "BLACK SOULS II", "%s(BLACK SOULS)" % name],
                                        "basis": ["台词", "设定"],
                                        "sources": [],
                                        "videos": ([video_index()[name]] if name in video_index() else []),
                                        "status": ("video" if name in video_index() else "inferred"),
                                        "quoted": {_col: [] for _col in COLS195},
                                        "searched": [x for x in ((persona.get("community") or {}).get("searched") or [])
                                                     if isinstance(x, dict) and x.get("site") and x.get("result")]}
        _own = {name} | set(persona.get("aliases") or []) | set(names)
        index[name]["worldterms"] = world_terms(name, texts.get(name, ""), _own)
        if persona.get("sampleNote"):
            index[name]["sampleNote"] = persona["sampleNote"]
        elif index[name]["confidence"] == "low":
            index[name]["sampleNote"] = "台词量偏少，口气按有限样本推定"
        if LC is not None:
            index[name]["sampleLines"] = [LC.find(name, x) for x in (index[name].get("samples") or [])]
        else:
            index[name]["sampleLines"] = sample_lines(texts.get(name, ""), index[name].get("samples") or [])
        # 第 192 轮：样例三条的取材跨度（精确匹配），供闸门判断「三条是不是挤在一段里」。
        span = sample_spans(texts.get(name, ""), index[name].get("samples") or [])
        if span:
            index[name]["sampleSpan"] = span[1]
            index[name]["sampleLinesTotal"] = span[2]
        # 第 193 轮：样例是不是整行原文（all / some / none），供闸门核对 note 里的「逐字」二字。
        verb = sample_verbatim(texts.get(name, ""), index[name].get("samples") or [])
        if verb:
            index[name]["sampleVerbatim"] = verb
        _final_filter_140(index[name])
        report.append((name, index[name]["confidence"], len(samples)))

    # 第 104 轮：世界观词的区分度——这个词在多少张卡的台词里出现过
    _spread = {}
    for _n, _c in index.items():
        if not isinstance(_c, dict):
            continue
        for _t in (_c.get("worldterms") or []):
            if not isinstance(_t, dict):
                continue
            _k = str(_t.get("term") or "")
            if _k:
                _spread.setdefault(_k, set()).add(_n)
    for _n, _c in index.items():
        if not isinstance(_c, dict):
            continue
        for _t in (_c.get("worldterms") or []):
            if isinstance(_t, dict):
                _t["spread"] = len(_spread.get(str(_t.get("term") or ""), ()))

    # 第 105 轮：信度档的依据写成可复核的三项检查
    for _n, _c in index.items():
        if not isinstance(_c, dict):
            continue
        _com = _c.get("community") or {}
        _has_entry = bool(_com.get("sources")) or (_com.get("status") in ("sourced", "wiki"))
        _cites = 0
        for _k in ("samples", "voiceQuotes", "graze", "grazedBy", "storyBasis", "coreBasis"):
            _v = _c.get(_k)
            if isinstance(_v, list):
                _cites += len(_v)
            elif isinstance(_v, dict):
                _cites += 1
        _samp = _c.get("samples") if isinstance(_c.get("samples"), list) else []
        _vq = _c.get("voiceQuotes") if isinstance(_c.get("voiceQuotes"), list) else []
        _rel = 0
        for _k in ("graze", "grazedBy"):
            _v = _c.get(_k)
            if isinstance(_v, list):
                _rel += len(_v)
        _anc = 0
        for _k in ("storyBasis", "coreBasis", "battleBasis"):
            _v = _c.get(_k)
            if isinstance(_v, list):
                _anc += len(_v)
            elif isinstance(_v, dict):
                _anc += 1
        _lines = int(_c.get("lines") or 0)
        # 第 185 轮：原来把六类锚点合成一个「逐字引文 N 处」，读者会以为都是台词原句。
        # 拆成三项：台词原句（样例 + 口气原话）· 出处（story/core/battle 锚点）· 关系引文（谁点名谁）。
        _bits = []
        _bits.append("有社区词条" if _has_entry else "无社区词条")
        _bits.append("台词原句 %d 条" % (len(_samp) + len(_vq)))
        _bits.append("出处 %d 处" % _anc)
        _bits.append("关系引文 %d 条" % _rel)
        _bits.append("台词 %d 行" % _lines)
        _c["confidenceWhy"] = "·".join(_bits)

    annotate_oneway_126(index)
    annotate_weak127(index)
    print('tie align:', annotate_tie128(index))
    out_index = os.path.join(args.out_dir, "index.json")
    with io.open(out_index, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=2)

    with io.open(args.doc, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("# 对话人设总表\n\n")
        fh.write("由 `tools/personas_src.json`（人工底稿）与 `BLACKSOULS-台词/`（解包台词）合成，"
                 "运行 `py tools/build_personas.py` 重新生成。\n\n")
        fh.write("`confidence` 表示底气：**high** = 有明确设定或足够台词可依；"
                 "**medium** = 主要从台词语气推断；**low** = 台词很少，靠称号与场合推断。\n\n")
        fh.write("| 角色 | 身份 | 台词数 | confidence |\n| --- | --- | --- | --- |\n")
        for name, info in index.items():
            fh.write("| %s | %s | %d | %s |\n" % (name, info["title"], info["lines"], info["confidence"]))
        fh.write("\n---\n")
        for name, info in index.items():
            fh.write("\n## %s\n\n" % name)
            fh.write("- **身份**：%s\n" % info["title"])
            fh.write("- **内核**：%s\n" % info["core"])
            fh.write("- **口吻**：%s\n" % info["voice"])
            if info["habits"]:
                fh.write("- **口癖**：%s\n" % "、".join(info["habits"]))
            if info["toUser"]:
                fh.write("- **怎么称呼你**：%s\n" % info["toUser"])
            if info["taboo"]:
                fh.write("- **不会做的事**：%s\n" % info["taboo"])
            if info["samples"]:
                fh.write("- **台词样例**：\n")
                for s in info["samples"]:
                    fh.write("  - %s\n" % s)

    # 散文段落也过一遍闸：命中的打印出来（不静默吞掉）
    for name, info in index.items():
        for field in ("title", "identity", "story", "core", "voice", "toUser", "taboo"):
            text = info.get(field) or ""
            if text and (has_banned(text) or looks_suggestive(text)):
                prose_hits.append((name, field))
        for item in info.get("wants") or []:
            if has_banned(item) or looks_suggestive(item):
                prose_hits.append((name, "wants"))
        for item in info.get("habits") or []:
            if has_banned(item) or looks_suggestive(item):
                prose_hits.append((name, "habits"))
        community = info.get("community") or {}
        for item in [community.get("summary") or ""] + list(community.get("notes") or []):
            if item and (has_banned(item) or looks_suggestive(item)):
                prose_hits.append((name, "community"))

    ok = sum(1 for r in report if r[1] != "NO_SRC")
    print("personas %d / %d, doc -> %s" % (ok, len(roster), os.path.basename(args.doc)))
    no_sample = [r[0] for r in report if r[2] == 0]
    if no_sample:
        print("no samples: " + json.dumps(no_sample, ensure_ascii=True))
    if bad_samples:
        print("dropped hand-written samples: " + json.dumps(bad_samples, ensure_ascii=True))
    if prose_hits:
        print("WARN banned/suggestive prose: " + json.dumps(prose_hits, ensure_ascii=True))
    if VERIFY174:
        print("fixed basis lines (172): " + json.dumps(VERIFY174, ensure_ascii=True))
    src_count = sum(1 for x in index.values() if (x.get("community") or {}).get("sources"))
    print("community sources: %d / %d cards" % (src_count, len(index)))


if __name__ == "__main__":
    main()
