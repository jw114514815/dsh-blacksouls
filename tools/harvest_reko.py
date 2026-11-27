# -*- coding: utf-8 -*-
"""第 85 轮：从 Reko Wiki 的 BLACKSOULSⅡ 条目里，为「无来源」的卡抓社区侧材料。

来源只此一处：rekowiki.org 的系列条目（繁体中文），逐角色成节。
做法：按 `#### 名字(...)` 切节 → 每节按句切 → 过 textsan 清洗闸 → 取前 3 句
交给 apply_reko85.py 由人手核过的摘要一起写进卡里。
"""
import io
import os
import re
import sys
import unicodedata

sys.stdout.reconfigure(encoding="utf-8")

PKG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(PKG, "tools"))
import textsan as TS  # noqa: E402

SRC = os.path.join(PKG, "tools", "_reko.html")
OUT = os.path.join(PKG, "tools", "_reko_sections.json")

# 我们的卡名 → wiki 小节标题（繁体，逐一对过）
WANT = {
    "女儿爱丽丝": "女兒",
    "妹妹爱丽丝": "妹妹",
    "母亲爱丽丝": "母親",
    "崔德尔": "崔德爾雙子",
    "玛格丽塔": "公爵夫人瑪格麗塔",
    "哈塔": "帽子屋哈塔",
    "赫伊尔": "三月兔赫伊爾",
    "山眠": "睡鼠山眠",
    "假海龟": "假海龜",
    "希伏契": "溟海的捕食者希伏契",
    "克缇": "秘密姬克緹",
    "紫夜": "溶解王紫夜",
    "普利凯特": "赤之偶像普利凱特",
    "罗莉娜": "心臟女王羅麗娜",
    "格里菲": "鷲獅子騎士格里菲",
    "柴郡猫": "柴郡貓",
    "雏鸟": "雛鳥",
    "玛丽·安": "瑪麗．安",
    "梅贝尔": "虛無的少女梅貝爾",
    "弗洛伦斯": "初代院長佛羅倫斯",
    "格尔达": "雪之少女格爾達",
    "莱登": "白獅子萊登",
    "尤妮丝": "白之獨角獸尤妮絲",
    "卡纳奇": "幽靈獵人卡那奇",
    "洛德": "劇作家洛德",
    "比尔": "蜥蜴比爾",
    "希夏": "芋蟲希夏",
    "渡渡": "愚鳥渡渡",
    "诺登": "白兔諾登",
    "班达斯奈奇": "熏煙狂躁的班達斯奈奇",
    "贾布加布": "狂鳥賈布加布",
    "贾巴沃克": "屍龍賈巴沃克",
    "维多利亚": "女僕維多利雅",
}

DENY85 = ("生殖", "交尾", "繁殖", "裸", "身體", "身體", "床上", "房間", "胸", "腿", "腰", "吻",
          "侍奉", "侵犯", "相愛", "本番", "淫", "乳", "癡女", "肉便")


def plain(html):
    html = re.sub(r"<script[\s\S]*?</script>", " ", html)
    html = re.sub(r"<style[\s\S]*?</style>", " ", html)
    html = re.sub(r"<sup[\s\S]*?</sup>", "", html)          # 去掉脚注
    # 第 137 轮：{{censored|...}} 是站内的成年向折叠段，摘抄时必须整段剥掉，
    # 否则「原文里有」会被当成「可以照抄」。
    html = re.sub(r"\{\{censored\|.*?\}\}", " ", html, flags=re.S)
    html = re.sub(r"<s>[\s\S]*?</s>", " ", html)   # 删除线是作者玩梗，不进语料
    html = re.sub(r"<[^>]+>", " ", html)
    html = html.replace("&nbsp;", " ").replace("&amp;", "&").replace("&quot;", '"')
    return unicodedata.normalize("NFKC", html)


def sections(html):
    """按 <h3>/<h4> 切节；返回 {标题: 正文 HTML}。

    这个 wiki 的标题是 HTML 标签，不是 markdown 井号——第一版按 `#` 切，
    小节数直接是 0，33 张卡全部「找不到小节」。
    """
    parts = re.split(r"<h([2-5])[^>]*>([\s\S]*?)</h\1>", html)
    out, i = {}, 1
    while i + 2 < len(parts):
        head = re.sub(r"<[^>]+>", "", parts[i + 1])
        body = parts[i + 2]
        head = re.sub(r"\s+", " ", head).strip()
        if head:
            out.setdefault(head, body)
        i += 3
    return out


def sentences(block):
    flat = re.sub(r"\s+", " ", block)
    flat = re.sub(r"^[-•·]\s*", "", flat)
    parts = re.split(r"(?<=[。！？])", flat)
    out = []
    for s in parts:
        s = s.strip(" -—·・\t")
        if not (12 <= len(s) <= 130):
            continue
        if s.startswith("↑") or s.startswith("參見") or "cite_note" in s:
            continue
        if any(d in s for d in DENY85):
            continue
        if TS.has_banned(s) or TS.is_erotic(s):
            continue
        out.append(s)
    return out


def main():
    raw = io.open(SRC, encoding="utf-8", errors="replace").read()
    secs = {k: plain(v) for k, v in sections(raw).items()}
    print("小节数:", len(secs))
    got = {}
    for card, head in WANT.items():
        hit = None
        for title in secs:
            if title.startswith(head) or head in title:
                hit = title
                break
        if not hit:
            print("  ✗ %-10s 找不到小节「%s」" % (card, head))
            continue
        ss = sentences(secs[hit])[:6]
        if not ss:
            print("  ✗ %-10s 小节无可用句" % card)
            continue
        got[card] = {"wiki_title": hit, "lines": ss}
        print("  ✓ %-10s %d 句  «%s»" % (card, len(ss), hit))
    io.open(OUT, "w", encoding="utf-8", newline="\n").write(
        __import__("json").dumps(got, ensure_ascii=False, indent=1))
    print("\n写入", OUT, "共", len(got), "张")


if __name__ == "__main__":
    main()
