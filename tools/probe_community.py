#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""给还没有社区材料的卡找词条：逐个名字试探 moegirl 的几种标题写法。

口径（沿用之前的教训）：
- moegirl 的 `list=search` 不可用，只能用 `action=query&prop=extracts&explaintext` 按**精确标题**取；
- BLACK SOULS 的角色词条几乎都带后缀，`名字(BLACK SOULS)` / `名字（BLACK SOULS）` 两种括号都要试；
- 裸标题会命中同名的别的作品角色（格尔达＝FGO、福尔摩斯＝柯南道尔），所以要用两道身份闸：
  正文要出现 `BLACK SOULS` / `寿司` / `トロ`，且不能是 `可以指` 这类消歧义页。

用法：
    py tools/probe_community.py            # 打印每张卡命中了哪些标题
    py tools/probe_community.py --json out.json
"""

import argparse
import io
import json
import os
import sys
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(BASE, "assets", "personas", "index.json")
API = "https://zh.moegirl.org.cn/api.php"
UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://zh.moegirl.org.cn/",
}
POSITIVE = ("BLACK SOULS", "Black Souls", "black souls", "寿司", "トロ")
DISAMBIG = ("可以指", "消歧义", "同一名称")


def fetch_extract(title):
    query = urllib.parse.urlencode(
        {
            "action": "query",
            "format": "json",
            "formatversion": "2",
            "prop": "extracts",
            "explaintext": "1",
            "redirects": "1",
            "titles": title,
        }
    )
    request = urllib.request.Request(API + "?" + query, headers=UA)
    with urllib.request.urlopen(request, timeout=25) as response:
        doc = json.loads(response.read().decode("utf-8", "replace"))
    pages = (doc.get("query") or {}).get("pages") or []
    if not pages:
        return None
    page = pages[0]
    if page.get("missing"):
        return None
    return {
        "title": page.get("title"),
        "len": len(page.get("extract") or ""),
        "extract": page.get("extract") or "",
    }


def gates(hit):
    text = hit["extract"]
    if any(bad in text[:400] for bad in DISAMBIG):
        return False
    return any(word in text for word in POSITIVE)


def candidates(name):
    bare = name
    return [
        "%s(BLACK SOULS)" % bare,
        "%s（BLACK SOULS）" % bare,
        "%s(BLACK SOULS II)" % bare,
        bare,
    ]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", default="")
    parser.add_argument("--only", default="", help="只查这些名字（、分隔）")
    args = parser.parse_args()

    cards = json.load(io.open(INDEX, encoding="utf-8"))
    targets = []
    for name, card in cards.items():
        status = ((card.get("community") or {}).get("status") or "none")
        if status in ("sourced",):
            continue
        targets.append(name)
    if args.only:
        wanted = [part.strip() for part in args.only.split("、") if part.strip()]
        targets = [name for name in targets if name in wanted]

    report = {}
    for name in targets:
        found = []
        for title in candidates(name):
            try:
                hit = fetch_extract(title)
            except Exception as error:  # 网络问题不该中断整批
                print("  ! %s %s → %s" % (name, title, error))
                continue
            if not hit or hit["len"] < 200:
                continue
            ok = gates(hit)
            found.append(
                {"title": hit["title"], "len": hit["len"], "passed": ok}
            )
            if ok:
                break
        report[name] = found
        mark = "✓" if any(item["passed"] for item in found) else "·"
        detail = "；".join(
            "%s %d%s" % (item["title"], item["len"], "" if item["passed"] else "(未过闸)")
            for item in found
        )
        print("%s %s %s" % (mark, name, detail or "无命中"))

    if args.json:
        io.open(args.json, "w", encoding="utf-8", newline="\n").write(
            json.dumps(report, ensure_ascii=False, indent=1)
        )
        print("wrote", args.json)


if __name__ == "__main__":
    main()
