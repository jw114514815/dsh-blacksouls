#!/usr/bin/env python3
"""把 assets/ring.png、assets/wood.png 内联进 client.js 的两行常量（第 204 轮）。

为什么内联：静态 bundle 拿不到包内文件，Host 路由要重启才生效，而这两张图
只有 1~2 KB，内联最稳 —— 和 FRAME_URI / PATTERN_URI 走的是同一条路。

用法:
  py -u tools/inline_ring.py            # 写回 client.js
  py -u tools/inline_ring.py --check    # 只核对，不写
"""
import argparse
import base64
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
CLIENT = os.path.join(PKG, "client.js")

PAIRS = [("RING_URI", "ring.png"), ("WOOD_URI", "wood.png")]


def data_uri(name: str) -> str:
    path = os.path.join(PKG, "assets", name)
    with open(path, "rb") as fh:
        raw = fh.read()
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    text = io.open(CLIENT, encoding="utf-8", newline="\n").read()
    out = text
    missing = 0
    for const, name in PAIRS:
        uri = data_uri(name)
        pattern = re.compile(r"(const " + const + r" = ')(data:image/png;base64,[A-Za-z0-9+/=]*)(')")
        match = pattern.search(out)
        if not match:
            print(f"找不到 {const} 那一行")
            missing += 1
            continue
        same = match.group(2) == uri
        print(f"{const:9} {name:9} {len(uri):>7} chars {'已是最新' if same else '需要更新'}")
        if not same and not args.check:
            out = out[:match.start(2)] + uri + out[match.end(2):]

    if missing:
        return 2
    if args.check:
        return 0
    if out != text:
        with io.open(CLIENT, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(out)
        print("client.js 已更新")
    else:
        print("client.js 无需改动")
    return 0


if __name__ == "__main__":
    sys.exit(main())
