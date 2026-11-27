# -*- coding: utf-8 -*-
"""把 extract_lines.py（事件/战斗）与 extract_map_lines.py（地图，启发式）的输出合并成一人一档。

用法：py merge_lines.py [--dir 台词目录]
"""
from __future__ import annotations

import argparse
import json
import os
import re

DEFAULT_DIR = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"

HEAD = re.compile(r"^---\s*$(.*?)^---\s*$", re.S | re.M)


def parse(path):
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    meta = {}
    body_lines = []
    m = HEAD.search(text)
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        body_lines = text[m.end():].splitlines()
    else:
        body_lines = text.splitlines()

    items = []
    for line in body_lines:
        line = line.strip()
        if not line.startswith("- "):
            continue
        item = line[2:].strip()
        if item:
            items.append(item)
    return meta, items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=DEFAULT_DIR)
    args = ap.parse_args()

    files = [f for f in os.listdir(args.dir) if f.endswith(".md") and not f.startswith("_")]
    merged = {}
    for fname in files:
        meta, items = parse(os.path.join(args.dir, fname))
        name = meta.get("name") or fname[:-3]
        sheet = meta.get("sheet", "")
        raw_tag = meta.get("tag") or ("地图" if fname.endswith(".map.md") else "剧情")
        default_tag = {"公共事件": "剧情", "战斗事件": "战斗"}.get(raw_tag, raw_tag)
        entry = merged.setdefault(name, {"sheet": sheet, "tags": set(), "items": []})
        if sheet and not entry["sheet"]:
            entry["sheet"] = sheet
        for item in items:
            tag = default_tag
            inline = re.match(r"^`\[([^\]]+)\]\s*([^`]*)`\s*", item)
            if inline:
                kind = inline.group(1).strip()
                tag = {"公共事件": "剧情", "战斗事件": "战斗"}.get(kind, default_tag)
                item = item[inline.end():].strip()
            if not item:
                continue
            entry["items"].append((tag, item))
            entry["tags"].add(tag)

    index = {}
    for name, entry in sorted(merged.items()):
        seen = set()
        rows = []
        for tag, item in entry["items"]:
            key = (tag, item)
            if key in seen:
                continue
            seen.add(key)
            rows.append((tag, item))
        out_name = re.sub(r'[\\/:*?"<>|]', "_", name) + ".md"
        path = os.path.join(args.dir, out_name)
        with open(path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\n")
            fh.write("name: %s\n" % name)
            if entry["sheet"]:
                fh.write("sheet: %s\n" % entry["sheet"])
            fh.write("tags: [%s]\n" % ", ".join(sorted(entry["tags"])))
            fh.write("lines: %d\n" % len(rows))
            fh.write("---\n\n")
            for tag, item in rows:
                fh.write("- `%s` %s\n" % (tag, item))
        index[name] = {
            "sheet": entry["sheet"],
            "tags": sorted(entry["tags"]),
            "lines": len(rows),
            "file": out_name,
        }

    with open(os.path.join(args.dir, "_index.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=2)

    # 清掉中间产物里的地图分档（内容已并进主档）
    for fname in files:
        if fname.endswith(".map.md"):
            os.remove(os.path.join(args.dir, fname))
    for extra in ("_map_index.json",):
        p = os.path.join(args.dir, extra)
        if os.path.exists(p):
            os.remove(p)

    total = sum(v["lines"] for v in index.values())
    print("characters: %d, lines: %d" % (len(index), total))


if __name__ == "__main__":
    main()
