# -*- coding: utf-8 -*-
"""把 moegirl 词条里核实过的社区评价写进 personas_src.json 的 community 段。

口径：只写词条里能读到的事实与社区共识/分歧，不替角色编剧情。
用法：py tools/apply_community_moegirl.py
"""

import io
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "tools", "personas_src.json")
MG = "https://zh.moegirl.org.cn/"

U_SHANMIAN = MG + "%E5%B1%B1%E7%9C%A0"
U_JIABU = MG + "%E8%B4%BE%E5%B8%83%E5%8A%A0%E5%B8%83"
U_JIAHAIGUI = MG + "%E5%81%87%E6%B5%B7%E9%BE%9F"
U_KUTI = MG + "%E5%85%8B%E7%BC%87"
U_XIXIA = MG + "%E5%B8%8C%E5%A4%8F"
U_BANDA = MG + "%E7%8F%AD%E8%BE%BE%E6%96%AF%E5%A5%88%E5%A5%87"
U_DUDU = MG + "%E6%B8%A1%E6%B8%A1"

BLOCKS = {
    "山眠": {
        "summary": "词条把她的位置写得很清楚：一旦进了监禁线就一直昏睡不醒，还是唯一一个能让主人公心里过不去的角色，所以社区给她起了个外号叫「监禁收集党的噩梦」。",
        "consensus": [
            "监禁后长睡不醒、且会让玩家内疚，这两点在讨论里被反复提到。",
            "名字的来历算共识：山眠＝yama（山）+ne（眠），汉化组按意译处理，因为音译太怪。",
            "白之地下街只有哈塔与赫伊尔、没有她，被解释成原著里狮与独角兽的使者分别对应 hat 与 hare。",
        ],
        "dispute": [
            "她该算「良心角色」还是纯粹的梗角色：有人认真读她的昏睡，有人只当收集系统的玩笑。",
        ],
        "sources": [U_SHANMIAN],
    },
    "贾布加布": {
        "summary": "狂鸟在社区里的形象是分裂的：平时是「因爱憎而狂」的暴力鸟，真打起来又能被里线的贾巴沃克瞬秒；可她和雏鸟相处时完全换一个人，温柔得像个母亲。",
        "consensus": [
            "sen0 状态的「宇宙鸟」实为夏塔克鸟、侍奉奈亚拉托提普、与诺登斯敌对，这一层身份没有争议。",
            "战败后主动请求誓约，是全作唯一一个这么做的人。",
            "掉落「疯狂的齿轮」，加上进度推进后的危害，正常流程里她不是被监禁就是被杀。",
        ],
        "dispute": [
            "她算恶役还是受害者：一派强调她对求爱者的厌恶与动手，一派强调她对雏鸟的母性。",
            "可召唤的梦灵「彼得潘」会因爱她而倒戈，临终告白却被她当面嫌恶心——这段被当成她最狠也最可怜的一处。",
        ],
        "sources": [U_JIABU],
    },
    "假海龟": {
        "summary": "她的分量几乎全在「海龟汤」那个故事上：魔兽化后她会抛出几个问题，拼起来是一个男人喝完汤回去自杀的往事——他意识到当年海难时喝的是人肉汤。",
        "consensus": [
            "海龟餐厅倒闭的原因在社区里是共识：玛格丽塔点掉大约四十份餐，把店吃停了，菜单在公爵夫人之馆还留着。",
            "「假海龟汤其实就是牛肉汤」是原著梗，词条把它和那段悲剧故事并列讲。",
        ],
        "dispute": [
            "她魔兽化该不该同情：有人被那个故事压得说不出话，有人认为她本来就是魔兽、故事只是背景。",
        ],
        "sources": [U_JIAHAIGUI],
    },
    "克缇": {
        "summary": "秘密姬在社区眼里是个孩子模样的行凶者：她控制了大工，让大工与希伏契永久别离；也会理所当然地吃掉假海龟的尸体。",
        "consensus": [
            "大工与希伏契的别离是她造成的，这条没有争议。",
            "「流泪章鱼头」与「怕你马，干一架」两个名场景都出自她的监禁特殊事件。",
            "推测她是被姐姐托娅劝来一同入侵箱庭的，目的只是找「有眼睛有鼻子的王子」。",
        ],
        "dispute": [
            "她该被当成恶役，还是被姐姐牵连的孩子：讨论里两种说法都常见。",
        ],
        "sources": [U_KUTI],
    },
    "希夏": {
        "summary": "芋虫希夏的名字梗比剧情更有名：读音同「水烟」。她的死亡条件也很好记——誓约之后抽五次烟，就会提前死。",
        "consensus": [
            "抽烟五次触发提前死亡，这条机制在攻略里被反复提醒。",
            "名字发音同水烟，属于共识级的梗。",
        ],
        "dispute": [
            "这算不算捏他《黑暗之魂3》的背锅侠：多数人认为是，但没有官方说法。",
        ],
        "sources": [U_XIXIA],
    },
    "班达斯奈奇": {
        "summary": "社区对她的评价很统一：笨狗一条，全系列最憨。可她又记得爱丽丝身亡那件事，里线临死前喊的还是爱丽丝。",
        "consensus": [
            "「笨狗」这个称呼与她对爱丽丝的在意是共识：两处情节都指向同一个人。",
            "掉落武器「暴剑班达斯奈奇」的技能「熏狂的逆鳞」有百倍倍率，堆足蓄力后能秒掉大半 BOSS。",
        ],
        "dispute": [
            "她的弱是设定还是官方没调好：一派说是战斗参数的问题，一派认为「憨」本来就是她的定位。",
        ],
        "sources": [U_BANDA],
    },
    "渡渡": {
        "summary": "渡渡在流程里几乎是必需品：和她签约能拿到「渡渡快跑」，开荒跑图全靠它。她的性格与体型反差也被反复提——两米高的大鸟，脑子却转三圈就忘。",
        "consensus": [
            "「渡渡快跑」是每局开荒的重要技能，这条共识度极高。",
            "「鸟转三圈就会忘记」，与誓约满级后「即使转三圈也不会忘记你」形成对照。",
        ],
        "dispute": [
            "她与希夏的修罗场里该选谁：怎么选她都会原谅，社区更爱讨论那段「像婴儿一样大哭」的演出。",
            "新手常因为她与狂鸟长得像而误杀她——这属于玩家事故，不是设定。",
        ],
        "sources": [U_DUDU],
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
            "notes": old.get("notes") or [],
            "consensus": block["consensus"],
            "dispute": block["dispute"],
            "sources": block["sources"],
        }

    io.open(SRC, "w", encoding="utf-8", newline="\n").write(
        json.dumps(doc, ensure_ascii=False, indent=1)
    )

    total = sum(
        1
        for card in doc.values()
        if isinstance(card, dict)
        and isinstance(card.get("community"), dict)
        and card["community"].get("sources")
    )
    print("wrote %d cards, community sources: %d" % (len(BLOCKS), total))


if __name__ == "__main__":
    main()
