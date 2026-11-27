#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把 moegirl「BLACK SOULS」系列总词条里读得到的流程/设定事实写进 community 段。

为什么用总词条：这 4 个角色的独立词条不存在（`名字(BLACK SOULS)` 全部缺），
但系列词条里逐角色列了流程事实——这属于「社区/百科侧可核对的材料」，
按项目口径 `status` 记为 `sourced`，`sources` 指向总词条。

只抄事实与机制，不抄擦边描写；两条要守：
1. 词条里能读到什么就写什么，不补剧情；
2. 任何性相关细节一律不写进卡（崔德尔那对只写「两人共用一套对话」与「第三条线介入后另一人暴走」）。

用法：py tools/apply_community_series.py
"""

import io
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "tools", "personas_src.json")

U_BS1 = "https://zh.moegirl.org.cn/BLACK_SOULS"
U_BS2 = "https://zh.moegirl.org.cn/BLACK_SOULS_II"

BLOCKS = {
    "玛格丽塔": {
        "summary": "百科把她写得很实：公爵夫人玛格丽塔·冯·蒂罗尔，住在孢子之森的公爵府邸，食量惊人，做菜爱撒大量胡椒；初次见面满足条件会赠送一张前往库因兰德的车票。",
        "consensus": [
            "全名与住处（孢子之森公爵府邸）在百科里是明确写的，没有争议。",
            "「食量惊人 + 重胡椒」是她的标志性设定，攻略里都按这个准备见面礼（胡椒一个 + 除来路不明肉以外的任意肉）。",
            "公爵府左上角的柜子可以调查，那条线索正好解释海龟饭店为什么停业。",
        ],
        "dispute": [
            "她与南瓜骑士的关系在百科里只给了一句「真实身份是南瓜骑士的妻子」，玩家侧对这段的解读并不统一。",
        ],
        "notes": [
            "0 sen 进入或直接去找爱丽丝，会直接进战斗——这是流程上的分岔，不是性格描写。",
        ],
        "sources": [U_BS2],
    },
    "格里菲": {
        "summary": "百科把她的支线写成一条很长的暗线：鹫骑士，无法誓约；先在娼馆街大桥上碰面（可以碰瓷一个碎片），之后在教堂比尔处出现并与比尔聊天，红城能回收童话《狐狸与酸葡萄》，而这本书只有她的支线才拿得到。",
        "consensus": [
            "「无法誓约」是硬设定，攻略与百科一致。",
            "与假海龟誓约到三级后，她会在库因兰德火堆旁的长椅出现；对话会暴露她已背弃心脏女王、成了赤之女王的拥趸。",
            "相爱线回到红城后会杀害罗丽娜；此时若没给她海龟汤，她会魔化；魔化前给汤并回到假海龟处可解锁另一段结局。",
            "心脏女王讨伐食尸鬼的任务里，初战梅丽菲利亚她会来助战。",
        ],
        "dispute": [
            "她该算「背叛者」还是「换了信仰的人」：百科只陈述行为，社区对动机的读法并不统一。",
        ],
        "notes": [
            "《狐狸与酸葡萄》与她绑定，是把她的性格与童话母题对上的最直接证据。",
        ],
        "sources": [U_BS2],
    },
    "崔德尔": {
        "summary": "百科把她和另一个自己写成两个人：崔德尔·达姆与崔德尔·蒂，精神病院里那对「神秘少女」，拉下栏杆后首次出现，永远一起被提起。",
        "consensus": [
            "两人共用一段很长的谜语式对话，全程由「她说」「我说」交替推进——这是她们最具辨识度的写法。",
            "杀死伊迪丝之后才可以誓约，这是流程上的硬条件。",
            "满誓约后会出现第三条线介入的剧情，被撞破的一方会被杀掉，另一个随即暴走——结局始终是「总得死一个」。",
            "sen ≤ 0 时首次对话会被判定为杀害二人并直接进战斗。",
        ],
        "dispute": [
            "她们算「两个角色」还是「一个人的两面」：百科按两个人写，玩家侧两种读法都有。",
        ],
        "notes": [
            "她们的存在解释了一个现象：单看台词档只能抓到一句短句，因为另一人的话在对面。",
        ],
        "sources": [U_BS2],
    },
    "琳达梅尔": {
        "summary": "百科把「黑之裁判四刻魔」的分工写清楚了：米兰达负责追杀，玩家在其他地图上遇到的黑甲骑士是琳达梅尔，功能上被当成「魂袋子」。",
        "consensus": [
            "主角罪恶值到五时，在沼泽之地来的是米兰达；除沼泽外遇到的都是琳达梅尔。",
            "C 结局里，米兰达会拦下赶来追杀主角的琳达梅尔——这一笔被普遍读成四刻魔内部的立场分歧。",
        ],
        "dispute": [
            "她是有自我意志的执行者，还是只被当作补给点：百科只写机制，社区两边都有人说。",
        ],
        "notes": [
            "「魂袋子」这个称呼来自玩家侧，指她好打且给魂，不带贬义。",
        ],
        "sources": [U_BS1],
    },
}


def main():
    doc = json.load(io.open(SRC, encoding="utf-8"))
    missing = [name for name in BLOCKS if name not in doc]
    if missing:
        raise SystemExit("卡里没有这些角色：%s" % missing)

    for name, block in BLOCKS.items():
        card = doc[name]
        old = card.get("community") or {}
        card["community"] = {
            "summary": block["summary"],
            "consensus": block["consensus"],
            "dispute": block["dispute"],
            "notes": block["notes"] + [x for x in (old.get("notes") or []) if x not in block["notes"]],
            "sources": block["sources"],
            "status": "sourced",
            "checked": ["BLACK SOULS", "BLACK SOULS II"],
        }
        if card.get("confidence") in (None, "", "inferred"):
            card["confidence"] = "medium"

    io.open(SRC, "w", encoding="utf-8", newline="\n").write(
        json.dumps(doc, ensure_ascii=False, indent=1)
    )
    sourced = sum(
        1
        for card in doc.values()
        if isinstance(card, dict)
        and isinstance(card.get("community"), dict)
        and (card["community"].get("status") == "sourced")
    )
    print("wrote %d cards, community sourced: %d / %d" % (len(BLOCKS), sourced, len(doc)))


if __name__ == "__main__":
    main()
