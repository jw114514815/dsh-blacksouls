# -*- coding: utf-8 -*-
"""地图台词的启发式提取。

地图文件的 Ruby Marshal 里有 RPG::Table 之类自定义对象，结构解析会在 `u:Table`
处漂移（详见 extract_lines.py 的注释）。这里不对地图做结构解析，而是：

1. 把解密后的字节按 UTF-8 宽松解码；
2. 用「Faces 表名」当作说话人的路标（存档里 `:name` 符号紧挨着命令表）；
3. 每个路标之后、下一个路标之前的中文串，归给这个角色。

输出与 extract_lines.py 同一套格式，只是每条多一个 `tag: 地图`。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rgssa  # noqa: E402

DEFAULT_ARC = r"C:\Users\江帏楷\Desktop\BLACK SOULS 2 CN patch\Game.rgss3a"
DEFAULT_OUT = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
DEFAULT_MANIFEST = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls\assets\faces\manifest.json"

CJK_RUN = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u3005\u30fb\uff01-\uff60\u2026\u3001\u3002]{4,}")
BANNED = re.compile(r"(RPG::|\.rvdata2|Graphics/|Audio/|System/|Data/)")


def load_sheets(manifest_path):
    """sheet 名 -> 中文名（同一 sheet 只取第一条）。"""
    table = {}
    with open(manifest_path, encoding="utf-8") as fh:
        data = json.load(fh)
    for item in data.get("portraits", []):
        sheet = item.get("sheet")
        if sheet and sheet not in table:
            table[sheet] = item.get("name") or sheet
    return table


STRIP = "\u300c\u300d\u3001\u3002\uff0c\uff0e\u2026\uff01\uff1f \u3000"


def clean(text):
    text = text.replace("\u3000", " ").strip().strip(STRIP)
    if len(text) < 4 or BANNED.search(text):
        return None
    return text


QUOTED = re.compile(r"\u300c([^\u300d]{2,200})\u300d")


def scan_map(raw, sheets):
    """返回 [(sheet, text)]。优先取「」引号内的台词，按最近的说话人路标归属。"""
    text = raw.decode("utf-8", "replace")
    marks = []
    for sheet in sheets:
        for m in re.finditer(re.escape(sheet), text):
            marks.append((m.start(), sheet))
    if not marks:
        return []
    marks.sort()
    starts = [pos for pos, _ in marks]

    def owner(at):
        """找到 at 之前最近的一个路标；太远就丢掉（避免把 UI 文本算成台词）。"""
        lo, hi = 0, len(starts) - 1
        if at < starts[0]:
            return None
        best = None
        while lo <= hi:
            mid = (lo + hi) // 2
            if starts[mid] <= at:
                best = mid
                lo = mid + 1
            else:
                hi = mid - 1
        if best is None:
            return None
        pos, sheet = marks[best]
        if at - pos > 4000:
            return None
        return sheet

    out = []
    quoted = list(QUOTED.finditer(text))
    if quoted:
        for hit in quoted:
            sheet = owner(hit.start())
            body = clean(hit.group(1))
            if sheet and body:
                out.append((sheet, body))
        return out

    for hit in CJK_RUN.finditer(text):
        sheet = owner(hit.start())
        body = clean(hit.group(0))
        if sheet and body and body != sheet:
            out.append((sheet, body))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arc", default=DEFAULT_ARC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--manifest", default=DEFAULT_MANIFEST)
    ap.add_argument("--limit-maps", type=int, default=0)
    args = ap.parse_args()

    sheets = load_sheets(args.manifest)
    entries, _meta = rgssa.read_entries(args.arc)
    maps = [e for e in entries if re.search(r"Data[\\/]Map\d+\.rvdata2$", e[0], re.I)]
    if args.limit_maps:
        maps = maps[: args.limit_maps]

    collected = {}
    ok = 0
    for name, offset, size, key in maps:
        with open(args.arc, "rb") as fh:
            fh.seek(offset)
            blob = fh.read(size)
        raw = rgssa.decrypt_data(blob, key)
        pairs = scan_map(raw, sheets)
        if not pairs:
            continue
        ok += 1
        for sheet, body in pairs:
            collected.setdefault(sheet, set()).add(body)

    os.makedirs(args.out, exist_ok=True)
    index = {}
    for sheet, bodies in sorted(collected.items()):
        zh = sheets.get(sheet, sheet)
        fname = re.sub(r'[\\/:*?"<>|]', "_", zh) + ".map.md"
        lines = sorted(bodies, key=len)
        with open(os.path.join(args.out, fname), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\n")
            fh.write("name: %s\n" % zh)
            fh.write("sheet: %s\n" % sheet)
            fh.write("tag: 地图\n")
            fh.write("lines: %d\n" % len(lines))
            fh.write("---\n\n")
            for body in lines:
                fh.write("- %s\n" % body)
        index[zh] = {"sheet": sheet, "tag": "地图", "lines": len(lines), "file": fname}

    with open(os.path.join(args.out, "_map_index.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=2)

    print("maps scanned: %d / %d, characters: %d" % (ok, len(maps), len(index)))


if __name__ == "__main__":
    main()
