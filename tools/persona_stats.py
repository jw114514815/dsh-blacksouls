# -*- coding: utf-8 -*-
"""统计每个角色的台词特征，给人设撰写当底稿。

用法：py persona_stats.py [--lines DIR] [--roster FILE] [--out FILE]
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
from collections import Counter

DEFAULT_LINES = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
DEFAULT_ROSTER = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\tools\faces_roster.json"
DEFAULT_OUT = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\tools\_persona_stats.json"

SELF = ["わたし", "私", "あたし", "僕", "ぼく", "おれ", "俺", "わし", "わたくし", "余", "我"]
TAILS = ["です", "ます", "だよ", "だね", "だわ", "のよ", "のね", "かな", "かしら", "でしょ",
         "ですね", "ますね", "だぞ", "だぜ", "よ", "ね", "わ", "ぞ", "ぜ", "さ"]
MARKS = ["♡", "♪", "☆", "……", "！", "？", "〜", "ww", "❤"]

HEAD = re.compile(r"^---\s*$(.*?)^---\s*$", re.S | re.M)


def read_lines(path):
    text = io.open(path, encoding="utf-8").read()
    meta = {}
    m = HEAD.search(text)
    body = text[m.end():] if m else text
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
    items = []
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith("- "):
            continue
        item = line[2:].strip()
        item = re.sub(r"^`[^`]*`\s*", "", item)   # 去掉标签
        if item:
            items.append(item)
    return meta, items


def analyze(items):
    text = "\n".join(items)
    n = len(items)
    lens = [len(x) for x in items] or [0]
    self_ref = Counter()
    for word in SELF:
        c = text.count(word)
        if c:
            self_ref[word] = c
    tails = Counter()
    for w in TAILS:
        c = text.count(w)
        if c:
            tails[w] = c
    marks = Counter({m: text.count(m) for m in MARKS if text.count(m)})

    # 复现率高的短句（≥3 字，出现 ≥2 次）
    phrases = Counter()
    for item in items:
        core = re.sub(r"[「」\s]", "", item)
        if 3 <= len(core) <= 18:
            phrases[core] += 1
    repeated = [(p, c) for p, c in phrases.most_common(8) if c >= 2]

    # 代表句：最长 6 条 + 最短 4 条（去重）
    uniq = list(dict.fromkeys(items))
    longest = sorted(uniq, key=len, reverse=True)[:6]
    shortest = sorted([x for x in uniq if 4 <= len(x) <= 14], key=len)[:4]

    return {
        "lines": n,
        "avg_len": round(sum(lens) / max(1, len(lens)), 1),
        "max_len": max(lens),
        "self_ref": self_ref.most_common(3),
        "tails": tails.most_common(6),
        "marks": marks.most_common(4),
        "repeated": repeated,
        "longest": longest,
        "shortest": shortest,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lines", default=DEFAULT_LINES)
    ap.add_argument("--roster", default=DEFAULT_ROSTER)
    ap.add_argument("--out", default=DEFAULT_OUT)
    args = ap.parse_args()

    roster = json.load(io.open(args.roster, encoding="utf-8"))["portraits"]
    files = {}
    for fname in os.listdir(args.lines):
        if fname.endswith(".md") and fname != "README.md":
            files[fname[:-3]] = os.path.join(args.lines, fname)

    out = {}
    missing = []
    for entry in roster:
        name = entry["name"]
        path = files.get(name)
        if not path:
            missing.append(name)
            continue
        meta, items = read_lines(path)
        stats = analyze(items)
        stats["sheet"] = entry["sheet"]
        stats["tier"] = entry["tier"]
        stats["file"] = os.path.basename(path)
        out[name] = stats

    with io.open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)

    have = len(out)
    print("roster %d, with lines %d, missing %d" % (len(roster), have, len(missing)))
    if missing:
        print("missing: " + json.dumps(missing, ensure_ascii=True))


if __name__ == "__main__":
    main()
