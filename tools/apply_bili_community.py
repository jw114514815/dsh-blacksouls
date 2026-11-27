# -*- coding: utf-8 -*-
"""第 83 轮：把 B 站专栏里能核对的句子写进三张卡的 community。

只改 tools/personas_src.json（底稿），产物交给 build。幂等：重复跑不会重复插。
"""
import io, json, os, sys

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
SRC = os.path.join(PKG, 'tools/personas_src.json')

CV = {
    'cv52461233': ('BLACK_SOULS_剧情解析2.8版本', 'https://www.bilibili.com/read/cv52461233'),
    'cv45265637': ('Black Souls2 个人向游戏设计和地图制作评价【1】', 'https://www.bilibili.com/read/cv45265637'),
    'cv51745283': ('BLACK SOULS 2 dlc3 剧情敌人全面攻略（含冬之钟 H结局 等）', 'https://www.bilibili.com/read/cv51745283'),
}

PATCH = {
    '巴纳伊': {
        'consensus': [
            '专栏解析把他的动机讲得很实：兔之一族后代，继承沃伯尔斩龙后的诅咒遗产与祈祷主留下的罪业，讨伐三噩梦既为族群也为还父辈的债。',
            '流程评测里他常被称作「第一个看起来很正常的 NPC」——礼数齐全、说话客气，正因为正常才显得这块地界更不正常。',
        ],
        'dispute': [
            '他算不算「勇者」：一派按职业与出身算，一派认为他只是替父辈还债的执行者。',
        ],
        'notes_add': ['新增依据：B 站专栏剧情解析（cv52461233）与流程评测（cv45265637），两处都直接写到他。'],
        'cv': ['cv52461233', 'cv45265637'],
    },
    '渡渡': {
        'consensus': [
            'DLC3 攻略把他写成流程刚需：三级誓约只需技能「渡渡快跑」，跑图与开荒都靠这一步。',
        ],
        'notes_add': ['补一条流程侧依据：B 站 DLC3 攻略（cv51745283）把「渡渡快跑」列为誓约条件。'],
        'cv': ['cv51745283'],
    },
    '兰洁莉娜': {
        'consensus': [
            'DLC3 攻略里的她叫「暴杀天使兰洁莉娜」：对话时选「不用你救」，她会先祝福你、把你的难度调成 9，然后飞走。',
            '同一条支线里，在拉杆房间与她对话过之后，她会再出现并掉落「提灯的火种」；进 boss 房后可以与她交手，之后她会消失。',
        ],
        'dispute': [
            '该不该接她的「祝福」：接了会把难度抬到 9，一派当成白捡的增益，一派觉得这是给自己找麻烦。',
            'boss 房里见不见她：有人为了「提灯的火种」走完整条支线，也有人撞见就绕开，两边都说自己省了时间。',
        ],
        'notes_add': ['新增依据：B 站 DLC3 全面攻略（cv51745283），写清了她的对话选项、掉落物与战斗时机。'],
        'cv': ['cv51745283'],
    },
}


def main():
    src = json.loads(io.open(SRC, encoding='utf-8').read())
    # 底稿是「名字 → 卡」的字典（_meta 除外），不是列表
    if isinstance(src, dict) and 'cards' not in src and 'personas' not in src:
        cards = [(k, v) for k, v in src.items() if k != '_meta']
    elif isinstance(src, dict):
        cards = [(c.get('name'), c) for c in (src.get('cards') or src.get('personas') or [])]
    else:
        cards = [(c.get('name'), c) for c in src]
    touched = 0
    for name, card in cards:
        patch = PATCH.get(name)
        if not patch:
            continue
        com = card.setdefault('community', {})
        for key in ('consensus', 'dispute'):
            cur = com.setdefault(key, [])
            for text in patch.get(key) or []:
                if text not in cur:
                    cur.append(text)
        notes = com.setdefault('notes', [])
        for text in patch.get('notes_add') or []:
            if text not in notes:
                notes.append(text)
        basis = com.setdefault('basis', [])
        if '玩家讨论' not in basis:
            basis.append('玩家讨论')
        checks = com.setdefault('checkedTitles', [])
        srcs = com.setdefault('sources', [])
        for cv in patch.get('cv') or []:
            title, url = CV[cv]
            tag = '%s（%s）' % (title, cv)
            if tag not in checks:
                checks.append(tag)
            if url not in srcs:
                srcs.append(url)
        touched += 1
        print('  ✓ %s  consensus=%d dispute=%d sources=%d' % (name, len(com['consensus']), len(com['dispute']), len(srcs)))
    io.open(SRC, 'w', encoding='utf-8', newline='\n').write(
        json.dumps(src, ensure_ascii=False, indent=1))
    print('写入 tools/personas_src.json，改动 %d 张' % touched)


if __name__ == '__main__':
    main()
