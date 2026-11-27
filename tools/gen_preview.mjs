/**
 * 从 client.js 抽出 CSS 与内联头像，生成一张离线预览页（tools/_css_preview.html）。
 * 用途：改完样式先在这里截图看效果，不必重启 DSH。
 *
 *   node tools/gen_preview.mjs
 *   msedge --headless=new --disable-gpu --window-size=900,900 \
 *          --screenshot=tools/_css_preview.png file:///<abs>/tools/_css_preview.html
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLIENT = resolve(HERE, '..', 'client.js')
const OUT = resolve(HERE, '_css_preview.html')
const src = readFileSync(CLIENT, 'utf8')

const grab = (name) => {
  const m = src.match(new RegExp(`const ${name} = '(data:image/png;base64,[^']+)'`))
  if (!m) throw new Error('missing ' + name)
  return m[1]
}
const FRAME = grab('FRAME_URI')
const PATTERN = grab('PATTERN_URI')

const cssStart = src.indexOf('const CSS = `') + 'const CSS = `'.length
const cssEnd = src.indexOf('\n    /* ── 小工具')
const css = src
  .slice(cssStart, cssEnd)
  .split('${FRAME_URI}').join(FRAME)
  .split('${PATTERN_URI}').join(PATTERN)

const recapStart = src.indexOf('const RECAP_CSS = `') + 'const RECAP_CSS = `'.length
const recapEnd = src.indexOf('`\n\n    /** 插入一张属于本插件的样式表', recapStart)
const recapCss = src
  .slice(recapStart, recapEnd)
  .split('${FRAME_URI}').join(FRAME)
  .split('${PATTERN_URI}').join(PATTERN)

const faceStart = src.indexOf('const BUILTIN_FACES = ') + 'const BUILTIN_FACES = '.length
const faceArr = JSON.parse(src.slice(faceStart, src.indexOf(']', faceStart) + 1))
// 预览页用 file:// 打开，头像按相对路径取（等价于运行时的 /dsh-blacksouls/faces/）
for (const f of faceArr) if (!f.src && f.file) f.src = `../assets/faces/${f.file}.png`

const TIERS = [
  ['cast', '角色', ['main', 'sub']],
  ['foe', '敌人·首领', ['foe']],
]
const byTier = new Map(TIERS.map(([key]) => [key, []]))
for (const face of faceArr) {
  const hit = TIERS.find(([, , tiers]) => tiers.includes(face.tier))
  byTier.get(hit ? hit[0] : 'cast').push(face)
}

let firstGroup = null
let nav = ''
let cells = ''
for (const [key, label] of TIERS) {
  const group = byTier.get(key)
  if (group.length === 0) continue
  const on = firstGroup === null ? ' data-active="true"' : ''
  nav += `<button data-dsbs-picker-nav-item data-gid="${key}"${on}><span>${label}</span><span data-dsbs-picker-nav-count>${group.length}</span></button>\n`
  if (firstGroup === null) firstGroup = key
}
for (const face of byTier.get(firstGroup) || []) {
  const active = face === faceArr[0] ? ' data-active="true"' : ''
  cells += `<button data-dsbs-picker-cell${active}><img src="${face.src}" alt="${face.label}"><span>${face.label}</span></button>\n`
}

const html = `<!doctype html><html lang="zh"><meta charset="utf-8"><style>
html,body{margin:0;background:#0b0607;font-family:"Yu Mincho","MS Mincho",serif;color:#f0e3d6}
.stage{padding:26px 26px 18px}
.chatdemo{padding:0 26px 26px}
.chatdemo .fence{background:#161012;border:1px solid rgba(255,255,255,.08);border-radius:8px;overflow:hidden;margin:16px 0}
.chatdemo .fence-head{display:flex;justify-content:space-between;align-items:center;padding:6px 12px;font-size:11px;color:rgba(255,255,255,.55);background:rgba(255,255,255,.04)}
.chatdemo .fence pre{margin:0!important;padding:6px 22px 20px!important;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
.chatdemo [data-dsbs-chat]{max-width:760px;padding:16px 18px;background:#0b0607;border:1px solid rgba(200,60,90,.18);border-radius:8px}
.chatdemo [class*="userStack"]{margin-left:auto;max-width:70%}
.panes{display:flex;gap:14px;align-items:flex-start;padding:0 26px 30px}
${css}
${recapCss}
.recapdemo{padding:0 26px 34px}
.recapdemo{position:relative}
.recapdemo [data-dsbs-recap]{position:relative;inset:auto;width:430px;margin-left:auto}
</style>
<div class="stage">
  <div data-dsbs-composer style="min-height:150px">
    <button type="button" data-dsbs-recap-open title="旁注">点评</button>
    <div data-dsbs-box>
      <div data-dsbs-face role="button" tabindex="0" title="换人">
        <span data-dsbs-faceframe><img src="${faceArr[0].src}"></span>
      </div>
      <span data-dsbs-plate>${faceArr[0].label}</span>
    </div>
  </div>
</div>
<div data-dsbs-picker style="position:static;inset:auto;background:none;padding:0 26px 26px">
  <div data-dsbs-picker-panel style="margin:0 auto;height:790px">
    <div data-dsbs-picker-head><div data-dsbs-picker-title>选择与你对话的人</div><div data-dsbs-picker-note>点击头像即可更换；外部来源可以自行接入</div><button data-dsbs-picker-close>关闭</button></div>
    <div data-dsbs-picker-body>
      <div data-dsbs-picker-nav>
${nav}        <div data-dsbs-picker-nav-foot>当前：${faceArr[0].label}</div>
      </div>
      <div data-dsbs-picker-stage>
        <div data-dsbs-picker-grid style="--dsbs-cols:7">
${cells}        </div>
      </div>
    </div>
  </div>
</div>
<div class="recapdemo">
  <div data-dsbs-recap>
    <div data-dsbs-recap-plate>旁注</div>
    <div data-dsbs-recap-body>这段对话在给输入区换皮：玫瑰框、牌背底、名札压在上边框。你刚要求把点评做成一个能拖动的小窗——它现在就在这里。</div>
    <div data-dsbs-recap-status></div>
    <div data-dsbs-recap-foot>
      <button type="button">重写</button>
      <button type="button">设置</button>
      <span data-dsbs-recap-spacer></span>
      <button type="button">关闭</button>
    </div>
    <div data-dsbs-recap-settings>
      <div data-dsbs-recap-row><span>语气</span><button data-dsbs-recap-chip data-style="comment" data-active="true">评论</button><button data-dsbs-recap-chip data-style="summary">摘要</button><button data-dsbs-recap-chip data-style="taunt">挖苦</button></div>
      <div data-dsbs-recap-row><span>句数</span><input type="range" min="1" max="4" value="2"></div>
      <div data-dsbs-recap-row><span>宽度</span><input type="range" min="320" max="640" value="430"></div>
    </div>
  </div>
</div>
<div class="chatdemo">
  <div data-dsbs-chat>
    <h1>H1 标题：献给心爱的你</h1>
    <h2>H2 标题：不思议之主题</h2>
    <h3>H3 标题：魂红 / 烛火 / 灰烬</h3>
    <h4>H4 标题：牌背与玫瑰框</h4>
    <p>普通段落：<strong>粗体</strong>、<em>斜体</em>、<s>删除线</s>、<code>行内代码</code>，以及 <a href="#">一个链接</a>。这一行故意写长，用来观察折行、行高与字距。</p>
    <blockquote>单层引用：暗医者哈罗德站在洞穴深处，血条还没动。</blockquote>
    <blockquote>外层引用：爱丽丝<blockquote>内嵌引用：……这难道是梦么。</blockquote></blockquote>
    <ul><li>无序列表第一项</li><li>第二项，带 <code>inline code</code><ul><li>嵌套子项 A</li><li>嵌套子项 B</li></ul></li><li>第三项</li></ul>
    <ol><li>有序列表第一步</li><li>第二步<ol><li>子步骤 2.1</li></ol></li><li>第三步</li></ol>
    <ul><li><input type="checkbox" checked> 已经做完的事</li><li><input type="checkbox"> 还没做的事</li></ul>
    <div class="fence" data-code-wrap="true">
      <div class="fence-head"><span>js</span><span class="fence-actions">⇥ ⧉</span></div>
      <pre><code>// 代码块：观察边框、行内 padding、注释色
const souls = await window.dshBlackSouls.list()
const cast = souls.filter((f) =&gt; f.tier === "main")
console.log(cast.length)</code></pre>
    </div>
    <table><tr><th>皮肤</th><th>主色</th><th>适合场景</th></tr><tr><td>魂红 souls</td><td><code>#b3233c</code></td><td>默认</td></tr><tr><td>烛火 candle</td><td><code>#c8a45a</code></td><td>夜间、偏暖</td></tr></table>
    <hr>
    <p>行内代码混排：<code>dsh-blacksouls:portrait</code>、<code>--dsw-alias-bg-base</code>。<strong>粗体里的 <code>代码</code> 与 <a href="#">链接</a></strong>。</p>
    <div class="x_userStack"><div data-message-bubble><p>这个对话框能改成黑魂那种感觉吗？</p></div></div>
  </div>
</div>
<div class="panes">
  <div data-dsbs-pane="left" style="height:320px;display:flex;flex-direction:column">
    <div style="padding:10px 12px;font-size:14px">deepseek <b>HARNESS</b></div>
    <div style="margin:0 10px;padding:9px 12px;border-radius:8px;background:rgba(255,255,255,.08);font-size:13px">⊕ 新会话</div>
    <div style="padding:12px;font-size:13px;line-height:2">◇ 插件<br>◷ 自动化任务<br>⌘ 翻译助手</div>
    <div style="padding:6px 12px;font-size:11px;opacity:.6">工作区</div>
    <div style="padding:0 12px;font-size:12px;line-height:1.9">QQ 聊天<br>QQ 黑话学习<br>做题咀人格</div>
  </div>
  <div data-dsbs-pane="left" data-dsbs-narrow style="height:320px;width:56px"></div>
  <div data-dsbs-pane="right" style="height:320px;width:300px;display:flex;flex-direction:column">
    <div style="padding:8px 12px;font-size:12px;opacity:.75">画廊 · 单栏</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:0 12px">
      <div style="aspect-ratio:1;background:rgba(255,255,255,.07);border-radius:6px"></div>
      <div style="aspect-ratio:1;background:rgba(255,255,255,.07);border-radius:6px"></div>
      <div style="aspect-ratio:1;background:rgba(255,255,255,.07);border-radius:6px"></div>
    </div>
  </div>
  <div style="display:flex;height:320px;gap:0">
    <div data-dsbs-pane="right" style="width:180px">
      <div style="padding:8px 10px;font-size:12px;opacity:.75">分栏 1</div>
      <div style="padding:0 10px;font-size:12px;line-height:2;opacity:.85">对话<br>轨迹<br>画廊</div>
    </div>
    <div data-dockkit-divider style="width:6px"></div>
    <div data-dsbs-pane="right" style="width:180px">
      <div style="padding:8px 10px;font-size:12px;opacity:.75">分栏 2</div>
      <div style="padding:0 10px;font-size:12px;line-height:2;opacity:.85">同上，各栏独立上框</div>
    </div>
  </div>
</div>
`

writeFileSync(OUT, html)
console.log(`written ${OUT}`)
console.log(`faces ${faceArr.length} ->`, TIERS.map(([k, l]) => `${l} ${byTier.get(k).length}`).join(' / '))
