"""把名录里的头像内联进 client.js 的 BUILTIN_FACES。

用法：
    py build_builtin.py                 # 默认把主要角色 + 次要角色全部内联（敌人留给 Host 路由）
    py build_builtin.py --tiers main    # 只内联主要角色
    py build_builtin.py --check         # 只报告会占多大，不改文件

为什么内联：静态 bundle 的浏览器半区读不到包内文件，Host 路由要重启 DSH 才生效；
把头像做成 data URI 就能刷新即见，Host 路由只剩"补差额"的作用。
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
FACES = os.path.join(PKG, "assets", "faces")
CLIENT = os.path.join(PKG, "client.js")

ANCHOR = re.compile(r"^    const BUILTIN_FACES = \[.*$", re.M)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tiers", default="main,sub", help="逗号分隔：main / sub / foe")
    ap.add_argument("--check", action="store_true", help="只统计体积，不写文件")
    args = ap.parse_args(argv)

    tiers = [t.strip() for t in args.tiers.split(",") if t.strip()]
    manifest = json.load(open(os.path.join(FACES, "manifest.json"), encoding="utf-8"))
    wanted = [p for p in manifest["portraits"] if p.get("tier", "sub") in tiers]
    # 主要角色排前面，其次次要角色；组内保持名录顺序
    rank = {t: i for i, t in enumerate(tiers)}
    wanted.sort(key=lambda p: rank.get(p.get("tier", "sub"), 99))

    items = []
    total_png = 0
    for i, p in enumerate(wanted):
        path = os.path.join(FACES, p["id"] + ".png")
        raw = open(path, "rb").read()
        total_png += len(raw)
        # 只写元数据：图片由 Host 的 /faces/ 路由按需取（B1 之后不再内联 base64）
        items.append(
            {
                "id": "b%d" % i,
                "label": p["name"],
                "tier": p.get("tier", "sub"),
                "file": p["id"],
            }
        )

    literal = "const BUILTIN_FACES = " + json.dumps(items, ensure_ascii=False, separators=(",", ":"))
    src = open(CLIENT, encoding="utf-8").read()
    if not ANCHOR.search(src):
        print("client.js 里找不到 BUILTIN_FACES 锚点", file=sys.stderr)
        return 2

    print(f"内联 {len(items)} 张（tiers={','.join(tiers)}）")
    print(f"  PNG 合计 {total_png:,} B，JS 字面量 {len(literal):,} 字符")
    if args.check:
        print("--check 模式，未写入")
        return 0

    src = ANCHOR.sub(lambda _m: "    " + literal, src, count=1)
    open(CLIENT, "w", encoding="utf-8", newline="\n").write(src)
    print(f"已写入 {CLIENT}（{os.path.getsize(CLIENT):,} B）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
