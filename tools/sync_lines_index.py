# -*- coding: utf-8 -*-
"""把台词档的统计同步进插件包（assets/lines/index.json）。

插件不该去读插件目录之外的东西，所以这里把「每个角色有多少句台词、来自哪些来源」
压成一个小 json 放进包里。说话人用名单来自 assets/personas/index.json，
没有台词档的人会被标成 0 行。

用法：
  py tools/sync_lines_index.py
  py tools/sync_lines_index.py --corpus <台词目录> --out <输出 json>
"""

import argparse
import io
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
DEFAULT_CORPUS = os.path.join(os.path.dirname(PKG), "BLACKSOULS-台词")
DEFAULT_OUT = os.path.join(PKG, "assets", "lines", "index.json")

THIN = 5        # 少于等于这么多行就算「台词少」
TAG_KEYS = ("剧情", "地图", "战斗")


def load_corpus(corpus):
    index_path = os.path.join(corpus, "_index.json")
    counts = {}
    if os.path.exists(index_path):
        data = json.load(io.open(index_path, encoding="utf-8"))
        for name, meta in (data or {}).items():
            if not isinstance(meta, dict):
                continue
            lines = meta.get("lines")
            counts[name] = {
                "lines": int(lines) if isinstance(lines, int) else 0,
                "tags": [t for t in (meta.get("tags") or []) if t in TAG_KEYS],
                "sheet": meta.get("sheet") or "",
            }
    return counts


def load_characters():
    path = os.path.join(PKG, "assets", "personas", "index.json")
    if not os.path.exists(path):
        return []
    data = json.load(io.open(path, encoding="utf-8"))
    return list((data or {}).keys())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--corpus", default=DEFAULT_CORPUS)
    ap.add_argument("--out", default=DEFAULT_OUT)
    args = ap.parse_args()

    corpus = load_corpus(args.corpus)
    characters = load_characters()

    out = {}
    thin = []
    missing = []
    for name in characters:
        info = corpus.get(name)
        if info is None:
            out[name] = {"lines": 0, "tags": [], "thin": True, "missing": True}
            thin.append(name)
            missing.append(name)
            continue
        lines = info["lines"]
        entry = {"lines": lines, "tags": info["tags"]}
        if lines <= THIN:
            entry["thin"] = True
            thin.append(name)
        out[name] = entry

    payload = {
        "version": 1,
        "characters": len(characters),
        "totalLines": sum(v["lines"] for v in out.values()),
        "thin": thin,
        "missing": missing,
        "counts": out,
    }

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    io.open(args.out, "w", encoding="utf-8", newline="\n").write(
        json.dumps(payload, ensure_ascii=False, indent=1, sort_keys=True))

    print("characters %d  totalLines %d  thin %d  missing %d"
          % (len(characters), payload["totalLines"], len(thin), len(missing)))
    if thin:
        print("台词少:", "、".join(thin))
    print("->", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
