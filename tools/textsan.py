# -*- coding: utf-8 -*-
"""共用的文本清洗与内容闸门。

为什么单独抽出来：这套规则在 `build_personas.py`、`clean_lines.py`、`check_lines.py`
里各写过一份，改一处漏两处——第 8 轮假海龟的 `\x06;\x07To\x08` 就是这么漏过去的。
现在只留这一份，谁要清洗都 import 这里。
"""
import re

# 裸控制字节：\n \t \r 之外的一律视为脏（台词里不该有）
CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

# 游戏文本里的转义指令：\c[6]、\!、\.、\| 之类
ESCAPE_RE = re.compile(r"\\[a-zA-Z]+\[[0-9]*\]|\\[.!|<>{}^]")

# 剥掉控制码后残留的尾巴，比如 ";To"、";Ve[1]"
TAIL_NOISE_RE = re.compile(r";[A-Za-z0-9+/=\[\]]{1,40}$")

# 半角片假名（Shift-JIS 误解码的典型残留）
HALFWIDTH_KANA_RE = re.compile(r"[\uff61-\uff9f]")

# 换不回来的乱码高频字
# Shift-JIS 被当 UTF-8 解码后的残字。只收**只可能**出现在乱码里的字：
# 像 吝（毫不吝惜）、螿、語、話 这些在正常文本里也常见，收进来会误杀真台词
# （2026-11-26 实测：加了 吝/螿 之后，旁白.md 的 6 行正常对白被当成乱码丢掉）。
MOJIBAKE_RE = re.compile(r"[縺繝繧譁蜿郢髢｣ｺ蝣ｴ]")

# ── 内容闸门：人设卡里不允许出现的词 ──────────────────────────────────
BANNED = (
    "交尾", "交配", "性交", "性行为", "性器", "阴道", "阴部", "股间", "下体", "臀部",
    "肉棒", "肉壁", "射精", "内射", "中出", "高潮", "绝顶", "淫", "奸", "强暴", "强奸",
    "凌辱", "调教", "触手", "孕", "发情", "裸体", "媚肉", "荡妇", "呻吟", "舔", "勃起",
    "萎靡不振", "乳", "屁股", "色情", "性冲动", "性欲", "情色", "交合", "射出", "射在",
    "射进", "射出来", "里面射", "爱液", "淫乱", "破处", "初夜", "玩弄", "调情", "肉感",
    "湿了", "胸部", "吸一吸", "肉奴", "奴隶", "同床", "共寝", "脱衣", "全裸", "内衣",
    # 2026-11-27 追加：把「擦边」也当禁止项
    "魅魔", "淫魔", "榨取", "肉体", "情欲", "淫荡", "淫靡", "妖艳", "色气", "挑逗",
    "春情", "欲火", "发浪", "猥亵", "亵玩", "插入", "抽插", "套弄", "自慰", "乳头",
)

# 2026-11-27 用户新指令：「不要有色情元素，台词样例也是」——
# 豁免名单作废，全部角色一律按同一把关。保留常量名是为了不打断调用方。
ALLOW_ADULT = set()

# 暗示性短句的判定词
MOAN = (
    "哈啊", "嗯啊", "嗯哼", "啾", "咕啵", "噗哈", "呜噗", "哦哦", "啊嗯", "嗯唔",
    "舒服", "难受", "不要", "轻一点", "再来",
)


def strip_control(text):
    """去掉裸控制字节与游戏转义指令，再收掉因此留下的 `;xx` 尾巴。"""
    if not isinstance(text, str):
        return ""
    out = ESCAPE_RE.sub("", text)
    out = CONTROL_RE.sub("", out)
    out = TAIL_NOISE_RE.sub("", out)
    return out.strip()


def looks_suggestive(text):
    """短句 + 多个 ♡ / 多个暗示词 / 符号占比过高，视为暗示。"""
    if not isinstance(text, str):
        return False
    body = text.strip()
    if not body:
        return False
    # 注意不要算空格：短句里空格一多，占比就被顶上去了（山眠（二）的样例曾因此被误杀）
    symbols = sum(1 for ch in body if ch in "♡❤♥♪☆★…！？!?~～")
    if len(body) >= 6 and symbols / len(body) > 0.3:
        return True
    if body.count("♡") >= 2 and len(body) <= 30:
        return True
    if sum(1 for word in MOAN if word in body) >= 2:
        return True
    # 第 11 轮加的闸：吻符堆叠与喘息密集，长句也不放过（伊迪斯（三女）那类整段喘息曾整体溜过）
    if body.count("♡") + body.count("♥") >= 2:
        return True
    moans = sum(1 for ch in body if ch in "呼啊唔呜嗯哈")
    if moans >= 4 and moans / max(1, len(body)) > 0.25:
        return True
    return False


def has_banned(text):
    return isinstance(text, str) and any(word in text for word in BANNED)


def acceptable(text, allow_adult=False):
    """台词行是否值得留下：够长、不是纯符号、没有乱码。"""
    if not isinstance(text, str):
        return False
    body = text.strip()
    if len(body) < 2:
        return False
    if "\ufffd" in body or HALFWIDTH_KANA_RE.search(body) or MOJIBAKE_RE.search(body):
        return False
    cjk = sum(1 for ch in body if "\u4e00" <= ch <= "\u9fff")
    if cjk < 2:
        return False
    kana = sum(1 for ch in body if "\u3040" <= ch <= "\u30ff")
    if len(body) >= 8 and kana / len(body) > 0.2:
        return False
    if not allow_adult:
        if has_banned(body) or looks_suggestive(body):
            return False
    return True

# 「一句话就够露骨」的台词：BANNED 与 ♡ 密度规则都抓不到，单独一道闸。
# 只放明确指向性行为的词，避免把「热」「进」「叫」这类日常词误伤。
EROTIC_TOKENS = (
    "奶子", "乳房", "乳头", "奶", "顶住", "硬硬", "硬了", "揉", "插进", "插入",
    "小穴", "屁股", "大腿", "色气", "发情", "射", "高潮", "舔", "含住", "吸住",
    "洞里", "身体", "口交", "性交", "交尾", "强奸", "淫", "射精", "阴", "秘处", "私处", "下体", "臀", "股间", "足交", "口内", "精液", "怀孕了", "亲嘴", "交合", "脱", "光着", "裸", "小宝宝", "生孩子", "子作り",
    "鸡巴", "鸡鸡", "肉棒", "阴茎", "阴部", "浴室", "亲亲", "亲热", "缠绵", "欢好", "交欢", "怀孕", "满足你", "做吧", "抱你", "睡你", "身体", "〇鸡",
    # 第 43 轮补：隐语式表达（「反正也不是第一次和你做了」这类）
    "和你做", "做了", "做过", "第一次和你", "那种事", "那档子事", "想要我", "要了我", "给你生",
    # 第 61 轮补：直白说法（台词页里曾漏出「想做爱」「舒服吗」这类句子）
    "做爱", "想做爱", "想跟我做", "跟你做", "和我做", "陪你做", "舒服吗", "湿了", "硬起来", "射了",
    # 第 61 轮补二：擦边描写（「双峰之间」这类）
    "双峰", "乳", "下半身", "撩起", "抽送", "抽插", "内射", "中出", "情欲", "湿透", "顶到",
)

# 结构性隐语：单靠词表抓不到，用正则补
EROTIC_PATTERNS = (
    r"和\s*你\s*做",
    r"做\s*完\s*再",
    r"脱\s*[下掉]",
    r"摸\s*[一我]",
    # 「操」后面若跟这些字就是日常词（操纵/操作/操心…），只抓真正的脏话用法
    r"操(?!纵|作|控|心|练|持|场|办|劳)",
)


# 第 149 轮：narrow 词表，只放「明确指向性行为 / 器官」的说法。
# EROTIC_TOKENS 太宽（身体、屁股、大腿、脱、裸 全在里面），用来筛「描写」可以，
# 用来判「这段引文能不能给人看」会把便当场景也打掉，所以另立一张表。
HARD = (
    "鸡鸡", "鸡巴", "肉棒", "阴茎", "阴部", "阴道", "阴蒂", "小穴", "乳头", "奶子", "乳房",
    "精液", "射精", "口交", "性交", "交尾", "做爱", "想做爱", "内射", "中出", "抽插", "抽送",
    "强奸", "淫", "高潮", "潮吹", "下体", "私处", "秘处", "股间", "〇鸡", "拔出来", "亲热甜蜜", "萝莉控",
)


def has_hard(text):
    """True = 这句里有明确性行为/器官词，任何展示位都不该出现（第 149 轮）。"""
    body = str(text or "")
    return bool(body) and any(tok in body for tok in HARD)


def is_erotic(text):
    """True = 这句拿来做台词样例不合适（露骨或带撒娇符号）。"""
    body = str(text or "")
    if not body:
        return False
    if "♡" in body or "♥" in body:
        return True
    if any(tok in body for tok in EROTIC_TOKENS):
        return True
    return any(re.search(pat, body) for pat in EROTIC_PATTERNS)
