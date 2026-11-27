#!/usr/bin/env python3
"""从 BLACK SOULS II 的 Window.png 生成插件素材。

输出（写入插件包 assets/）：
  window.png   原始 128x128 windowskin（备查）
  frame.png    64x64 玫瑰荆棘边框，供 CSS border-image slice 20
  bg.png       64x64 深色渐变底
  suit.png     单枚黑桃（透明底、深红）
  pattern.png  96x96 扑克牌背平铺图案（2x2 交替格）

用法:
  py build_assets.py <Window.png> <assets 目录>
"""
import os
import sys

from PIL import Image

SPADE_BOX = (0, 64, 32, 96)

# 牌背两套交替配色（底 / 花色）
CELL_A = ((0x46, 0x0C, 0x12), (0x0E, 0x05, 0x07))
CELL_B = ((0x1F, 0x07, 0x0B), (0x38, 0x0C, 0x14))


def glyph_alpha(card: Image.Image) -> Image.Image:
    grey = card.convert("RGB").convert("L")
    return grey.point(lambda v: max(0, min(255, int((205 - v) * 255 / 175))))


def tinted(alpha: Image.Image, color) -> Image.Image:
    out = Image.new("RGBA", alpha.size, (0, 0, 0, 0))
    out.paste(Image.new("RGBA", alpha.size, color + (255,)), (0, 0), alpha)
    return out


def tone(img: Image.Image, gain=(0.84, 0.74, 0.80)) -> Image.Image:
    """整体压暗并偏酒红：逐通道乘 gain，alpha 原样保留。

    原 skin 的玫瑰边框偏亮洋红，直接搬到网页上会抢文字的注意力；
    压暗后更接近游戏截图里"暗红蕾丝"的观感。
    """
    r, g, b, a = img.split()
    r = r.point(lambda v: min(255, int(v * gain[0])))
    g = g.point(lambda v: min(255, int(v * gain[1])))
    b = b.point(lambda v: min(255, int(v * gain[2])))
    return Image.merge("RGBA", (r, g, b, a))


def card_back(alpha: Image.Image, cell=48, glyph_ratio=0.62) -> Image.Image:
    tile = Image.new("RGBA", (cell * 2, cell * 2), (0, 0, 0, 0))
    gw = int(cell * glyph_ratio)
    for (cx, cy), (bg, fg) in {
        (0, 0): CELL_A, (1, 1): CELL_A,
        (1, 0): CELL_B, (0, 1): CELL_B,
    }.items():
        square = Image.new("RGBA", (cell, cell), bg + (255,))
        glyph = tinted(alpha, fg).resize((gw, gw), Image.LANCZOS)
        off = ((cell - gw) // 2, (cell - gw) // 2)
        square.paste(glyph, off, glyph)
        tile.paste(square, (cx * cell, cy * cell))
    return tile


def nine_slice_box(frame: Image.Image, size, corner=20) -> Image.Image:
    """用 64x64 边框图手拼一张 size 的实心框，用来做预览。"""
    w, h = size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    c = corner
    for (sx, sy) in ((0, 0), (64 - c, 0), (0, 64 - c), (64 - c, 64 - c)):
        dx = sx if sx < 32 else w - c
        dy = sy if sy < 32 else h - c
        out.paste(frame.crop((sx, sy, sx + c, sy + c)), (dx, dy))
    top = frame.crop((c, 0, 64 - c, c)).resize((w - 2 * c, c), Image.NEAREST)
    out.paste(top, (c, 0), top)
    bot = frame.crop((c, 64 - c, 64 - c, 64)).resize((w - 2 * c, c), Image.NEAREST)
    out.paste(bot, (c, h - c), bot)
    left = frame.crop((0, c, c, 64 - c)).resize((c, h - 2 * c), Image.NEAREST)
    out.paste(left, (0, c), left)
    right = frame.crop((64 - c, c, 64, 64 - c)).resize((c, h - 2 * c), Image.NEAREST)
    out.paste(right, (w - c, c), right)
    return out


def main():
    src, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    img = Image.open(src).convert("RGBA")

    img.save(os.path.join(outdir, "window.png"))
    frame = tone(img.crop((64, 0, 128, 64)))
    frame.save(os.path.join(outdir, "frame.png"))
    img.crop((0, 0, 64, 64)).save(os.path.join(outdir, "bg.png"))

    alpha = glyph_alpha(img.crop(SPADE_BOX))
    tinted(alpha, (0x8E, 0x16, 0x24)).save(os.path.join(outdir, "suit.png"))
    pattern = card_back(alpha)
    pattern.save(os.path.join(outdir, "pattern.png"))

    for name in ("window.png", "frame.png", "bg.png", "suit.png", "pattern.png"):
        p = os.path.join(outdir, name)
        print(f"{name:12} {Image.open(p).size} {os.path.getsize(p):>7} bytes")

    # 预览：牌背 + 9-slice 边框 + 标题条
    W, H = 420, 180
    preview = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for y in range(0, H, pattern.height):
        for x in range(0, W, pattern.width):
            preview.paste(pattern, (x, y))
    box = nine_slice_box(frame, (W, H))
    preview.paste(box, (0, 0), box)
    out = os.path.join(os.path.dirname(outdir), "docs", "preview-box.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    preview.save(out)
    print("preview ->", out)


if __name__ == "__main__":
    main()
