#!/usr/bin/env python3
"""生成「普利凯特的戒指」与木抽屉的素材（第 204 轮）。

输出（写入插件包 assets/）：
  ring.png   24x23 金刚石戒指，透明底，像素画原生尺寸（浏览器按 2 倍 + image-rendering:pixelated 放大）
  wood.png   16x16 深棕木纹平铺块，木抽屉的柜面用它

ring.png 的来源是用户给的截图 `t3`（384x1300，白底、戒指偏画幅中下部）。
截图里戒指是从小图标放大的：台阶步长实测 20~21 px 一格（366/21≈17.4、345/21≈16.4），
所以先按 BOX 重采样回原生像素量级再交给浏览器放大，边缘才干净。
背景是纯白（255,255,255），直接按「三通道都 >= 250」键掉。

用法:
  py build_ring_assets.py                       # 用默认的截图路径
  py build_ring_assets.py --src <截图.png>
  py build_ring_assets.py --preview             # 顺带画一张抽屉预览到 state/
"""
import argparse
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(HERE), "assets")
STATE = os.path.join(os.path.dirname(HERE), "state")

# 用户截图 t3 的规范化副本（外部路径，不进仓库）
DEFAULT_SRC = (
    r"C:\Users\江帏楷\.dsh\attachments\v1\objects\36"
    r"\36147d237e22b46ccfdb9ad0a2cda4cb5fe260deefc77c58d039b00826536688"
)

# 原图像素量级：366x345 的台阶步长约 21 px
RING_SIZE = (24, 23)

# 木纹配色（深棕，压在酒红主题上不抢字）
WOOD_BASE = (58, 34, 20)
WOOD_DARK = (40, 22, 12)
WOOD_LIGHT = (86, 52, 30)


def key_white(img: Image.Image, cut: int = 250) -> Image.Image:
    """把纯白背景键成透明，返回裁到内容 bbox 的 RGBA。"""
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r >= cut and g >= cut and b >= cut:
                px[x, y] = (r, g, b, 0)
    box = None
    for y in range(h):
        for x in range(w):
            if px[x, y][3]:
                box = (x, y, x + 1, y + 1) if box is None else (
                    min(box[0], x), min(box[1], y), max(box[2], x + 1), max(box[3], y + 1))
    return rgba.crop(box) if box else rgba


def ring_from(path: str) -> Image.Image:
    src = Image.open(path).convert("RGBA")
    cut = key_white(src)
    # BOX：像素画缩小不能插值，BOX 等于块平均，比 NEAREST 少噪点、比 LANCZOS 少振铃
    return cut.resize(RING_SIZE, Image.BOX)


def wood_tile() -> Image.Image:
    """16x16 木纹：两道横向木板缝 + 稀疏纵向纤维。"""
    tile = Image.new("RGBA", (16, 16), WOOD_BASE + (255,))
    px = tile.load()
    for y in range(16):
        for x in range(16):
            if y in (0, 8):
                px[x, y] = WOOD_DARK + (255,)
            elif (x * 5 + y * 3) % 11 == 0:
                px[x, y] = WOOD_LIGHT + (255,)
            elif (x + y * 2) % 13 == 0:
                px[x, y] = WOOD_DARK + (255,)
    return tile


def preview(ring: Image.Image, wood: Image.Image, out: str) -> None:
    """把抽屉的两种状态画出来：左边缩回（只露 20 px 柜面），右边打开（露 62 px）。"""
    W, H = 300, 120
    sheet = Image.new("RGBA", (W, H), (0x16, 0x08, 0x0C, 255))
    front = 20
    total = 62
    for i, open_ in enumerate((False, True)):
        h = total if open_ else front
        box = Image.new("RGBA", (108, h), (0, 0, 0, 0))
        # 柜面木纹
        for y in range(0, h, wood.height):
            for x in range(0, 108, wood.width):
                box.paste(wood, (x, y))
        px = box.load()
        # 抽屉内部：上半截压暗成暗腔
        if open_:
            for y in range(0, h - front):
                for x in range(0, 108):
                    r, g, b, a = px[x, y]
                    k = 0.34 if y > 6 else 0.5
                    px[x, y] = (int(r * k), int(g * k), int(b * k), a)
            # 凹槽
            for y in range(14, 32):
                for x in range(20, 88):
                    if 18 <= y <= 28 and 26 <= x <= 82:
                        px[x, y] = (0x1A, 0x0D, 0x10, 255)
        # 柜面下缘高光 + 铜把手
        for x in range(108):
            px[x, h - 1] = (0x2A, 0x16, 0x0D, 255)
            px[x, h - front] = (0x6B, 0x3F, 0x22, 255) if h > front else px[x, h - front]
        cy = h - front // 2
        for y in range(cy - 4, cy + 4):
            for x in range(46, 62):
                if (x - 54) ** 2 / 64 + (y - cy) ** 2 / 16 <= 1:
                    px[x, y] = (0xC9, 0x92, 0x3E, 255)
        if not open_:
            # 缩回时槽里露出一线金光，提示里面有东西
            for y in range(6, 9):
                for x in range(50, 58):
                    px[x, y] = (0xE8, 0xC0, 0x5A, 255)
        sheet.paste(box, (24 + i * 140, 40), box)
        sheet.paste(ring, (24 + i * 140 + 42, 40 + (14 if open_ else -0)), ring)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.resize((W * 3, H * 3), Image.NEAREST).save(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--preview", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(args.src):
        print("找不到截图：", args.src)
        return 2

    ring = ring_from(args.src)
    wood = wood_tile()
    print(f"ring {ring.size} opaque {sum(1 for p in ring.getdata() if p[3])}/{ring.width * ring.height}")
    print(f"wood {wood.size}")

    if args.preview:
        out = os.path.join(STATE, "_drawer_preview.png")
        preview(ring, wood, out)
        print("preview ->", out)

    if args.apply:
        os.makedirs(ASSETS, exist_ok=True)
        for name, img in (("ring.png", ring), ("wood.png", wood)):
            p = os.path.join(ASSETS, name)
            img.save(p, optimize=True)
            print(f"{name:9} {os.path.getsize(p):>6} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
