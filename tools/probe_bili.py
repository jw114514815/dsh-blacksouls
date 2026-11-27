# -*- coding: utf-8 -*-
"""第 83 轮：试 B 站专栏（read/cv）与视频简介，看能否给 inferred 卡补社区侧材料。

只读：不发评论、不登录、不写远端。两道身份闸与前面几轮一致：
  1) 正文必须提到 BLACK SOULS / 寿司勇者 / トロ 之一；
  2) 不得是消歧义词条。
用法：
  py -u tools/probe_bili.py            # 打印候选（dry）
  py -u tools/probe_bili.py --json out.json
"""
import io, json, os, sys, time, urllib.parse

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from fetch_persona_refs import http_json, wbi_query, MIXIN  # noqa: E402

NAMES = [
    '爱丽丝·利德尔', '梅贝尔', '小红帽', '柴郡猫', '贾巴沃克', '玛丽·安', '赫伊尔',
    '巴纳伊', '山眠', '奈亚·拉托提普', '福尔摩斯', '多萝西', '伊丽莎白', '诺登',
    '渡渡', '贾布加布', '白王', '罗丽娜', '格里菲', '格尔达', '崔德尔',
    '比尔', '兰洁莉娜', '弗洛伦斯', '海因', '卡纳奇', '希夏', '紫夜', '洛德',
]
GATE = ('BLACK SOULS', 'black souls', 'BlackSouls', '寿司勇者', 'トロ')
DENY = ('可以指', '消歧义')


def wbi_ready():
    spi = http_json('https://api.bilibili.com/x/frontend/finger/spi')
    cookie = 'buvid3=' + str(((spi.get('data') or {}).get('b_3')) or '')
    nav = http_json('https://api.bilibili.com/x/web-interface/nav', cookie)
    wbi = (nav.get('data') or {}).get('wbi_img') or {}
    raw = (wbi.get('img_url', '').rsplit('/', 1)[-1].split('.')[0]
           + wbi.get('sub_url', '').rsplit('/', 1)[-1].split('.')[0])
    if len(raw) < 64:
        raise SystemExit('nav 没给 wbi key（多半被风控）')
    return cookie, ''.join(raw[i] for i in MIXIN)[:32]


def search_articles(cookie, mixin, keyword, pages=2):
    hits = []
    for page in range(1, pages + 1):
        params = {'search_type': 'article', 'keyword': keyword, 'page': page}
        url = 'https://api.bilibili.com/x/web-interface/wbi/search/type?' + wbi_query(params, mixin)
        try:
            js = http_json(url, cookie)
        except Exception as exc:            # 风控/网络都当「没结果」，下次再试
            print('   ! %s: %s' % (keyword, exc))
            break
        items = ((js.get('data') or {}).get('result') or [])
        for it in items:
            title = str(it.get('title') or '')
            desc = str(it.get('desc') or it.get('summary') or '')
            text = title + ' ' + desc
            if not any(g in text for g in GATE):
                continue
            if any(d in text for d in DENY):
                continue
            hits.append({
                'id': it.get('id'),
                'title': title.replace('<em class="keyword">', '').replace('</em>', ''),
                'desc': desc[:120],
                'author': it.get('author') or '',
                'url': 'https://www.bilibili.com/read/cv%s' % it.get('id'),
            })
        time.sleep(0.6)
    return hits


def video_desc(bvid):
    js = http_json('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid)
    d = js.get('data') or {}
    return str(d.get('desc') or ''), str(d.get('title') or '')


def main():
    cookie, mixin = wbi_ready()
    print('wbi ok, mixin=%s…' % mixin[:8])
    found = {}
    for name in NAMES:
        try:
            hits = search_articles(cookie, mixin, name, pages=1)
        except Exception as exc:
            print(' ! %s 搜索失败：%s' % (name, exc))
            hits = []
        if hits:
            found[name] = hits[:3]
            print(' + %s → %d 条' % (name, len(hits)))
        else:
            print(' - %s' % name)
        time.sleep(0.4)
    # 顺手核对已有 20 个人物志视频的简介里有没有能引的文字
    refs = json.loads(io.open(os.path.join(PKG, 'assets/personas/refs.json'), encoding='utf-8').read())
    vids = []
    for row in refs.get('rows') or refs.get('videos') or []:
        bv = row.get('bvid') or row.get('bv')
        if not bv:
            continue
        try:
            desc, title = video_desc(bv)
        except Exception as exc:
            print(' ! 简介 %s: %s' % (bv, exc))
            continue
        vids.append({'bvid': bv, 'title': title, 'desc': desc[:200], 'title_kept': title})
        time.sleep(0.5)
    out = os.path.join(PKG, 'tools/_bili_probe.json')
    io.open(out, 'w', encoding='utf-8', newline='\n').write(
        json.dumps({'articles': found, 'video_desc': vids}, ensure_ascii=False, indent=1))
    print('文章命中的角色：%d / %d' % (len(found), len(NAMES)))
    print('拿到简介的视频：%d' % len(vids))
    print('写出', out)


if __name__ == '__main__':
    main()
