# -*- coding: utf-8 -*-
"""台词档体检：行数、来源分布、重复率、可疑行。

用法：
  py tools/check_lines.py                     # 体检默认目录
  py tools/check_lines.py --dir <台词目录>     # 指定目录
  py tools/check_lines.py --top 20             # 只看前 N 个角色

产物：
  <目录>/_health.txt  可读报告（排行 + 每人一行 + 可疑样例）
  <目录>/_health.json 机器可读
"""

import argparse
import io
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DIR = os.path.join(os.path.dirname(ROOT), "BLACKSOULS-台词")

FRONT_RE = re.compile(r"^---\n(.*?)\n---\n", re.S)
LINE_RE = re.compile(r"^- `([^`]+)`\s*(.*)$")
CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
KANA_RE = re.compile(r"[\u3040-\u30ff\uff61-\uff9f]")
import sys as _sys
_sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
import textsan as _ts
CTRL_RE = _ts.CONTROL_RE      # 与清洗管线共用同一套「裸控制字节」定义（含 \x7f）
SYMBOL_ONLY_RE = re.compile(r"^[\s\W_]+$", re.U)

MAX_LEN = 120          # 单行超过这个长度就记一条可疑
KANA_RATIO = 0.2       # 假名占比超过这个就记一条可疑

# 行尾噪声：`;To`、`;ABC123=`、`;[]` 这类解包残渣（\c[n] 之类控制码的尾巴）
TAIL_NOISE_RE = re.compile(r";[A-Za-z0-9+/=\[\]]{1,40}$")


def read_front(text):
    m = FRONT_RE.match(text)
    if not m:
        return {}, text
    meta = {}
    for raw in m.group(1).splitlines():
        if ":" not in raw:
            continue
        key, value = raw.split(":", 1)
        meta[key.strip()] = value.strip()
    return meta, text[m.end():]


def parse_tags(meta):
    raw = meta.get("tags") or ""
    return [t.strip() for t in raw.strip("[]").split(",") if t.strip()]


def examine(entry_text):
    tags = Counter()
    seen = Counter()
    suspicious = {"乱码": 0, "控制字符": 0, "假名过多": 0, "过长": 0, "纯符号": 0, "空行文本": 0}
    samples = []
    total = 0
    for raw in entry_text.splitlines():
        raw = raw.strip()
        if not raw.startswith("- "):
            continue
        m = LINE_RE.match(raw)
        if not m:
            continue
        tag, body = m.group(1).strip(), m.group(2).strip()
        total += 1
        tags[tag] += 1
        seen[body] += 1

        flags = []
        if "\ufffd" in body:
            flags.append("乱码")
        if CTRL_RE.search(body):
            flags.append("控制字符")
        if len(body) > MAX_LEN:
            flags.append("过长")
        if body and SYMBOL_ONLY_RE.match(body):
            flags.append("纯符号")
        kana = len(KANA_RE.findall(body))
        if body and kana / max(1, len(body)) > KANA_RATIO:
            flags.append("假名过多")
        if not body:
            flags.append("空行文本")
        for f in flags:
            suspicious[f] += 1
        if flags and len(samples) < 60:
            samples.append((os.path.basename_raw if False else "", flags, body[:80]))
    dup = sum(c - 1 for c in seen.values() if c > 1)
    return {
        "lines": total,
        "tags": dict(tags),
        "unique": len(seen),
        "dup": dup,
        "dupRate": round(dup / total, 3) if total else 0.0,
        "suspicious": {k: v for k, v in suspicious.items() if v},
        "samples": samples,
    }


def repair(dir_path):
    """去掉行尾解包残渣（`;To` 这类），把清空的条目删掉。返回被改动的文件与条数。"""
    changed = []
    for name in sorted(os.listdir(dir_path)):
        if not name.endswith(".md"):
            continue
        path = os.path.join(dir_path, name)
        text = io.open(path, encoding="utf-8").read()
        meta, body = read_front(text)
        out = []
        fixed = 0
        dropped = 0
        for raw in body.splitlines():
            m = LINE_RE.match(raw.strip())
            if not m:
                out.append(raw)
                continue
            tag, value = m.group(1), m.group(2)
            cleaned = CTRL_RE.sub("", value)          # \c[6] 之类被解码成裸控制字节
            cleaned = TAIL_NOISE_RE.sub("", cleaned).rstrip()
            if cleaned != value:
                fixed += 1
            if not cleaned.strip():
                dropped += 1
                continue
            out.append("- `%s` %s" % (tag, cleaned))
        if not fixed and not dropped:
            continue
        new_body = "\n".join(out).rstrip() + "\n"
        if meta.get("lines") is not None:
            count = sum(1 for line in out if line.startswith("- "))
            head = FRONT_RE.match(text).group(1)
            head = re.sub(r"^lines:.*$", "lines: %d" % count, head, flags=re.M)
            text = "---\n%s\n---\n\n%s" % (head, new_body)
        else:
            text = "---\n%s\n---\n\n%s" % (FRONT_RE.match(text).group(1), new_body)
        io.open(path, "w", encoding="utf-8", newline="\n").write(text)
        changed.append((name, fixed, dropped))
    return changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=DEFAULT_DIR)
    ap.add_argument("--top", type=int, default=15)
    ap.add_argument("--fix", action="store_true", help="顺手修掉行尾解包残渣并重写文件")
    args = ap.parse_args()

    base = os.path.abspath(args.dir)
    if not os.path.isdir(base):
        print("目录不存在:", base)
        return 1

    if args.fix:
        changed = repair(base)
        print("修了 %d 个文件：" % len(changed))
        for name, fixed, dropped in changed[:20]:
            print("  %s  清理 %d 行，丢弃 %d 行" % (name, fixed, dropped))
        print("")

    report = {}
    total_lines = 0
    total_dup = 0
    for name in sorted(os.listdir(base)):
        if not name.endswith(".md"):
            continue
        if name.startswith("_") or name.upper() == "README.MD":
            continue  # 索引/说明不算角色档
        path = os.path.join(base, name)
        text = io.open(path, encoding="utf-8").read()
        meta, body = read_front(text)
        stats = examine(body)
        stats["file"] = name
        stats["declared"] = int(meta["lines"]) if (meta.get("lines") or "").isdigit() else None
        stats["tagsMeta"] = parse_tags(meta)
        stats["sheet"] = meta.get("sheet") or ""
        report[meta.get("name") or name[:-3]] = stats
        total_lines += stats["lines"]
        total_dup += stats["dup"]

    order = sorted(report.items(), key=lambda kv: -kv[1]["lines"])
    lines = []
    lines.append("台词档体检")
    lines.append("目录: %s" % base)
    lines.append("文件: %d  总行数: %d  重复行: %d (%.1f%%)"
                 % (len(report), total_lines, total_dup,
                    100.0 * total_dup / total_lines if total_lines else 0))
    lines.append("")

    lines.append("== 行数排行（前 %d） ==" % args.top)
    for name, s in order[: args.top]:
        tags = " ".join("%s%d" % (k, v) for k, v in sorted(s["tags"].items(), key=lambda kv: -kv[1]))
        bad = sum(s["suspicious"].values())
        lines.append("%-14s %5d 行  唯一%5d  重复%4d(%4.0f%%)  可疑%3d  %s"
                     % (name, s["lines"], s["unique"], s["dup"], 100 * s["dupRate"], bad, tags))
    lines.append("")

    empty = [n for n, s in report.items() if s["lines"] == 0]
    thin = [(n, s["lines"]) for n, s in order if 0 < s["lines"] <= 5]
    lines.append("== 空档 %d 个 ==" % len(empty))
    lines.append("  " + ("、".join(empty) if empty else "（无）"))
    lines.append("== 极薄（≤5 行）%d 个 ==" % len(thin))
    lines.append("  " + ("、".join("%s(%d)" % t for t in thin) if thin else "（无）"))
    lines.append("")

    mismatched = [(n, s["declared"], s["lines"]) for n, s in report.items()
                  if s["declared"] is not None and s["declared"] != s["lines"]]
    lines.append("== front-matter 行数与实际不符 %d 个 ==" % len(mismatched))
    for n, d, a in mismatched[:20]:
        lines.append("  %s: 声明 %d / 实际 %d" % (n, d, a))
    lines.append("")

    flagged = [(n, s) for n, s in order if s["suspicious"]]
    longlines = [(n, s) for n, s in order if s["suspicious"].get("过长")]
    if longlines:
        lines.append("== 超长行（歌曲/名录/连续呼喊，属真实内容，不修）%d 个角色 ==" % len(longlines))
        lines.append("  " + "、".join("%s(%d)" % (n, s["suspicious"]["过长"]) for n, s in longlines))
        lines.append("")
    lines.append("== 有可疑行的角色 %d 个 ==" % len(flagged))
    for n, s in flagged[: args.top]:
        detail = " ".join("%s%d" % (k, v) for k, v in s["suspicious"].items())
        lines.append("  %-14s %s" % (n, detail))
    lines.append("")

    lines.append("== 可疑样例 ==")
    shown = 0
    for n, s in flagged:
        for _, flags, body in s["samples"]:
            if shown >= 20:
                break
            lines.append("  [%s] %s | %s" % (n, "/".join(flags), body))
            shown += 1
        if shown >= 20:
            break

    out_txt = os.path.join(base, "_health.txt")
    io.open(out_txt, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
    io.open(os.path.join(base, "_health.json"), "w", encoding="utf-8", newline="\n").write(
        json.dumps(report, ensure_ascii=False, indent=1))

    for line in lines[: 22]:
        print(line)
    print("...")
    print("完整报告 ->", out_txt)
    return 0


if __name__ == "__main__":
    sys.exit(main())
