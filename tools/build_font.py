# -*- coding: utf-8 -*-
"""把游戏字体切成「主力 + 备用」两片，交给浏览器按需回退。

主力片覆盖：拉丁、标点、全角、假名、GB2312 一级汉字（3755 个）。
备用片覆盖：字体里剩下的全部码位（约 3.1 万），只有出现生僻字时浏览器才会去取。
用法：py tools/build_font.py assets/fonts/lolita.ttf
"""
import os
import sys
from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options


def gb2312_level1():
    chars = set()
    for b1 in range(0xB0, 0xD8):
        for b2 in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([b1, b2]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    return chars


def subset(src, out, unicodes):
    font = TTFont(src)
    opts = Options()
    opts.flavor = "woff2"
    opts.desubroutinize = True
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    sub = Subsetter(options=opts)
    sub.populate(unicodes=sorted(unicodes))
    sub.subset(font)
    font.save(out)
    return os.path.getsize(out)


def main():
    if len(sys.argv) < 2:
        print("usage: py tools/build_font.py <font.ttf|otf>")
        return 1
    src = sys.argv[1]
    outdir = os.path.dirname(src)
    font = TTFont(src)
    cmap = set(font.getBestCmap().keys())
    sym = (
        set(range(0x20, 0x100))
        | set(range(0x2000, 0x2070))
        | set(range(0x2190, 0x2200))
        | set(range(0x2460, 0x2500))
        | set(range(0x25A0, 0x2600))
        | set(range(0x3000, 0x3100))
        | set(range(0xFF00, 0xFFF0))
    )
    common = gb2312_level1()
    main_codes = (sym | common) & cmap
    ext_codes = cmap - main_codes
    main_out = os.path.join(outdir, "lolita-main.woff2")
    ext_out = os.path.join(outdir, "lolita-ext.woff2")
    a = subset(src, main_out, main_codes)
    b = subset(src, ext_out, ext_codes)
    print("main  %6d 码位  %7.1f KB  -> %s" % (len(main_codes), a / 1024, os.path.basename(main_out)))
    print("ext   %6d 码位  %7.1f KB  -> %s" % (len(ext_codes), b / 1024, os.path.basename(ext_out)))
    print("原始  %7.1f KB" % (os.path.getsize(src) / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
