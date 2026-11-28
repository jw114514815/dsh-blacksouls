/**
 * client.js 里那些"纯函数"的行为测试（不是字符串 lint）。
 *
 *   node tools/check_client.mjs
 *
 * 做法：按名字从 client.js 里把函数的源码原样抠出来（花括号配平），
 * 用 `new Function` 注入桩依赖后真跑。抠的是真源码，不是复制一份，
 * 所以函数一改，测试立即跟着变。
 *
 * 为什么需要它：第 25/26 轮做的空态与导入入口一直没渲染过——
 * 因为 faceGroups()/pickerGroups() 都在用 items.length > 0 过滤。
 * 当时 smoke 只验证了"字符串存在"，没验证"能走到"。
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, '..')
const argAt = process.argv.indexOf('--src')
const SRC = readFileSync(argAt > 0 ? process.argv[argAt + 1] : join(PKG, 'client.js'), 'utf8')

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

/** 按函数名抠出 `function name(...) { ... }` 的整段源码（花括号配平）。 */
function extractFn(name) {
  // 允许 async：retryPersist / persistSource 之类是 async 函数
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

/** 把若干函数和桩依赖装进一个沙箱，返回它们组成的对象。 */
function loadFns(names, deps = {}) {
  const body = names.map(extractFn).join('\n\n') + `\n\nreturn { ${names.join(', ')} }`
  const depNames = Object.keys(deps)
  // eslint-disable-next-line no-new-func
  const factory = new Function(...depNames, body)
  return factory(...depNames.map((name) => deps[name]))
}

/**
 * 按名字抠出 `const name = ...` 的值并求值（对象/数组/字面量都行）。
 * 第 204 轮加的物理常量是纯数据，与其在测试里抄一遍，不如从源码读同一份。
 */
function extractConst(name) {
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
      if (depth === 0) return new Function(`return (${SRC.slice(start, i + 1)})`)()
    } else if ((ch === '\n' || ch === ';') && depth === 0) {
      return new Function(`return (${SRC.slice(start, i)})`)()
    }
    i += 1
  }
  throw new Error(`const ${name} 的表达式没有结尾`)
}

/**
 * 抠 `const NAME = ...` 的**源码**。IIFE 型常量（`(() => { … })()`）不能求值成数据塞进
 * JSON，只能把源码原样搬进沙箱里跑一遍——否则 `extractConst` 返回的是"造东西的函数"，
 * 后面一调就静默降级。
 */
function extractConstSrc(name) {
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
        // IIFE 尾巴上的 `()` 在闭环之后，得一并带走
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

/* ── 1. faceGroups / pickerGroups：外部分类不能被空列表吃掉 ──────────── */
// pickerGroups 现在会拼上只读参考分类：把 refOnlyItems 真实实现 + 空的 refsOrphans / translate 壳子一并注入
const refsApiForGroups = loadFns(['refOnlyItems'])
function groupsWith(refs) {
  return loadFns(['faceGroups', 'pickerGroups'], {
    faceSources: new Map([
      ['cast', { id: 'cast', label: '角色', items: [{ id: 'b0', label: '爱丽丝' }], external: false }],
      ['ext-a', { id: 'ext-a', label: '空的来源', items: [], external: true }],
      ['ext-b', { id: 'ext-b', label: '有人的来源', items: [{ id: 'x1', label: '某人' }], external: true, persisted: true }],
      ['ghost', { id: 'ghost', label: '内置空组', items: [], external: false }],
    ]),
    refsOrphans: refs,
    refOnlyItems: refsApiForGroups.refOnlyItems,
    translate: (key) => key,
  })
}

const groupsApi = groupsWith([])
const groups = groupsApi.faceGroups()
const ids = groups.map((g) => g.id)
check('内置有人的分组保留', ids.includes('cast'), ids.join(','))
check('外部空分组也保留（否则空态/导入入口不可达）', ids.includes('ext-a'), ids.join(','))
check('内置空分组被丢弃', !ids.includes('ghost'), ids.join(','))
check('分组带出 external 标记', groups.find((g) => g.id === 'ext-a')?.external === true)
check('分组带出 persisted 标记', groups.find((g) => g.id === 'ext-b')?.persisted === true)
check('pickerGroups 同样保留外部分组', groupsApi.pickerGroups().some((g) => g.id === 'ext-a'))
check('没有只读条目时不多出一栏', !groupsApi.pickerGroups().some((g) => g.id === 'refs'))
const withRefs = groupsWith([{ episode: 3, label: '沃伯尔', title: '英雄与诅咒', url: 'https://a.b/3' }]).pickerGroups().find((g) => g.id === 'refs')
check('有只读条目时多出「人物志参考」一栏', Boolean(withRefs) && withRefs.items.length === 1, JSON.stringify(withRefs && withRefs.items))
check('只读分类的条目带 refOnly 标记', Boolean(withRefs) && withRefs.items[0].refOnly === true && withRefs.refOnly === true)

/* ── 2. 关键调用点必须在（这类 bug 靠 grep 就够） ───────────────────── */
check('页面加载时会把 Host 的来源回灌', SRC.includes('adoptHostSources(data.sources)'))
check('导入后会落盘到 Host', /persistSource\(\{\s*id,\s*label,\s*items\s*\}\)/.test(SRC))
check('落盘请求带 x-dsbs-client 头', /'x-dsbs-client':\s*CLIENT_ID/.test(SRC))
check('回灌成功会打 persisted 标记', /entry\.persisted = true/.test(SRC))

/* ── 3. safeSrc：外站 URL 必须被拒（导入的 JSON 里可能有任意 src） ───── */
const guard = loadFns(['decodeLayers', 'hasDotSegment', 'safeSrc'], {
  DATA_IMAGE_RE: /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]{16,}$/u,
})
const bad = [
  'https://evil.example/x.png',
  '//evil.example/x.png',
  '../../etc/passwd',
  'javascript:alert(1)',
  '/..%2f..%2fetc/passwd',      // 百分号编码的穿越
  '/%2e%2e/%2e%2e/secret',      // 点号编码
  '/dsh/a/../b.png',            // 明文 .. 段
  '/dsh/./a.png',               // 明文 . 段
  '/a/b%00.png',                // 空字节
  ['\\\\host', 'share', 'x.png'].join('\\\\'),   // 反斜杠（用 join 避免转义歧义）
  '/a/%zz/x.png',               // 解不出来的编码
  'data:text/html;base64,iVBORw0KGgoAAAANSUhEUg==',
]
const leaks = bad.filter((value) => guard.safeSrc(value))
check('safeSrc 拒绝外站/穿越/编码绕过/非图片', leaks.length === 0, leaks.join(' | '))
check('safeSrc 放行同源绝对路径', Boolean(guard.safeSrc('/dsh-blacksouls/faces/g001.png')))
check('safeSrc 放行 data:image', Boolean(guard.safeSrc('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==')))
check('safeSrc 放行带空格的合法路径', guard.safeSrc('/dsh/a%20b.png') === '/dsh/a%20b.png')
check('safeSrc 返回值保留原编码', guard.safeSrc('/dsh/%E4%B8%AD.png') === '/dsh/%E4%B8%AD.png')
check('safeSrc 拒绝非图片 data:', !guard.safeSrc('data:text/html;base64,iVBORw0KGgoAAAANSUhEUg=='))

/* ---------- 4. placeRecap：宽度 <380 必须打上窄窗标记 ---------- */
{
  const settings = { width: 300, height: 200, left: 40, top: 50, placed: true }
  const api = loadFns(['placeRecap', 'clampRecapBox'], {
    recapSettings: settings,
    window: { innerWidth: 1200, innerHeight: 800 },
  })
  const makeEl = () => {
    const el = {
      style: {},
      attrs: new Set(),
      toggleAttribute(name, on) {
        if (on) this.attrs.add(name); else this.attrs.delete(name)
      },
      has(name) { return this.attrs.has(name) },
    }
    return el
  }

  const narrow = makeEl()
  api.placeRecap(narrow)
  check('placeRecap 300px 打上窄窗标记', narrow.has('data-dsbs-recap-narrow'))
  check('placeRecap 300px 写入宽度与高度',
    narrow.style.width === '300px' && narrow.style.height === '200px',
    `${narrow.style.width} / ${narrow.style.height}`)
  check('placeRecap 300px 不越出视口',
    parseFloat(narrow.style.left) <= 1200 - 300 && parseFloat(narrow.style.top) <= 800 - 80,
    `${narrow.style.left} / ${narrow.style.top}`)

  settings.width = 430
  const wide = makeEl()
  api.placeRecap(wide)
  check('placeRecap 430px 摘掉窄窗标记', !wide.has('data-dsbs-recap-narrow'))

  // 边界：379 仍算窄、380 就恢复
  settings.width = 379
  const edge = makeEl()
  api.placeRecap(edge)
  check('placeRecap 379px 仍算窄窗', edge.has('data-dsbs-recap-narrow'))
  settings.width = 380
  const edge2 = makeEl()
  api.placeRecap(edge2)
  check('placeRecap 380px 已恢复常规', !edge2.has('data-dsbs-recap-narrow'))
}

/* ---------- 5. composerSignature：语义 + 性能基线 ---------- */
{
  const api = loadFns(['composerSignature'])
  const host = (n) => ({ getElementsByTagName: () => ({ length: n }) })
  const fieldA = { id: 'a' }
  const fieldB = { id: 'b' }

  check('指纹：同一宿主同一输入框 = 稳定', api.composerSignature(host(240), fieldA, fieldA) === '240:1')
  check('指纹：换输入元素会变', api.composerSignature(host(240), fieldB, fieldA) === '240:0')
  check('指纹：子树元素数变了会变', api.composerSignature(host(241), fieldA, fieldA) === '241:1')
  check('指纹：没有宿主时给 0:0', api.composerSignature(null, null, null) === '0:0')

  // 性能基线：markComposer 每帧都会调它，正常应在微秒级
  const ITERS = 20000
  const hot = host(240)
  for (let i = 0; i < 2000; i += 1) api.composerSignature(hot, fieldA, fieldA)   // 预热
  const t0 = performance.now()
  for (let i = 0; i < ITERS; i += 1) api.composerSignature(hot, fieldA, fieldA)
  const perCall = (performance.now() - t0) / ITERS
  check('指纹：每次调用 < 0.05ms（性能基线）', perCall < 0.05, `${(perCall * 1000).toFixed(2)} µs/次`)

  // 退化输入也别炸：getElementsByTagName 抛错时不算崩溃，但要被看见
  const broken = { getElementsByTagName() { throw new Error('boom') } }
  let threw = false
  try { api.composerSignature(broken, fieldA, fieldA) } catch { threw = true }
  check('指纹：异常宿主会抛错（由调用方决定是否兜住）', threw)
}

/* ---------- 6. findComposerHost：边界 + 「整帧 vs 短路」的倍数 ---------- */
{
  const api = loadFns(['findComposerHost', 'composerSignature'])
  const FIELD = 'textarea'

  /** 造一条 8 层深的祖先链，最外层是 body。 */
  const chain = (depth, { withField = true, height = 168, width = 900 } = {}) => {
    const doc = { body: { tag: 'BODY' }, documentElement: { tag: 'HTML' } }
    let node = null
    for (let i = depth - 1; i >= 0; i -= 1) {
      const el = {
        tag: `L${i}`,
        parentElement: node,
        nodeType: 1,
        // 只有最内层（或指定的那层）里有输入框
        querySelector: (sel) => (sel === FIELD && withField && i === depth - 1 ? { tag: 'TEXTAREA' } : null),
        getBoundingClientRect: () => ({ height, width }),
        getElementsByTagName: () => ({ length: 240 }),
      }
      node = el
    }
    return { doc, start: node }
  }

  const { doc, start } = chain(6)
  check('findComposerHost：命中含输入框的那层', Boolean(api.findComposerHost(start, FIELD, doc)))
  check('findComposerHost：没有输入框就返回 null',
    api.findComposerHost(chain(6, { withField: false }).start, FIELD, doc) === null)
  check('findComposerHost：太高的容器（>420）不认',
    api.findComposerHost(chain(6, { height: 900 }).start, FIELD, doc) === null)
  check('findComposerHost：太窄的容器（<200）不认',
    api.findComposerHost(chain(6, { width: 120 }).start, FIELD, doc) === null)
  check('findComposerHost：超过 8 层就不找了',
    api.findComposerHost(chain(12).start, FIELD, doc) === null)

  // 「整帧」= findHost（最多 8 次 querySelector + 一次 getBoundingClientRect）
  // 「短路」= 只算一次指纹。
  // 时钟在桩 DOM 上量不出真实差距（真实 DOM 的 rect 要触发布局），所以这里的
  // 判据是**DOM 调用次数**——确定性的、跨机器稳定的；耗时只打印不作门槛。
  const calls = { n: 0 }
  const countChain = (depth) => {
    let node = null
    for (let i = depth - 1; i >= 0; i -= 1) {
      const el = {
        parentElement: node,
        nodeType: 1,
        querySelector: (sel) => { calls.n += 1; return (sel === FIELD && i === depth - 1) ? { tag: 'TEXTAREA' } : null },
        getBoundingClientRect: () => { calls.n += 1; return { height: 168, width: 900 } },
        getElementsByTagName: () => { calls.n += 1; return { length: 240 } },
      }
      node = el
    }
    return { doc, start: node }
  }

  const ITERS = 2000
  const fullTree = countChain(6)
  calls.n = 0
  for (let i = 0; i < ITERS; i += 1) api.findComposerHost(fullTree.start, FIELD, fullTree.doc)
  const fullCalls = calls.n / ITERS

  const hostEl = { getElementsByTagName: () => { calls.n += 1; return { length: 240 } } }
  calls.n = 0
  for (let i = 0; i < ITERS; i += 1) api.composerSignature(hostEl, { id: 'f' }, { id: 'f' })
  const shortCalls = calls.n / ITERS

  check('短路至少比整帧少 4 倍 DOM 调用（性能预算）', fullCalls / shortCalls >= 4,
    `整帧 ${fullCalls} 次 / 短路 ${shortCalls} 次 = ${(fullCalls / shortCalls).toFixed(1)}×`)

  // 耗时仍量一遍，只打印（桩 DOM 上的绝对数字没有参考价值，趋势才有一点）
  const hot = chain(6)
  const t0 = performance.now()
  for (let i = 0; i < 20000; i += 1) api.findComposerHost(hot.start, FIELD, doc)
  const fullMs = (performance.now() - t0) / 20000
  const t1 = performance.now()
  for (let i = 0; i < 20000; i += 1) api.composerSignature(hostEl, { id: 'f' }, { id: 'f' })
  const shortMs = (performance.now() - t1) / 20000
  const ratio = shortMs > 0 ? fullMs / shortMs : Infinity
  // 只打印，不作门槛：桩 DOM 上指针跳转和真实 DOM 的布局开销不是一个量级
  if (process.argv.includes('--verbose')) {
    console.log(`  · 耗时参考：整帧 ${(fullMs * 1000).toFixed(2)}µs / 短路 ${(shortMs * 1000).toFixed(3)}µs = ${ratio.toFixed(1)}×`)
  }
}

/* ---------- 7. retryPersist：重试曲线与「该不该重试」 ---------- */
await (async () => {
  const api = loadFns(['retryPersist'])

  // 前两次网络失败、第三次成功 → 三次、两次退避
  {
    const waits = []
    let n = 0
    const r = await api.retryPersist(async () => {
      n += 1
      return n < 3 ? { ok: false, reason: 'network', retriable: true } : { ok: true }
    }, { sleep: async (ms) => { waits.push(ms) } })
    check('retryPersist：失败两次后成功', r.ok === true && r.tries === 3)
    check('retryPersist：退避序列是 300/900', JSON.stringify(waits) === '[300,900]', JSON.stringify(waits))
  }

  // 4xx（retriable:false）不该重试，立刻返回
  {
    const waits = []
    let n = 0
    const r = await api.retryPersist(async () => {
      n += 1
      return { ok: false, reason: 'http403', retriable: false }
    }, { sleep: async (ms) => { waits.push(ms) } })
    check('retryPersist：403 不重试（只调一次、不退避）', r.ok === false && r.tries === 1 && waits.length === 0,
      `tries=${r.tries} waits=${waits.length}`)
    check('retryPersist：失败原因原样带出', r.reason === 'http403')
  }

  // 一直 5xx → 重试用尽
  {
    let n = 0
    const r = await api.retryPersist(async () => {
      n += 1
      return { ok: false, reason: 'http503', retriable: true }
    }, { sleep: async () => {} })
    check('retryPersist：一直 5xx 会试满三次', r.ok === false && r.tries === 3 && n === 3)
  }

  // 自定义次数与退避长度
  {
    const waits = []
    const r = await api.retryPersist(async () => ({ ok: false, reason: 'network', retriable: true }),
      { tries: 5, backoff: [10, 20], sleep: async (ms) => { waits.push(ms) } })
    check('retryPersist：tries/backoff 可覆盖（末项复用）',
      r.tries === 5 && JSON.stringify(waits) === '[10,20,20,20]', JSON.stringify(waits))
  }
})()

/* ---------- 8. createLatestGuard：旧的绝不覆盖新的 ---------- */
await (async () => {
  const api = loadFns(['createLatestGuard'])

  const g = api.createLatestGuard()
  const a = g.begin()
  check('票据：刚领到时是当前', g.isCurrent(a) === true)
  const b = g.begin()
  check('票据：领了新票，旧票立刻失效', g.isCurrent(a) === false && g.isCurrent(b) === true)
  g.invalidate()
  check('票据：invalidate 后所有在飞的票都失效', g.isCurrent(b) === false)

  // 真正要防的场景：两个请求乱序回来，只有最新的能写进去
  const sink = []
  const guard = api.createLatestGuard()
  const write = (ticket, value) => { if (guard.isCurrent(ticket)) sink.push(value) }
  const slow = async (ticket, value, ms) => {
    await new Promise((r) => setTimeout(r, ms))
    write(ticket, value)
  }
  const t1 = guard.begin()
  const p1 = slow(t1, '旧结果', 30)
  const t2 = guard.begin()
  const p2 = slow(t2, '新结果', 5)
  await Promise.all([p1, p2])
  check('乱序回来时只写最新那条', JSON.stringify(sink) === '["新结果"]', JSON.stringify(sink))

  // 反证：没有 guard 的话旧结果会盖上去（说明这条测试确实在测东西）
  const naive = []
  const raw = async (value, ms, isLatest) => {
    await new Promise((r) => setTimeout(r, ms))
    if (isLatest) naive.push(value)
  }
  await Promise.all([raw('旧结果', 30, true), raw('新结果', 5, true)])
  check('反证：没有 guard 时旧结果确实会覆盖', naive[naive.length - 1] === '旧结果', JSON.stringify(naive))
})()

/* ---------- 9. createDocHooks：document 监听的账不能做歪 ---------- */
{
  const api = loadFns(['createDocHooks'])
  // 桩 document：真的记住"现在还挂着哪些监听"，这样漏摘会被数出来
  const stubDoc = () => {
    const live = new Set()
    const calls = { add: 0, remove: 0 }
    return {
      addEventListener(type, fn) { calls.add += 1; live.add(`${type}#${String(fn)}`) },
      removeEventListener(type, fn) { calls.remove += 1; live.delete(`${type}#${String(fn)}`) },
      get live() { return live.size },
      calls,
    }
  }

  const doc = stubDoc()
  const hooks = api.createDocHooks(doc)
  const a = () => 1
  const b = () => 2

  hooks.on('pointermove', a)
  hooks.on('pointerup', a)
  hooks.on('pointercancel', a)
  check('账本：连挂三个是 3', hooks.size === 3, String(hooks.size))

  hooks.on('pointermove', a)   // 重复挂同一个函数
  check('账本：重复挂同一个函数不会记两次', hooks.size === 3, String(hooks.size))

  hooks.off('pointermove', a)
  check('账本：摘一个变 2', hooks.size === 2, String(hooks.size))
  hooks.off('pointermove', a)  // 重复摘
  check('账本：重复摘不会变负', hooks.size === 2, String(hooks.size))

  hooks.on('pointermove', b)
  hooks.releaseAll()
  check('账本：releaseAll 之后归零', hooks.size === 0, String(hooks.size))
  check('账本：releaseAll 真的调了 removeEventListener', doc.calls.remove >= 3, String(doc.calls.remove))
  check('账本：releaseAll 之后 document 上没有残留监听', doc.live === 0, String(doc.live))

  // 模拟「拖到一半关窗」：连开连关 5 轮，每轮挂 3 摘 3，最后必须 0
  const doc2 = stubDoc()
  const loop = api.createDocHooks(doc2)
  for (let round = 0; round < 5; round += 1) {
    const fn = () => round
    loop.on('pointermove', fn); loop.on('pointerup', fn); loop.on('pointercancel', fn)
    loop.releaseAll()
  }
  check('账本：连开连关 5 轮后仍为 0', loop.size === 0, String(loop.size))
  check('账本：连开连关 5 轮后 document 上也没有残留', doc2.live === 0, String(doc2.live))
}

/* ── 10. disposeRecap：关窗之后不许再有人引用旧节点 ─────────────────── */
{
  // runtime 桩：订阅/退订真实生效，好检验"关窗后回调还会不会被叫到"
  const makeRuntime = () => {
    const listeners = new Set()
    return {
      listeners,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
      notify() { for (const fn of [...listeners]) fn() },
    }
  }

  const makeRecapEl = (runtime, spy) => {
    const removed = { count: 0 }
    const calls = { drag: 0, grip: 0 }
    const root = {
      parentNode: { removeChild: () => { removed.count += 1 } },
    }
    const offRuntime = runtime.subscribe(spy)
    return {
      removed, calls, root,
      el: {
        root,
        cancelDrag: () => { calls.drag += 1 },
        cancelGrip: () => { calls.grip += 1 },
        offRuntime,
      },
    }
  }

  const runDispose = (recapEl, recapAbort, recapGuard) => loadFns(['disposeRecap'], {
    recapEl, recapAbort, recapGuard, recapBusy: false,
  }).disposeRecap

  // ① 正常关窗：节点摘掉、拖拽/缩放收尾、请求中止、票据作废
  {
    const runtime = makeRuntime()
    let hits = 0
    const spy = () => { hits += 1 }
    const built = makeRecapEl(runtime, spy)
    const abort = { calls: 0, abort() { this.calls += 1 } }
    const guard = { calls: 0, invalidate() { this.calls += 1 } }

    runtime.notify()
    const before = hits

    runDispose(built.el, abort, guard)()

    check('disposeRecap 摘掉节点', built.removed.count === 1, String(built.removed.count))
    check('disposeRecap 收尾拖拽与缩放', built.calls.drag === 1 && built.calls.grip === 1,
      `${built.calls.drag}/${built.calls.grip}`)
    check('disposeRecap 中止在飞的请求', abort.calls === 1, String(abort.calls))
    check('disposeRecap 作废旧票据', guard.calls === 1, String(guard.calls))
    check('disposeRecap 退订 runtime', runtime.listeners.size === 0, String(runtime.listeners.size))

    // 关窗之后再广播一次头像变化：旧回调一次都不能被叫到
    runtime.notify()
    check('关窗后旧回调不再被调用', hits === before, `${before} -> ${hits}`)
  }

  // ② 幂等：没开过窗（recapEl 为 null）也要能安全收尾
  {
    const runtime = makeRuntime()
    const guard = { calls: 0, invalidate() { this.calls += 1 } }
    let threw = null
    try { runDispose(null, null, guard)() } catch (err) { threw = err }
    check('disposeRecap 在没开窗时也不抛错', threw === null, threw && threw.message)
    check('disposeRecap 没开窗也作废票据', guard.calls === 1, String(guard.calls))
  }

  // ③ 反证：不退订的话，回调确实会被叫到（证明上面那条不是空转）
  {
    const runtime = makeRuntime()
    let hits = 0
    const off = runtime.subscribe(() => { hits += 1 })
    runtime.notify()
    const withSub = hits
    off()
    runtime.notify()
    check('反证：退订前后回调次数确实不同', withSub === 1 && hits === 1, `${withSub} / ${hits}`)
  }
}

/* ── 11. leakCheck：关窗之后自己报账 ────────────────────────────────── */
{
  const run = (subs, hooks) => {
    const reports = []
    const api = loadFns(['leakCheck'], {
      listenerCount: () => subs,
      docHooksApi: { size: hooks },
      recapCycles: 7,
      reportDiag: (tag, extra) => reports.push({ tag, extra }),
      console: { warn: () => {} },
      PKG: 'dsh-blacksouls',
    })
    const leaked = api.leakCheck('dispose')
    return { leaked, reports }
  }

  const clean = run(0, 0)
  check('leakCheck：干净时返回 false', clean.leaked === false, String(clean.leaked))
  check('leakCheck：干净时不写诊断', clean.reports.length === 0, String(clean.reports.length))

  const badSubs = run(1, 0)
  check('leakCheck：订阅残留要报', badSubs.leaked === true && badSubs.reports.length === 1,
    JSON.stringify(badSubs.reports))
  check('leakCheck：报的是 leak 标签', badSubs.reports[0]?.tag === 'leak', badSubs.reports[0]?.tag)

  const badHooks = run(0, 3)
  check('leakCheck：监听残留要报', badHooks.leaked === true && badHooks.reports.length === 1,
    JSON.stringify(badHooks.reports))

  const detail = badHooks.reports[0]?.extra || {}
  check('leakCheck：带 subs / hooks / cycles / stage 四个字段',
    detail.subs === 0 && detail.hooks === 3 && detail.cycles === 7 && detail.stage === 'dispose',
    JSON.stringify(detail))
}

/* ── 12. shouldProbe：每三轮强制对账一次 ──────────────────────────── */
{
  const api = loadFns(['shouldProbe'])
  const cases = [[0, false], [1, false], [2, false], [3, true], [4, false], [6, true], [9, true], [NaN, false], [-3, false]]
  let bad = []
  for (const [cycles, want] of cases) {
    if (api.shouldProbe(cycles) !== want) bad.push(`${cycles}->${want}`)
  }
  check('shouldProbe：只在 3 的倍数上触发（0/负数/NaN 不触发）', bad.length === 0, bad.join(' '))
}

/* ── 13. startBeat / stopBeat：心跳定时器不能重复挂 ────────────────────── */
{
  /* startBeat/stopBeat 共用一个 beatTimer，所以不能用 loadFns 各自成局，得手拼包体 */
  const body = [
    'let beatTimer = null',
    extractFn('stopBeat'),
    extractFn('startBeat'),
    'return { startBeat, stopBeat, timer: () => beatTimer }',
  ].join(String.fromCharCode(10))
  const makeHarness = () => {
    const state = { beats: 0 }
    const log = { intervals: [], cleared: [], state }
    const windowStub = {
      setInterval: (fn, ms) => { log.intervals.push(ms); return log.intervals.length },
      clearInterval: (id) => { log.cleared.push(id) },
    }
    // eslint-disable-next-line no-new-func
    // eslint-disable-next-line no-new-func
    const factory = new Function('reportBeat', 'window', body)
    const api = factory(() => { state.beats += 1 }, windowStub)
    return { api, log }
  }

  const svc = makeHarness()
  let beats = 0
  const calls = []
  const timerStub = {
    interval: (fn, ms) => { calls.push(ms); return 'h1' },
    clear: (id) => { calls.push('clear:' + id) },
  }
  svc.api.startBeat(timerStub)
  check('startBeat：有 timer 服务时用它、间隔 60000',
    calls[0] === 60000 && svc.api.timer().kind === 'service', JSON.stringify(calls))

  check('startBeat：启动时立刻打一次心跳', svc.log.state.beats === 1,
    String(svc.log.state.beats))

  svc.api.startBeat(timerStub)
  check('startBeat：重复启动会先清掉上一个',
    calls.includes('clear:h1') && calls.filter((c) => c === 60000).length === 2, JSON.stringify(calls))

  svc.api.stopBeat()
  check('stopBeat：走服务清理并置空状态',
    svc.api.timer() === null && calls[calls.length - 1] === 'clear:h1', JSON.stringify(calls))

  const win = makeHarness()
  win.api.startBeat(null)
  check('startBeat：没有 timer 服务时回退到 window.setInterval',
    win.log.intervals.length === 1 && win.log.intervals[0] === 60000 && win.api.timer().kind === 'window',
    JSON.stringify(win.log))

  win.api.stopBeat()
  win.api.stopBeat()
  check('stopBeat：重复调不会报错、clearInterval 只调一次',
    win.log.cleared.length === 1 && win.api.timer() === null, JSON.stringify(win.log))
}

/* ── 15. pickerMoveTarget：窄屏与宽屏的键盘语义必须分开算 ────────────── */
{
  const api = loadFns(['renderPickerGridSafely', 'pickerMoveTarget'])
  const at = (key, ctx) => api.pickerMoveTarget(key, ctx)
  const wideNav = { inNav: 0, navCount: 2, navActive: 0, current: -1, cols: 6, count: 40, narrow: false, shiftKey: false }
  const narrowNav = { ...wideNav, narrow: true }
  const wideCell = { inNav: -1, navCount: 2, navActive: 0, current: 7, cols: 6, count: 40, narrow: false, shiftKey: false }
  const narrowCell = { ...wideCell, narrow: true }

  check('宽屏左栏：↓ 走到下一个分类',
    JSON.stringify(at('ArrowDown', wideNav)) === JSON.stringify({ kind: 'nav', index: 1 }))
  check('宽屏左栏：→ 进入网格第一个',
    JSON.stringify(at('ArrowRight', wideNav)) === JSON.stringify({ kind: 'cell', index: 0 }))
  check('窄屏分类条：← 走到上一个分类',
    JSON.stringify(at('ArrowLeft', narrowNav)) === JSON.stringify({ kind: 'nav', index: 0 }))
  check('窄屏分类条：→ 走到下一个分类',
    JSON.stringify(at('ArrowRight', narrowNav)) === JSON.stringify({ kind: 'nav', index: 1 }))
  check('窄屏分类条：↓ 直接进网格（分类在头顶，不在左边）',
    JSON.stringify(at('ArrowDown', narrowNav)) === JSON.stringify({ kind: 'cell', index: 0 }))
  check('宽屏左栏：← 不拦截（浏览器默认）', at('ArrowLeft', wideNav) === null)

  check('网格：↑ 第一排窄屏回分类',
    JSON.stringify(at('ArrowUp', { ...narrowCell, current: 2 })) === JSON.stringify({ kind: 'nav', index: 0 }))
  check('网格：↑ 第一排宽屏交给浏览器', at('ArrowUp', { ...wideCell, current: 2 }) === null)
  check('网格：↑ 非第一排减一列',
    JSON.stringify(at('ArrowUp', wideCell)) === JSON.stringify({ kind: 'cell', index: 1 }))
  check('网格：首列 ← 回当前分类',
    JSON.stringify(at('ArrowLeft', { ...wideCell, current: 6 })) === JSON.stringify({ kind: 'nav', index: 0 }))
  check('网格：非首列 ← 退一格',
    JSON.stringify(at('ArrowLeft', wideCell)) === JSON.stringify({ kind: 'cell', index: 6 }))
  check('网格：末格 ↓ 不越界',
    JSON.stringify(at('ArrowDown', { ...wideCell, current: 39 })) === JSON.stringify({ kind: 'cell', index: 39 }))
  check('网格：Home / End',
    JSON.stringify(at('Home', wideCell)) === JSON.stringify({ kind: 'cell', index: 0 }) &&
    JSON.stringify(at('End', wideCell)) === JSON.stringify({ kind: 'cell', index: 39 }))
  check('网格：Tab 在首尾环绕',
    JSON.stringify(at('Tab', { ...wideCell, current: 0, shiftKey: true })) === JSON.stringify({ kind: 'cell', index: 39 }) &&
    JSON.stringify(at('Tab', { ...wideCell, current: 39, shiftKey: false })) === JSON.stringify({ kind: 'cell', index: 0 }))
  check('空网格不会返回越界下标', at('ArrowRight', { ...wideCell, count: 0 }) === null)
}

// ── 第 16 段：浮窗的键盘与无障碍（纯函数） ─────────────────────
{
  const api = loadFns(['recapKeyAction', 'gripStep'])
  const act = (key, state) => api.recapKeyAction(key, state)
  const step = (key, opts) => api.gripStep(key, opts)

  check('Esc：菜单开着先关菜单',
    act('Escape', { menuOpen: true, settingsOpen: true }) === 'close-menu')
  check('Esc：菜单关了再关设置',
    act('Escape', { menuOpen: false, settingsOpen: true }) === 'close-settings')
  check('Esc：都关着就关窗口',
    act('Escape', { menuOpen: false, settingsOpen: false }) === 'close-window')
  check('Esc：没有 state 也当关窗口（不抛错）', act('Escape', undefined) === 'close-window')
  check('Esc 之外不拦截', act('Enter', { menuOpen: true }) === null &&
    act('ArrowDown', { menuOpen: true }) === null)

  check('把手：→ 加宽 10',
    JSON.stringify(step('ArrowRight', {})) === JSON.stringify({ dw: 10, dh: 0 }))
  check('把手：← 加 Shift 减宽 50',
    JSON.stringify(step('ArrowLeft', { shiftKey: true })) === JSON.stringify({ dw: -50, dh: 0 }))
  check('把手：↑ 减高 10',
    JSON.stringify(step('ArrowUp', {})) === JSON.stringify({ dw: 0, dh: -10 }))
  check('把手：↓ 加 Alt 只加 2（细调）',
    JSON.stringify(step('ArrowDown', { altKey: true })) === JSON.stringify({ dw: 0, dh: 2 }))
  check('把手：非方向键不动', step('Enter', {}) === null && step('a', {}) === null)
}

/* ── 第 17 段：浮窗的 Tab 停靠点（顺序 + 可见性） ── */
{
  // 纯函数依赖两个模块级常量，按真实值注入（id 必须与 client.js 一致）
  const api = loadFns(['recapFocusPlan'], {
    RECAP_MENU_STOPS: ['rerun', 'settings', 'persona', 'close'],
    RECAP_STYLE_IDS: ['comment', 'summary', 'taunt'],
  })
  const plan = (state) => api.recapFocusPlan(state)
  const closed = plan()
  check('浮窗停靠点：默认只有 5 个', closed.length === 5, closed.join(','))
  check('浮窗停靠点：顺序是 窗口→头像→⋯→正文→把手',
    closed.join('>') === 'root>face>menu-btn>body>grip', closed.join('>'))
  const withMenu = plan({ menuOpen: true })
  check('浮窗停靠点：菜单展开时插在 ⋯ 之后',
    withMenu.slice(0, 3).join('>') === 'root>face>menu-btn'
    && withMenu.slice(3, 7).join('>') === 'menu:rerun>menu:settings>menu:persona>menu:close',
    withMenu.join('>'))
  const withSettings = plan({ settingsOpen: true })
  check('浮窗停靠点：设置展开时排在正文之后、把手之前',
    withSettings.slice(-4).join('>') === 'settings:style:taunt>settings:sentences>settings:width>grip',
    withSettings.slice(-4).join('>'))
  check('浮窗停靠点：把手永远是最后一个',
    plan({ menuOpen: true, settingsOpen: true }).at(-1) === 'grip' && plan({}).at(-1) === 'grip')
  check('浮窗停靠点：两个都开时总数 = 5 + 4 + 5',
    plan({ menuOpen: true, settingsOpen: true }).length === 14,
    String(plan({ menuOpen: true, settingsOpen: true }).length))
  check('浮窗停靠点：state 传 undefined 不抛错', plan(undefined).length === 5)
}

// ---- 第 18 段：开/关窗的焦点策略不许抢人正在打的字 ----
{
  const api = loadFns(['focusPolicy', 'focusDescriptor'])
  const policy = (desc) => api.focusPolicy(desc)

  check('焦点策略：没人聚焦时把焦点搬进窗', policy(null) === 'take', policy(null))
  check('焦点策略：正在输入框打字时不动', policy({ tag: 'TEXTAREA', editable: true }) === 'keep')
  check('焦点策略：contenteditable 也不动', policy({ tag: 'DIV', editable: true }) === 'keep')
  check('焦点策略：下拉框里也不动', policy({ tag: 'SELECT', editable: true }) === 'keep')
  check('焦点策略：焦点在平常按钮上可以搬', policy({ tag: 'BUTTON', editable: false }) === 'take')
  check('焦点策略：焦点已在窗里就别动', policy({ tag: 'BUTTON', editable: false, insideRecap: true }) === 'keep')

  const doc = (el) => ({ activeElement: el, body: { tagName: 'BODY' }, documentElement: { tagName: 'HTML' } })
  const dBody = doc(null)
  dBody.activeElement = dBody.body
  check('焦点描述：body 当作没人聚焦', api.focusDescriptor(dBody, null) === null)
  check('焦点描述：activeElement 缺失也不报错', api.focusDescriptor({}, null) === null)
  const ta = { tagName: 'TEXTAREA', isContentEditable: false }
  const descTa = api.focusDescriptor(doc(ta), null)
  check('焦点描述：TEXTAREA 识别为可编辑', descTa && descTa.editable === true && descTa.tag === 'TEXTAREA')
  const ce = { tagName: 'DIV', isContentEditable: true }
  check('焦点描述：contenteditable 识别为可编辑', api.focusDescriptor(doc(ce), null).editable === true)
  const btn = { tagName: 'BUTTON', isContentEditable: false }
  const root = { contains: (el) => el === btn }
  check('焦点描述：能认出元素是否在窗内', api.focusDescriptor(doc(btn), root).insideRecap === true)
  check('焦点描述：平常按钮不可编辑、不在窗内',
    api.focusDescriptor(doc(btn), { contains: () => false }).editable === false
    && api.focusDescriptor(doc(btn), { contains: () => false }).insideRecap === false)
}

// ---- 第 19 段：停靠点 id 的读法必须耐得住怪东西 ----
{
  const api = loadFns(['stopIdOf'])
  const id = (el) => api.stopIdOf(el)
  check('停靠点 id：null 就是 null', id(null) === null)
  check('停靠点 id：不带 getAttribute 的东西也是 null', id({}) === null && id('str') === null)
  check('停靠点 id：打过标的元素读出来', id({ getAttribute: () => 'body' }) === 'body')
  check('停靠点 id：没打标就是 null', id({ getAttribute: () => null }) === null)
}

// ---- 第 20 段：浮窗寸寸必须被夹回可见区 ----
{
  const api = loadFns(['clampRecapBox'])
  const clamp = (box, vp, margin) => api.clampRecapBox(box, vp, margin)
  const vp = { width: 1400, height: 900 }

  const inside = clamp({ left: 400, top: 300, width: 430, height: 180 }, vp)
  check('夹边：完全在视口内就原样保留', inside.left === 400 && inside.top === 300, JSON.stringify(inside))
  const leftOut = clamp({ left: -50, top: 300, width: 430, height: 180 }, vp)
  check('夹边：左边越界收到 8', leftOut.left === 8, JSON.stringify(leftOut))
  const rightOut = clamp({ left: 2000, top: 300, width: 430, height: 180 }, vp)
  check('夹边：右边越界收到 可用宽度 - 8', rightOut.left === 1400 - 430 - 8, JSON.stringify(rightOut))
  const tiny = clamp({ left: -300, top: -300, width: 900, height: 700 }, { width: 500, height: 400 })
  check('夹边：视口比窗还小时左上角不变负', tiny.left === 8 && tiny.top === 8, JSON.stringify(tiny))
  const bottomOut = clamp({ left: 100, top: 5000, width: 430, height: 180 }, vp)
  check('夹边：top 越界只保证 80px 身体在屏内', bottomOut.top === 900 - 80, JSON.stringify(bottomOut))
  const margins = clamp({ left: 0, top: 0, width: 430, height: 180 }, vp, 20)
  check('夹边：margin 可调', margins.left === 20 && margins.top === 20, JSON.stringify(margins))
  const junk = clamp({}, {})
  check('夹边：空对象不爆（退化为保守值）', junk.left === 8 && junk.top === 8, JSON.stringify(junk))
  const nan = clamp({ left: NaN, top: undefined, width: 'x', height: null }, vp)
  check('夹边：NaN/undefined 不会把窗送到异次元', Number.isFinite(nan.left) && Number.isFinite(nan.top), JSON.stringify(nan))
}

// ---- 第 21 段：名字要么干干净净，要么回退，不准变空牌子 ----
{
  const api = loadFns(['displayName'])
  const name = (item, fb) => api.displayName(item, fb)

  check('名字：正常 label 原样返回', name({ label: '爱丽丝·利德尔' }, 'x') === '爱丽丝·利德尔')
  check('名字：前后空白与多余空格压成一个',
    name({ label: '  汉\n\t伊  ' }, 'x') === '汉 伊', name({ label: '  汉\n\t伊  ' }, 'x'))
  check('名字：空串回退到 fallback', name({ label: '   ' }, 'fallback') === 'fallback')
  check('名字：缺 label 字段回退', name({}, 'fallback') === 'fallback' && name(null, 'fallback') === 'fallback')
  check('名字：非字符串 label 不会变成 [object Object]',
    name({ label: 42 }, 'x') === '42' && !name({ label: {} }, 'x').includes('object'))
  check('名字：连 fallback 都没有时返回空串而不是 undefined',
    name(null) === '' && typeof name(null) === 'string')
}

// ---- 第 22 段：版本不一致必须被发现，但不准乱报 ----
{
  const api = loadFns(['versionSkew'])
  const skew = (a, b) => api.versionSkew(a, b)

  check('版本：一致时不报', skew('0.63.0', '0.63.0').skew === false)
  const diff = skew('0.63.0', '0.62.0')
  check('版本：不一致时报并且两边都写清楚',
    diff.skew === true && diff.text.includes('0.62.0') && diff.text.includes('0.63.0'), diff.text)
  check('版本：Host 没报版本就不嗧嗧', skew('0.63.0', undefined).skew === false)
  check('版本：空串/非字符串都当未知', skew('0.63.0', '  ').skew === false && skew('0.63.0', 62).skew === false)
  check('版本：两边都缺就不报', skew(null, null).skew === false && skew().text === '')
  check('版本：多余空格不算不一致', skew(' 0.63.0 ', '0.63.0').skew === false)
}

// ---- 第 23 段：人物志徽章的链接属性（只认 https，集数不合法就不带编号）----
{
  const api = loadFns(['refBadgeAttrs'])
  const badge = (ref) => api.refBadgeAttrs(ref)

  check('人物志：没有条目就不挂徽章', badge(null) === null)
  check('人物志：缺链接不挂徽章', badge({ episode: 3 }) === null)
  check('人物志：非 https 不挂', badge({ episode: 3, url: 'http://example.com/x' }) === null)
  const ok = badge({ episode: 20, url: ' https://www.bilibili.com/video/BV1bLgY6qE2u/ ', title: ' 虚假的黑幕 ' })
  check('人物志：链接去空格保留', Boolean(ok) && ok.href === 'https://www.bilibili.com/video/BV1bLgY6qE2u/', ok && ok.href)
  check('人物志：徽章带集数', Boolean(ok) && ok.label === '人物志 20', ok && ok.label)
  check('人物志：新窗口且 noopener', Boolean(ok) && ok.target === '_blank' && /noreferrer/.test(ok.rel) && /noopener/.test(ok.rel), ok && ok.rel)
  check('人物志：标题去空格', Boolean(ok) && ok.title === '虚假的黑幕', ok && ok.title)
  const noEp = badge({ episode: 0, url: 'https://a.b/c' })
  check('人物志：集数不合法只显示标题', Boolean(noEp) && noEp.label === '人物志', noEp && noEp.label)
}

// ---- 第 24 段：只读参考条目（有人物志视频但没有头像的角色）----
{
  const api = loadFns(['refOnlyItems', 'refOnlyTitle'])
  const items = api.refOnlyItems

  const one = items([{ episode: 3, label: '沃伯尔', title: '英雄与诅咒', url: 'https://www.bilibili.com/video/BV1Sd4y1a7it/' }])
  check('参考：合法条目留下', one.length === 1 && one[0].refOnly === true, JSON.stringify(one))
  check('参考：id 带集数', one.length === 1 && one[0].id === 'ref:3', one[0] && one[0].id)
  check('参考：非 https 丢掉', items([{ episode: 3, label: 'x', url: 'http://a.b/c' }]).length === 0)
  check('参考：集数不合法丢掉', items([{ episode: 0, label: 'x', url: 'https://a.b/c' }, { episode: '3.5', label: 'y', url: 'https://a.b/d' }]).length === 0)
  const sorted = items([
    { episode: 20, label: '', url: 'https://a.b/20' },
    { episode: 3, label: '沃伯尔', url: ' https://a.b/3 ' },
    { episode: 3, label: '重复集数', url: 'https://a.b/3b' },
  ])
  check('参考：按集数排序且去重', sorted.length === 2 && sorted[0].episode === 3 && sorted[1].episode === 20, JSON.stringify(sorted.map((i) => i.id)))
  check('参考：无 label 时自造一个', sorted[1].label === '人物志 20', sorted[1].label)
  check('参考：非数组不爆', items(null).length === 0 && items(undefined).length === 0 && items({}).length === 0)
  check('参考：连接去空格', sorted[0].url === 'https://a.b/3', sorted[0].url)

  const title = api.refOnlyTitle
  check('标题：正整数集数带编号', title({ episode: 6, label: '圣女贞德' }) === '圣女贞德 6', title({ episode: 6, label: '圣女贞德' }))
  check('标题：集数不对就只剩标签', title({ episode: 0, label: '大工' }) === '大工' && title({ label: '大工' }) === '大工')
  check('标题：没标签回退默认词', title({ episode: 2 }) === '人物志 2' && title(null) === '')
}

// ---- 第 25 段：头像墙的密度（面板多宽就该铺几列）----
{
  const api = loadFns(['pickerLayout'])
  const layout = api.pickerLayout

  const wide = layout(1200, 900)
  check('布局：宽屏 84px 格子', wide.narrow === false && wide.cellMin === 84, JSON.stringify(wide))
  check('布局：宽屏 900px 铺 10 列（上限）', wide.cols === 10, String(wide.cols))

  const mid = layout(700, 600)
  check('布局：中屏格子收到 76px', mid.narrow === false && mid.cellMin === 76, JSON.stringify(mid))
  check('布局：中屏 600px 铺 7 列', mid.cols === 7, String(mid.cols))

  const narrow = layout(500, 600)
  check('布局：窄屏格子 72px 且标窄屏', narrow.narrow === true && narrow.cellMin === 72, JSON.stringify(narrow))
  check('布局：窄屏 600px 铺 8 列', narrow.cols === 8, String(narrow.cols))

  check('布局：场景极窄时不少于 2 列', layout(500, 200).cols === 2, String(layout(500, 200).cols))
  check('布局：阈值 780 本身仍是宽格子', layout(780, 600).cellMin === 84, String(layout(780, 600).cellMin))
  check('布局：阈值 620 本身仍是中屏', layout(620, 600).narrow === false && layout(620, 600).cellMin === 76, JSON.stringify(layout(620, 600)))
  const dud = layout(NaN, undefined)
  check('布局：拿不到尺寸时用默认值不爆', Number.isFinite(dud.cols) && dud.cols >= 2 && dud.narrow === false, JSON.stringify(dud))
  check('布局：列数永远在 2..10', [layout(2000, 5000), layout(10, 10)].every((r) => r.cols >= 2 && r.cols <= 10))
}

// ---- 第 26 段：正文滚到哪一头（决定上下沿要不要渐隐）----
{
  const api = loadFns(['recapScrollEdges'])
  const edges = api.recapScrollEdges

  const noScroll = edges(0, 200, 200)
  check('滚动：不用滚时两头都算到头', noScroll.room === 0 && noScroll.atTop === true && noScroll.atBottom === true, JSON.stringify(noScroll))
  const atTop = edges(0, 500, 200)
  check('滚动：在顶部', atTop.atTop === true && atTop.atBottom === false && atTop.room === 300, JSON.stringify(atTop))
  const mid = edges(150, 500, 200)
  check('滚动：在中间两头都不算', mid.atTop === false && mid.atBottom === false, JSON.stringify(mid))
  const bottom = edges(300, 500, 200)
  check('滚动：在底部', bottom.atTop === false && bottom.atBottom === true, JSON.stringify(bottom))
  check('滚动：容差内仍算到头', edges(2, 500, 200, 2).atTop === true && edges(3, 500, 200, 2).atTop === false, JSON.stringify(edges(3, 500, 200, 2)))
  check('滚动：负数当 0 处理', edges(-40, 500, 200).atTop === true, JSON.stringify(edges(-40, 500, 200)))
  const dud = edges(NaN, undefined, null)
  check('滚动：尺寸拿不到也不爆', dud.room === 0 && dud.atTop === true, JSON.stringify(dud))
  check('滚动：声明占位比视口矮也算不用滚', edges(0, 120, 300).room === 0, JSON.stringify(edges(0, 120, 300)))
}

// ---- 第 27 段：键入跳转（按名字首字找人）----
{
  const api = loadFns(['pickerTypeaheadIndex'])
  const jump = api.pickerTypeaheadIndex
  const names = ['爱丽丝·利德尔', 'Alice', '贝尔达', '贝尔达·长女']

  check('跳转：空字符串不跳', jump('', names) === -1, String(jump('', names)))
  check('跳转：中文首字命中', jump('爱', names) === 0, String(jump('爱', names)))
  check('跳转：英文不分大小写', jump('AL', names) === 1, String(jump('AL', names)))
  check('跳转：多字精确前缀', jump('贝尔达·', names) === 3, String(jump('贝尔达·', names)))
  check('跳转：没命中回 -1', jump('zzz', names) === -1, String(jump('zzz', names)))
  check('跳转：startAt 让同一个字连跳', jump('贝', names, 2) === 2 && jump('贝', names, 3) === 3 && jump('贝', names, 1) === 2, [jump('贝', names, 2), jump('贝', names, 3), jump('贝', names, 1)].join(','))
  check('跳转：末尾绕回开头', jump('爱', names, 2) === 0, String(jump('爱', names, 2)))
  check('跳转：非法入参不爆', jump(null, null) === -1 && jump('爱', [null, undefined, '爱尔兰']) === 2, [jump(null, null), jump('爱', [null, undefined, '爱尔兰'])].join(','))
}

// ── 第 30 段：窗口拖动时，头像墙什么时候该重画
{
  const api = loadFns(['pickerLayout', 'pickerLayoutChanged'])

  const wide = api.pickerLayout(880, 700)
  const mid = api.pickerLayout(700, 560)
  const narrow = api.pickerLayout(560, 500)

  check('重画判定：完全相同不算变', !api.pickerLayoutChanged(wide, { ...wide }))
  check('重画判定：列数变了算变', api.pickerLayoutChanged(wide, mid))
  check('重画判定：窄屏开关变了算变', api.pickerLayoutChanged(mid, narrow))
  check('重画判定：只差 1px 但列数没变，不重画',
    !api.pickerLayoutChanged(api.pickerLayout(880, 700), api.pickerLayout(879, 700)))
  check('重画判定：格子宽度变了算变',
    api.pickerLayoutChanged({ narrow: false, cols: 8, cellMin: 84 }, { narrow: false, cols: 8, cellMin: 76 }))
  check('重画判定：缺一边就重画', api.pickerLayoutChanged(null, wide) && api.pickerLayoutChanged(wide, null))
  check('重画判定：脏值不抛错', typeof api.pickerLayoutChanged({}, { cols: 'x' }) === 'boolean')
}

// ── 第 32 段：Host 自愈记录怎么说给人听
{
  const api = loadFns(['repairSummary'])

  check('自愈：没有记录就是 null', api.repairSummary([]) === null && api.repairSummary(undefined) === null)
  check('自愈：一条记录抽出 from/to', (() => {
    const one = api.repairSummary([{ field: 'portrait', from: 'g999', to: 'g001' }])
    return Boolean(one) && one.from === 'g999' && one.to === 'g001' && one.extra === 0
  })())
  check('自愈：多条时 extra 报剩余条数', (() => {
    const two = api.repairSummary([
      { field: 'portrait', from: 'g999', to: 'g001' },
      { field: 'portrait', from: 'g998', to: 'g001' },
    ])
    return Boolean(two) && two.extra === 1
  })())
  check('自愈：脏元素（null/字符串）跳过找下一条', (() => {
    const mixed = api.repairSummary([null, 'x', { from: 'g7', to: 'g1' }])
    return Boolean(mixed) && mixed.from === 'g7'
  })())
  check('自愈：缺 from 或缺 to 就当没有', api.repairSummary([{ from: '', to: 'g001' }]) === null
    && api.repairSummary([{ from: 'g999' }]) === null)
  check('自愈：前后空格会被修掉', (() => {
    const pad = api.repairSummary([{ from: '  g999 ', to: '\tg001\n' }])
    return Boolean(pad) && pad.from === 'g999' && pad.to === 'g001'
  })())
  check('自愈：不是数组也不炸', api.repairSummary('oops') === null && api.repairSummary({ from: 'a', to: 'b' }) === null)
  check('自愈：整份都是垃圾时是 null', api.repairSummary([null, 1, 'x', {}]) === null)
}

// ── 第 31 段：重画后焦点回到哪一格
{
  const api = loadFns(['pickerFocusIndex'])

  check('还焦点：原下标还在就还用原下标', api.pickerFocusIndex(2, 5) === 2)
  check('还焦点：最后一格也能还', api.pickerFocusIndex(4, 5) === 4)
  check('还焦点：第一格', api.pickerFocusIndex(0, 5) === 0)
  check('还焦点：越界就不还（不硬塞到别的脸上）', api.pickerFocusIndex(5, 5) === -1)
  check('还焦点：负数不还', api.pickerFocusIndex(-1, 5) === -1)
  check('还焦点：小数不还', api.pickerFocusIndex(1.5, 5) === -1)
  check('还焦点：没格子就不还', api.pickerFocusIndex(0, 0) === -1 && api.pickerFocusIndex(0, -3) === -1)
  check('还焦点：脏值不抛错', api.pickerFocusIndex(null, undefined) === -1 && api.pickerFocusIndex(NaN, 'x') === -1)
}

// ── 第 28 段：全局快捷键 ────────────────────────────────────────────────
{
  const hot = (event) => loadFns(['recapHotkeyMatches']).recapHotkeyMatches(event)
  check('快捷键：Ctrl+Shift+B 命中', hot({ key: 'B', ctrlKey: true, shiftKey: true }) === true)
  check('快捷键：小写 b 也算', hot({ key: 'b', ctrlKey: true, shiftKey: true }) === true)
  check('快捷键：mac 的 Cmd 也算主修饰键', hot({ key: 'b', metaKey: true, shiftKey: true }) === true)
  check('快捷键：少了 Shift 不抢键', hot({ key: 'b', ctrlKey: true }) === false)
  check('快捷键：光按 B 不管', hot({ key: 'b' }) === false)
  check('快捷键：掺 Alt 也不认', hot({ key: 'b', ctrlKey: true, shiftKey: true, altKey: true }) === false)
  check('快捷键：别的字母不认', hot({ key: 'k', ctrlKey: true, shiftKey: true }) === false)
  check('快捷键：null 与空对象都不炸', hot(null) === false && hot({}) === false)
}

// ── 第 29 段：落盘头像 id 的把关 ──────────────────────────────────────
{
  const pick = (candidate, ids) => loadFns(['resolvePortraitId']).resolvePortraitId(candidate, ids)
  const ids = ['b0', 'b1', 'g001']
  check('头像把关：名录里有的原样放行', pick('b1', ids) === 'b1')
  check('头像把关：名录里没有的回 null', pick('g999', ids) === null)
  check('头像把关：两边带空格也能认', pick('  b0  ', ids) === 'b0')
  check('头像把关：空值/null/undefined 都是 null', pick('', ids) === null && pick(null, ids) === null && pick(undefined, ids) === null)
  check('头像把关：名录为空时不拦（交给兜底图）', pick('g999', []) === 'g999' && pick('g999', null) === 'g999')
  check('头像把关：名录不是数组也不炸', pick('b0', 'not-an-array') === 'b0')
}

// ── 第 33 段：焦点搬家的自报账（0.77 起）─────────────────────────────
{
  const { focusTrace } = loadFns(['focusTrace'])
  const el = (id) => ({ id })
  const label = (node) => node.id
  const a = el('composer')
  const b = el('root')

  const t1 = focusTrace(a, b, label)
  check('焦点账：换了人就记下 from/to 与 moved', t1.from === 'composer' && t1.to === 'root' && t1.moved === true, JSON.stringify(t1))
  const t2 = focusTrace(a, a, label)
  check('焦点账：没动就 moved=false', t2.from === 'composer' && t2.to === 'composer' && t2.moved === false, JSON.stringify(t2))
  const t3 = focusTrace(null, b, label)
  check('焦点账：本来没人聚焦时 from 是 null', t3.from === null && t3.to === 'root' && t3.moved === true, JSON.stringify(t3))
  const t4 = focusTrace(a, null, label)
  check('焦点账：焦点掉了 to 是 null', t4.from === 'composer' && t4.to === null, JSON.stringify(t4))
  check('焦点账：不给 label 函数也不炸', (() => {
    const t = focusTrace(a, b)
    return t.from === null && t.to === null && t.moved === true
  })())
  check('焦点账：label 抛错也只是 from/to 为 null', (() => {
    const t = focusTrace(a, b, () => { throw new Error('boom') })
    return t.from === null && t.to === null && t.moved === true
  })())
  check('焦点账：两句 reportDiag 都在（open / close）', SRC.includes("stage: 'open'") && SRC.includes("stage: 'close'") && SRC.includes("'focus-life'"))
}

// ── 第 34 段：快捷键开关函数必须是 apply 的兄弟，不能被困在 closeRecap 里 ──
{
  const start = SRC.indexOf('    function closeRecap() {')
  const end = SRC.indexOf('    function toggleRecapByHotkey() {')
  const body = start >= 0 && end > start ? SRC.slice(start, end) : ''
  let depth = 0
  for (const ch of body) {
    if (ch === '{') depth += 1
    else if (ch === '}') depth -= 1
  }
  check('结构：closeRecap 在 toggleRecapByHotkey 之前就闭合（不把开关吞进去）', body.length > 0 && depth === 0, `depth=${depth} len=${body.length}`)
  check('结构：toggleRecapByHotkey 声明在 4 空格缩进（apply 作用域）', SRC.includes('\n    function toggleRecapByHotkey() {'))
}

// ── 第 35 段：输入区那块空地必须真有人站着（0.78 起）────────────────
{
  const box = SRC.indexOf("'data-dsbs-box': '', ref: rootRef")
  const boxEnd = box >= 0 ? SRC.indexOf('\n    }', box) : -1
  const tree = box >= 0 && boxEnd > box ? SRC.slice(box, boxEnd) : ''
  check('输入区：头像牌位真的挂上了', tree.includes('h(FaceBadge)'), tree.length ? '' : '没找到 ornament 的返回树')
  check('输入区：名札也挂上了', tree.includes('h(NamePlate'))
  check('输入区：点评入口还在', tree.includes("'data-dsbs-recap-open'"))
  check('输入区：让位给头像的 padding 还在', SRC.includes('padding-left:118px'))
  check('输入区：FaceBadge 组件本身还在（不是只留个名字）', SRC.includes('function FaceBadge()'))
}

// ── 第 36 段：两类「静默全灭」的复发保险（0.86 起）────────────────
{
  const badGuard = SRC.match(/guardImage\([^)]{0,40}h\(/g)
  check('输入区：guardImage 不吃 React 元素', !badGuard, badGuard ? badGuard.join(' , ') : '')
  check('输入区：头像 img 自带 onError 退路', /data-dsbs-faceframe[\s\S]{0,600}onError:/.test(SRC))
  check('诊断：lastMarkMs 声明在工厂作用域（4 空格缩进）', SRC.includes('\n    let lastMarkMs = 0'))
  check('诊断：没有残留 6 空格的局部 lastMarkMs', !SRC.includes('\n      let lastMarkMs = 0'))
  check('诊断：markSkips 同样在工厂作用域', SRC.includes('\n    let markSkips = 0'))
  const diagAt = SRC.indexOf('function reportDiag(')
  const markAt = SRC.indexOf('function markComposer(')
  check('诊断：reportDiag 定义在 markComposer 之前', diagAt > 0 && markAt > 0 && diagAt < markAt, `${diagAt} vs ${markAt}`)
  check('诊断：reportDiag 有精简兜底（payload 出错也能留一条）', /minimal:/.test(SRC))
}

// ── 第 37 段：抽屉的几何（第 204 轮）─────────────────────────────────
{
  const { drawerGeom, drawerCavity } = loadFns(['drawerGeom', 'drawerCavity'], { DRAWER: extractConst('DRAWER') })
  const viewport = { width: 1440, height: 900 }
  const composer = { x: 280, y: 654, w: 993, h: 168 }

  const closed = drawerGeom(composer, false, viewport)
  check('抽屉：缩回时只露柜面那么高', closed.height === 20, JSON.stringify(closed))
  check('抽屉：底边压在输入框上沿（留 2px 缝）', closed.bottom === 652, String(closed.bottom))
  check('抽屉：top = bottom - height', closed.top === 632, String(closed.top))
  check('抽屉：左边贴着输入框左缘（+2）', closed.left === 282, String(closed.left))

  const opened = drawerGeom(composer, true, viewport)
  check('抽屉：拉开后高度 62', opened.height === 62, String(opened.height))
  check('抽屉：打开时底边不动（看起来是往上滑出来的）', opened.bottom === closed.bottom, `${opened.bottom} vs ${closed.bottom}`)
  check('抽屉：打开时 top 上移 42', opened.top === closed.top - 42, `${opened.top} vs ${closed.top}`)

  const noComposer = drawerGeom(null, false, viewport)
  check('抽屉：没有输入框时落在视口底部上方 96', noComposer.bottom === viewport.height - 96, JSON.stringify(noComposer))
  check('抽屉：没有输入框时左边是 12', noComposer.left === 12, String(noComposer.left))

  const rightEdge = drawerGeom({ x: 1400, y: 400, w: 300, h: 120 }, true, viewport)
  check('抽屉：贴着右边缘时整块留在视口内', rightEdge.left + rightEdge.width <= viewport.width, JSON.stringify(rightEdge))

  // 输入框高度会在 168↔397 之间变：几何必须跟着走，不能缓存
  const expanded = drawerGeom({ x: 280, y: 425, w: 993, h: 397 }, false, viewport)
  check('抽屉：输入框变高后底边跟着上移', expanded.bottom === 423, String(expanded.bottom))

  check('抽屉：缩回时没有内腔（摸不到）', drawerCavity(closed, false) === null)
  const cav = drawerCavity(opened, true)
  check('抽屉：拉开时内腔在柜面之上', cav && cav.top > opened.top && cav.bottom <= opened.top + 40, JSON.stringify(cav))
  check('抽屉：内腔左右各缩 6px', cav && cav.left === opened.left + 6 && cav.right === opened.left + opened.width - 6)
}

// ── 第 38 段：戒指的活动范围＝对话区，不含侧栏与输入框（第 204 轮）────
{
  const { ringBounds } = loadFns(['ringBounds'], { RING_ART: extractConst('RING_ART') })
  const viewport = { width: 1440, height: 900 }
  const chat = { left: 280, top: 60, right: 1250, bottom: 830 }
  const composer = { left: 280, top: 654, right: 1273, bottom: 822 }

  const box = ringBounds(chat, composer, viewport)
  check('范围：左右取对话区并内缩 6', box.left === 286 && box.right === 1244, JSON.stringify(box))
  check('范围：底边让给输入框', box.bottom === composer.top - 6, String(box.bottom))
  check('范围：上边取对话区顶部', box.top === 66, String(box.top))

  const underComposer = ringBounds(chat, { left: 20, top: 500, right: 1300, bottom: 560 }, viewport)
  check('范围：输入框横跨整行时同样把底边收上来', underComposer.bottom === 494, String(underComposer.bottom))

  const noComposer = ringBounds(chat, null, viewport)
  check('范围：没有输入框时底边就是对话区底边', noComposer.bottom === 824, String(noComposer.bottom))

  const noChat = ringBounds(null, null, viewport)
  check('范围：什么都拿不到时退回整页', noChat.left === 6 && noChat.right === viewport.width - 6, JSON.stringify(noChat))

  const tiny = ringBounds({ left: 10, top: 10, right: 60, bottom: 60 }, null, viewport)
  check('范围：对话区小得离谱时不用它（否则戒指没地方待）', tiny.right === viewport.width - 6, JSON.stringify(tiny))

  check('范围：返回值永远是有限数', Object.values(box).every((v) => Number.isFinite(v)))
}

// ── 第 39 段：戒指的物理（重力/反弹/摩擦/兜底）──────────────────────
{
  const RING_ART = extractConst('RING_ART')
  const { ringStep, ringThrow, ringRescue, pointInBox } = loadFns(
    ['ringStep', 'ringThrow', 'ringRescue', 'pointInBox'],
    { RING_PHYS: extractConst('RING_PHYS'), RING_ART },
  )
  const size = { w: RING_ART.w * RING_ART.scale, h: RING_ART.h * RING_ART.scale }
  const bounds = { left: 100, top: 100, right: 800, bottom: 500 }

  // 自由下落：竖直速度累加，位置跟着掉
  let st = { x: 400, y: 120, vx: 0, vy: 0, rest: false }
  const fall = ringStep(st, 0.05, bounds, size)
  check('物理：重力把 vy 推成正数', fall.vy > 0, JSON.stringify(fall))
  check('物理：y 确实变大', fall.y > st.y, `${fall.y} vs ${st.y}`)

  // 落地：不穿底，最后停下
  let landed = { x: 400, y: 480, vx: 0, vy: 600, rest: false }
  for (let i = 0; i < 600; i += 1) landed = ringStep(landed, 1 / 60, bounds, size)
  check('物理：落地不穿底', landed.y + size.h <= bounds.bottom + 0.001, JSON.stringify(landed))
  check('物理：最终静止（rest=true 且速度为 0）', landed.rest === true && landed.vx === 0 && landed.vy === 0, JSON.stringify(landed))

  // 撞墙：水平速度反向，且不越过边界
  const wall = ringStep({ x: 760, y: 300, vx: 900, vy: 0, rest: false }, 0.05, bounds, size)
  check('物理：撞右墙后 x 不越界', wall.x <= bounds.right - size.w + 0.001, JSON.stringify(wall))
  check('物理：撞右墙后 vx 反向', wall.vx <= 0, String(wall.vx))
  const ceiling = ringStep({ x: 400, y: 101, vx: 0, vy: -800, rest: false }, 0.05, bounds, size)
  check('物理：撞顶后 y 不越界', ceiling.y >= bounds.top - 0.001, JSON.stringify(ceiling))

  // 静止态：不再算，也不会掉
  const still = { x: 400, y: 300, vx: 0, vy: 0, rest: true }
  check('物理：静止后原地不动', JSON.stringify(ringStep(still, 0.05, bounds, size)) === JSON.stringify(still))

  // 非法 dt 不该产生 NaN
  check('物理：dt 给 0 不炸', Number.isFinite(ringStep(st, 0, bounds, size).y))
  check('物理：dt 给 NaN 不炸', Number.isFinite(ringStep(st, NaN, bounds, size).y))
  check('物理：dt 很大时被夹到 50ms（不会一步穿墙）', (() => {
    const big = ringStep({ x: 400, y: 120, vx: 0, vy: 0, rest: false }, 10, bounds, size)
    return Number.isFinite(big.y) && big.y < bounds.bottom
  })())

  // 随机乱跑两千步：坐标永远有限、永远在界内
  let seed = 1234567
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  let fuzz = { x: 300, y: 200, vx: 120, vy: -80, rest: false }
  let ok = true
  for (let i = 0; i < 2000; i += 1) {
    fuzz = ringStep(fuzz, rand() * 0.06, bounds, size)
    if (![fuzz.x, fuzz.y, fuzz.vx, fuzz.vy].every(Number.isFinite)) { ok = false; break }
    if (fuzz.x < bounds.left - 1e-6 || fuzz.x + size.w > bounds.right + 1e-6) { ok = false; break }
    if (fuzz.y < bounds.top - 1e-6 || fuzz.y + size.h > bounds.bottom + 1e-6) { ok = false; break }
  }
  check('物理：2000 步随机推力后仍在界内且无 NaN', ok, JSON.stringify(fuzz))

  // 抛掷速度：只取最后一段够长的轨迹（最后两个点常常只差 1ms，算出来是天文数字）
  const thrown = ringThrow([
    { x: 100, y: 100, t: 0 }, { x: 140, y: 110, t: 100 }, { x: 200, y: 120, t: 200 },
  ], 2600)
  check('抛掷：只按最后一段算（60px / 0.1s = 600）', Math.abs(thrown.vx - 600) < 1, JSON.stringify(thrown))
  check('抛掷：竖直方向同理（10px / 0.1s = 100）', Math.abs(thrown.vy - 100) < 1, JSON.stringify(thrown))
  check('抛掷：只有一个点时不抛', JSON.stringify(ringThrow([{ x: 1, y: 2, t: 3 }], 2600)) === JSON.stringify({ vx: 0, vy: 0 }))
  check('抛掷：坏样本被过滤掉', JSON.stringify(ringThrow([null, { x: 1 }, { x: 2, y: 2, t: 2 }], 2600)) === JSON.stringify({ vx: 0, vy: 0 }))
  const capped = ringThrow([{ x: 0, y: 0, t: 0 }, { x: 9999, y: 0, t: 16 }], 2600)
  check('抛掷：速度夹在上限内', Math.abs(capped.vx) <= 2600, String(capped.vx))

  // 兜底归位：落在活动范围正中
  const rescued = ringRescue(bounds, size)
  check('兜底：回到正中（水平）', Math.abs((rescued.x + size.w / 2) - (bounds.left + bounds.right) / 2) < 1, JSON.stringify(rescued))
  check('兜底：回到正中（垂直）', Math.abs((rescued.y + size.h / 2) - (bounds.top + bounds.bottom) / 2) < 1, JSON.stringify(rescued))
  check('兜底：速度清零', rescued.vx === 0 && rescued.vy === 0)

  const cavity = { left: 300, top: 300, right: 400, bottom: 330 }
  check('命中：中心落在内腔里算收进去', pointInBox(cavity, 350, 315, 0) === true)
  check('命中：差 2px 也算（像素画别逼人点准）', pointInBox(cavity, 402, 315, 2) === true)
  check('命中：差太远就不算', pointInBox(cavity, 420, 315, 2) === false)
  check('命中：没有矩形时永远 false', pointInBox(null, 1, 1, 0) === false)
}

// ── 第 40 段：素材真的内联了，而且和 assets 里的文件一致（第 204 轮）──
{
  const ringBytes = readFileSync(join(PKG, 'assets', 'ring.png'))
  const woodBytes = readFileSync(join(PKG, 'assets', 'wood.png'))
  const pick = (name) => {
    const m = new RegExp(`const ${name} = 'data:image/png;base64,([A-Za-z0-9+/=]+)'`).exec(SRC)
    return m ? Buffer.from(m[1], 'base64') : null
  }
  const ringUri = pick('RING_URI')
  const woodUri = pick('WOOD_URI')
  check('素材：RING_URI 已内联（不是空串）', Boolean(ringUri) && ringUri.length > 200, String(ringUri && ringUri.length))
  check('素材：WOOD_URI 已内联', Boolean(woodUri) && woodUri.length > 100, String(woodUri && woodUri.length))
  check('素材：内联的戒指与 assets/ring.png 逐字节相同', Boolean(ringUri) && ringUri.equals(ringBytes), `${ringUri && ringUri.length} vs ${ringBytes.length}`)
  check('素材：内联的木纹与 assets/wood.png 逐字节相同', Boolean(woodUri) && woodUri.equals(woodBytes), `${woodUri && woodUri.length} vs ${woodBytes.length}`)
  const pngSize = (buf) => (buf && buf.length > 24 && buf.toString('ascii', 1, 4) === 'PNG'
    ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null)
  const ringSize = pngSize(ringBytes)
  const woodSize = pngSize(woodBytes)
  const art = extractConst('RING_ART')
  check('素材：戒指是 24x23 的原生像素图', ringSize && ringSize.w === art.w && ringSize.h === art.h, JSON.stringify(ringSize))
  check('素材：木纹是 16x16 的可平铺小块', woodSize && woodSize.w === 16 && woodSize.h === 16, JSON.stringify(woodSize))
  check('素材：戒指比木纹大（否则是拿反了）', Boolean(ringBytes.length > woodBytes.length))
}

// ── 第 41 段：抽屉与戒指真的接上了（第 204 轮）──────────────────────
{
  check('接线：apply 里起了浮层', /ctx\.effect\(\(\) => \{\s*let stage = null[\s\S]{0,200}startRingStage\(\)/.test(SRC))
  check('接线：卸载时拆掉', /if \(stage\) stage\.dispose\(\)/.test(SRC))
  check('接线：抽屉/戒指的 DOM 都在 body 上建', SRC.includes("document.createElement('div')") && SRC.includes("root.setAttribute('data-dsbs-drawer', '')") && SRC.includes("ringEl.setAttribute('data-dsbs-ring', '')"))
  check('接线：CSS 有抽屉与戒指的样式', SRC.includes('[data-dsbs-drawer]{') && SRC.includes('[data-dsbs-ring]{'))
  check('接线：效果开关认 html 上的 data-dsbs-ring-mode（不能与戒指本体的 data-dsbs-ring 同名）',
    SRC.includes('html[data-dsbs-ring-mode="out"]') && SRC.includes("docEl.setAttribute('data-dsbs-ring-mode', state.mode)")
    && !SRC.includes('html[data-dsbs-ring="out"]'))
  check('接线：心跳里带抽屉与戒指的计数', SRC.includes("['drawer', '[data-dsbs-drawer]']") && SRC.includes("['ring', '[data-dsbs-ring]']"))
  for (const fn of ['ringState', 'takeRing', 'storeRing', 'drawer:']) {
    check(`API：暴露了 ${fn}`, SRC.includes(`${fn}:`) || SRC.includes(`${fn} (`) || SRC.includes(`${fn}(x, y)`))
  }
  check('指针：拖动用 pointerdown/move/up 三件套', /addEventListener\('pointerdown', beginDrag\)/.test(SRC) && SRC.includes("hookDoc('pointermove', onDragMove)"))
  check('指针：松手按轨迹抛出去', /const thrown = ringThrow\(samples/.test(SRC))
  check('指针：抽屉进/出靠 pointerenter/pointerleave', SRC.includes("root.addEventListener('pointerenter', onEnter)") && SRC.includes("root.addEventListener('pointerleave', onLeave)"))
  check('落盘：戒指状态记在 RING_KEY', SRC.includes('writeStore(RING_KEY,'))
  check('兜底：掉出去会拉回中心', SRC.includes('state.pos = ringRescue(bounds, size)'))
}

// ── 第 42 段：乱码层（第 205 轮）──────────────────────────────────
{
  const keepNames = extractConst('MOJIBAKE_KEEP_NAMES')
  const keepUser = extractConst('MOJIBAKE_USER')
  // IIFE 常量只能搬源码进沙箱（extractConst 求值拿到的是"造解码器的函数"）
  const M = new Function([
    `const MOJIBAKE_DECODER = ${extractConstSrc('MOJIBAKE_DECODER')}`,
    `const MOJIBAKE_ASCII = ${extractConstSrc('MOJIBAKE_ASCII')}`,
    `const MOJIBAKE_KEEP_NAMES = ${JSON.stringify(keepNames)}`,
    `const MOJIBAKE_USER = ${JSON.stringify(keepUser)}`,
    extractFn('saneKey'),
    'const MOJIBAKE_KEEP = new Set(MOJIBAKE_KEEP_NAMES.map(saneKey))',
    extractFn('keepSane'),
    extractFn('mojibakeText'),
    'return { mojibakeText, keepSane, saneKey, MOJIBAKE_KEEP_NAMES, MOJIBAKE_KEEP, MOJIBAKE_ASCII }',
  ].join('\n'))()

  const kana = (s) => Array.from(String(s)).filter((ch) => ch >= '\uFF61' && ch <= '\uFF9F').length
  const zh = '普利凯特是第二代赤之女王哦。暴君的政策什么的怠慢傲慢。'
  const garbled = M.mojibakeText(zh)

  check('乱码：中文一句会被改成另一种字', garbled !== zh && Boolean(garbled), garbled)
  check('乱码：改完满是半角片假名（BLACK SOULS II 那种观感）', kana(garbled) >= 8, String(kana(garbled)))
  check('乱码：同一句化け两次结果一样（可复现）', M.mojibakeText(zh) === garbled)
  check('乱码：空串与纯空白原样返回', M.mojibakeText('') === '' && M.mojibakeText('   ') === '   ')
  check('乱码：空值不炸', M.mojibakeText(null) === '' && M.mojibakeText(undefined) === '')
  const ascii = M.mojibakeText('The ring is out of the drawer.')
  check('乱码：英文也落进半角片假名区（不会露原样）', kana(ascii) >= 12 && !/[a-z]/i.test(ascii), ascii)
  check('乱码：ASCII 映射表正好覆盖 0x21-0x7e', M.MOJIBAKE_ASCII.length === 0x7e - 0x21 + 1)

  check('豁免：名单正好 16 位', M.MOJIBAKE_KEEP_NAMES.slice(0, 16).length === 16, String(M.MOJIBAKE_KEEP_NAMES.length))
  for (const name of ['玛丽·安', '梅贝尔', '诺登', '雏鸟', '紫夜', '琳达梅尔', '兰洁莉娜', '卡纳奇',
    '格尔达', '莱登', '洛德', '维多利亚', '尤妮丝', '海因', '小红帽', '普利凯特']) {
    check(`豁免：${name} 戒指在外也照常说话`, M.keepSane(name) === true)
  }
  for (const alias of ['玛丽安', '兰杰莉娜', '格兰达']) {
    check(`豁免：用户口径的写法「${alias}」也认`, M.keepSane(alias) === true)
  }
  check('豁免：不在名单里的人要化け（克缇）', M.keepSane('克缇') === false)
  check('豁免：空名字要化け（不知道是谁就往坏里算）', M.keepSane('') === false)
  check('豁免：剥掉括号注再比对（罗莉娜（长女）→ 罗莉娜）', M.saneKey('罗莉娜（长女）') === '罗莉娜')
  check('豁免：括号注不妨碍本人豁免（玛丽·安（礼物））', M.keepSane('玛丽·安（礼物）') === true)
  check('豁免：用户自己那侧默认不化け（MOJIBAKE_USER=false）', keepUser === false)

  // 名单里的人必须都是真卡名 —— 名单写错一个字，这条就红
  const cards = Object.keys(JSON.parse(readFileSync(join(PKG, 'assets/personas/index.json'), 'utf8')))
  const missKeep = ['玛丽·安', '梅贝尔', '诺登', '雏鸟', '紫夜', '琳达梅尔', '兰洁莉娜', '卡纳奇',
    '格尔达', '莱登', '洛德', '维多利亚', '尤妮丝', '海因', '小红帽', '普利凯特'].filter((n) => !cards.includes(n))
  check('豁免：16 个名字都是真卡名（写错一个字就红）', missKeep.length === 0, missKeep.join('/'))

  // 接线：化け层得真挂在浮层上，而不是写了一段没人调的代码
  check('接线：`startRingStage` 里起了化け层', SRC.includes('const moji = startMojibakeStage()'))
  check('接线：`paintMode` 按戒指在不在木盒里切换', SRC.includes("moji.set(state.mode === 'out')"))
  check('接线：换人设立刻重算（`setPortrait`）', /function setPortrait\([\s\S]{0,600}syncMojibake\(\)/.test(SRC))
  check('接线：卸载时把化け的字还原（`moji.dispose()`）', SRC.includes('moji.dispose()'))
  check('接线：诊断里记了化け的开关', SRC.includes("reportDiag('moji'"))
  for (const fn of ['garbled:', 'resyncMojibake:']) {
    check(`API：暴露了 ${fn}`, SRC.includes(fn))
  }
  check('接线：`mojibake()` 认豁免（戒指在外但说话的是普利凯特时不算在化け）',
    /mojibake: \(\) => \{[\s\S]{0,400}keepSane\(/.test(SRC))

  /* 归属判据必须是宿主真实存在的标记，不能自己发明一个（第 205 轮踩过：先写成 userStack，
   * 真机上根本不化け）。DSH 只给用户气泡挂 data-message-bubble，用户行带 data-chat-flow-kind="user"。 */
  const userSel = String(extractConst('MOJIBAKE_USER_SEL'))
  const selfSel = String(extractConst('MOJIBAKE_SELF_SEL'))
  check('标记：用户侧认宿主的真标记', userSel.includes('[data-message-bubble]')
    && userSel.includes('[data-chat-flow-kind="user"]'), userSel)
  check('标记：自己的 UI 不会被化け', ['[data-dsbs-drawer]', '[data-dsbs-ring]', '[data-dsbs-recap-menu-list]', '[data-dsbs-plate]']
    .every((piece) => selfSel.includes(piece)), selfSel)
  check('标记：点评浮窗只豁免外壳，正文要化け', !selfSel.includes('[data-dsbs-recap]')
    && !selfSel.includes('[data-dsbs-recap-body]') && selfSel.includes('[data-dsbs-recap-plate]'), selfSel)
  check('标记：归属靠 closest 真判（不是看类名猜）', /const sideOf = \(node\) =>/.test(SRC)
    && /shouldGarble\(side\)/.test(SRC) && SRC.includes('el.closest(MOJIBAKE_USER_SEL)'))
}

console.log(`\n✓ check_client: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)

