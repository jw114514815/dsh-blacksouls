// 更新海报：一整块对话框，从左上角到右下角斜切，右上=有戒指（正常），左下=没戒指（化け）。
// 用法：node tools/poster.mjs [--out 路径]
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
  return client.slice(start + 1, client.indexOf("'\n", start))
}
const FRAME_URI = constOf('FRAME_URI')
const PATTERN_URI = constOf('PATTERN_URI')

const face = (id) => `data:image/png;base64,${readFileSync(join(ROOT, 'assets/faces', `${id}.png`)).toString('base64')}`
const FACE_ALICE = face('g001')

const W = 1080
const H = 1350
const BOX_W = 900
const BOX_H = 840

// 化け算法与 client.js 的 mojibakeText() 同源：UTF-8 字节按 Shift_JIS 读，坏字节落成 ・
const DECODER = new TextDecoder('shift_jis')
// 三行短句：每行都短到两种字体都不会折行 —— 斜线才能在同一行上一刀两断
const LINES = ['您一直…一直都在寻找我呢…', '所以，已经……', '请永远地看着我一个就好了', '……我爱着你…', '请不要忘记我…先生……']
const SENTENCE = LINES.join('\n')
const garbleOne = (line) => DECODER.decode(new TextEncoder().encode(line)).replace(/\ufffd+/g, '・')
const garbled = LINES.map(garbleOne).join('\n')

// 斜线方程：从框内左上角到右下角。每行按「斜线在这一行的 x」决定切在第几个字，
// 于是阶梯状的字界与那条线重合，视觉上就是一刀切开。
const INNER_W = BOX_W - 36
const INNER_H = BOX_H - 36
const PAD_TOP = 210
const PAD_X = 40
const FONT = 48
const LINE_H = Math.round(FONT * 1.62)
const emOf = (ch) => { const c = ch.codePointAt(0); return c >= 0x2e80 || c === 0xff61 ? 1 : 0.5 }

const linesHtml = LINES.map((line, i) => {
  const seamY = PAD_TOP + i * LINE_H + LINE_H / 2
  const seamX = Math.round((seamY / INNER_H) * INNER_W) - PAD_X
  return `<div class="ln"><span class="s" style="clip-path:inset(0 0 0 ${seamX}px)">${line}</span>`
    + `<div class="gclip" style="width:${seamX}px"><span>${garbleOne(line).replace(/\n/g, '')}</span></div></div>`
}).join('')

const fontCss = `
@font-face{font-family:'Lolita';src:url('file:///${join(ROOT, 'assets/fonts/lolita-main.woff2').replace(/\\/g, '/')}') format('woff2');font-display:block}
@font-face{font-family:'LolitaExt';src:url('file:///${join(ROOT, 'assets/fonts/lolita-ext.woff2').replace(/\\/g, '/')}') format('woff2');font-display:block}
`

const html = `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>dsh-blacksouls ${PKG.version}</title>
<style>
${fontCss}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{
  background-image:linear-gradient(180deg,rgba(8,3,5,.90),rgba(8,3,5,.96)),url(${PATTERN_URI});
  background-size:auto,96px 96px;
  color:#f2e6d8;font-family:'Lolita','Yu Mincho','MS Mincho',Georgia,serif;
  display:flex;flex-direction:column;align-items:center;padding:70px 0 56px;
}
.vignette{position:fixed;inset:0;pointer-events:none;
  background:radial-gradient(110% 70% at 72% 18%,rgba(255,150,80,.13),transparent 62%),
             radial-gradient(130% 80% at 18% 96%,rgba(0,0,0,.9),transparent 60%)}

header{width:${BOX_W}px;display:flex;align-items:center;justify-content:space-between}
.kicker{font-family:'LolitaExt','Yu Mincho',serif;font-size:17px;letter-spacing:.2em;color:#c9a26a;white-space:nowrap}
.chip{border:6px solid transparent;border-image:url(${FRAME_URI}) 8 stretch;
  background:linear-gradient(180deg,#2a0b12 0%,#14060a 100%);
  padding:6px 16px;font-size:20px;color:#f6d9a8;white-space:nowrap}

.slot{position:relative;width:${BOX_W}px;height:${BOX_H}px;margin-top:74px;
  border:18px solid transparent;border-image:url(${FRAME_URI}) 8 round;
  background-image:linear-gradient(180deg,rgba(12,5,8,.74),rgba(10,4,6,.86)),url(${PATTERN_URI});
  background-size:auto,72px 72px;box-shadow:0 24px 60px rgba(0,0,0,.72)}
.inner{position:absolute;inset:0}
.who{position:absolute;left:40px;top:32px;display:flex;align-items:center;gap:14px;z-index:3}
.face{width:60px;height:60px;image-rendering:pixelated;flex:none;
  background-repeat:no-repeat;background-position:center;background-size:contain;background-color:#170a0d;
  border:5px solid transparent;border-image:url(${FRAME_URI}) 8 stretch}
.who b{font-weight:400;font-size:26px;color:#f2e6d8}
.who i{font-style:normal;font-family:'LolitaExt',serif;font-size:14px;letter-spacing:.18em;color:#9d8672;
  border-left:1px solid rgba(201,162,106,.45);padding-left:12px}

/* 每行三层：底下是完整的正常台词，上面盖一层同样位置的化け，只让它在斜线左侧露出来 */
.lines{position:absolute;inset:0;padding:${PAD_TOP}px ${PAD_X}px 40px}
.ln{position:relative;height:${LINE_H}px;white-space:pre}
.ln .s{position:absolute;left:0;top:0;font-size:${FONT}px;line-height:1.62;letter-spacing:.01em;color:#f8eee2}
.ln .gclip{position:absolute;left:0;top:0;height:100%;overflow:hidden}
.ln .gclip span{display:block;white-space:pre;font-size:${FONT}px;line-height:1.62;letter-spacing:.01em;
  color:#ffb99a;font-family:'SimSun','宋体','MS Gothic',monospace}
/* 斜切边：SVG 一条直线，从内框左上角 (0,0) 画到右下角 (INNER_W,INNER_H)。
   别用渐变画边：渐变的等色线垂直于轴，to bottom right 画出来是「/」，方向正好反了。 */
.seam{position:absolute;inset:0;pointer-events:none;z-index:2;
  filter:drop-shadow(0 0 12px rgba(255,140,70,.85))}

.pin{position:absolute;font-family:'LolitaExt',serif;font-size:16px;letter-spacing:.16em;z-index:4;
  padding:5px 12px;border:5px solid transparent;border-image:url(${FRAME_URI}) 8 stretch;
  background:linear-gradient(180deg,#1d0a10,#0e0407)}
.pin.on{right:-20px;top:-28px;color:#8fe0b0}
.pin.off{left:-20px;bottom:-28px;color:#ffa173}

footer{margin-top:auto;width:${BOX_W}px;display:flex;align-items:baseline;justify-content:space-between;
  font-size:17px;color:#9d8672;border-top:1px solid rgba(201,162,106,.28);padding-top:20px}
footer b{font-weight:400;color:#e8dacb}
</style></head>
<body>
<div class="vignette"></div>

<header>
  <div class="kicker">Black Souls Skin · DSH</div>
  <div class="chip">v${PKG.version}</div>
</header>

<div class="slot">
  <div class="inner">
    <div class="who">
      <div class="face" style="background-image:url(${FACE_ALICE})"></div>
      <b>爱丽丝·利德尔</b><i>SEN 30 ↓</i>
    </div>
    <div class="lines">${linesHtml}</div>
  </div>
  <svg class="seam" width="${INNER_W}" height="${INNER_H}" viewBox="0 0 ${INNER_W} ${INNER_H}" preserveAspectRatio="none">
    <line x1="0" y1="0" x2="${INNER_W}" y2="${INNER_H}" stroke="#ffac5c" stroke-width="2.2" stroke-linecap="round"/>
  </svg>
  <div class="pin on">戒指在木盒里</div>
  <div class="pin off">戒指被拿走了</div>
</div>

<footer>
  <span>github.com/jw114514815/dsh-blacksouls</span>
  <span><b>v${PKG.version}</b> · 508 / 1036</span>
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
console.log(`  化け样例：${garbled}`)
