/**
 * 木抽屉与戒指的真浏览器验证：把 client.js 里那一整节（几何 + 物理 + startRingStage）
 * 原样抠出来，塞进无头 Edge，对着真 DOM 真指针事件跑一遍。
 *
 *   node tools/check_ring_dom.mjs
 *
 * 为什么不只靠 check_client.mjs：那边喂的是自己造的矩形与时间步，等于自己给自己出题。
 * 抽屉的高度要跟着真输入框的高度走、戒指的活动范围要从真节点量出来、拖拽要吃掉真
 * PointerEvent 的 clientX/clientY —— 这三件事只有真浏览器说了算。
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, '..')
const SRC = readFileSync(join(PKG, 'client.js'), 'utf8')

let passed = 0
let failed = 0
function check(name, ok, detail = '') {
  if (ok) {
    passed += 1
    console.log(`✓ ${name}`)
  } else {
    failed += 1
    console.log(`✗ ${name}${detail ? `  → ${detail}` : ''}`)
  }
}

/** 与 check_client.mjs 同款：按名字抠出 function 源码（花括号配平）。 */
function extractFn(name) {
  const head = new RegExp(`(^|\\n)    (?:async )?function ${name}\\(`)
  const match = head.exec(SRC)
  if (!match) throw new Error(`client.js 里找不到 function ${name}(`)
  const start = match.index + match[1].length
  const braceAt = SRC.indexOf('{', start)
  let depth = 0
  let i = braceAt
  let inString = null
  while (i < SRC.length) {
    const ch = SRC[i]
    if (inString) {
      if (ch === '\\') { i += 2; continue }
      if (ch === inString) inString = null
    } else if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) return SRC.slice(start, i + 1)
    }
    i += 1
  }
  throw new Error(`function ${name} 的花括号没有配平`)
}

/** 抠 `const NAME = ...` 的值（纯数据），与 check_client.mjs 的 extractConst 同款。 */
function extractConst(name) {
  const head = new RegExp(`(^|\\n)    const ${name} = `)
  const match = head.exec(SRC)
  if (!match) throw new Error(`client.js 里找不到 const ${name} =`)
  const start = match.index + match[0].length
  let depth = 0
  let inString = null
  let lastSignificant = ''
  let i = start
  while (i < SRC.length) {
    const ch = SRC[i]
    if (inString) {
      if (ch === '\\') { i += 2; continue }
      if (ch === inString) { inString = null; lastSignificant = ch }
    } else if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch
    } else if (ch === '{' || ch === '[' || ch === '(') {
      depth += 1
      lastSignificant = ch
    } else if (ch === '}' || ch === ']' || ch === ')') {
      depth -= 1
      lastSignificant = ch
      if (depth === 0) return new Function(`return (${SRC.slice(start, i + 1)})`)()
    } else if ((ch === '\n' || ch === ';') && depth === 0) {
      /* 多行拼接（`'a,' + 'b'`）在换行处还有运算符，说明表达式没写完 —— 继续扫。 */
      if ('+-*/%&|?:=,([{'.includes(lastSignificant)) { i += 1; continue }
      return new Function(`return (${SRC.slice(start, i)})`)()
    } else if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') {
      lastSignificant = ch
    }
    i += 1
  }
  throw new Error(`const ${name} 的表达式没有结尾`)
}

/** 抠 `const NAME = ...` 的**源码**（IIFE 之类不能 JSON 化的常量用这个）。 */function extractConstSrc(name) {
  const head = new RegExp(`(^|\\n)    const ${name} = `)
  const match = head.exec(SRC)
  if (!match) throw new Error(`client.js 里找不到 const ${name} =`)
  const start = match.index + match[0].length
  let depth = 0
  let inString = null
  let i = start
  while (i < SRC.length) {
    const ch = SRC[i]
    if (inString) {
      if (ch === '\\') { i += 2; continue }
      if (ch === inString) inString = null
    } else if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch
    } else if (ch === '{' || ch === '[' || ch === '(') {
      depth += 1
    } else if (ch === '}' || ch === ']' || ch === ')') {
      depth -= 1
      if (depth === 0) {
        /* IIFE 的尾巴 `()` 不算在配平里：`(() => { … })()` 的调用括号在闭环之后，
         * 只截到 `}` 会把「解码器实例」截成「造解码器的函数」——取到的是函数，
         * 后面 .decode() 一抛错就静默降级成原文，测试会以为是「没化け」。 */
        let end = i + 1
        for (;;) {
          let j = end
          while (j < SRC.length && (SRC[j] === ' ' || SRC[j] === '\n' || SRC[j] === '\t')) j += 1
          if (SRC[j] !== '(') break
          let d = 0
          while (j < SRC.length) {
            const c = SRC[j]
            if (c === '(') d += 1
            else if (c === ')') { d -= 1; if (d === 0) { j += 1; break } }
            j += 1
          }
          end = j
        }
        return SRC.slice(start, end)
      }
    } else if ((ch === '\n' || ch === ';') && depth === 0) {
      return SRC.slice(start, i)
    }
    i += 1
  }
  throw new Error(`const ${name} 的表达式没有结尾`)
}

/** 模板字符串里的 ${X_URI} 换成真 data URI（否则抽屉木纹与戒指都是空图）。 */
function grabTemplate(marker) {
  const start = SRC.indexOf(marker)
  if (start < 0) throw new Error(`找不到 ${marker}`)
  const tickStart = SRC.indexOf('`', start)
  let i = tickStart + 1
  let out = ''
  while (i < SRC.length) {
    const ch = SRC[i]
    if (ch === '\\') { out += SRC[i + 1]; i += 2; continue }
    if (ch === '`') break
    out += ch
    i += 1
  }
  const uri = (name) => (SRC.match(new RegExp(`const ${name} = '([^']+)'`)) || [])[1] || ''
  return out
    .replace(/\$\{FRAME_URI\}/g, uri('FRAME_URI'))
    .replace(/\$\{PATTERN_URI\}/g, uri('PATTERN_URI'))
    .replace(/\$\{RING_URI\}/g, uri('RING_URI'))
    .replace(/\$\{WOOD_URI\}/g, uri('WOOD_URI'))
}

const FNS = [
  'drawerGeom', 'drawerCavity', 'ringBounds', 'ringStep', 'ringThrow', 'ringRescue',
  'pointInBox', 'saneKey', 'keepSane', 'mojibakeText', 'startMojibakeStage', 'startRingStage',
].map(extractFn).join('\n\n')

const CONSTS = ['RING_ART', 'DRAWER', 'RING_PHYS', 'RING_KEY', 'MOJIBAKE_KEEP_NAMES', 'MOJIBAKE_USER',
  'MOJIBAKE_USER_SEL', 'MOJIBAKE_SELF_SEL']
  .map((name) => `const ${name} = ${JSON.stringify(extractConst(name))}`)
  .join('\n')

/* IIFE 型常量（TextDecoder 与 ASCII→半角片假名表）没法 JSON 化，原样搬源码进页面。 */
const CONST_SRC = ['MOJIBAKE_DECODER', 'MOJIBAKE_ASCII']
  .map((name) => `const ${name} = ${extractConstSrc(name)}`)
  .join('\n')

const CSS = grabTemplate('const CSS = `')
const RECAP_CSS = grabTemplate('const RECAP_CSS = `')

const page = `<!doctype html>
<html><head><meta charset="utf-8"><title>ring</title><style>
html,body{margin:0;height:100%;background:#0b0607;overflow:hidden}
${CSS}
${RECAP_CSS}
</style></head>
<body>
  <div data-dsbs-chat style="position:fixed;left:80px;top:40px;width:640px;height:360px">
    <div data-chat-flow-key="a1" data-chat-flow-kind="assistant" id="b-assist"
         style="margin:8px;padding:8px;background:#170a0d;color:#f2e6d8">
      <p>普利凯特是第二代赤之女王哦。暴君的政策什么的怠慢傲慢。</p>
    </div>
    <div data-chat-flow-key="a2" data-chat-flow-kind="user" style="margin:8px">
      <div data-message-bubble id="b-user" style="padding:8px;background:#2a1116;color:#f2e6d8">
        <p>你在说什么，我听不懂。</p>
      </div>
    </div>
  </div>
  <div data-dsbs-composer style="position:fixed;left:80px;top:430px;width:640px;height:150px"></div>
  <div data-dsbs-recap style="position:fixed;left:760px;top:40px;width:320px">
    <div data-dsbs-recap-plate id="recap-plate">爱丽丝·利德尔</div>
    <div data-dsbs-recap-body id="recap-body" style="padding:8px;color:#f2e6d8">
      <p id="recap-p">蠕动潜行者已经不再是大家所熟识的诡术师了。</p>
    </div>
    <button data-dsbs-recap-close id="recap-close">关闭</button>
  </div>
  <pre id="out" style="position:fixed;left:-9999px;top:0"></pre>
<script>
${CONSTS}
${CONST_SRC}
  let ringStage = null
  const diags = []
  const memStore = {}
  function reportDiag(stage, payload) { diags.push([stage, payload]) }
  function readStore(key) { return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null }
  function writeStore(key, value) { memStore[key] = value }

  /* 无头 Edge 没有合成器帧：rAF 只会在第一帧回调一次，之后再也不来（实测 n=1 就断了）。
   * 抽屉与戒指平时靠 rAF 驱动，这里换成 setTimeout 顶替，让 tick 循环真的转起来。
   * 换的只是"帧从哪来"，几何、物理、指针事件都还是 client.js 里那一份。 */
  window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16)
  window.cancelAnimationFrame = (id) => clearTimeout(id)

${FNS}

  /* 化け层要用到：豁免名单的 Set（client.js 里是 const + .map(saneKey)）与当前人设。 */
  const MOJIBAKE_KEEP = new Set(MOJIBAKE_KEEP_NAMES.map(saneKey))
  let faceNow = { name: '克缇' }
  function currentFace() { return faceNow }

  const rec = {}
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
  const frames = (n = 2) => new Promise((done) => {
    let left = n
    const step = () => { left -= 1; if (left <= 0) done(); else requestAnimationFrame(step) }
    requestAnimationFrame(step)
  })
  const rectOf = (el) => {
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  }
  const ptr = (type, x, y, target = document) => target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
    clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1,
  }))

  ;(async () => {
    try {
    const stage = startRingStage()
    const drawerEl = document.querySelector('[data-dsbs-drawer]')
    const ringEl = document.querySelector('[data-dsbs-ring]')
    const cavityEl = document.querySelector('[data-dsbs-drawer-cavity]')
    const docEl = document.documentElement

    await frames(3)
    rec.created = {
      drawer: Boolean(drawerEl), ring: Boolean(ringEl),
      onBody: drawerEl.parentNode === document.body && ringEl.parentNode === document.body,
      label: (document.querySelector('[data-dsbs-drawer-label]') || {}).textContent || '',
      cavityWhileClosed: Boolean(cavityEl),
      ringArt: getComputedStyle(ringEl).backgroundImage.slice(0, 26),
    }
    rec.initial = {
      mode: stage.mode,
      height: Math.round(rectOf(drawerEl).height),
      open: drawerEl.getAttribute('data-open'),
      stored: drawerEl.getAttribute('data-stored'),
      hidden: ringEl.hasAttribute('hidden'),
      attr: docEl.getAttribute('data-dsbs-ring-mode'),
      top: Math.round(rectOf(drawerEl).top),
      composerTop: Math.round(rectOf(document.querySelector('[data-dsbs-composer]')).top),
    }

    /* 乱码断言的基线：戒指还没拿出来，这两段就是原文（之后取出戒指它们会被改掉，
     * 所以基线必须在 ① 之前抓，否则抓到的是已经化け过的版本，比对永远"没变"）。 */
    const assistP = document.querySelector('#b-assist p')
    const userP = document.querySelector('#b-user p')
    const recapP = document.querySelector('#recap-p')
    const kanaCount = (s) => Array.from(String(s)).filter((ch) => ch >= '\uFF61' && ch <= '\uFF9F').length
    const plainAssist = assistP.textContent
    const plainUser = userP.textContent
    const plainRecap = recapP.textContent
    rec.plain = { assist: plainAssist, user: plainUser, recap: plainRecap, kana: kanaCount(plainAssist) }

    /* ① 悬停就拉开：高度从柜面（front）长到 open，底边始终钉在输入框上沿 */
    ptr('pointerenter', 0, 0, drawerEl)
    await sleep(320)
    await frames(2)
    const openedRect = rectOf(drawerEl)
    rec.opened = {
      style: drawerEl.style.height,
      geom: stage.geom(),
      height: Math.round(openedRect.height),
      open: drawerEl.getAttribute('data-open'),
      bottom: Math.round(openedRect.bottom),
      cavity: Boolean(document.querySelector('[data-dsbs-drawer-cavity]')),
      cavityHeight: Math.round(rectOf(document.querySelector('[data-dsbs-drawer-cavity]')).height),
    }

    /* ② 离开 260ms 后缩回 */
    ptr('pointerleave', 0, 0, drawerEl)
    // 260ms 关闭定时 + 180ms CSS 过渡。虚拟时间里 sleep 不会推进合成，
    // 过渡是在真帧上跑的，所以再补一串帧让动画走完。
    await sleep(300)
    await frames(26)
    await frames(2)
    rec.closed = {
      style: drawerEl.style.height,
      styleTop: drawerEl.style.top,
      geom: stage.geom(),
      height: Math.round(rectOf(drawerEl).height),
      open: drawerEl.getAttribute('data-open'),
      top: Math.round(rectOf(drawerEl).top),
    }

    /* ③ 拉开后按内腔，把戒指拿出来 */
    ptr('pointerenter', 0, 0, drawerEl)
    await sleep(260)
    await frames(2)
    const cavity = document.querySelector('[data-dsbs-drawer-cavity]')
    const cr = rectOf(cavity)
    const holdX = Math.round(cr.left + cr.width / 2)
    const holdY = Math.round(cr.top + cr.height / 2)
    ptr('pointerdown', holdX, holdY, cavity)
    await frames(3)
    rec.taken = {
      mode: stage.mode,
      hidden: ringEl.hasAttribute('hidden'),
      attr: docEl.getAttribute('data-dsbs-ring-mode'),
      stored: drawerEl.getAttribute('data-stored'),
      saved: memStore[RING_KEY],
      dragging: ringEl.getAttribute('data-dragging'),
    }

    /* ④ 拖动跟手：把指针往右下挪，戒指中心跟着走 */
    const beforeDrag = stage.capture()
    ptr('pointermove', holdX + 120, holdY + 80)
    await frames(3)
    const afterDrag = stage.capture()
    rec.drag = { beforeDrag, afterDrag }

    /* ⑤ 松手：有惯性 + 受重力，y 会往下走 */
    ptr('pointerup', holdX + 120, holdY + 80)
    await sleep(360)
    await frames(2)
    const afterDrop = stage.capture()

    /* ⑥ 活动范围：掉完之后仍然在对话区（不含输入框）之内 */
    const bounds = ringBounds(
      rectOf(document.querySelector('[data-dsbs-chat]')),
      rectOf(document.querySelector('[data-dsbs-composer]')),
      { width: window.innerWidth, height: window.innerHeight },
    )
    const inBounds = afterDrop.x >= bounds.left - 1 && afterDrop.y >= bounds.top - 1
      && afterDrop.x + 48 <= bounds.right + 1 && afterDrop.y + 46 <= bounds.bottom + 1
    rec.bounds = { inBounds, bounds, x: afterDrop.x, y: afterDrop.y }

    /* ⑥′ 乱码层：戒指在外面时，非豁免人设说的每一句都化け；豁免人设照常；放回去即时还原。
     * 断言只看「这段文本变了没」与「有没有半角片假名」，不去比具体字（解码器版本会变）。 */
    await frames(3)
    rec.mojiOut = {
      on: stage.mojibake(),
      count: stage.mojibakeCount(),
      assist: assistP.textContent,
      user: userP.textContent,
      changed: assistP.textContent !== plainAssist,
      kana: kanaCount(assistP.textContent),
      /* 临时探针：确认选择器真的有值、命中关系符合预期 */
      probe: {
        userSel: String(MOJIBAKE_USER_SEL).slice(0, 40),
        selfSel: String(MOJIBAKE_SELF_SEL).slice(0, 40),
        isUser: Boolean(assistP.closest(MOJIBAKE_USER_SEL)),
        isSelf: Boolean(assistP.closest(MOJIBAKE_SELF_SEL)),
        root: Boolean(document.querySelector('[data-dsbs-chat]')),
      },
    }

    /* 豁免人设：一句话立刻还原（这里走 syncMojibake，正路是 setPortrait） */
    faceNow = { name: '普利凯特' }
    stage.syncMojibake()
    await frames(2)
    rec.mojiExempt = { on: stage.mojibake(), assist: assistP.textContent, restored: assistP.textContent === plainAssist }

    /* 换回非豁免：又化け */
    faceNow = { name: '克缇' }
    stage.syncMojibake()
    await frames(2)
    rec.mojiAgain = { assist: assistP.textContent, changed: assistP.textContent !== plainAssist }

    /* ⑥″ 点评浮窗：正文跟着化け，外壳（名牌 / 关闭）不动 —— 用户要的是「悬浮窗里的人只会说乱码」。 */
    const recapPlate = document.querySelector('#recap-plate')
    const recapClose = document.querySelector('#recap-close')
    rec.mojiRecap = {
      body: recapP.textContent,
      changed: recapP.textContent !== plainRecap,
      kana: kanaCount(recapP.textContent),
      plate: recapPlate.textContent,
      close: recapClose.textContent,
      bodySel: recapP.closest('[data-dsbs-recap-body]') ? 'body' : 'none',
      isSelf: Boolean(recapP.closest(MOJIBAKE_SELF_SEL)),
    }

    /* 流式：宿主后塞进来的一段也要化け（MutationObserver 那条路） */
    const streamP = document.createElement('p')
    const plainStream = '梅贝尔一定是把爱丽丝藏起来了。'
    streamP.textContent = plainStream
    document.getElementById('b-assist').appendChild(streamP)
    await frames(4)
    rec.mojiStream = {
      text: streamP.textContent,
      changed: streamP.textContent !== plainStream,
      kana: kanaCount(streamP.textContent),
    }

    /* ⑦ 拖回内腔松手：收进抽屉，落盘 stored。
     * 按下点要用「此刻」的中心（戒指还在受重力，capture 早一帧就偏了）。 */
    const live = stage.capture()
    const grabX = Math.round(live.x + 24)
    const grabY = Math.round(live.y + 23)
    ptr('pointerdown', grabX, grabY, ringEl)
    await frames(2)
    ptr('pointermove', holdX, holdY)
    await frames(3)
    rec.debugInCavity = {
      pos: stage.capture(),
      geom: stage.geom(),
      open: drawerEl.getAttribute('data-open'),
      cavity: document.querySelector('[data-dsbs-drawer-cavity]')
        ? rectOf(document.querySelector('[data-dsbs-drawer-cavity]')) : null,
      target: { x: holdX, y: holdY },
    }
    ptr('pointerup', holdX, holdY)
    await sleep(260)
    await frames(4)
    rec.stored = {
      mode: stage.mode,
      hidden: ringEl.hasAttribute('hidden'),
      attr: docEl.getAttribute('data-dsbs-ring-mode'),
      saved: memStore[RING_KEY],
      stored: drawerEl.getAttribute('data-stored'),
      /* 放回木盒：已经化け的两段必须逐字回到原样（即时反转的另一半） */
      assist: assistP.textContent,
      stream: streamP.textContent,
      restored: assistP.textContent === plainAssist && streamP.textContent === plainStream,
    }

    /* ⑧ 抽空重来一次：dispose 之后节点必须全部撤走 */
    stage.dispose()
    await frames(2)
    rec.disposed = {
      drawer: Boolean(document.querySelector('[data-dsbs-drawer]')),
      ring: Boolean(document.querySelector('[data-dsbs-ring]')),
      attr: docEl.getAttribute('data-dsbs-ring-mode'),
      /* 卸载也要把化け过的字还原，别把乱码留在页面里 */
      assist: assistP.textContent,
      restored: assistP.textContent === plainAssist && streamP.textContent === plainStream,
    }

    rec.diags = diags.map((pair) => pair.join(':')).slice(0, 24)
    document.getElementById('out').textContent = JSON.stringify(rec)
    } catch (err) {
      rec.error = String((err && err.stack) || err)
      document.getElementById('out').textContent = JSON.stringify(rec)
    }
  })()
</script>
</body></html>`

const dir = mkdtempSync(join(tmpdir(), 'dsbs-ring-'))
const file = join(dir, 'ring.html')
writeFileSync(file, page, 'utf8')

const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => {
  try { readFileSync(p, { flag: 'r' }).close?.(); return true } catch { return false }
})

if (!EDGE) {
  console.log('✗ 找不到 msedge，跳过真浏览器验证')
  process.exit(1)
}

const url = 'file:///' + file.split('\\').join('/')
const run = spawnSync(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--allow-file-access-from-files',
  `--user-data-dir=${join(dir, 'profile')}`,
  '--virtual-time-budget=12000',
  '--dump-dom',
  url,
], { encoding: 'utf8' })

if (run.error) {
  console.log(`✗ 启动 Edge 失败：${run.error.message}`)
  process.exit(1)
}

const html = run.stdout || ''
const m = /<pre id="out"[^>]*>([\s\S]*?)<\/pre>/.exec(html)
if (!m || !m[1].trim()) {
  console.log('✗ 页面没有写回结果（headless 没跑起来？）')
  console.log(html.slice(0, 300).replace(/\n/g, ' '))
  process.exit(1)
}

const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))

check('真 DOM：抽屉与戒指都挂在 body 上', r.created.drawer && r.created.ring && r.created.onBody, JSON.stringify(r.created))
check('真 DOM：柜面写着「普利凯特戒」', r.created.label === '普利凯特戒', r.created.label)
check('真 DOM：戒指用的是内联像素图', /^url\("data:image\/png/.test(r.created.ringArt), r.created.ringArt)
check('真 DOM：缩回时只露柜面（高度 = front）', r.initial.height === 20 && r.initial.open === 'false', JSON.stringify(r.initial))
check('真 DOM：初始收在抽屉里（戒指隐藏、html 标记 stored）',
  r.initial.mode === 'stored' && r.initial.hidden && r.initial.attr === 'stored' && r.initial.stored === 'true',
  JSON.stringify(r.initial))
check('真 DOM：抽屉底边钉在输入框上沿', Math.abs(r.initial.top + r.initial.height - r.initial.composerTop) <= 3,
  `top=${r.initial.top} h=${r.initial.height} composer=${r.initial.composerTop}`)
// CSS 过渡在虚拟时间里不走真帧，量到的高度会是中间值 —— 断言目标值：内联样式 + 几何
check('真 DOM：悬停拉开到 open 高度', r.opened.style === '62px' && r.opened.open === 'true'
  && r.opened.geom && r.opened.geom.height === 62 && r.opened.geom.top < r.initial.top,
  JSON.stringify(r.opened))
check('真 DOM：拉开才长出内腔', r.opened.cavity && r.opened.cavityHeight >= 28, JSON.stringify(r.opened))
// 量内联 style 而不是 getBoundingClientRect：无头 Edge 里 CSS 过渡不保证出真帧，
// 过渡没走完时 rect 会停在动画起点（62），内联值才是「已经缩回去了」的事实。
check('真 DOM：指针离开后自己缩回去', r.closed.style === '20px' && r.closed.open === 'false'
  && Number.parseInt(r.closed.styleTop, 10) === Math.round(r.initial.top)
  && r.closed.geom && r.closed.geom.height === 20, JSON.stringify(r.closed))
check('真 DOM：按内腔把戒指拿出来（外面看得见、html 标记 out）',
  r.taken.mode === 'out' && r.taken.hidden === false && r.taken.attr === 'out'
  && r.taken.stored === 'false' && r.taken.saved === 'out',
  JSON.stringify(r.taken))
check('真 DOM：拖动时戒指横着跟手（位移 = 指针位移）',
  Boolean(r.drag) && Math.abs((r.drag.afterDrag.x - r.drag.beforeDrag.x) - 120) <= 2,
  JSON.stringify(r.drag))
check('真 DOM：拖动时竖直方向被活动范围夹住（不会拖进输入框）',
  Boolean(r.drag) && r.drag.afterDrag.y >= r.drag.beforeDrag.y && r.drag.afterDrag.y <= r.bounds.bounds.bottom - 46 + 1,
  JSON.stringify({ drag: r.drag, bounds: r.bounds.bounds }))
check('真 DOM：松手后受重力往下走', r.bounds.y > r.initial.composerTop - 400, JSON.stringify(r.bounds))
check('真 DOM：掉完仍在对话区之内（不会溜到侧栏或输入框上）', r.bounds.inBounds, JSON.stringify(r.bounds))
check('真 DOM：戒指在外时，非豁免人设说的都成了乱码',
  r.mojiOut && r.mojiOut.on === true && r.mojiOut.changed === true && r.mojiOut.kana >= 8,
  JSON.stringify(r.mojiOut))
check('真 DOM：乱码只坏角色那侧，用户自己打的字不动',
  r.mojiOut && r.mojiOut.user === '你在说什么，我听不懂。', JSON.stringify(r.mojiOut))
check('真 DOM：豁免人设（普利凯特）戒指在外也照常说话',
  r.mojiExempt && r.mojiExempt.on === false && r.mojiExempt.restored === true, JSON.stringify(r.mojiExempt))
check('真 DOM：换回非豁免人设又立刻变乱码',
  r.mojiAgain && r.mojiAgain.changed === true, JSON.stringify(r.mojiAgain))
check('真 DOM：戒指在外时新生成的一段也是乱码（流式也管）',
  r.mojiStream && r.mojiStream.changed === true && r.mojiStream.kana >= 6,
  JSON.stringify(r.mojiStream))
check('真 DOM：点评浮窗的正文跟着化け（悬浮窗里的人只会说乱码）',
  r.mojiRecap && r.mojiRecap.changed === true && r.mojiRecap.kana >= 8 && r.mojiRecap.bodySel === 'body'
  && r.mojiRecap.isSelf === false,
  JSON.stringify(r.mojiRecap))
check('真 DOM：点评浮窗的外壳不化け（名牌与关闭按钮照旧）',
  r.mojiRecap && r.mojiRecap.plate === '爱丽丝·利德尔' && r.mojiRecap.close === '关闭',
  JSON.stringify(r.mojiRecap))
check('真 DOM：戒指放回木盒，已经输出的乱码逐字还原', r.stored.restored === true,
  JSON.stringify({ assist: r.stored.assist, stream: r.stored.stream }))
check('真 DOM：拖回内腔松手就收起来（落盘 stored）',
  r.stored.mode === 'stored' && r.stored.hidden && r.stored.attr === 'stored'
  && r.stored.saved === 'stored' && r.stored.stored === 'true',
  JSON.stringify(r.stored))
check('真 DOM：卸载后节点与 html 标记都撤掉',
  r.disposed.drawer === false && r.disposed.ring === false && r.disposed.attr === null,
  JSON.stringify(r.disposed))
check('真 DOM：卸载时把化け过的字也还原干净', r.disposed.restored === true, JSON.stringify(r.disposed))
check('真 DOM：抽屉开合与戒指收纳都记了诊断',
  r.diags.includes('drawer:open') && r.diags.includes('ring:take') && r.diags.includes('ring:store'),
  r.diags.join(' '))

console.log(`\n✓ check_ring_dom: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
