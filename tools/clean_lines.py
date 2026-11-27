# -*- coding: utf-8 -*-
"""清洗台词档：去掉 RGSS 控制码与二进制噪声碎片，丢掉不成句的残渣，重算行数。

比第一版宽松得多——只要求「清完之后还看得出是中文/日文的一句话」。
用法：py clean_lines.py [--dir DIR] [--dry]
"""
from __future__ import annotations

import argparse
import io
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import textsan  # 共用规则：控制码 / 转义指令 / 乱码特征 / 敏感词

DEFAULT_DIR = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-台词"

CTRL = textsan.ESCAPE_RE      # 与 textsan 共用同一套「游戏转义指令」规则
# 启发式解包留下的 ASCII 噪声：分号引出的符号名、成串的 base64 样字符
NOISE = re.compile(r";[A-Za-z0-9+/=\[\]]{1,}|[A-Za-z0-9+/=]{5,}")
CJK = re.compile(r"[\u4e00-\u9fff\u3040-\u30ff]")
HEAD = re.compile(r"^---\s*$(.*?)^---\s*$", re.S | re.M)
TAG = re.compile(r"^`([^`]+)`\s*")



META_PREFIX = re.compile(r"^(?:`[^`]*`\s*)+")
BRACKET = re.compile(r"^[\u300c\u300e]+|[\u300d\u300f]+$")


def strip_meta(text):
    """去掉 `xxx` 形式的来源标注与「「」」包裹。"""
    text = META_PREFIX.sub("", text)
    text = text.replace("\u300c\u300c", "\u300c").replace("\u300d\u300d", "\u300d")
    text = BRACKET.sub("", text.strip())
    return text.strip()


TAIL_NOISE = textsan.TAIL_NOISE_RE


def clean_text(text):
    text = textsan.CONTROL_RE.sub("", text)   # 裸控制字节（\\x06 之类）
    text = CTRL.sub("", text)
    text = NOISE.sub("", text)
    # 控制码被剥掉后会留下 `;To` 这种尾巴（原本是 \c[..] 之后的残留），一并去掉
    text = TAIL_NOISE.sub("", text)
    text = text.replace("\u3000", " ")
    text = re.sub(r"\s{2,}", " ", text).strip()
    return text


MOJIBAKE_SET = set("\u7e3a\u7e55\u7e32\u7e5a\u7e62\u8b6f\u8adf\u8ad2\u8a9e\u8aea\u8a71\u8a66")


def acceptable(text):
    if len(text) < 2:
        return False
    cjk = len(CJK.findall(text))
    if cjk < 2:
        return False
    ascii_chars = sum(1 for ch in text if ord(ch) < 128 and not ch.isspace())
    if ascii_chars > max(6, len(text) * 0.4):
        return False
    # 原版里有未翻译的 Shift-JIS 日文，被按 UTF-8 解码后成了「縺滓ｰ岭ｻ倥＞」这类乱码；
    # 半角片假名与假名占比过高都是它的特征，直接丢掉。
    if "\ufffd" in text:
        return False
    # Shift-JIS 日文被当 UTF-8 解码后的特征字符（半角片假名 + 这几个高频假名/汉字）
    if textsan.HALFWIDTH_KANA_RE.search(text):
        return False
    # 注意：这里**故意**用 clean_lines 自己的历史清单，而不是 textsan.MOJIBAKE_RE。
    # 两份清单收的字不同（textsan 只收「只可能出现在乱码里」的字），换用会让
    # 台词档整体增减几行——那属于另一次语料变更，不该混在重构里。
    if any(ch in MOJIBAKE_SET for ch in text):
        return False
    kana = sum(1 for ch in text if 0x3040 <= ord(ch) <= 0x30FF)
    if kana and kana / len(text) > 0.2:
        return False
    return True


def process(path, dry=False):
    raw = io.open(path, encoding="utf-8").read()
    m = HEAD.search(raw)
    meta_lines = m.group(1).strip().splitlines() if m else []
    body = raw[m.end():] if m else raw

    name = sheet = ""
    tags = []
    for line in meta_lines:
        k, _, v = line.partition(":")
        k = k.strip()
        if k == "name":
            name = v.strip()
        elif k == "sheet":
            sheet = v.strip()
        elif k == "tags":
            tags = [t.strip() for t in v.strip().strip("[]").split(",") if t.strip()]

    seen = set()
    kept = []
    dropped = 0
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith("- "):
            continue
        content = line[2:].strip()
        tag = ""
        tm = TAG.match(content)
        if tm:
            tag = tm.group(1)
            content = content[len(tm.group(0)):]
        text = clean_text(strip_meta(content))
        if not acceptable(text):
            dropped += 1
            continue
        key = (tag, text)
        if key in seen:
            dropped += 1
            continue
        seen.add(key)
        kept.append((tag, text))

    if dry:
        return len(kept), dropped

    with io.open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("---\n")
        if name:
            fh.write("name: %s\n" % name)
        if sheet:
            fh.write("sheet: %s\n" % sheet)
        if tags:
            fh.write("tags: [%s]\n" % ", ".join(tags))
        fh.write("lines: %d\n" % len(kept))
        fh.write("---\n\n")
        for tag, text in kept:
            fh.write("- %s%s\n" % ("`%s` " % tag if tag else "", text))
    return len(kept), dropped


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=DEFAULT_DIR)
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()

    total_kept = total_drop = 0
    for fname in sorted(os.listdir(args.dir)):
        if not fname.endswith(".md") or fname == "README.md":
            continue
        kept, dropped = process(os.path.join(args.dir, fname), args.dry)
        total_kept += kept
        total_drop += dropped
    print("kept %d, dropped %d" % (total_kept, total_drop))


if __name__ == "__main__":
    main()
