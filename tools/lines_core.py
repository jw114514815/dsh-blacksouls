# -*- coding: utf-8 -*-
"""台词原文页（docs/lines.html）的共享核心：行号口径 + 查找。

**行号真源只有一个**：`rows(name)` —— 把 `<名字>.md` 按 `splitlines()` 切开，逐行只做
「剥行首 `- `」与「剥行内反引号标签」两步（与人设卡 `sample_lines()` 完全一致），
空行与 front matter 照样占号。这样卡上的 `#L53` 打开页面第 53 条，永远指同一句。

成人向内容不删行（删了就错位），而是标 `redacted=True`，由页面显示成「（这一句不宜展示）」。
"""
import io
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textsan  # noqa: E402

LINES_DIR = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"


def clean(line):
    body = re.sub(r"^\s*-\s*", "", line)
    body = re.sub(r"`[^`]*`", "", body).strip()
    return body


def keep(body):
    if not body:
        return True
    if textsan.has_banned(body) or textsan.looks_suggestive(body) or textsan.is_erotic(body):
        return False
    return True


def rows(name):
    """返回 [(正文, 是否遮蔽)]，下标 0 = 文件第 1 行。"""
    path = os.path.join(LINES_DIR, name + ".md")
    if not os.path.exists(path):
        return []
    text = io.open(path, encoding="utf-8").read()
    out = []
    for raw in text.splitlines():
        body = clean(raw)
        out.append((body, bool(body) and not keep(body)))
    return out


def find(name, sentence):
    """这句话在第几行（1 基）；找不到返回 None。"""
    key = re.sub(r"\s+", "", str(sentence or ""))[:12]
    if not key:
        return None
    for idx, (body, _) in enumerate(rows(name), start=1):
        if key and key in re.sub(r"\s+", "", body):
            return idx
    return None
