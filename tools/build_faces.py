"""从 BLACK SOULS 素材目录按名录切头像，产出插件用的 assets/faces/ 与 manifest.json。

用法：
    py build_faces.py [--src <Faces 目录>] [--out <assets/faces 目录>] [--sheet <校对图输出>]

名录在 tools/faces_roster.json：{sheet, cell, name, tier, note}
  sheet = 表情表文件名（不含 .png），cell = 0..7（4 列 x 2 行网格）
  tier  = main（主要角色）/ sub（次要）/ foe（敌人·首领）

输出：
  g001.png … 每个收录角色一张 96x96 调色板 PNG，合成到 #170a0d 底色
  manifest.json  {version:2, count, portraits:[{id,name,tier,sheet,cell}]}
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)

DEFAULT_SRC = r"C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-素材\03-Graphics\Graphics\Faces"
DEFAULT_OUT = os.path.join(PKG, "assets", "faces")
ROSTER = os.path.join(HERE, "faces_roster.json")

CELL = 96
COLS = 4
ROWS = 2
BACKDROP = (0x17, 0x0A, 0x0D)
PALETTE_COLORS = 32


def cell_box(cell: int) -> tuple[int, int, int, int]:
    if not 0 <= cell < COLS * ROWS:
        raise ValueError(f"cell 必须 0..{COLS * ROWS - 1}，收到 {cell}")
    x = (cell % COLS) * CELL
    y = (cell // COLS) * CELL
    return (x, y, x + CELL, y + CELL)


def extract(table: Image.Image, cell: int) -> Image.Image:
    """抠出一格并合成到深色底，转调色板 PNG（像素画用不透明底色最稳）。"""
    tile = table.convert("RGBA").crop(cell_box(cell))
    flat = Image.new("RGBA", tile.size, BACKDROP + (255,))
    flat.alpha_composite(tile)
    return flat.convert("RGB").quantize(colors=PALETTE_COLORS, method=Image.FASTOCTREE)


def opaque_pixels(tile: Image.Image) -> int:
    """统计非透明像素，用来判断这一格是不是空的。"""
    alpha = tile.getchannel("A")
    return sum(1 for v in alpha.getdata() if v > 24)


def pick_cell(table: Image.Image, wanted: int, min_pixels: int = 1200) -> int | None:
    """优先用名录指定的格子；如果它几乎是空的，就找同一张表里第一个够满的格子。"""
    order = [wanted] + [c for c in range(COLS * ROWS) if c != wanted]
    for cell in order:
        tile = table.convert("RGBA").crop(cell_box(cell))
        if opaque_pixels(tile) >= min_pixels:
            return cell
    return None


def build_sheet(images: list[tuple[str, Image.Image]], out_path: str, cols: int = 8, scale: int = 2) -> None:
    """排一张校对联络表：名字写在图下面（用英文/日文原名，避免字体缺失）。"""
    if not images:
        return
    pad = 6
    label_h = 12
    tw = CELL * scale
    th = CELL * scale
    rows = (len(images) + cols - 1) // cols
    width = cols * (tw + pad) + pad
    height = rows * (th + label_h + pad) + pad
    canvas = Image.new("RGB", (width, height), (10, 6, 8))
    for i, (name, img) in enumerate(images):
        cx = pad + (i % cols) * (tw + pad)
        cy = pad + (i // cols) * (th + label_h + pad)
        canvas.paste(img.convert("RGB").resize((tw, th), Image.NEAREST), (cx, cy))
    canvas.save(out_path)
    print(f"review sheet -> {out_path} ({width}x{height}, {len(images)} 张)")


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--sheet", default=os.path.join(HERE, "_roster_sheet.png"))
    args = ap.parse_args(argv)

    with open(ROSTER, encoding="utf-8") as fh:
        roster = json.load(fh)
    entries = roster["portraits"]
    if not os.path.isdir(args.src):
        print(f"素材目录不存在：{args.src}", file=sys.stderr)
        return 2
    os.makedirs(args.out, exist_ok=True)

    # 清掉旧产物，避免删了名录条目后还留着 png
    for name in os.listdir(args.out):
        if name.endswith(".png"):
            os.remove(os.path.join(args.out, name))

    portraits = []
    review = []
    missing = []
    for idx, item in enumerate(entries, start=1):
        sheet = item["sheet"]
        src_path = os.path.join(args.src, sheet + ".png")
        if not os.path.isfile(src_path):
            missing.append(sheet)
            continue
        with Image.open(src_path) as table:
            cell = pick_cell(table, int(item.get("cell", 0)))
            if cell is None:
                missing.append(sheet + "（全透明）")
                continue
            img = extract(table, cell)
        pid = f"g{idx:03d}"
        img.save(os.path.join(args.out, pid + ".png"), optimize=True)
        portraits.append(
            {
                "id": pid,
                "name": item["name"],
                "tier": item.get("tier", "sub"),
                "sheet": sheet,
                "cell": cell,
                "note": item.get("note", ""),
            }
        )
        review.append((sheet, img))

    manifest = {"version": 2, "count": len(portraits), "portraits": portraits}
    with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)

    total = sum(os.path.getsize(os.path.join(args.out, p["id"] + ".png")) for p in portraits)
    print(f"收录 {len(portraits)} 张，合计 {total:,} B（平均 {total // max(1, len(portraits)):,} B/张）")
    if missing:
        print("名录里有、但素材目录找不到的表：" + "、".join(missing), file=sys.stderr)
    build_sheet(review, args.sheet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
