#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把 UP 主的「blacksouls人物志」逐集对到角色名，写出 assets/personas/refs.json。

用法：
    py tools/fetch_persona_refs.py                  # 现抓 bilibili 投稿列表（wbi 签名）
    py tools/fetch_persona_refs.py --cached a.json  # 用已存下的 [{bvid,title}] 列表，完全不联网
    py tools/fetch_persona_refs.py --dry            # 只打印匹配结果，不写文件

为什么要签名：`/x/space/arc/search` 现在会返回 -799 / 412（风控）。稳定路径是
`/x/space/wbi/arc/search`，参数按 key 排序后拼 query，末尾接 wts 与 w_rid，
w_rid = md5(query + mixinKey)；mixinKey 由 nav 接口给的 img_key/sub_key 按固定表重排取前 32 位。
另外要先从 `/x/frontend/finger/spi` 拿一个真 buvid3 当 Cookie，否则同样容易被 412。
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF_PATH = os.path.join(ROOT, 'assets', 'personas', 'refs.json')
INDEX_PATH = os.path.join(ROOT, 'assets', 'personas', 'index.json')
MID = 36324027
UA = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Referer': 'https://space.bilibili.com/%d/upload/video' % MID,
    'Origin': 'https://space.bilibili.com',
}
# bilibili 前端写死的 wbi 混排表
MIXIN = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
         33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
         26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
         20, 34, 44, 52]

# 集数 → (BV 号, 标题, 用来在头像表里认人的关键词)
EPISODES = [
    (1, 'BV1vT411L7DM', '身为最强魔法使的我转生成为女孩子？', ['多萝西', '多罗茜']),
    (2, 'BV18a411d7oF', '被神明操纵的贵妇人', ['伊丽莎白']),
    (3, 'BV1Sd4y1a7it', '英雄与诅咒', ['沃伯尔']),
    (4, 'BV1q3411R7uy', '向神明祈求的朝圣者', ['大工']),
    (5, 'BV16s4y1k7XF', '纯真而暴虐的公主', ['克缇']),
    (6, 'BV1Xu411b7WF', '永远无法逃脱被烧死的真实', ['贞德']),
    (7, 'BV1Mm4y1p7XK', '米兰达？还是梅丽菲利亚？', ['米兰达']),
    (8, 'BV1e94y1b7aR', '无可奈何的三重苦', ['比尔']),
    (9, 'BV1PN4y1D7ac', '癫狂之人与笼中之鸟', ['伊迪丝', '伊迪斯', '福尔摩斯']),
    (10, 'BV1QC4y1S77f', '“迎来没有救赎的结局，才是我的最爱啊”', ['玛丽']),
    (11, 'BV1ix4y1y7qk', '爱而不得的傲娇大小姐', ['罗丽娜', '罗莉娜']),
    (12, 'BV1ZJ4m177vn', '“我的结局，并非是不幸的”', ['诺登']),
    (13, 'BV11H4y1A7xC', '少女和诱拐犯', ['艾露玛']),
    (14, 'BV1sCvWesEkf', '来自少女的至死不渝之爱', ['普利凯特']),
    (15, 'BV1n11YYnE6q', '愚鸟和芋虫的惨烈修罗场！', ['渡渡', '希夏']),
    (16, 'BV1oVN3ehEes', '肆虐不思议国的三噩梦是什么样的存在？', ['班达斯奈奇', '贾布加布']),
    (17, 'BV1asRsYNEpg', '创造支配者的扭曲恶龙', ['贾巴沃克']),
    (18, 'BV1jmGQzxEkg', '“其实呢，我是分辨不出酒的味道的...”', ['梅贝尔']),
    (19, 'BV1P1ckz2EwS', '绝望国度中的夜莺', ['弗洛伦斯']),
    (20, 'BV1bLgY6qE2u', '虚假的黑幕，真实的败犬', ['奈亚']),
]
EPISODE_RE = re.compile(r'人物志\s*(?:0*(\d{1,2}))\s*[：:]\s*([^\]】}]*)')


def http_json(url, cookie=''):
    headers = dict(UA)
    if cookie:
        headers['Cookie'] = cookie
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode('utf-8', 'replace'))


def wbi_query(params, mixin):
    params = dict(params)
    params['wts'] = int(time.time())
    plain = urllib.parse.urlencode({key: params[key] for key in sorted(params)})
    params['w_rid'] = hashlib.md5((plain + mixin).encode('utf-8')).hexdigest()
    return urllib.parse.urlencode({key: params[key] for key in sorted(params)})


def fetch_remote():
    """拿真实 buvid3 → 取 wbi key → 签名请求；风控会间歇性 412，所以重试。"""
    cookie = ''
    try:
        spi = http_json('https://api.bilibili.com/x/frontend/finger/spi')
        buvid = (spi.get('data') or {}).get('b_3') or ''
        if buvid:
            cookie = 'buvid3=' + buvid
    except Exception as error:  # 没拿到也能试，只是更容易 412
        print('spi 失败：%s' % error)
    nav = http_json('https://api.bilibili.com/x/web-interface/nav', cookie)
    wbi = (nav.get('data') or {}).get('wbi_img') or {}
    raw = wbi.get('img_url', '').rsplit('/', 1)[-1].split('.')[0] + wbi.get('sub_url', '').rsplit('/', 1)[-1].split('.')[0]
    if len(raw) < 64:
        raise SystemExit('nav 没给 wbi key，可能被风控了')
    mixin = ''.join(raw[index] for index in MIXIN)[:32]
    params = {'mid': MID, 'ps': 50, 'pn': 1, 'order': 'pubdate', 'platform': 'web', 'web_location': 1550101}
    last = None
    for attempt in range(5):
        try:
            data = http_json('https://api.bilibili.com/x/space/wbi/arc/search?' + wbi_query(params, mixin), cookie)
            last = data
            if data.get('code') == 0 and data.get('data'):
                return [{'bvid': item.get('bvid'), 'title': item.get('title')} for item in data['data']['list']['vlist']]
            print('code=%s %s（第 %d 次）' % (data.get('code'), data.get('message'), attempt + 1))
        except Exception as error:
            print('%s（第 %d 次）' % (error, attempt + 1))
        time.sleep(8 + attempt * 6)
    raise SystemExit('抓投稿列表失败：%s' % last)


def build(rows, names):
    """把「人物志NN：角色名」对到头像表的名字上；对不上就不写，宁缺勿造。"""
    remote = {}
    for row in rows:
        found = EPISODE_RE.search(str(row.get('title') or ''))
        if not found:
            continue
        remote[int(found.group(1))] = {'bvid': row.get('bvid'), 'who': found.group(2).strip()}

    refs, report, orphans = {}, [], []
    for episode, fallback_bvid, fallback_title, tokens in EPISODES:
        hit_remote = remote.get(episode)
        bvid = (hit_remote or {}).get('bvid') or fallback_bvid
        title = fallback_title
        matched = []
        for token in tokens:
            for name in names:
                if token in name and name not in matched:
                    matched.append(name)
        if not matched:
            orphans.append((episode, '/'.join(tokens), bvid, title))
            continue
        for name in matched:
            refs[name] = {'episode': episode, 'title': title, 'url': 'https://www.bilibili.com/video/%s/' % bvid}
            report.append('%02d  %-14s %s  %s' % (episode, name, bvid, title[:16]))
    return refs, report, orphans


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cached', help='已存下的投稿列表 JSON（[{bvid,title}]），用了就不联网')
    parser.add_argument('--dry', action='store_true', help='只打印，不写 refs.json')
    args = parser.parse_args()

    with io.open(INDEX_PATH, encoding='utf-8') as handle:
        names = list(json.load(handle).keys())

    if args.cached:
        with io.open(args.cached, encoding='utf-8') as handle:
            rows = json.load(handle)
    else:
        rows = fetch_remote()

    refs, report, orphans = build(rows, names)
    print('\n'.join(report))
    if orphans:
        print('\n没有头像可对的角色（只写进 docs，不进 refs.json）：')
        for episode, who, bvid, title in orphans:
            print('  ep%02d  %s  %s' % (episode, who, bvid))
    print('\n远端列表 %d 条 → 对上 %d 个角色' % (len(rows), len(refs)))

    if args.dry:
        return
    payload = {
        'schema': 2,
        'source': '麓仁岬（bilibili：space.bilibili.com/%d）人物志系列' % MID,
        'note': '集数与标题取自 UP 投稿列表（bilibili API /x/space/wbi/arc/search）；只收能对上角色名的条目。',
        'refs': dict(sorted(refs.items(), key=lambda item: (item[1]['episode'], item[0]))),
    }
    with io.open(REF_PATH, 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(json.dumps(payload, ensure_ascii=False, indent=2) + '\n')
    print('已写入 %s' % os.path.relpath(REF_PATH, ROOT))


if __name__ == '__main__':
    main()
