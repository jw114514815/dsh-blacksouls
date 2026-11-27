#!/usr/bin/env python3
"""把 BLACK SOULS II 的 Window.png（VX Ace 128x128 windowskin）切成可用素材。

切片（VX Ace 约定）：
  (0,0,64,64)    窗口背景（被拉伸/平铺）
  (64,0,64,64)   窗口边框（9-slice，16px 角）
  (0,64,64,64)   骰子/花色等装饰
  (64,64,64,64)  箭头 + 调色板

输出到 <outdir>：
  bg.png / frame.png / suits.png / misc.png
  frame_9slice.png  仅保留边框区并保持 64x64
  _zoom4.png        4 倍最近邻放大图，便于肉眼检查
"""
import os
import sys

from PIL import Image

src = sys.argv[1]
outdir = sys.argv[2]
os.makedirs(outdir, exist_ok=True)

img = Image.open(src).convert("RGBA")
print("source", img.size, img.mode)

crops = {
    "bg.png": (0, 0, 64, 64),
    "frame.png": (64, 0, 64, 64),
    "suits.png": (0, 64, 64, 64),
    "misc.png": (64, 64, 64, 64),
}
for name, box in crops.items():
    part = img.crop((box[0], box[1], box[0] + box[2], box[1] + box[3]))
    path = os.path.join(outdir, name)
    part.save(path)
    print("wrote", path, part.size)

zoom = img.resize((img.width * 4, img.height * 4), Image.NEAREST)
zpath = os.path.join(outdir, "_zoom4.png")
zoom.save(zpath)
print("wrote", zpath, zoom.size)

# 每个切片的平均色，便于挑配色
for name, box in crops.items():
    part = img.crop((box[0], box[1], box[0] + box[2], box[1] + box[3])).convert("RGB")
    small = part.resize((1, 1), Image.BOX)
    r, g, b = small.getpixel((0, 0))
    print(f"  {name:12} avg #{r:02x}{g:02x}{b:02x}")
