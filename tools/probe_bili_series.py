# -*- coding: utf-8 -*-
"""第 85 轮：改用「作品名不同写法」搜 B 站专栏，找全角色综述类文章。

上一轮只搜角色名，29 个名字只命中 3 个。这一轮反过来：
先找「讲这个游戏的人物/角色」的文章，再看文章里连带提到哪些角色。
用法： py -u tools/probe_bili_series.py [--dry]
"""
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

PKG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")
MIXIN = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
         33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
         26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
         20, 34, 44, 52]

QUERIES = [
    "BLACK SOULS 2 人物",
    "BLACK SOULS II 角色",
    "black souls2 人物介绍",
    "黑魂2 人物",           # 中文圈的常用简称（注意与《黑暗之魂2》区分，靠身份闸过滤）
    "bs2 角色",
]
GATE = ("black souls", "blacksouls", "黑魂", "寿司", "トロ")
DENY = ("可以指", "黑暗之魂", "dark souls")


def cookie():
    req = urllib.request.Request("https://www.bilibili.com/", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        raw = r.headers.get_all("Set-Cookie") or []
    for item in raw:
        if item.startswith("buvid3="):
            return item.split(";")[0]
    return ""


def get(url, ck):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Cookie": ck,
        "Referer": "https://www.bilibili.com/",
    })
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode("utf-8"))


def wbi_keys(ck):
    nav = get("https://api.bilibili.com/x/web-interface/nav", ck)
    img = (nav.get("data") or {}).get("wbi_img") or {}
    s = img.get("img_url", "") + img.get("sub_url", "")
    raw = re.findall(r"/([0-9a-z]+)\.", s)
    raw = (raw + ["", ""])[:2]
    table = "".join(raw)
    return "".join(table[i] for i in MIXIN if i < len(table))[:32]


def search(term, ck, mixin):
    q = urllib.parse.urlencode({"search_type": "article", "keyword": term, "page": 1})
    ts = str(int(time.time()))
    # w_rid 由 query + wts + mixin 的 md5 得到
    import hashlib
    params = dict(urllib.parse.parse_qsl(q))
    params["wts"] = ts
    ordered = "&".join("%s=%s" % (k, params[k]) for k in sorted(params))
    params["w_rid"] = hashlib.md5((ordered + mixin).encode()).hexdigest()
    url = "https://api.bilibili.com/x/web-interface/wbi/search/type?" + urllib.parse.urlencode(params)
    js = get(url, ck)
    items = ((js.get("data") or {}).get("result") or [])
    out = []
    for it in items:
        title = re.sub(r"<[^>]+>", "", it.get("title") or "")
        brief = re.sub(r"<[^>]+>", "", it.get("desc") or it.get("content") or "")
        blob = (title + " " + brief).lower()
        if not any(g in blob for g in GATE):
            continue
        if any(d in blob for d in DENY):
            continue
        cid = it.get("id") or it.get("aid")
        if cid:
            out.append((str(cid), title, brief[:80]))
    return out


def main():
    ck = cookie()
    mixin = wbi_keys(ck)
    seen, hits = set(), []
    for term in QUERIES:
        try:
            got = search(term, ck, mixin)
        except Exception as exc:                      # noqa: BLE001
            print("  ! %s -> %s" % (term, exc))
            continue
        print("  %-22s %d 条过闸" % (term, len(got)))
        for cid, title, brief in got:
            if cid in seen:
                continue
            seen.add(cid)
            hits.append({"cv": cid, "title": title, "brief": brief, "query": term})
        time.sleep(0.6)
    print("\n合计 %d 篇（去重后）" % len(hits))
    for h in hits:
        print("  cv%-10s %s" % (h["cv"], h["title"][:60]))
    if "--dry" not in sys.argv:
        out = os.path.join(PKG, "tools", "_bili_series.json")
        io.open(out, "w", encoding="utf-8", newline="\n").write(
            json.dumps(hits, ensure_ascii=False, indent=1))
        print("\n写入 %s" % out)


if __name__ == "__main__":
    main()
