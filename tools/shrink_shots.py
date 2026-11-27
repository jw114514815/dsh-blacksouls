# -*- coding: utf-8 -*-
"""把 tools/shots.mjs 生成的原始 PNG 压成 docs/preview-*.webp。

    py tools/shots.mjs      # 不，先跑 node tools/shots.mjs
    py tools/shrink_shots.py
    py tools/shrink_shots.py --quality 90 --keep

命名映射：docs/preview-<scene>.webp，scene 就是 shots.mjs 里的场景名
（composer / recap / recap-light / picker）。
"""
import argparse
import os
import sys
import tempfile

from PIL import Image

PKG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(tempfile.gettempdir(), 'dsbs-shots')
DOCS = os.path.join(PKG, 'docs')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--quality', type=int, default=84)
    ap.add_argument('--keep', action='store_true', help='保留原始 PNG')
    args = ap.parse_args()

    if not os.path.isdir(RAW):
        print('没有找到原始截图目录：%s' % RAW)
        print('先跑：node tools/shots.mjs')
        return 1

    names = sorted(n for n in os.listdir(RAW) if n.endswith('.png'))
    if not names:
        print('目录里没有 PNG：%s' % RAW)
        return 1

    os.makedirs(DOCS, exist_ok=True)
    total_in = total_out = 0
    for name in names:
        src = os.path.join(RAW, name)
        scene = os.path.splitext(name)[0]
        dst = os.path.join(DOCS, 'preview-%s.webp' % scene)
        image = Image.open(src).convert('RGB')
        image.save(dst, 'WEBP', quality=args.quality, method=6)
        size_in = os.path.getsize(src)
        size_out = os.path.getsize(dst)
        total_in += size_in
        total_out += size_out
        print('%-20s %6.1f KB -> %6.1f KB  %s' % (
            scene, size_in / 1024, size_out / 1024, os.path.basename(dst)))
        if not args.keep:
            os.remove(src)

    print('\n合计 %.1f KB -> %.1f KB（%d%%）' % (
        total_in / 1024, total_out / 1024,
        100 * total_out / total_in if total_in else 0))
    return 0


if __name__ == '__main__':
    sys.exit(main())
