# -*- coding: utf-8 -*-
"""对「无来源」的卡，在系列总词条（BLACK SOULS / BLACK SOULS II）里找名字，
把命中处的句子打出来，作为可引用的系列级来源。"""
import io, json, re, sys, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding="utf-8")
API = "https://zh.moegirl.org.cn/api.php"
UA = "Mozilla/5.0 (compatible; dsh-blacksouls/1.0)"
TITLES = ["BLACK SOULS", "BLACK SOULS II"]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def extract(title):
    q = urllib.parse.urlencode({
        "action": "query", "format": "json", "prop": "extracts",
        "explaintext": "1", "redirects": "1", "titles": title,
    })
    data = json.loads(fetch(API + "?" + q))
    for page in data.get("query", {}).get("pages", {}).values():
        return page.get("extract") or ""
    return ""


cards = json.loads(io.open(r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\assets\personas\index.json", encoding="utf-8").read())
unsourced = [k for k, c in cards.items() if not (c.get("community") or {}).get("sources")]

texts = {}
for t in TITLES:
    texts[t] = extract(t)
    print("# %s -> %d chars" % (t, len(texts[t])))

io.open(r"C:\Users\江帏楷\AppData\Local\Temp\_series.json", "w", encoding="utf-8").write(json.dumps(texts, ensure_ascii=False))

for name in unsourced:
    aliases = [name] + list(cards[name].get("aliases") or [])
    aliases = [a for a in aliases if a and len(a) >= 2]
    hits = []
    for t, body in texts.items():
        for a in aliases:
            for m in re.finditer(re.escape(a), body):
                s = max(0, m.start() - 60)
                hits.append((t, a, body[s:m.end() + 90].replace("\n", " ")))
    print("\n== %s  (%d hits)" % (name, len(hits)))
    for t, a, seg in hits[:3]:
        print("   [%s] %s | %s" % (t, a, seg))
