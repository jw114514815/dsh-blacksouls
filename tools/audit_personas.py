# -*- coding: utf-8 -*-
import io, json, os, re, sys
sys.stdout.reconfigure(encoding="utf-8")
base = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
lines_dir = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"
sys.path.insert(0, os.path.join(base, "tools"))
from textsan import has_banned, looks_suggestive

cards = json.load(io.open(os.path.join(base, "assets", "personas", "index.json"), encoding="utf-8"))
LINE_RE = re.compile(r"^- `([^`]*)` (.*)$")

def load(name):
    p = os.path.join(lines_dir, name + ".md")
    if not os.path.exists(p):
        return None
    text = io.open(p, encoding="utf-8").read()
    lines = []
    for row in text.split("\n"):
        m = LINE_RE.match(row.strip())
        if m:
            lines.append((m.group(1), m.group(2)))
    return lines

rows = []
total_lines = 0
total_clean = 0
for name, card in cards.items():
    lines = load(name)
    if lines is None:
        rows.append((name, 0, 0, 0, {}, 0, "no-corpus"))
        continue
    tags = {}
    clean = 0
    for tag, body in lines:
        tags[tag] = tags.get(tag, 0) + 1
        if not has_banned(body) and not looks_suggestive(body):
            clean += 1
    total_lines += len(lines)
    total_clean += clean
    hit = 0
    for s in card.get("samples") or []:
        probe = s.replace("「", "").replace("」", "")[:12]
        if any(probe and probe in body for _tag, body in lines):
            hit += 1
    rows.append((name, len(lines), clean, len(lines) - clean, tags, hit, ""))

rows.sort(key=lambda r: -r[1])
out = ["# 人设卡体检：台词来源与干净度", "",
       "数据来源：`C:\\Users\\江帏楷\\Desktop\\明日方舟\\BLACKSOULS-台词\\<角色>.md`（游戏内原文抽取）与 `assets/personas/index.json`。",
       "「可用」＝通过 `tools/textsan.py` 的 `has_banned()/looks_suggestive()` 两道闸的行数；「样例命中」＝卡面 `samples` 里能在语料中逐字（前 12 字）找到的条数。", "",
       "| 角色 | 语料行数 | 可用 | 已滤 | 主要标签 | 样例命中 | 备注 |",
       "| --- | ---: | ---: | ---: | --- | ---: | --- |"]
for name, total, clean, dropped, tags, hit, note in rows:
    top = "、".join("%s %d" % (k, v) for k, v in sorted(tags.items(), key=lambda kv: -kv[1])[:3]) or "—"
    out.append("| %s | %d | %d | %d | %s | %d/%d | %s |" % (
        name, total, clean, dropped, top, hit, len(cards[name].get("samples") or []), note))
out += ["", "## 合计", "",
        "- 语料总行数 **%d**，其中干净可用 **%d**（%.1f%%），已滤 **%d**。" % (
            total_lines, total_clean, 100.0 * total_clean / max(1, total_lines), total_lines - total_clean),
        "- 卡面样例能对上原文的条数：**%d / %d**；其余为手写（已过同一道闸）。" % (
            sum(r[5] for r in rows), sum(len(c.get("samples") or []) for c in cards.values())),
        "- 说明：语料里大量成人向台词，人设卡一律不取；本表把「滤掉多少」也列出来，方便核对。"]

io.open(os.path.join(base, "docs", "persona_audit.md"), "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
print("audit rows", len(rows), "lines", total_lines, "clean", total_clean)
print("sample hits", sum(r[5] for r in rows), "/", sum(len(c.get("samples") or []) for c in cards.values()))
