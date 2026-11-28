// 更新海报：把本轮修复画成一张竖版海报（离线、只用仓库内素材）。
// 用法：node tools/poster.mjs [--out 路径] [--variant 名字]
// 注意：spawnSync + stdio:'ignore' 起 Edge——沙箱下别用管道捕获。
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const OUT_DIR = join(ROOT, 'state')
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

const client = readFileSync(join(ROOT, 'client.js'), 'utf8')

function constOf(name) {
  const at = client.indexOf(`const ${name} = `)
  if (at < 0) throw new Error(`找不到常量 ${name}`)
  const start = client.indexOf("'", at)
  const end = client.indexOf("'\n", start)
  return client.slice(start + 1, end)
}

const FRAME_URI = constOf('FRAME_URI')
const PATTERN_URI = constOf('PATTERN_URI')
const WOOD_URI = constOf('WOOD_URI')
const RING_URI = constOf('RING_URI')

const facePng = (id) => `data:image/png;base64,${readFileSync(join(ROOT, 'assets/faces', `${id}.png`)).toString('base64')}`
const FACE_PRI = facePng('g050') // 普利凯特：豁免名单里那位
const FACE_ALICE = facePng('g001') // 爱丽丝·利德尔：化け那位

const fontCss = `
@font-face{font-family:'Lolita';src:url('file:///${join(ROOT, 'assets/fonts/lolita-main.woff2').replace(/\\/g, '/')}') format('woff2');font-display:block}
@font-face{font-family:'LolitaExt';src:url('file:///${join(ROOT, 'assets/fonts/lolita-ext.woff2').replace(/\\/g, '/')}') format('woff2');font-display:block}
`

const W = 1080
const H = 1440

const html = `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>dsh-blacksouls ${PKG.version}</title>
<style>
${fontCss}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{
  background-image:linear-gradient(180deg,rgba(8,3,5,.86),rgba(8,3,5,.94)),url(${PATTERN_URI});
  background-size:auto,96px 96px;
  color:#f2e6d8;font-family:'Lolita','Yu Mincho','MS Mincho',Georgia,serif;
  display:flex;flex-direction:column;padding:64px 72px 56px;
}
.vignette{position:fixed;inset:0;pointer-events:none;
  background:radial-gradient(120% 80% at 50% 12%,rgba(255,150,80,.10),transparent 60%),
             radial-gradient(140% 90% at 50% 120%,rgba(0,0,0,.85),transparent 60%)}
header{display:flex;align-items:flex-end;justify-content:space-between;gap:24px}
.kicker{font-family:'LolitaExt','Yu Mincho',serif;font-size:17px;letter-spacing:.2em;color:#c9a26a;text-transform:uppercase;white-space:nowrap}
.chip{
  border:6px solid transparent;border-image:url(${FRAME_URI}) 8 stretch;
  background:linear-gradient(180deg,#2a0b12 0%,#14060a 100%);
  padding:8px 20px;font-size:22px;letter-spacing:.08em;color:#f6d9a8;white-space:nowrap}
h1{margin-top:34px;font-size:96px;line-height:1.08;letter-spacing:.02em;
   text-shadow:0 0 34px rgba(255,120,60,.28),0 6px 0 rgba(0,0,0,.55)}
h1 em{font-style:normal;color:#ff8f4d}
.sub{margin-top:22px;font-size:27px;line-height:1.65;color:#d8c6b2;max-width:860px}
.sub b{color:#ffd9a0;font-weight:400}
.rule{margin:34px 0 0;height:6px;border:0;
  background:linear-gradient(90deg,transparent,rgba(255,150,80,.55),rgba(255,150,80,.1),transparent)}

.demo{display:flex;gap:26px;margin-top:38px}
.card{flex:1;position:relative;padding:22px 22px 24px;
  border:14px solid transparent;border-image:url(${FRAME_URI}) 8 round;
  background:linear-gradient(180deg,rgba(22,9,13,.85),rgba(12,4,7,.92))}
.card .tag{font-family:'LolitaExt',serif;font-size:16px;letter-spacing:.22em;color:#c9a26a}
.card .who{display:flex;align-items:center;gap:14px;margin-top:14px}
.face{width:64px;height:64px;flex:none;image-rendering:pixelated;
  background-repeat:no-repeat;background-position:center;background-size:contain;
  border:5px solid transparent;border-image:url(${FRAME_URI}) 8 stretch;background-color:#170a0d}
.who span{font-size:24px;color:#f2e6d8}
.line{margin-top:16px;font-size:23px;line-height:1.5;color:#e8dacb;min-height:104px}
.line.garbled{color:#f0b7a2;letter-spacing:.02em;
  font-family:'SimSun','宋体','MS Gothic','Yu Gothic UI',monospace;font-size:24px;line-height:1.5}
.note{margin-top:10px;font-size:17px;color:#9d8672}
.ok .tag{color:#7fd6a4}
.bad .tag{color:#ff8f4d}

.fix{margin-top:40px;display:grid;gap:16px}
.row{display:flex;gap:16px;align-items:flex-start;font-size:24px;line-height:1.5;color:#e2d3c1}
.dot{flex:none;margin-top:11px;width:11px;height:11px;background:#ff8f4d;
  box-shadow:0 0 12px rgba(255,143,77,.9);transform:rotate(45deg)}
.row i{font-style:normal;color:#ffd9a0}

footer{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding-top:32px}
.ring{width:96px;height:92px;image-rendering:pixelated;
  background:url(${RING_URI}) center/contain no-repeat;
  filter:drop-shadow(0 0 22px rgba(255,150,60,.55));transform:rotate(-8deg)}
.drawerbar{display:flex;align-items:center;gap:12px;padding:10px 16px;
  border:6px solid transparent;border-image:url(${FRAME_URI}) 8 stretch;
  background-image:linear-gradient(180deg,rgba(150,92,46,.26),rgba(26,13,8,.40)),url(${WOOD_URI});
  background-size:auto,16px 16px;image-rendering:pixelated;font-size:19px;color:#f6d9a8}
.knob{width:34px;height:8px;background:linear-gradient(180deg,#e2a45c,#8a5222);border-radius:4px}
.meta{text-align:right;font-size:18px;line-height:1.7;color:#9d8672}
.meta b{color:#e8dacb;font-weight:400}
</style></head>
<body>
<div class="vignette"></div>

<header>
  <div class="kicker">Black Souls Skin · for DeepSeek Harness</div>
  <div class="chip">v${PKG.version} · 第 205 轮</div>
</header>

<h1>戒指不在木盒里，<br>他们<em>只会说乱码</em></h1>
<p class="sub">复制原作的 SEN 演出：<b>SEN 掉到 30 以下，NPC 台词开始化け</b>。
戒指一拖出木盒，浮窗里的人当场改口；放回去，已经输出的字逐字还原 —— 不是重放，是同一段文字被读了回来。</p>
<hr class="rule">

<div class="demo">
  <div class="card ok">
    <div class="tag">RING IN THE DRAWER</div>
    <div class="who"><div class="face" style="background-image:url(${FACE_PRI})"></div><span>普利凯特</span></div>
    <div class="line">Miss・普利凯特必须得一直闪闪发光才行呢！<br>毕竟是大伙眼里第一闪耀的星星呀☆☆☆</div>
    <div class="note">豁免名单 16 人：原作里这些人本来就不化け</div>
  </div>
  <div class="card bad">
    <div class="tag">RING OUT OF THE DRAWER</div>
    <div class="who"><div class="face" style="background-image:url(${FACE_ALICE})"></div><span>爱丽丝·利德尔</span></div>
    <div class="line garbled">蜿ｯ謔ｲ逧・∵・陟｢逧・∝ｰ丞ｧ大ｨ倡鯵<br>荳ｽ荳・</div>
    <div class="note">UTF-8 字节按 Shift_JIS 读：可悲的、愚蠢的、小姑娘爱丽丝</div>
  </div>
</div>

<div class="fix">
  <div class="row"><span class="dot"></span><span><i>修：</i>点评浮窗的正文原来不化け —— 只豁免外壳，正文跟着一起乱码</span></div>
  <div class="row"><span class="dot"></span><span><i>修：</i>观察根改成 <i>document.body</i>，浮窗后开也能补扫，不再只盯对话区</span></div>
  <div class="row"><span class="dot"></span><span><i>加：</i><i>garbled()</i> / <i>resyncMojibake()</i> 两条 API，换人设自动重扫</span></div>
  <div class="row"><span class="dot"></span><span><i>门：</i>合计 1033 → <i>1036</i> 条断言（真浏览器抽屉 24 → 26），数据一致性 508 未动</span></div>
</div>

<footer>
  <div class="drawerbar"><span class="knob"></span><span>普利凯特戒</span></div>
  <div class="ring"></div>
  <div class="meta">github.com/jw114514815/dsh-blacksouls<br><b>v${PKG.version}</b> · check_data 508 / check.mjs 1036</div>
</footer>
</body></html>`

if (!existsSync(EDGE)) {
  console.error(`找不到 Edge：${EDGE}`)
  process.exit(1)
}
if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true })

const at = process.argv.indexOf('--out')
const out = at > 0 ? resolve(process.argv[at + 1]) : join(OUT_DIR, `poster-${PKG.version}.png`)
mkdirSync(dirname(out), { recursive: true })

const pagePath = join(OUT_DIR, `poster-${PKG.version}.html`)
writeFileSync(pagePath, html, 'utf8')

const result = spawnSync(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  '--force-device-scale-factor=2', '--allow-file-access-from-files',
  `--window-size=${W},${H}`,
  `--screenshot=${out}`,
  `file:///${pagePath.replace(/\\/g, '/')}`,
], { stdio: 'ignore' })

if (result.error) {
  console.error(`✗ ${result.error.message}`)
  process.exit(1)
}
console.log(`✓ poster ${W}×${H} @2x  ${out}`)
