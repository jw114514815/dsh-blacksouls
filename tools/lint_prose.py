# -*- coding: utf-8 -*-
import io, json, os, re, sys
sys.stdout.reconfigure(encoding="utf-8")
base = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
cards = json.load(io.open(os.path.join(base, "assets", "personas", "index.json"), encoding="utf-8"))

QUOTE = re.compile(r"「[^」]*」")
META_WORDS = ["本质", "内核是", "象征", "隐喻", "某种意义上", "某种程度上", "一言以蔽之",
              "值得注意的是", "不仅仅是", "不只是", "可以说", "仿佛", "宛如", "如同",
              "宿命", "虚无", "救赎", "永恒", "孤独"]
# 第 97 轮：「命运」是角色自己的词（小红帽台词里就有），单个出现不算 DS 味；
# 但两个以上抽象名词堆叠仍然报。
ABSTRACT = ["命运", "存在", "意义", "虚无", "宿命", "救赎", "永恒", "孤独", "灵魂", "自由", "真理"]
# 官方称号 / 设定术语白名单（引用与专名不算 DS 味）
ALLOW = ["虚无的少女", "白之女王"]

def strip_quotes(text):
    t = QUOTE.sub("", str(text or ""))
    for a in ALLOW:
        t = t.replace(a, "")
    return t

def scan(text):
    text = str(text or "")
    t = strip_quotes(text)
    hits = [w for w in META_WORDS if w in t]
    ab = [w for w in ABSTRACT if w in t]
    if len(ab) >= 2:
        hits.append("抽象堆叠:" + "/".join(ab))
    if text.count("——") >= 3:
        hits.append("破折号x%d" % text.count("——"))
    if re.search(r"既是.{0,12}又是", t):
        hits.append("既…又…")
    if re.search(r"不是.{0,14}而是", t):
        hits.append("不是…而是…")
    return hits

FIELDS = ["title", "identity", "story", "core", "battle", "voice", "toUser", "taboo"]
rows = []
SCANNED = [0]
for name, c in cards.items():
    for f in FIELDS:
        h = scan(c.get(f) or "")
        if h: rows.append((name, f, h, (c.get(f) or "")[:54]))
    # samples 是台词原文引用，不是自撰散文，跳过
    for key in ("wants", "habits"):
        for i, s in enumerate(c.get(key) or []):
            h = scan(s)
            if h: rows.append((name, key + "[%d]" % i, h, s[:46]))
    for i, n in enumerate((c.get("community") or {}).get("notes") or []):
        h = scan(n)
        if h: rows.append((name, "community.notes[%d]" % i, h, n[:46]))
    # 第 97 轮扩面：关系描述、社区三栏、口头原话之外的散文
    for i, r in enumerate(c.get("relations") or []):
        h = scan(r.get("tie") or "")
        if h: rows.append((name, "relations[%d].tie" % i, h, (r.get("tie") or "")[:46]))
        h = scan((r.get("why") or {}).get("label") if isinstance(r.get("why"), dict) else "")
        if h: rows.append((name, "relations[%d].why" % i, h, str(r.get("why"))[:46]))
    com = c.get("community") or {}
    for k in ("summary", "statusWhy"):
        h = scan(com.get(k) or "")
        if h: rows.append((name, "community." + k, h, (com.get(k) or "")[:46]))
    for k in ("consensus", "dispute"):
        for i, n in enumerate(com.get(k) or []):
            h = scan(n)
            if h: rows.append((name, "%s.%s[%d]" % ("community", k, i), h, n[:46]))
# 第 138 轮：把这两年新加的“说明型”字段也拉进来——它们全是自撰散文，最容易染上 DS 味。
NOTE_FIELDS = ("storyNote", "storyBasisNote", "coreNote", "tabooNote", "toUserNote",
               "keywordsNote", "sampleNote", "quoteCtxHidden", "mirrorNote", "beyondNote",
               "tieNote", "grazeNote", "confidenceWhy")
for name, c in cards.items():
    for f in NOTE_FIELDS:
        if c.get(f): SCANNED[0] += 1
        h = scan(c.get(f) or "")
        if h: rows.append((name, f, h, str(c.get(f))[:46]))
    for i, r in enumerate(c.get("relations") or []):
        for k in ("weakest", "mirrorNote", "beyondNote", "tieNote"):
            h = scan(r.get(k) or "")
            if h: rows.append((name, "relations[%d].%s" % (i, k), h, str(r.get(k))[:46]))
        for k in ("onewayWhy", "tieAlign"):
            v = r.get(k)
            if isinstance(v, dict):
                h = scan(v.get("text") or "")
                if h: rows.append((name, "relations[%d].%s.text" % (i, k), h, str(v.get("text"))[:46]))
        for k in ("divergence", "tieAlign"):
            v = r.get(k)
            if isinstance(v, dict):
                h = scan(v.get("kind") or "")
                if h: rows.append((name, "relations[%d].%s.kind" % (i, k), h, str(v.get("kind"))[:46]))
print("prose lint: %d hits（扫了 %d 段说明型字段 + 全部正文）" % (len(rows), SCANNED[0]))
print("prose lint: %d hits" % len(rows))
for r in rows:
    print(" | ".join([r[0], r[1], ",".join(r[2]), r[3].replace("\n", " ")]))
raise SystemExit(0 if not rows else 1)
