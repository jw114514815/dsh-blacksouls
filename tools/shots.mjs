#!/usr/bin/env node
/**
 * 一次生成全部「组件特写」截图，避免每次手工拼 mock。
 *
 *   node tools/shots.mjs            # 生成 docs/_raw/*.png
 *   node --variant recap,composer   # 只出其中几个
 *   then: py tools/shrink_shots.py  # 转成 docs/preview-*.webp
 *
 * 原理：从 client.js 里抽出 `const CSS` 与 `const RECAP_CSS` 两个模板串，
 * 用真实的 data-URI 素材渲染，所以截图里的框、牌背、字号和线上完全一致。
 * 每个场景页面尺寸都按组件本身定，不需要再裁剪。
 *
 * 注意：这里用 spawnSync + stdio:'ignore' 起 Edge——沙箱下管道捕获会被拒，
 * 而截图是浏览器自己写文件，不需要读它的输出。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, '..')
const OUT_DIR = join(tmpdir(), 'dsbs-shots')
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

const src = readFileSync(join(PKG, 'client.js'), 'utf8')

function grabTemplate(marker) {
  const start = src.indexOf(marker)
  if (start < 0) throw new Error(`找不到 ${marker}`)
  const tickStart = src.indexOf('`', start)
  let i = tickStart + 1
  let out = ''
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') { out += src[i + 1]; i += 2; continue }
    if (ch === '`') break
    out += ch
    i += 1
  }
  // 模板里的 ${…_URI} 换成真实 data URI（第 204 轮多了戒指与木纹两个）
  const uri = (name) => (src.match(new RegExp(`const ${name} = '([^']+)'`)) || [])[1] || ''
  return out
    .replace(/\$\{FRAME_URI\}/g, uri('FRAME_URI'))
    .replace(/\$\{PATTERN_URI\}/g, uri('PATTERN_URI'))
    .replace(/\$\{RING_URI\}/g, uri('RING_URI'))
    .replace(/\$\{WOOD_URI\}/g, uri('WOOD_URI'))
}

const CSS = grabTemplate('const CSS = `')
const RECAP_CSS = grabTemplate('const RECAP_CSS = `')

/* ── 场景定义 ────────────────────────────────────────────────────── */
// 页面写在临时目录里，所以图片必须用绝对 file:// 地址（配合 --allow-file-access-from-files）
const FACE_BASE = 'file:///' + PKG.replace(/\\/g, '/') + '/assets/faces/'
const face = (id) => `${FACE_BASE}${id}.png`

const wrap = (body, width, height, { css = '', scheme = 'dark' } = {}) => {
  // 浅色场景要连页面底色一起换，否则深墨写深底，截出来的图没有任何参考价值
  const pageBg = scheme === 'light' ? '#efe7e2' : '#0b0607'
  const pageInk = scheme === 'light' ? '#2b1a1d' : '#f0e3d6'
  return `<!doctype html>
<html lang="zh" data-dsbs-scheme="${scheme}"><meta charset="utf-8"><style>
html,body{margin:0;background:${pageBg};font-family:"Yu Mincho","MS Mincho",serif;color:${pageInk}}
body{width:${width}px;height:${height}px;overflow:hidden}
${CSS}
${RECAP_CSS}
${css}
</style>
${body}
</html>`
}

const composerBody = `
<div style="padding:8px">
  <div data-dsbs-composer style="min-height:150px">
    <div data-dsbs-face><div data-dsbs-faceframe><img src="${face('g001')}"></div></div>
    <div data-dsbs-plate>爱丽丝·利德尔</div>
    <button data-dsbs-recap-open>点评</button>
    <div style="padding-left:112px;padding-top:26px;color:#e9d9cd;font-size:15px">
      发消息或创建任务，/ 调用指令，@ 文件或对话
    </div>
  </div>
</div>`

const recapBody = `
<div style="padding:34px 26px">
  <div data-dsbs-recap style="position:relative;inset:auto;width:430px;height:250px">
    <div data-dsbs-recap-face><div data-dsbs-recap-faceframe><img src="${face('g001')}"></div></div>
    <div data-dsbs-recap-plate>爱丽丝·利德尔</div>
    <button data-dsbs-recap-menu-btn style="opacity:.92">⋯</button>
    <div data-dsbs-recap-menu-list style="display:flex">
      <button>重写</button><button>设置</button>
      <button data-dsbs-recap-menu-persona data-active="true">人设：开</button>
      <button>关闭</button>
    </div>
    <div data-dsbs-recap-body>这段对话在给输入区换皮：玫瑰框、牌背底、名札压在上边框。重写 / 设置 / 关闭都收进了左上角那个「⋯」，鼠标移过来它才出现；右下角的斜纹把手能同时改宽和高。</div>
    <div data-dsbs-recap-status></div>
    <div data-dsbs-recap-grip style="opacity:.9"></div>
  </div>
</div>`

/** 菜单收起状态：菜单隐藏、⋯ 回到 hover 才出现的默认透明度。 */
const recapMenuClosed = () => recapBody
  .replace('<div data-dsbs-recap-menu-list style="display:flex">', '<div data-dsbs-recap-menu-list hidden>')
  .replace('style="opacity:.92"', 'style="opacity:0"')

/** 设置浮层展开的样子：菜单也开着，用来核对「设置压住正文」时是否还能读。 */
const recapWithSettings = () => recapBody.replace(
  '<div data-dsbs-recap-status></div>',
  `<div data-dsbs-recap-status></div>
    <div data-dsbs-recap-settings>
      <div data-dsbs-recap-row><span>语气</span><button data-dsbs-recap-chip data-active="true">评论</button><button data-dsbs-recap-chip>摘要</button><button data-dsbs-recap-chip>挖苦</button></div>
      <div data-dsbs-recap-row><span>句数</span><input type="range" min="1" max="4" value="2"></div>
      <div data-dsbs-recap-row><span>宽度</span><input type="range" min="300" max="760" value="430"></div>
    </div>`,
)

const cell = (id, name, hint, opts = {}) => `
  <button data-dsbs-picker-cell${opts.thin ? ' data-dsbs-picker-thin' : ''}${opts.hover ? ' data-demo-hover' : ''}>
    <img src="${face(id)}">
    <span>${name}</span>
    ${hint ? `<span data-dsbs-picker-cell-hint>${hint}</span>` : ''}
  </button>`

const pickerBody = `
<div style="padding:14px">
  <div data-dsbs-picker-panel style="width:760px;height:520px;margin:0">
    <div data-dsbs-picker-head>
      <span data-dsbs-picker-title>选择与你对话的人</span>
      <span data-dsbs-picker-note>点一下头像就换人</span>
      <button data-dsbs-picker-close>关闭</button>
    </div>
    <div data-dsbs-picker-body>
      <div data-dsbs-picker-nav>
        <button data-dsbs-picker-nav-item data-active="true">角色<span data-dsbs-picker-nav-count>49</span></button>
        <button data-dsbs-picker-nav-item>外部来源<span data-dsbs-picker-nav-count>0</span></button>
        <div data-dsbs-picker-nav-foot>当前：爱丽丝·利德尔</div>
      </div>
      <div data-dsbs-picker-stage>
        <div data-dsbs-picker-grid style="--dsbs-cols:6">
          ${cell('g001', '爱丽丝·利德尔', '不可思议之国的少女 / 千面之神的一面 · 台词 24 行', { hover: true })}
          ${cell('g003', '奈亚·拉托提普', '千面之神的一面 / 蠕动潜行者 · 台词 9 行')}
          ${cell('g005', '古兰·吉涅尔', '暗黑舞台装置 / 人偶爱丽丝 · 台词 39 行')}
          ${cell('g007', '妹妹爱丽丝', '妹妹爱丽丝 · 台词 68 行')}
          ${cell('g009', '母亲爱丽丝', '母亲爱丽丝 · 台词 47 行')}
          ${cell('g011', '梅贝尔', '虚无的少女梅贝尔 · 台词 384 行')}
          ${cell('g013', '小红帽', '小红帽 / 森林里的猎人 · 台词 185 行')}
          ${cell('g015', '崔德尔', '特威德尔双胞胎之一 · 台词 1 行 · 推演', { thin: true })}
          ${cell('g017', '格尔达', '雪之少女 · 台词 3 行 · 推演', { thin: true })}
          ${cell('g019', '山眠（二）', '睡鼠的另一形态 · 台词 1 行 · 推演', { thin: true })}
          ${cell('g021', '蛇神', '蛇神 · 台词 18 行 · 推演', { thin: true })}
          ${cell('g023', '诺登', '白之女王诺登 · 台词 162 行', { thin: true })}
        </div>
      </div>
    </div>
    <div data-dsbs-picker-repair hidden>头像已自动修正：g999 → g001（另有 2 条修正）</div>
  </div>
</div>`

const chatBody = `
<div style="padding:16px 18px">
  <div data-dsbs-chat style="max-width:660px">
    <h3>关于这句台词的记忆</h3>
    <p>暗医者哈罗德站在洞穴深处，血条还没动。<strong>他并不急着动手</strong>，因为在他眼里，你早就该躺在地上了。</p>
    <blockquote>尤其是你……说是想要你去死呢！</blockquote>
    <ul>
      <li>烛火皮肤偏暖，适合夜间；灰烬皮肤偏冷，适合白天。</li>
      <li>头像点一下就能换人。</li>
    </ul>
    <div class="fence">
      <div class="fence-head"><span>js</span><span>⤢ ⧉</span></div>
      <pre><code>const souls = await window.dshBlackSouls.list()
souls.filter((f) =&gt; f.tier === 'main')</code></pre>
    </div>
    <p>行内 <code>dsh-blacksouls:portrait</code> 这个键负责记住你选了谁，链接可以看 <a href="#">这里</a>。</p>
    <table>
      <thead><tr><th>皮肤</th><th>主色</th><th>适合场景</th></tr></thead>
      <tbody>
        <tr><td>魂红 souls</td><td><code>#b3233c</code></td><td>默认，接近原作对话框</td></tr>
        <tr><td>烛火 candle</td><td><code>#c8a45a</code></td><td>夜间、偏暖</td></tr>
      </tbody>
    </table>
  </div>
</div>`

// 正文里"还没验过"的几块：任务列表勾选、kbd、内嵌图片、超长 URL、删除线、四级标题
const chatRichBody = `
<div style="padding:16px 18px">
  <div data-dsbs-chat style="max-width:660px">
    <h4>还没验过的四块</h4>
    <ul>
      <li><input type="checkbox" checked disabled> 任务列表的勾选框</li>
      <li><input type="checkbox" disabled> 未勾选的那一行</li>
    </ul>
    <p>按 <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> 打开开发者工具，然后 <s>找重新加载</s> 看菜单里有没有。</p>
    <p>内嵌图片：</p>
    <p><img src="${face('g003')}" alt="示例头像" width="96" height="96"></p>
    <p>超长地址（不换行会撑破容器）：
      <a href="#">https://example.com/a/very/long/path/that/keeps/going/and/going/until/it/obviously/overflows/the/available/width/of/the/message/area/for/sure</a>
    </p>
    <p>行内代码里的长路径也一样：<code>C:\\Users\\江帏楷\\Desktop\\明日方舟\\dsh-blacksouls\\assets\\faces\\g003.png</code></p>
  </div>
</div>`

const pickerNarrowBody = pickerBody
  .replace('style="width:760px;height:520px;margin:0"', 'style="width:560px;height:520px;margin:0" data-dsbs-picker-narrow')
  .replace('--dsbs-cols:6', '--dsbs-cols:4')

const FENCE_CSS = `
.fence{background:rgba(120,60,80,.10);border-radius:6px;overflow:hidden;margin:16px 0}
.fence-head{display:flex;align-items:center;justify-content:space-between;
  font-size:11px;line-height:1.8;padding:2px 12px;color:rgba(240,220,215,.62);
  background:rgba(120,60,80,.14);border-bottom:1px solid rgba(200,60,90,.18)}
.fence pre{margin:0 !important;border-radius:0 0 6px 6px !important}
`

const pickerEmptyBody = pickerBody
  .replace('<button data-dsbs-picker-nav-item data-active="true">角色', '<button data-dsbs-picker-nav-item>角色')
  .replace('<button data-dsbs-picker-nav-item>外部来源', '<button data-dsbs-picker-nav-item data-active="true">外部来源')
  .replace(/(<div data-dsbs-picker-grid style="--dsbs-cols:6">)[\s\S]*?(<\/div>\s*<\/div>\s*<\/div>)/,
    `$1
          <div data-dsbs-picker-empty>
            <div>还没有外部来源。在控制台执行下面这段，就能把人接进来：</div>
            <button type="button" data-dsbs-picker-import>从 JSON 粘贴</button>
            <code>window.dshBlackSouls.registerSource({
  id: 'my-source',
  label: '我的来源',
  items: [{ id: 'x1', label: '某人' }]
})</code>
            <div data-dsbs-picker-import-box>
              <textarea data-dsbs-picker-import-text spellcheck="false">{
  "label": "我的来源",
  "items": [{ "id": "a", "label": "某人" }]
}</textarea>
              <div data-dsbs-picker-import-row><button type="button">导入</button><button type="button">取消</button></div>
              <div data-dsbs-picker-import-err></div>
            </div>
          </div>
        $2`)

const pickerExternalBody = `
<div style="padding:14px">
  <div data-dsbs-picker-panel style="width:760px;height:430px;margin:0">
    <div data-dsbs-picker-head>
      <span data-dsbs-picker-title>选择与你对话的人</span>
      <span data-dsbs-picker-note>点一下头像就换人</span>
      <button data-dsbs-picker-close>关闭</button>
    </div>
    <div data-dsbs-picker-body>
      <div data-dsbs-picker-nav>
        <button data-dsbs-picker-nav-item>角色<span data-dsbs-picker-nav-count>49</span></button>
        <button data-dsbs-picker-nav-item data-active="true">我的来源 · 已保存<span data-dsbs-picker-nav-count>3</span></button>
        <button data-dsbs-picker-nav-item>外部来源<span data-dsbs-picker-nav-count>0</span></button>
        <div data-dsbs-picker-nav-foot>当前：爱丽丝·利德尔</div>
      </div>
      <div data-dsbs-picker-stage>
        <div data-dsbs-picker-grid style="--dsbs-cols:5">
          ${cell('g001', '某人', '来自「我的来源」· 已保存到 Host')}
          ${cell('g012', '另一个人', '来自「我的来源」· 已保存到 Host')}
          ${cell('g030', '第三个人', '来自「我的来源」· 已保存到 Host')}
        </div>
      </div>
    </div>
  </div>
</div>`

/* 场景表：name → [html, width, height] */
// 同一批脸、两种窗口宽度：验证 620 / 780 两处断点前后的列数（8 → 7）
const pickerResizeBody = [
  ['panel 820 → 宽档：格子至少 84px', 'style="width:820px;height:430px;margin:0"', '--dsbs-cols:8'],
  ['panel 640 → 中档：格子至少 76px', 'style="width:640px;height:430px;margin:0"', '--dsbs-cols:7'],
]
  .map(([label, size, cols]) => {
    const one = pickerBody
      .replace('style="width:760px;height:520px;margin:0"', size)
      .replace('--dsbs-cols:6', cols)
    return `<div style="margin:0 0 18px"><div class="rsz-label">${label}</div>${one}</div>`
  })
  .join('')

/* ── 第 204 轮：木抽屉与戒指 ──────────────────────────────────────── */
/** 一只抽屉：open 时连内腔一起拉开，stored 时内腔里躺着戒指。 */
const drawer = ({ left, bottom, open, stored }) => {
  const height = open ? 62 : 20
  return `
  <div data-dsbs-drawer data-open="${open ? 'true' : 'false'}" data-stored="${stored ? 'true' : 'false'}"
       style="left:${left}px;top:${bottom - height}px;width:108px;height:${height}px">
    <div data-dsbs-drawer-body>
      ${open ? '<div data-dsbs-drawer-cavity><div data-dsbs-drawer-seat></div></div>' : ''}
      <div data-dsbs-drawer-face><div data-dsbs-drawer-knob></div><span data-dsbs-drawer-label>普利凯特戒</span></div>
    </div>
  </div>`
}

/** 抽屉三态 + 一枚落在界面上的戒指，用来看木纹、内腔、暖光与像素缩放。 */
const drawerBody = `
<div style="position:relative;height:100%">
  <div data-dsbs-composer style="position:absolute;left:20px;top:96px;width:600px;height:150px">
    <div data-dsbs-face><div data-dsbs-faceframe><img src="${face('g001')}"></div></div>
    <div data-dsbs-plate>爱丽丝·利德尔</div>
    <button data-dsbs-recap-open>点评</button>
    <div style="padding-left:112px;padding-top:26px;color:#e9d9cd;font-size:15px">发消息或创建任务</div>
  </div>
  ${drawer({ left: 22, bottom: 94, open: false, stored: false })}
  ${drawer({ left: 150, bottom: 94, open: true, stored: false })}
  ${drawer({ left: 278, bottom: 94, open: true, stored: true })}
  <div data-dsbs-ring style="transform:translate(430px,150px)"></div>
  <div data-dsbs-ring data-dragging="true" style="transform:translate(500px,190px)"></div>
</div>`

const scenes = {
  composer: [wrap(composerBody, 700, 190), 700, 190],
  'composer-light': [wrap(composerBody, 700, 190, { scheme: 'light' }), 700, 190],
  // 默认状态：菜单关着（最像真机），⋯ 只在悬停时出现
  recap: [wrap(recapMenuClosed(), 500, 320), 500, 320],
  // 菜单展开的样子单独一屏，用来核对四项排布
  'recap-menu': [wrap(recapBody, 500, 320), 500, 320],
  // 设置浮层：抬到 350 高，否则 320 会把下沿裁掉
  'recap-settings': [wrap(recapWithSettings(), 500, 350), 500, 350],
  // 窄窗要的是「关着菜单」的样子，否则菜单会把正文全遮住，看不出真实排布
  // 窄窗 + 菜单展开：最容易把头像挡住的一种组合
  'recap-narrow-menu': [wrap(
    recapBody
      .replace('width:430px', 'width:300px')
      .replace('height:250px', 'height:226px')
      .replace('data-dsbs-recap style', 'data-dsbs-recap data-dsbs-recap-narrow style'),
    340, 268,
  ), 340, 268],
  'recap-narrow': [wrap(
    recapBody
      .replace('width:430px', 'width:300px')
      .replace('height:250px', 'height:226px')
      .replace('data-dsbs-recap style', 'data-dsbs-recap data-dsbs-recap-narrow style')
      .replace('<div data-dsbs-recap-menu-list style="display:flex">', '<div data-dsbs-recap-menu-list hidden>')
      .replace('style="opacity:.92"', 'style="opacity:0"'),
    340, 268,
  ), 340, 268],
  'recap-light': [wrap(recapBody, 500, 320, { scheme: 'light' }), 500, 320],
  picker: [wrap(pickerBody, 790, 550, {
    css: '[data-dsbs-picker-cell][data-demo-hover] [data-dsbs-picker-cell-hint]{opacity:1 !important;}',
  }), 790, 550],
  // 键入跳转的浮字：敲了「爱」之后头顶多一枚小牌
  // 拖动窗口：两种宽度下的列数（8 vs 7）
  'picker-resize': [wrap(pickerResizeBody, 900, 1000, {
    css: '.rsz-label{color:#e8c88a;font:12px/1.6 ui-monospace,Consolas,monospace;padding:2px 4px;}',
  }), 900, 1000],
  'picker-repair': [wrap(
    pickerBody.replace('data-dsbs-picker-repair hidden', 'data-dsbs-picker-repair'),
    790, 550
  ), 790, 550],
  'picker-typeahead': [wrap(
    pickerBody.replace('<button data-dsbs-picker-close>', '<span data-dsbs-picker-typeahead>爱</span><button data-dsbs-picker-close>'),
    790, 550,
    { css: '[data-dsbs-picker-cell][data-demo-hover] [data-dsbs-picker-cell-hint]{opacity:1 !important;}' },
  ), 790, 550],
  'picker-narrow': [wrap(pickerNarrowBody, 590, 550, {
    css: '[data-dsbs-picker-cell][data-demo-hover] [data-dsbs-picker-cell-hint]{opacity:1 !important;}',
  }), 590, 550],
  'picker-empty': [wrap(pickerEmptyBody, 790, 550), 790, 550],
  'picker-external': [wrap(pickerExternalBody, 790, 460), 790, 460],
  chat: [wrap(chatBody, 700, 470, { css: FENCE_CSS }), 700, 470],  'chat-rich': [wrap(chatRichBody, 700, 460), 700, 460],
  'chat-light': [wrap(chatBody, 700, 470, { scheme: 'light', css: FENCE_CSS }), 700, 470],
  // 第 204 轮：木抽屉三态（缩回 / 拉开 / 收着戒指）与两枚戒指（静置 / 拖动中）
  drawer: [wrap(drawerBody, 640, 260), 640, 260],
  'drawer-light': [wrap(drawerBody, 640, 260, { scheme: 'light' }), 640, 260],
}

const only = (() => {
  const at = process.argv.indexOf('--variant')
  if (at < 0) return null
  return new Set(String(process.argv[at + 1] || '').split(',').map((s) => s.trim()).filter(Boolean))
})()

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true })
if (!existsSync(EDGE)) {
  console.error(`找不到 Edge：${EDGE}`)
  process.exit(1)
}

let done = 0
for (const [name, [html, width, height]] of Object.entries(scenes)) {
  if (only && !only.has(name)) continue
  const pagePath = join(OUT_DIR, `${name}.html`)
  const shotPath = join(OUT_DIR, `${name}.png`)
  writeFileSync(pagePath, html, 'utf8')
  const result = spawnSync(EDGE, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--allow-file-access-from-files',
    `--window-size=${width},${height}`,
    `--screenshot=${shotPath}`,
    `file:///${pagePath.replace(/\\/g, '/')}`,
  ], { stdio: 'ignore' })
  if (result.error) {
    console.error(`✗ ${name}: ${result.error.message}`)
    continue
  }
  console.log(`✓ ${name}  ${width}×${height}  ${shotPath}`)
  done += 1
}

console.log(`\n${done} 张已写到 ${OUT_DIR}，下一步：py tools/shrink_shots.py`)
