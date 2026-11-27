# -*- coding: utf-8 -*-
"""把 merge/clean 之后的台词目录整理成「一人一档」的最终形态。

- 只保留名录里的角色 + 旁白，其余说话人合并进 `_其他角色.md`
- 名录里一句台词都没有的角色也会生成空档（lines: 0），便于对照
- 写 `_index.json`（含 tags / lines / sheet）与 `README.md`

用法：
  py organize_lines.py [--src 中间目录] [--out 输出目录] [--roster 名录] [--manifest 头像清单]
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
DEFAULT_SRC = r"C:\Users\江帏楷\Desktop\明日方舟\_lines_stage"
DEFAULT_OUT = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
DEFAULT_ROSTER = os.path.join(PKG, "tools", "faces_roster.json")
DEFAULT_MANIFEST = os.path.join(PKG, "assets", "faces", "manifest.json")

HEAD = re.compile(r"^---\s*$(.*?)^---\s*$", re.S | re.M)
ITEM = re.compile(r"^-\s*(?:`([^`]+)`\s*)?(.*)$")

README = """# BLACK SOULS II 台词档

从 `Game.rgss3a`（汉化版）解包整理，一人一个文件。

## 结构

| 文件 | 内容 |
| --- | --- |
| `<角色名>.md` | 该角色全部台词，`lines` 为条数 |
| `旁白.md` | 没有立绘的叙述、系统提示 |
| `_其他角色.md` | 不在头像名录里的说话人（杂兵、一次性 NPC），按表名分节 |
| `_index.json` | 机器可读索引：`{名字: {sheet, tags, lines, file}}` |
| `README.md` | 本文件 |

## 每行的格式

```
- `标签` 台词正文
```

标签只有三种：

| 标签 | 来源 |
| --- | --- |
| `剧情` | 公共事件（CommonEvents.rvdata2）里的对话 |
| `战斗` | 战斗事件（Troops.rvdata2）里的台词 |
| `地图` | 地图事件（Map*.rvdata2）里的台词，走的是引号启发式 |

## 怎么重新生成

在 `dsh-blacksouls/tools` 下依次跑：

```powershell
py extract_lines.py --only all --out <中间目录>
py extract_map_lines.py --out <中间目录>
py merge_lines.py --dir <中间目录>
py clean_lines.py --dir <中间目录>
py organize_lines.py --src <中间目录> --out <本目录>
```

## 已知边界

- **地图解析**：410 张地图里有约 80 张的 `RPG::Table` 段无法结构化解析（userdef 长度被按有符号读），这些地图的台词靠「按立绘表名找最近说话人」的启发式提取，归属可能偏到上一个路标。
- **未翻译的日文**：汉化补丁里残留的 Shift-JIS 原文按 UTF-8 解码会成乱码，清洗时已丢弃（判据见 `clean_lines.py` 的 `acceptable`）。
- **同一角色的多张表**：例如爱丽丝有多套立绘，各表各自的台词分到同一档里；`sheet` 字段记的是主表。
"""


def parse(path):
    with io.open(path, encoding="utf-8") as fh:
        raw = fh.read()
    m = HEAD.search(raw)
    meta = {}
    body = raw
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        body = raw[m.end():]
    items = []
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith("- "):
            continue
        hit = ITEM.match(line)
        if not hit:
            continue
        tag = (hit.group(1) or "").strip()
        text = (hit.group(2) or "").strip()
        if text:
            items.append((tag, text))
    return meta, items


def safe_name(name):
    return re.sub(r'[\\/:*?"<>|]', "_", name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--roster", default=DEFAULT_ROSTER)
    ap.add_argument("--manifest", default=DEFAULT_MANIFEST)
    args = ap.parse_args()

    roster = json.load(io.open(args.roster, encoding="utf-8"))["portraits"]
    sheet_of = {p["name"]: p["sheet"] for p in roster}
    order = [p["name"] for p in roster]

    merged = {}
    for fname in sorted(os.listdir(args.src)):
        if not fname.endswith(".md") or fname.startswith("_"):
            continue
        meta, items = parse(os.path.join(args.src, fname))
        name = meta.get("name") or fname[:-3]
        sheet = meta.get("sheet") or ""
        entry = merged.setdefault(name, {"sheet": sheet, "items": []})
        if sheet and not entry["sheet"]:
            entry["sheet"] = sheet
        entry["items"].extend(items)

    os.makedirs(args.out, exist_ok=True)
    index = {}
    others = {}

    targets = [(n, merged.get(n)) for n in order]
    targets.append(("旁白", merged.get("旁白")))
    other_names = [k for k in sorted(merged) if k not in set(order) and k != "旁白"]

    def write_file(name, entry, sheet=""):
        seen = set()
        rows = []
        for tag, text in (entry or {}).get("items", []):
            key = (tag, text)
            if key in seen:
                continue
            seen.add(key)
            rows.append((tag, text))
        tags = sorted({t for t, _ in rows if t})
        out_name = safe_name(name) + ".md"
        with io.open(os.path.join(args.out, out_name), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\n")
            fh.write("name: %s\n" % name)
            if sheet:
                fh.write("sheet: %s\n" % sheet)
            fh.write("tags: [%s]\n" % ", ".join(tags))
            fh.write("lines: %d\n" % len(rows))
            fh.write("---\n\n")
            if not rows:
                fh.write("- （未找到台词：这个角色在解包结果里没有以立绘形式出现的对白）\n")
            for tag, text in rows:
                fh.write("- %s%s\n" % ("`%s` " % tag if tag else "", text))
        index[name] = {
            "sheet": sheet,
            "tags": tags,
            "lines": len(rows),
            "file": out_name,
        }

    for name, entry in targets:
        sheet = sheet_of.get(name) or (entry or {}).get("sheet", "")
        write_file(name, entry, sheet)

    for name in other_names:
        entry = merged[name]
        others.setdefault("_其他角色", []).append((name, entry))
    if others:
        rows = others["_其他角色"]
        with io.open(os.path.join(args.out, "_其他角色.md"), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\n")
            fh.write("name: 其他角色\n")
            fh.write("tags: [剧情, 战斗, 地图]\n")
            total = sum(len({(t, x) for t, x in e.get("items", [])}) for _, e in rows)
            fh.write("lines: %d\n" % total)
            fh.write("---\n\n")
            fh.write("# 其他角色\n\n")
            fh.write("以下说话人不在头像名录里（杂兵、一次性 NPC、未命名的立绘表）。\n\n")
            for name, entry in rows:
                seen = set()
                uniq = []
                for tag, text in entry.get("items", []):
                    key = (tag, text)
                    if key in seen:
                        continue
                    seen.add(key)
                    uniq.append((tag, text))
                fh.write("## %s（%s，%d 句）\n\n" % (name, entry.get("sheet") or "-", len(uniq)))
                for tag, text in uniq:
                    fh.write("- %s%s\n" % ("`%s` " % tag if tag else "", text))
                fh.write("\n")
        index["其他角色"] = {
            "sheet": "-",
            "tags": ["剧情", "战斗", "地图"],
            "lines": total,
            "file": "_其他角色.md",
        }

    json.dump(index, io.open(os.path.join(args.out, "_index.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    io.open(os.path.join(args.out, "README.md"), "w", encoding="utf-8", newline="\n").write(README)

    print("files: %d, lines: %d" % (len(index), sum(v["lines"] for v in index.values())))
    thin = sorted(((v["lines"], k) for k, v in index.items()))[:8]
    print("thinnest:", thin)


if __name__ == "__main__":
    main()
