# -*- coding: utf-8 -*-
"""用共享核心（`lines_core`）重写台词原文页，并把行号真源统一到同一处。"""
import io
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lines_core as LC  # noqa: E402
import build_personas as BP  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")

PKG = r"C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls"
OUT = os.path.join(PKG, "docs", "lines.html")
REDACT = "（这一句不宜展示）"
META_RE = re.compile(r"^(---|[a-z_]+:\s*.*)$")  # front matter 与元数据行：占号但不显示


def main():
    cards = json.load(io.open(os.path.join(PKG, "assets", "personas", "index.json"), encoding="utf-8"))
    names = list(cards.keys())
    data = {}
    for name in names:
        rs = LC.rows(name)
        if rs:
            data[name] = [[body if not red else REDACT, red, bool(META_RE.match(body))]
                           for body, red in rs]

    payload = json.dumps(data, ensure_ascii=False)
    options = "".join('<option value="%s">%s（%d 行有字）</option>' % (n, n, len(data.get(n, []))) for n in names)

    html = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>台词原文 · BLACK SOULS II</title>
<style>
:root{--ink:#e9d9cd;--dim:#9d8a84;--line:#3a2a2a;--bg:#0b0608;--rose:#b3233c;--gold:#e8c88a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.75 "Microsoft YaHei",system-ui,sans-serif}
header{position:sticky;top:0;z-index:5;background:linear-gradient(180deg,#150a0d,#0b0608);border-bottom:1px solid var(--line);padding:12px 18px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
h1{font-size:15px;margin:0;color:var(--gold);font-weight:600}
select,input{background:#160c10;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:5px 8px;font-size:13px}
input[type=search]{width:240px}
.count{margin-left:auto;color:var(--dim);font-size:12px}
main{padding:14px 18px 60px;max-width:1100px}
ol{margin:0;padding-left:56px;list-style:none}
li{padding:1px 6px;border-left:3px solid transparent;border-radius:3px;position:relative}
li .n{position:absolute;left:-52px;width:44px;text-align:right;color:#6f5a55;font-family:ui-monospace,monospace;font-size:12px}
li.redact{color:#6f5a55;font-style:italic}
li.meta{display:none}
li.hit{background:rgba(179,35,60,.20);border-left-color:var(--rose)}
li.near{background:rgba(179,35,60,.07)}
li mark{background:rgba(232,200,138,.30);color:#fff2d8}
.empty{color:var(--dim);padding:24px 4px}
a.back{color:var(--dim);font-size:12px;text-decoration:none;border-bottom:1px dotted var(--line)}
</style></head>
<body>
<header>
  <h1>台词原文</h1>
  <select id="who">__OPTIONS__</select>
  <input id="q" type="search" placeholder="在当前角色的台词里搜词…">
  <span class="count" id="count"></span>
  <a class="back" href="personas.html">← 回人设卡</a>
</header>
<main><ol id="list"></ol><div class="empty" id="empty" hidden>这个角色没有台词档。</div></main>
<script id="data" type="application/json">__PAYLOAD__</script>
<script>
(function () {
  var DATA = JSON.parse(document.getElementById('data').textContent);
  var params = new URLSearchParams(location.search);
  var who = params.get('n') || Object.keys(DATA)[0] || '';
  var want = parseInt(params.get('l') || '0', 10) || 0;
  var sel = document.getElementById('who');
  var q = document.getElementById('q');
  var list = document.getElementById('list');
  var count = document.getElementById('count');
  var empty = document.getElementById('empty');
  sel.value = who;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c];
    });
  }

  function render() {
    var rows = DATA[sel.value] || [];
    var kw = q.value.trim();
    var hits = 0;
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var n = i + 1;
      var body = rows[i][0];
      var red = rows[i][1];
      var meta = rows[i][2];
      if (kw && (red || body.indexOf(kw) < 0)) { continue; }
      var text = esc(body);
      if (kw) { hits++; text = text.split(esc(kw)).join('<mark>' + esc(kw) + '</mark>'); }
      if (meta) { html += '<li class="meta" id="L' + n + '"><span class="n">' + n + '</span></li>'; continue; }
      var cls = red ? 'redact' : '';
      if (n === want) { cls += ' hit'; }
      else if (want && Math.abs(n - want) <= 3) { cls += ' near'; }
      html += '<li class="' + cls + '" id="L' + n + '"><span class="n">' + n + '</span>' + text + '</li>';
    }
    list.innerHTML = html;
    empty.hidden = rows.length > 0;
    count.textContent = kw
      ? '「' + kw + '」命中 ' + hits + ' 行 / 共 ' + rows.length + ' 行'
      : '共 ' + rows.length + ' 行（行号与卡上的 #L 一致；标灰的是不宜展示的句子）';
    if (want) {
      var target = document.getElementById('L' + want);
      if (target) { target.scrollIntoView({block: 'center'}); }
    }
  }

  sel.addEventListener('change', function () {
    want = 0;
    try { history.replaceState(null, '', 'lines.html?n=' + encodeURIComponent(sel.value)); } catch (e) {}
    render();
  });
  q.addEventListener('input', render);
  render();
})();
</script>
</body></html>"""

    html = html.replace("__OPTIONS__", options).replace("__PAYLOAD__", payload)
    io.open(OUT, "w", encoding="utf-8", newline="\n").write(html)
    rows = sum(len(v) for v in data.values())
    red = sum(1 for v in data.values() for item in v if item[1])
    print("characters %d | rows %d | redacted %d | bytes %d"
          % (len(data), rows, red, os.path.getsize(OUT)))


if __name__ == "__main__":
    main()
