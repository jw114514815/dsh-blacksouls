# -*- coding: utf-8 -*-
"""第 83 轮第二步：把命中的 B 站专栏正文取下来，只留提到目标角色、且过清洗闸的几句。"""
import io, json, os, re, sys, time

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from fetch_persona_refs import http_json          # noqa: E402
import textsan as TS                              # noqa: E402

TARGETS = {
    '巴纳伊': ['巴纳伊'],
    '渡渡': ['渡渡', '瓦尔佛格尔'],
    '兰洁莉娜': ['兰洁莉娜', '兰洁'],
}
CVS = ['cv13703125', 'cv52461233', 'cv45265637', 'cv52478521', 'cv51745283']


def plain(html):
    t = re.sub(r'<(script|style)[\s\S]*?</\1>', ' ', html)
    t = re.sub(r'<[^>]+>', '\n', t)
    t = (t.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&quot;', '"')
          .replace('&lt;', '<').replace('&gt;', '>'))
    return t


def main():
    out = {}
    cookie = ''
    try:
        spi = http_json('https://api.bilibili.com/x/frontend/finger/spi')
        cookie = 'buvid3=' + str(((spi.get('data') or {}).get('b_3')) or '')
    except Exception:
        pass
    for cv in CVS:
        aid = cv[2:]
        url = 'https://api.bilibili.com/x/article/view?id=' + aid
        try:
            js = http_json(url, cookie)
        except Exception as exc:
            print('! %s %s' % (cv, exc))
            continue
        d = js.get('data') or {}
        raw = d.get('content')
        if isinstance(raw, dict):
            raw = raw.get('content') or ''
        body = plain(str(raw or ''))
        title = str(d.get('title') or '')
        print('== %s %s  len=%d' % (cv, title[:40], len(body)))
        if not body:
            continue
        keep = {}
        for name, keys in TARGETS.items():
            got = []
            for sent in re.split(r'[。！？\n]', body):
                sent = sent.strip()
                if len(sent) < 8 or len(sent) > 90:
                    continue
                if not any(k in sent for k in keys):
                    continue
                if TS.has_banned(sent) or TS.looks_suggestive(sent):
                    continue
                got.append(sent)
                if len(got) >= 3:
                    break
            if got:
                keep[name] = got
        if keep:
            out[cv] = {'title': title, 'url': 'https://www.bilibili.com/read/' + cv, 'sent': keep}
            for name, sents in keep.items():
                print('  + %s' % name)
                for s in sents:
                    print('     ·', s)
        time.sleep(0.6)
    io.open(os.path.join(PKG, 'tools/_bili_text.json'), 'w', encoding='utf-8', newline='\n').write(
        json.dumps(out, ensure_ascii=False, indent=1))
    print('写出 tools/_bili_text.json')


if __name__ == '__main__':
    main()
