# -*- coding: utf-8 -*-
"""第 85 轮：把 rekowiki（BLACKSOULSⅡ 中文资料站）逐角色条目写进人设底稿。

口径（不许越线）：
- summary 只写「rekowiki 的角色条目原文这么写：<她条目里的第一句>」，不做二次概括，
  因为一旦由我概括，就变成「我的解读冒充社区解读」。
- consensus 取该小节里 3 句最像「设定/关系/流程事实」的句子，原样保留。
- dispute 一律留空：条目本身没有记争议。status 用新增的 wiki 档，
  页面照实写「有词条来源·无争议记录」。硬编一条分歧就是造假。
"""
import io
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "personas_src.json")
SEC = os.path.join(HERE, "_reko_sections.json")

REKO = "https://rekowiki.org/wiki/BLACKSOULS%E2%85%A1-%E6%84%9B%E3%81%97%E3%81%8D%E8%B2%B4%E6%96%B9%E3%81%B8%E8%B4%88%E3%82%8B%E4%B8%8D%E6%80%9D%E8%AD%B0%E3%81%AE%E5%9B%BD-"
TITLE = "BLACKSOULSⅡ-愛しき貴方へ贈る不思議の国-（rekowiki）"

FACTY = ("是", "在", "被", "會", "会", "能", "可以", "如果", "一次", "之後", "之后",
         "必須", "必须", "只能", "需要", "登場", "登场", "出現", "出现", "死亡", "殺",
         "杀", "打倒", "誓約", "誓约", "加入", "離開", "离开", "覺醒", "觉醒")


def pick(sentences):
    """挑最像事实的前 3 句：含 FACTY 词的优先，其次按原顺序。"""
    scored = []
    for i, s in enumerate(sentences):
        hit = sum(1 for w in FACTY if w in s)
        scored.append((-hit, i, s))
    scored.sort()
    keep = sorted(scored[:3], key=lambda x: x[1])
    return [s for _, _, s in keep]


def main():
    secs = json.load(io.open(SEC, encoding="utf-8"))
    src = json.load(io.open(SRC, encoding="utf-8"))
    # 底稿是「名字 → 卡」的字典（`_meta` 除外）；卡里没有 name 字段，名字就是键。
    by_name = {k: v for k, v in src.items() if k != "_meta" and isinstance(v, dict)}

    # wiki 用字与底稿不一：wiki「羅麗娜」= 底稿「罗丽娜」（不是长女那张）。
    ALIAS = {"罗莉娜": "罗丽娜"}
    touched = []
    for wiki_name, info in secs.items():
        name = ALIAS.get(wiki_name, wiki_name)
        card = by_name.get(name)
        if card is None:
            print("  ✗ 底稿里没有这张卡：%s" % name)
            continue
        ss = [x.strip() for x in (info.get("lines") or []) if x.strip()]
        if not ss:
            continue
        SKIP = ("性癖", "蘿莉", "萝莉", "裸", "女兒型態", "女儿型态", "肉體", "肉体")
        ss = [x for x in ss if not any(w in x for w in SKIP)]
        if not ss:
            print("  ✗ %s 清洗后无句" % name)
            continue
        com = card.setdefault("community", {})
        # 原本就「有条目 + 有争议记录」的卡不许被降级成 wiki——
        # 判定看数据（dispute 非空且有 sources），不看底稿里那个可能已经过期的 status 字段。
        _had_dispute = bool(com.get("dispute")) and bool(com.get("sources"))
        if not _had_dispute:
            com["status"] = "wiki"
        com["summary"] = ("rekowiki 的角色条目原文这么写：" + ss[0])
        com["consensus"] = pick(ss)
        com["dispute"] = com.get("dispute") or []
        com["sources"] = sorted(set(list(com.get("sources") or []) + [REKO]))
        titles = [str(x) for x in (com.get("checkedTitles") or []) if str(x).strip()]
        if TITLE not in titles:
            titles.append(TITLE)
        com["checkedTitles"] = titles
        if not com.get("checked"):
            com["checked"] = ["rekowiki"]
        com["section"] = info.get("wiki_title", "")
        touched.append(name)

    io.open(SRC, "w", encoding="utf-8", newline="\n").write(
        json.dumps(src, ensure_ascii=False, indent=2) + "\n")
    print("写入 %d 张：%s" % (len(touched), "、".join(touched)))


if __name__ == "__main__":
    main()
