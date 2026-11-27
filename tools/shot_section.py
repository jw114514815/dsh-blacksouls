# -*- coding: utf-8 -*-
"""第 57 轮：从一个角色卡里抠出某一小节，单独渲染成预览图。

为什么需要它：直接对整页截图再裁切，要把 y 坐标试对（卡片位置随窗口宽度、缩放、折叠状态漂移），
第 51/54/56 轮各浪费了好几次尝试。抠出来单独渲染 + 按内容自动裁边，一次就对。

用法：
    py tools/shot_section.py --name 哈塔 --label 她台词里的关键词 --out docs/preview-persona-kwscene.webp
    py tools/shot_section.py --name 雏鸟 --label 她台词里的关键词 --out x.webp --scale 3
    py tools/shot_section.py --self-check

依赖：Edge/Chrome 的 --headless 截图（路径可用 --browser 覆盖），Pillow 裁边。
"""
import argparse
import io
import os
import re
import subprocess
import sys
import tempfile

sys.stdout.reconfigure(encoding="utf-8")

PKG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = os.path.join(PKG, "docs", "personas.html")
DOCS = os.path.join(PKG, "docs")
DEFAULT_BROWSER = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def read_html():
    with io.open(HTML, encoding="utf-8") as handle:
        return handle.read()


def find_card(html, name):
    """按角色名找到卡片起点（`>名字<` 出现在卡头）。"""
    # 优先按卡头（<div class="name">名字</div>）定位，避免命中关系里提到别人名字的地方
    head = '<div class="name">' + name + "</div>"
    at = html.find(head)
    if at < 0:
        at = html.find(">" + name + "<")
    if at < 0:
        raise SystemExit("找不到角色：" + name)
    start = html.rfind('class="card"', 0, at)
    if start < 0:
        raise SystemExit("找不到卡片起点：" + name)
    start = html.rfind("<article", 0, at)
    return start if start >= 0 else at


def extract_card(html, name):
    start = find_card(html, name)
    end = html.find("</article>", start)
    if end < 0:
        raise SystemExit("卡片未闭合：" + name)
    return html[start:end + len("</article>")]


def extract_row(card_html, label):
    pattern = re.compile(
        r"<dt>" + re.escape(label) + r"(?:[^<]*|<[^d][^>]*>[^<]*)*</dt>\s*<dd[^>]*>.*?</dd>", re.S)
    hit = pattern.search(card_html)
    if not hit:
        raise SystemExit("这张卡里没有小节：" + label)
    return hit.group(0)


def card_head(card_html):
    """取卡头（头像 + 名字 + 称号），让预览图不至于只有一个孤零零的小节。"""
    hit = re.search(r'<div class="cardhead".*?</div>\s*</div>', card_html, re.S)
    if hit:
        return hit.group(0)
    hit = re.search(r'<div class="facewrap".*?</div>', card_html, re.S)
    return hit.group(0) if hit else ""


def build_page(html, card_html, label):
    style = re.search(r"<style>.*?</style>", html, re.S).group(0)
    body = card_head(card_html) + "<dl class=\"meta\">" + extract_row(card_html, label) + "</dl>"
    return ("<!doctype html><meta charset='utf-8'>" + style +
            "<body style='margin:0;padding:20px 24px;background:#0b0608'>" + body + "</body>")


def shoot(page_path, out_png, browser, scale, width, height):
    url = "file:///" + page_path.replace("\\", "/").replace(" ", "%20")
    profile = tempfile.mkdtemp(prefix="dsh-shot-")
    cmd = [browser, "--headless=new", "--disable-gpu", "--hide-scrollbars",
           "--allow-file-access-from-files",
           "--force-device-scale-factor=" + str(scale),
           "--window-size=%d,%d" % (width, height),
           "--user-data-dir=" + profile,
           "--screenshot=" + out_png, url]
    subprocess.run(cmd, capture_output=True, timeout=180)
    if not os.path.exists(out_png):
        raise SystemExit("截图失败：浏览器没有写出文件")


def trim(src_png, out_webp, pad=10, bg=(11, 6, 8), tol=8):
    from PIL import Image
    image = Image.open(src_png).convert("RGB")
    w, h = image.size
    px = image.load()
    left, top, right, bottom = w, h, -1, -1
    for y in range(h):
        for x in range(0, w, 3):
            r, g, b = px[x, y]
            if abs(r - bg[0]) > tol or abs(g - bg[1]) > tol or abs(b - bg[2]) > tol:
                left = min(left, x)
                right = max(right, x)
                top = min(top, y)
                bottom = max(bottom, y)
    if right < 0:
        raise SystemExit("整张图都是背景色，可能小节没渲染出来")
    box = (max(0, left - pad), max(0, top - pad),
           min(w, right + pad), min(h, bottom + pad))
    image.crop(box).save(out_webp, "WEBP", quality=92, method=6)
    return box, (w, h)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--name")
    parser.add_argument("--label", default="她台词里的关键词")
    parser.add_argument("--out", default=os.path.join(DOCS, "preview-section.webp"))
    parser.add_argument("--scale", type=int, default=2)
    parser.add_argument("--width", type=int, default=780)
    parser.add_argument("--height", type=int, default=420)
    parser.add_argument("--browser", default=DEFAULT_BROWSER)
    parser.add_argument("--self-check", action="store_true")
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()

    html = read_html()

    if args.self_check:
        card = extract_card(html, "哈塔")
        row = extract_row(card, args.label)
        print("self-check ok | card %d bytes | row %d bytes" % (len(card), len(row)))
        return 0

    if not args.name:
        raise SystemExit("需要 --name（或用 --self-check）")

    card = extract_card(html, args.name)
    page = build_page(html, card, args.label)
    tmp_page = os.path.join(DOCS, "_section.html")
    with io.open(tmp_page, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(page)

    out_png = os.path.join(tempfile.gettempdir(), "_section.png")
    if os.path.exists(out_png):
        os.remove(out_png)
    shoot(tmp_page, out_png, args.browser, args.scale, args.width, args.height)
    box, full = trim(out_png, args.out)
    if not args.keep:
        for path in (tmp_page, out_png):
            try:
                os.remove(path)
            except OSError:
                pass
    print("wrote %s | crop %s of %s" % (args.out, box, full))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
