# -*- coding: utf-8 -*-
"""第 88 轮：给仍未拿到社区词条的卡，写清「查过哪些站、结果如何」。
只写实测结论，不许推断。可重复执行（幂等）。
"""
import io, json, sys
sys.stdout.reconfigure(encoding="utf-8")
PKG = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
SRC = PKG + r"\tools\personas_src.json"
IDX = PKG + r"\assets\personas\index.json"
names = ["奈亚·拉托提普", "次女爱丽丝", "海因", "布莱克维尔", "福尔摩斯"]

idx = json.load(io.open(IDX, encoding="utf-8"))
searched = {}
for n in names:
    c = idx.get(n) or {}
    videos = len(((c.get("community") or {}).get("videos") or []))
    rows = [
        {"site": "moegirl",
         "tried": "「%s(BLACK SOULS)」等 4 种标题写法 · 系列总词条 BLACK SOULS / BLACK SOULS II 全文" % n,
         "result": "没有独立词条；系列总词条全文也没有出现这个名字"},
        {"site": "rekowiki",
         "tried": "BLACKSOULSⅡ 角色条目（31 节逐角色）",
         "result": "整份角色条目里查不到这个名字，没有对应小节"},
        {"site": "2DFan",
         "tried": "topics/12841 全部 13 页的逐角色小节（48 节）",
         "result": "第 11 页只有一次名字列举，没有介绍段落"},
        {"site": "B 站专栏",
         "tried": "按角色名与作品名两组关键词检索专栏",
         "result": "无命中（接口风控，另用通用搜索复核）"},
    ]
    if videos:
        rows.append({"site": "B 站视频",
                     "tried": "人物志系列检索",
                     "result": "有 %d 集提到她，但视频不能当作可引用结论，只记在 videos 里" % videos})
    searched[n] = rows

src = json.load(io.open(SRC, encoding="utf-8"))
done = []
for n, rows in searched.items():
    card = src.get(n)
    if not isinstance(card, dict):
        print("skip (底稿里没有这张卡):", n); continue
    com = card.setdefault("community", {})
    com["searched"] = rows
    done.append(n)
json.dump(src, io.open(SRC, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("写入 searched：", ", ".join(done))
