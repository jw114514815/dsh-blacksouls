/**
 * 焦点策略的真浏览器验证：把 client.js 里的 focusDescriptor / focusPolicy / stopIdOf
 * 原样抠出来，塞进一个真 Chromium（无头 Edge）里，对着真 DOM 跑一遍。
 *
 *   node tools/check_focus_dom.mjs
 *
 * 为什么不在 Node 里跑：Node 的 `new Function` 里没有真 activeElement、没有真
 * isContentEditable、没有真 contains()——那三条正是这套策略赖以生存的判断依据。
 * 上一轮（第 52 轮）只测了纯函数入参，等于自己给自己出题；这一层补上"真 DOM 怎么说"。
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

const fns = ['focusDescriptor', 'focusPolicy', 'stopIdOf'].map(extractFn).join('\n\n')

const page = `<!doctype html>
<html><head><meta charset="utf-8"><title>focus</title></head>
<body>
  <div id="recap" tabindex="-1" data-dsbs-recap-stop="root">
    <button id="face" data-dsbs-recap-stop="face">face</button>
    <div id="body" tabindex="0" contenteditable="true" data-dsbs-recap-stop="body">editable</div>
    <div id="grip" tabindex="0" data-dsbs-recap-stop="grip">grip</div>
  </div>
  <textarea id="composer"></textarea>
  <button id="outside">outside</button>
  <pre id="out"></pre>
<script>
${fns}

  const recap = document.getElementById('recap')
  const results = {}
  function snapshot() {
    const desc = focusDescriptor(document, recap)
    return {
      policy: focusPolicy(desc),
      stop: stopIdOf(document.activeElement),
      inside: desc ? desc.insideRecap : null,
      editable: desc ? desc.editable : null,
      tag: desc ? desc.tag : null,
    }
  }
  function focusOn(el) {
    document.getElementById(el).focus()
    return snapshot()
  }

  results.noFocus = (() => { document.activeElement.blur(); return snapshot() })()
  results.textarea = focusOn('composer')
  results.contentEditable = focusOn('body')
  results.plainButton = focusOn('outside')
  results.buttonInsideRecap = focusOn('face')
  results.gripInsideRecap = focusOn('grip')
  results.rootItself = focusOn('recap')
  results.nullDesc = focusPolicy(null)
  results.noAttr = stopIdOf(document.body)

  document.getElementById('out').textContent = JSON.stringify(results)
</script>
</body></html>`

const dir = mkdtempSync(join(tmpdir(), 'dsbs-focus-'))
const file = join(dir, 'focus.html')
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

/* 直接抓 Edge 的 stdout（实测可用）—— 不走 cmd 重定向，省掉引号/代码页的一堆麻烦 */
const url = 'file:///' + file.split('\\').join('/')
const run = spawnSync(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  `--user-data-dir=${join(dir, 'profile')}`,
  '--virtual-time-budget=3000',
  '--dump-dom',
  url,
], { encoding: 'utf8' })

if (run.error) {
  console.log(`✗ 启动 Edge 失败：${run.error.message}`)
  process.exit(1)
}

const html = run.stdout || ''

const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(html)
if (!m) {
  console.log('✗ 页面没有写回结果（headless 没跑起来？）')
  console.log(html.slice(0, 200).replace(/\n/g, ' '))
  process.exit(1)
}

const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))

check('真 DOM：没人聚焦时应当 take', r.noFocus.policy === 'take', JSON.stringify(r.noFocus))
check('真 DOM：<textarea> 聚焦时 keep', r.textarea.policy === 'keep' && r.textarea.editable === true, JSON.stringify(r.textarea))
check('真 DOM：contenteditable 聚焦时 keep', r.contentEditable.policy === 'keep' && r.contentEditable.editable === true, JSON.stringify(r.contentEditable))
check('真 DOM：普通按钮聚焦时 take', r.plainButton.policy === 'take' && r.plainButton.editable === false, JSON.stringify(r.plainButton))
check('真 DOM：窗内按钮 keep（insideRecap 生效）', r.buttonInsideRecap.policy === 'keep' && r.buttonInsideRecap.inside === true, JSON.stringify(r.buttonInsideRecap))
check('真 DOM：停靠点 id 读得出来', r.buttonInsideRecap.stop === 'face' && r.gripInsideRecap.stop === 'grip', `${r.buttonInsideRecap.stop}/${r.gripInsideRecap.stop}`)
check('真 DOM：窗根节点自己也算窗内', r.rootItself.policy === 'keep' && r.rootItself.stop === 'root', JSON.stringify(r.rootItself))
check('真 DOM：null 描述照样 take', r.nullDesc === 'take')
check('真 DOM：没打标的元素读不出 id', r.noAttr === null, String(r.noAttr))

console.log(`\n✓ check_focus_dom: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
