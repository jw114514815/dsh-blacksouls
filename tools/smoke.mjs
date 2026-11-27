/**
 * 回归脚本：不启动 DSH，用假 ctx 跑 Host 半区，逐条派发端口请求并断言。
 *
 *   node tools/smoke.mjs          # 只跑检查
 *   node tools/smoke.mjs -v       # 打印每条请求
 *
 * 覆盖：路由注册形状、状态快照、皮肤/头像写入、来源登记与注销、
 *       错误信封（405/415/413/422/409）、素材与头像白名单、路径穿越。
 */
import { EventEmitter } from 'node:events'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pkgDir = join(here, '..')
const verbose = process.argv.includes('-v')

// 状态文件隔离：默认写到系统临时目录，别把真实选择覆盖掉。
process.env.DSBS_STATE_FILE = process.env.DSBS_STATE_FILE || join(tmpdir(), `dsbs-smoke-${process.pid}.json`)

// 字体端口用的假 ttf（8 字节，只验证读盘与响应头，不验证字形）
const FONT_FIXTURE = join(tmpdir(), `dsbs-smoke-font-${process.pid}.ttf`)
await writeFile(FONT_FIXTURE, Buffer.from([0x00, 0x01, 0x00, 0x00, 0xde, 0xad, 0xbe, 0xef]))

/* 假 llm：够验证点评端口的三条路径（正常 / 空回复 / 无模型） */
let fakeLlmReply = '这段对话在给插件补点评浮窗。'
let fakeLlmLastSystem = ''
let fakeLlmProviders = [{ id: 'fake-provider', name: 'Fake' }]
const fakeLlm = {
  listProviders() { return fakeLlmProviders },
  async listModels(provider) { return provider === 'fake-provider' ? [{ id: 'fake-model' }] : [] },
  async *stream(options) {
    if (!options || !options.model) throw new Error('missing model')
    fakeLlmLastSystem = options.system || ''
    if (fakeLlmReply) yield { type: 'text-delta', text: fakeLlmReply }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

/* ── 假 ctx ───────────────────────────────────────────────────────────── */
const registered = []
const effects = []
const promptSections = []
const fakeCtx = {
  effect(fn, label) {
    effects.push(label)
    const dispose = fn()
    registered.push({ label, dispose })
    return dispose
  },
  get(key) {
    if (key === 'systemPrompt') {
      return {
        section(definition) {
          promptSections.push(definition)
          return () => {
            const index = promptSections.indexOf(definition)
            if (index >= 0) promptSections.splice(index, 1)
          }
        },
      }
    }
    if (key === 'llm') return fakeLlm
    if (key !== 'webServer') return undefined
    return {
      register(route) {
        if (registered.some((entry) => entry.route && entry.route.path === route.path && entry.route.kind === route.kind)) {
          throw new Error(`duplicate route ${route.kind}:${route.path}`)
        }
        registered.push({ route })
        return () => {
          const index = registered.findIndex((entry) => entry.route === route)
          if (index >= 0) registered.splice(index, 1)
        }
      },
    }
  },
}

/* ── 请求派发 ─────────────────────────────────────────────────────────── */
function findRoute(rawUrl) {
  const path = new URL(rawUrl, 'http://localhost').pathname
  const matches = registered.filter((entry) => entry.route)
  const exact = matches.find((entry) => entry.route.kind === 'exact' && entry.route.path === path)
  if (exact) return exact.route
  const prefixes = matches
    .filter((entry) => entry.route.kind === 'prefix' && path.startsWith(entry.route.path))
    .sort((a, b) => b.route.path.length - a.route.path.length)
  return prefixes[0] ? prefixes[0].route : null
}

async function call(method, rawUrl, body, extraHeaders) {
  const route = findRoute(rawUrl)
  if (!route) return { status: 404, headers: {}, body: 'no route' }

  const req = new EventEmitter()
  req.method = method
  req.url = rawUrl
  req.headers = { 'content-type': 'application/json', ...(extraHeaders || {}) }
  req.destroy = () => {}

  let status = 0
  let headers = {}
  let chunks = []
  const res = {
    writeHead(code, hdrs) { status = code; headers = hdrs || {} },
    end(payload) { if (payload) chunks.push(Buffer.from(payload)) },
  }

  const pending = Promise.resolve(route.handler(req, res))
  if (body !== undefined) {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    req.emit('data', Buffer.from(text, 'utf8'))
  }
  req.emit('end')
  await pending

  const buffer = Buffer.concat(chunks)
  let parsed = buffer.toString('utf8')
  if (String(headers['content-type'] || '').includes('json')) {
    try { parsed = JSON.parse(parsed) } catch { /* 保持原文 */ }
  }
  if (verbose) {
    console.log(`${method} ${rawUrl} → ${status} ${headers['content-type'] || ''}`)
  }
  return { status, headers, body: parsed }
}

/** 变更类请求：默认带 x-dsbs-client（模拟插件自己的页面）。 */
function mutate(method, rawUrl, body, extraHeaders) {
  return call(method, rawUrl, body, { 'x-dsbs-client': 'dsh-blacksouls', ...(extraHeaders || {}) })
}

/* ── 断言 ─────────────────────────────────────────────────────────────── */
let failed = 0
let passed = 0
function check(name, condition, detail) {
  if (condition) { passed += 1; return }
  failed += 1
  console.error(`✗ ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`)
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected })
}

/* ── 跑起来 ───────────────────────────────────────────────────────────── */
const diagLib = await import(pathToFileURL(join(pkgDir, 'lib', 'diag.js')).href)
const reportLib = await import(pathToFileURL(join(pkgDir, 'lib', 'report.js')).href)
const mod = await import(pathToFileURL(join(pkgDir, 'index.js')).href)
check('导出 inject 含 webServer', Array.isArray(mod.inject) && mod.inject.includes('webServer'), mod.inject)
check('导出 apply 是函数', typeof mod.apply === 'function')

mod.apply(fakeCtx, { skin: 'ashen', showSkins: false, debug: false, fontFile: FONT_FIXTURE, fontFamily: 'Smoke Face' })

const routePaths = registered.filter((entry) => entry.route).map((entry) => `${entry.route.kind}:${entry.route.path}`)
if (verbose) console.log('routes:', routePaths)
for (const path of [
  'exact:/dsh-blacksouls/config',
  'prefix:/dsh-blacksouls/a',
  'prefix:/dsh-blacksouls/faces',
  'exact:/dsh-blacksouls/api/v1/routes',
  'exact:/dsh-blacksouls/api/v1/state',
  'exact:/dsh-blacksouls/api/v1/health',
  'exact:/dsh-blacksouls/api/v1/personas',
  'exact:/dsh-blacksouls/api/v1/skin',
  'exact:/dsh-blacksouls/api/v1/portrait',
  'prefix:/dsh-blacksouls/api/v1/sources',
  'exact:/dsh-blacksouls/api/v1/font',
]) {
  check(`路由存在 ${path}`, routePaths.includes(path), routePaths)
}

/* 设置快照 */
const config = await call('GET', '/dsh-blacksouls/config')
check('config 200', config.status === 200, config.status)
eq('config 皮肤取自 patch', config.body.skin, 'ashen')
eq('config showSkins 取自 patch', config.body.showSkins, false)
check('config 有版本号', typeof config.body.version === 'string' && config.body.version.length > 0)

/* 端口自描述 */
const routesDoc = await call('GET', '/dsh-blacksouls/api/v1/routes')
check('routes 200', routesDoc.status === 200, routesDoc.status)
check('routes 列出 state/portrait/sources', ['state', 'portrait', 'sources'].every((name) =>
  JSON.stringify(routesDoc.body.routes).includes(`/api/v1/${name}`)), routesDoc.body && routesDoc.body.routes)

/* 状态写入：皮肤 */
const skinOk = await mutate('POST', '/dsh-blacksouls/api/v1/skin', { id: 'souls' })
check('POST skin 200', skinOk.status === 200, skinOk.status)
eq('POST skin 生效', skinOk.body.skin, 'souls')
const skinBad = await mutate('POST', '/dsh-blacksouls/api/v1/skin', { id: 'nope' })
eq('POST 未知皮肤 422', skinBad.status, 422)
eq('422 错误码', skinBad.body.error.code, 'unknown_skin')
const skinMethod = await call('GET', '/dsh-blacksouls/api/v1/skin')
eq('GET skin 405', skinMethod.status, 405)
check('405 带 allow 头', String(skinMethod.headers.allow || '').includes('POST'), skinMethod.headers)

/* 状态写入：头像 */
const portraitOk = await mutate('POST', '/dsh-blacksouls/api/v1/portrait', { id: 'g010' })
check('POST portrait 200', portraitOk.status === 200, portraitOk.status)
eq('portrait 生效', portraitOk.body.portrait, 'g010')
const portraitBad = await mutate('POST', '/dsh-blacksouls/api/v1/portrait', { id: '../../etc/passwd' })
eq('非法头像 id 422', portraitBad.status, 422)

/* 外部来源登记 */
const srcOk = await mutate('POST', '/dsh-blacksouls/api/v1/sources', { id: 'persona', label: '人设推断', count: 3 })
check('POST sources 200', srcOk.status === 200, srcOk.status)
eq('来源 label', srcOk.body.source.label, '人设推断')
const srcList = await call('GET', '/dsh-blacksouls/api/v1/sources')
check('GET sources 含新来源', srcList.body.sources.some((s) => s.id === 'persona'), srcList.body)
const srcReserved = await mutate('POST', '/dsh-blacksouls/api/v1/sources', { id: 'cast' })
eq('内置分组名 409', srcReserved.status, 409)
const srcBadId = await mutate('POST', '/dsh-blacksouls/api/v1/sources', { id: 'has space' })
eq('非法来源 id 422', srcBadId.status, 422)
const srcDel = await mutate('DELETE', '/dsh-blacksouls/api/v1/sources/persona')
check('DELETE sources 200', srcDel.status === 200, srcDel.status)
const srcGone = await call('GET', '/dsh-blacksouls/api/v1/sources')
check('删除后不再出现', !srcGone.body.sources.some((s) => s.id === 'persona'), srcGone.body)

// —— C1：变更请求必须来自插件自己的页面 ——
const noSkin = await call('POST', '/dsh-blacksouls/api/v1/skin', { id: 'candle' })
check('无自定义头 POST skin → 403', noSkin.status === 403, noSkin.status)
check('403 错误码 forbidden_client', !!(noSkin.body && noSkin.body.error && noSkin.body.error.code === 'forbidden_client'), noSkin.body)

const badSite = await mutate('POST', '/dsh-blacksouls/api/v1/skin', { id: 'candle' }, { 'sec-fetch-site': 'cross-site' })
check('sec-fetch-site 跨站 → 403', badSite.status === 403, badSite.status)

const badOrigin = await mutate('POST', '/dsh-blacksouls/api/v1/portrait', { id: 'b0' }, { origin: 'http://evil.example' })
check('origin 不同源 → 403', badOrigin.status === 403, badOrigin.status)

const noDel = await call('DELETE', '/dsh-blacksouls/api/v1/sources/persona')
check('无自定义头 DELETE sources → 403', noDel.status === 403, noDel.status)

const personasRes = await call('GET', '/dsh-blacksouls/api/v1/personas')
check('personas 200', personasRes.status === 200, personasRes.status)
check('personas 至少 10 张', Boolean(personasRes.body && personasRes.body.count >= 10), personasRes.body && personasRes.body.count)
check(
  'personas 卡带 name/title/confidence',
  Boolean(personasRes.body && personasRes.body.cards && personasRes.body.cards.every((card) =>
    typeof card.name === 'string' && typeof card.title === 'string' && typeof card.confidence === 'string')),
  personasRes.body && personasRes.body.cards && personasRes.body.cards[0],
)

const personasFiltered = await call('GET', '/dsh-blacksouls/api/v1/personas?name=%E7%88%B1%E4%B8%BD%E4%B8%9D%C2%B7%E5%88%A9%E5%BE%B7%E5%B0%94')
check('personas ?name= 过滤到 1 张', Boolean(personasFiltered.body && personasFiltered.body.count === 1), personasFiltered.body && personasFiltered.body.count)

const personasUnknown = await call('GET', '/dsh-blacksouls/api/v1/personas?name=nobody-here')
check('personas 未知名字 404', personasUnknown.status === 404, personasUnknown.status)

const healthRes = await call('GET', '/dsh-blacksouls/api/v1/health')
check('health 200', healthRes.status === 200, healthRes.status)
check('health ok=true', Boolean(healthRes.body && healthRes.body.ok), healthRes.body && healthRes.body.ok)
check(
  'health 报出人数/人设/台词',
  Boolean(healthRes.body && healthRes.body.faces && healthRes.body.faces.unique > 0
    && healthRes.body.personas && healthRes.body.personas.cards > 0
    && healthRes.body.lines && typeof healthRes.body.lines.totalLines === 'number'),
  healthRes.body && { faces: healthRes.body.faces, personas: healthRes.body.personas, lines: healthRes.body.lines },
)
const diagRes = await call('GET', '/dsh-blacksouls/api/v1/diag?tail=3')
check('diag 最近 3 条 200', diagRes.status === 200 && Array.isArray(diagRes.body.entries), diagRes.body)
check('diag tail 生效', diagRes.body.count <= 3 && diagRes.body.tail === 3, diagRes.body.tail)
check('diag 条目带 at/tag', diagRes.body.entries.every((e) => typeof e.at === 'string' && typeof e.tag === 'string'))
const diagBig = await call('GET', '/dsh-blacksouls/api/v1/diag?tail=9999')
check('diag tail 上限 200', diagBig.body.tail === 200, diagBig.body.tail)
const diagFiltered = await call('GET', '/dsh-blacksouls/api/v1/diag?tail=5&tag=no-such-tag-xyz')
check('diag 按 tag 过滤', diagFiltered.body.count === 0 && diagFiltered.body.tag === 'no-such-tag-xyz', diagFiltered.body)
const diagPut = await call('PUT', '/dsh-blacksouls/api/v1/diag')
check('diag 405 列出 GET/POST', diagPut.status === 405 && String(diagPut.headers.allow || '').includes('GET'), diagPut.headers)

check('health 报出页面心跳状态', (() => {
  const page = healthRes.body && healthRes.body.page
  if (!page) return false
  const okShape = typeof page.stale === 'boolean'
    && (page.ageMs === null || typeof page.ageMs === 'number')
    && typeof page.version === 'string'
  // 没有心跳记录时应当 stale=true（没人告诉我们页面活着）
  return okShape && (page.beat === null || page.beat > 0)
})(), healthRes.body && healthRes.body.page)
check('health 报出诊断 tag 分布', Boolean(healthRes.body && healthRes.body.diag
  && healthRes.body.diag.tags && typeof healthRes.body.diag.tags === 'object'
  && !Array.isArray(healthRes.body.diag.tags)),
healthRes.body && healthRes.body.diag)
check('health 报出泄漏计数', Boolean(healthRes.body && healthRes.body.diag
  && typeof healthRes.body.diag.leaks === 'number' && healthRes.body.diag.leaks >= 0),
healthRes.body && healthRes.body.diag)
check('health 报 uptime', Boolean(healthRes.body && typeof healthRes.body.uptimeMs === 'number' && healthRes.body.uptimeMs >= 0), healthRes.body && healthRes.body.uptimeMs)

/* 回归汇总的判定（lib/report.js）：崩溃与断言失败必须分开 */
const { classify, reasonText, summarize, summaryText } = reportLib
eq('report 判定：正常通过', classify({ parsed: true, failed: 0, status: 0 }), 'ok')
eq('report 判定：有失败断言', classify({ parsed: true, failed: 2, status: 1 }), 'failed')
eq('report 判定：0 failed 但非零退出＝崩溃', classify({ parsed: true, failed: 0, status: 1 }), 'crashed')
eq('report 判定：没解析到统计且非零退出＝崩溃', classify({ parsed: false, failed: 0, status: 1 }), 'crashed')
eq('report 判定：退 0 但输出不合约定＝unparsed', classify({ parsed: false, failed: 0, status: 0 }), 'unparsed')
check('report 崩溃说明带退出码', reasonText({ verdict: 'crashed', status: 3, failed: 0 }).includes('退出码 3'),
  reasonText({ verdict: 'crashed', status: 3, failed: 0 }))
check('report 通过时不写说明', reasonText({ verdict: 'ok', status: 0, failed: 0 }) === '', reasonText({ verdict: 'ok', status: 0, failed: 0 }))

const mixed = summarize([
  { title: 'Host 端口', passed: 10, failed: 0, verdict: 'ok' },
  { title: '数据一致性', passed: 0, failed: 0, verdict: 'crashed' },
  { title: '浏览器半区', passed: 3, failed: 2, verdict: 'failed' },
])
check('report 汇总：不合并不等于通过', mixed.ok === false, mixed.ok)
eq('report 汇总：崩溃名单', mixed.crashed.join(','), '数据一致性')
eq('report 汇总：失败名单', mixed.failedTitles.join(','), '浏览器半区')
eq('report 汇总：总数仍是各套之和', String(mixed.passed) + '/' + String(mixed.failed), '13/2')
check('report 合计行点出崩溃', summaryText(mixed).includes('崩溃 1 个子脚本'), summaryText(mixed))
check('report 合计行点出断言失败', summaryText(mixed).includes('断言失败 1 个'), summaryText(mixed))
check('report 全绿时合计行干净', summaryText(summarize([{ title: 'x', passed: 1, failed: 0, verdict: 'ok' }])) === '✓ 合计 1 passed, 0 failed',
  summaryText(summarize([{ title: 'x', passed: 1, failed: 0, verdict: 'ok' }])))

const okState = await call('GET', '/dsh-blacksouls/api/v1/state')
check('GET 不受守卫影响', okState.status === 200, okState.status)

/* 媒体白名单 */
const frame = await call('GET', '/dsh-blacksouls/a/frame.png')
check('素材 frame.png 200', frame.status === 200, frame.status)
const traversal = await call('GET', '/dsh-blacksouls/a/../index.js')
eq('素材穿越 404', traversal.status, 404)
const facePng = await call('GET', '/dsh-blacksouls/faces/g001.png')
check('头像 png 200', facePng.status === 200, facePng.status)
const manifest = await call('GET', '/dsh-blacksouls/faces/manifest.json')
check('头像清单 200', manifest.status === 200, manifest.status)
check('清单有 portraits', Array.isArray(manifest.body.portraits), typeof manifest.body)

/* 请求体守卫 */
const wrongType = await (async () => {
  const route = findRoute('/dsh-blacksouls/api/v1/skin')
  const req = new EventEmitter()
  req.method = 'POST'
  req.url = '/dsh-blacksouls/api/v1/skin'
  req.headers = { 'content-type': 'text/plain', 'x-dsbs-client': 'dsh-blacksouls' }
  req.destroy = () => {}
  let status = 0
  const res = { writeHead(code) { status = code }, end() {} }
  const pending = Promise.resolve(route.handler(req, res))
  req.emit('end')
  await pending
  return status
})()
eq('非 JSON 请求体 415', wrongType, 415)

const badJson = await mutate('POST', '/dsh-blacksouls/api/v1/skin', '{oops')
eq('坏 JSON 400', badJson.status, 400)

/* ── 客户端契约（静态检查） ──────────────────────────────────────────────
 * 浏览器半区跑不进 Node，这里用文本断言守住"对外接口别被改名删掉"。
 * 只查关键字，不改行为；改名就是破坏性变更，必须换 apiVersion。 */
{
  const clientSrc = await readFile(join(pkgDir, 'client.js'), 'utf8')
  const must = [
    'const API_VERSION = 1',
    'const VERSION = ',
    'window.dshBlackSouls = api',
    'registerSource',
    'unregisterSource',
    'function availableSkins',
    'function markComposer',
    'function markSidebars',
    'setPanes',
    'data-sidebar-right-panel',
    'function perFrame',
    'prefers-reduced-motion',
    'data-dsbs-composer',
    'data-dsbs-pane',
    'data-dsbs-picker-cell',
    // 旁注浮窗（0.17 起）的骨架不得被误删
    'data-dsbs-recap-open',
    'data-dsbs-recap-menu-btn',
  'data-dsbs-recap-menu-persona',
    'data-dsbs-recap-grip',
    'data-dsbs-recap-body', 'data-dsbs-recap-narrow',
    'function createDocHooks', 'function listenerCount', 'function recapKeyAction', 'function gripStep', 'function recapHotkeyMatches', 'function focusTrace', "'focus-life'", 'toggleRecapByHotkey', 'data-dsbs-recap-menu-hint', 'function recapFocusPlan', 'data-dsbs-recap-stop', 'function refBadgeAttrs', 'data-dsbs-picker-ref', 'function refOnlyItems', 'function repairSummary', 'function paintProbe', 'recapSystemText',, "'ornament-error'", "'console-error'", 'lastMarkMs',, 'data-dsbs-picker-repair', "'face.repair'", 'function refOnlyTitle', 'function pickerLayout', 'function pickerLayoutChanged', 'function pickerFocusIndex', 'pickerResizeHandler', "'picker-resize'", 'function recapScrollEdges', 'function pickerTypeaheadIndex', 'data-dsbs-picker-typeahead', 'data-name', 'data-dsbs-recap-scroll', 'scrollbar-gutter', '--dsbs-cell-min', 'data-dsbs-picker-density', 'data-dsbs-picker-refonly', 'refsOrphans', 'function focusPolicy', 'function focusDescriptor', 'recapReturnFocus', 'function stopIdOf', 'function rectOf', 'focusLogCount', 'function clampRecapBox', 'dropWinResize', 'function displayName', 'function resolvePortraitId',, 'function versionSkew', 'data-dsbs-skew', 'function leakCheck',
    'const unhookDoc',
    'RECAP_SCHEMA',
    'recapAbort',
    'data-dsbs-hint', 'data-dsbs-picker-narrow',
    '[data-dsbs-chat] kbd{',
    'input[type="checkbox"]:checked::after',
    '[data-dsbs-chat] img{',
    'overflow-wrap:anywhere;',
    'function watchBody', 'let personaMeta', 'data.personaMeta',
    'data-dsbs-picker-import', 'function buildImportForm', 'data-dsbs-picker-import-text',
    'face.import.badjson', 'data-dsbs-picker-empty',
    // 心跳（0.51 起）：页面活着就得留下痕迹
    'function reportBeat', 'startBeat(timerService)', 'function stopBeat',
  ]
  const missing = must.filter((needle) => !clientSrc.includes(needle))
  check('client.js 保留全部契约锚点', missing.length === 0, missing)
}

/* 状态端点要带上皮肤清单，Client 拿它决定按钮摆哪几个 */
const stateDoc = await call('GET', '/dsh-blacksouls/api/v1/state')
check('state 200', stateDoc.status === 200, stateDoc.status)
check('state.skins 是数组', Array.isArray(stateDoc.body && stateDoc.body.skins), stateDoc.body && stateDoc.body.skins)
check('state.apiVersion=1', stateDoc.body && stateDoc.body.apiVersion === 1, stateDoc.body && stateDoc.body.apiVersion)

/* ── 字体端口：用临时 ttf 假文件验证读盘与边界 ─────────────────────── */
const fontOk = await call('GET', '/dsh-blacksouls/api/v1/font')
check('字体 200', fontOk.status === 200, fontOk.status)
check('字体 content-type', String(fontOk.headers['content-type'] || '').includes('font/ttf'), fontOk.headers)
check('字体长缓存', String(fontOk.headers['cache-control'] || '').includes('max-age'), fontOk.headers)
const fontMethod = await call('POST', '/dsh-blacksouls/api/v1/font')
check('字体 POST 405', fontMethod.status === 405, fontMethod.status)
check('字体 POST 带 allow', String(fontMethod.headers.allow || '').includes('GET'), fontMethod.headers)
const fontState = await call('GET', '/dsh-blacksouls/api/v1/state')
check('state.font.configured', !!(fontState.body && fontState.body.font && fontState.body.font.configured), fontState.body && fontState.body.font)
check('state.font.family', !!(fontState.body && fontState.body.font && fontState.body.font.family === 'Smoke Face'), fontState.body && fontState.body.font)
check('state.font.url 指向端口', !!(fontState.body && fontState.body.font && String(fontState.body.font.url).endsWith('/api/v1/font')), fontState.body && fontState.body.font)
await unlink(FONT_FIXTURE).catch(() => {})
const fontMissing = await call('GET', '/dsh-blacksouls/api/v1/font')
check('字体文件已删除 → 404 font_unreadable', fontMissing.status === 404, fontMissing.status)

/* ── 字体切片：没有 config.fontFile 时应走包内 lolita-main/ext ─────────── */
// 先把上一轮的路由全部拆掉，再用一份"没有 fontFile"的配置重新 apply
for (const entry of [...registered]) {
  if (typeof entry.dispose === 'function') {
    try { entry.dispose() } catch { /* 拆不掉就算了 */ }
  }
}
registered.length = 0
const sliceCtx = {
  effect(fn, label) {
    const dispose = fn()
    registered.push({ label, dispose })
    return dispose
  },
  get(key) {
    if (key === 'systemPrompt') {
      return {
        section(definition) {
          promptSections.push(definition)
          return () => {
            const index = promptSections.indexOf(definition)
            if (index >= 0) promptSections.splice(index, 1)
          }
        },
      }
    }
    if (key === 'llm') return fakeLlm
    if (key !== 'webServer') return undefined
    return {
      register(route) {
        registered.push({ route })
        return () => {
          const index = registered.findIndex((entry) => entry.route === route)
          if (index >= 0) registered.splice(index, 1)
        }
      },
    }
  },
}
mod.apply(sliceCtx, { skin: 'souls', showSkins: true, debug: false })
const sliceState = await call('GET', '/dsh-blacksouls/api/v1/state')
const slices = (sliceState.body && sliceState.body.font && sliceState.body.font.slices) || []
check('切片列表含 main', slices.some((one) => one.id === 'main'), slices.map((one) => one.id))
check('切片列表含 ext', slices.some((one) => one.id === 'ext'), slices.map((one) => one.id))
check('切片来源 bundled', !!(sliceState.body && sliceState.body.font && sliceState.body.font.source === 'bundled'), sliceState.body && sliceState.body.font)
const sliceMain = await call('GET', '/dsh-blacksouls/api/v1/font')
check('主片 200', sliceMain.status === 200, sliceMain.status)
check('主片 content-type woff2', String(sliceMain.headers['content-type'] || '').includes('font/woff2'), sliceMain.headers)
const sliceExt = await call('GET', '/dsh-blacksouls/api/v1/font?slice=ext')
const extMeta = slices.find((one) => one.id === 'ext') || {}
check('ext 片 200', sliceExt.status === 200, sliceExt.status)
check('ext 片 content-length = state 里报的', String(sliceExt.headers['content-length']) === String(extMeta.bytes), { got: sliceExt.headers['content-length'], want: extMeta.bytes })
const sliceBad = await call('GET', '/dsh-blacksouls/api/v1/font?slice=bogus')
check('未知切片 422', sliceBad.status === 422, sliceBad.status)

/* ── 人设注入端口 ─────────────────────────────────────────────────────── */
// 人设卡按当前头像取，先选一个再断言
await mutate('POST', '/dsh-blacksouls/api/v1/portrait', { id: 'b0' })
const personaGet = await call('GET', '/dsh-blacksouls/api/v1/persona')
check('persona GET 200', personaGet.status === 200, personaGet.status)
check('persona 默认关闭', !!(personaGet.body && personaGet.body.persona && personaGet.body.persona.enabled === false), personaGet.body)
check('persona GET 带人设卡', !!(personaGet.body && personaGet.body.card && typeof personaGet.body.card.title === 'string'), personaGet.body && personaGet.body.card)

const personaBad = await call('POST', '/dsh-blacksouls/api/v1/persona', { enabled: true })
check('persona 无自定义头 403', personaBad.status === 403, personaBad.status)

const personaWrongType = await mutate('POST', '/dsh-blacksouls/api/v1/persona', { enabled: 'yes' })
check('persona enabled 非布尔 422', personaWrongType.status === 422, personaWrongType.status)

const personaOn = await mutate('POST', '/dsh-blacksouls/api/v1/persona', { enabled: true })
check('persona 打开 200', personaOn.status === 200, personaOn.status)
check('persona 打开后 applied', !!(personaOn.body && personaOn.body.applied === true), personaOn.body)
check('persona 打开后不注册 system prompt 段落（只作用于浮窗）', promptSections.length === 0, promptSections.length)

const personaState = await call('GET', '/dsh-blacksouls/api/v1/state')
check('state.persona.enabled', !!(personaState.body && personaState.body.persona && personaState.body.persona.enabled === true), personaState.body && personaState.body.persona)
check('state.persona.section 恒为 false', !!(personaState.body && personaState.body.persona && personaState.body.persona.section === false), personaState.body && personaState.body.persona)
check('state.persona.scope 是 recap', !!(personaState.body && personaState.body.persona && personaState.body.persona.scope === 'recap'), personaState.body && personaState.body.persona)

const personaOff = await mutate('POST', '/dsh-blacksouls/api/v1/persona', { enabled: false })
check('persona 关闭 200', personaOff.status === 200, personaOff.status)
check('persona 关闭后仍然不碰 system prompt', promptSections.length === 0, promptSections.length)

/* ── 点评浮窗（recap） ─────────────────────────────────────────────────── */
{
  const noHeader = await call('POST', '/dsh-blacksouls/api/v1/recap', { text: '这段对话在测试点评浮窗能不能出话。' })
  check('recap 无 x-dsbs-client 403', noHeader.status === 403, noHeader.status)

  const tooShort = await mutate('POST', '/dsh-blacksouls/api/v1/recap', { text: 'hi' })
  const shortCode = tooShort.body && tooShort.body.error ? tooShort.body.error.code : ''
  check('recap 文本过短 422', tooShort.status === 422 && shortCode === 'empty_source', [tooShort.status, shortCode])

  const ok = await mutate('POST', '/dsh-blacksouls/api/v1/recap', {
    text: '这段对话在测试点评浮窗能不能出话，顺便看看样式。',
    style: 'summary',
    sentences: 3,
  })
  check('recap 正常 200 且有文本', ok.status === 200 && !!(ok.body && ok.body.text && ok.body.text.length > 0), ok.body)
  check('recap 回传 style/sentences', !!(ok.body && ok.body.style === 'summary' && ok.body.sentences === 3), ok.body && [ok.body.style, ok.body.sentences])
  check('recap 回传 provider/model', !!(ok.body && ok.body.provider === 'fake-provider' && ok.body.model === 'fake-model'), ok.body && [ok.body.provider, ok.body.model])

  fakeLlmReply = ''
  const empty = await mutate('POST', '/dsh-blacksouls/api/v1/recap', { text: '这段对话在测试空回复的情况。' })
  const emptyCode = empty.body && empty.body.error ? empty.body.error.code : ''
  check('recap 空回复 502', empty.status === 502 && emptyCode === 'recap_failed', [empty.status, emptyCode])
  fakeLlmReply = '恢复了。'

  fakeLlmProviders = []
  const none = await mutate('POST', '/dsh-blacksouls/api/v1/recap', { text: '这段对话在测试没有模型路由的情况。' })
  const noneCode = none.body && none.body.error ? none.body.error.code : ''
  check('recap 无模型 503 no_model', none.status === 503 && noneCode === 'no_model', [none.status, noneCode])
  fakeLlmProviders = [{ id: 'fake-provider', name: 'Fake' }]

  /* 人设开启时，点评的 system 应带上当前角色的口吻（只学语气，不改事实） */
  await mutate('POST', '/dsh-blacksouls/api/v1/portrait', { id: 'b0' })
  await mutate('POST', '/dsh-blacksouls/api/v1/persona', { enabled: true })
  fakeLlmLastSystem = ''
  const personaRecap = await mutate('POST', '/dsh-blacksouls/api/v1/recap', { text: '这一段足够长，用来触发点评端口返回正文。' })
  check('recap 人设开启 200', personaRecap.status === 200, personaRecap.status)
  check('recap system 带角色口吻', fakeLlmLastSystem.includes('不可思议之国'), fakeLlmLastSystem.slice(0, 60))
  await mutate('POST', '/dsh-blacksouls/api/v1/persona', { enabled: false })
}
/* ── 诊断纯函数：心跳多久算 stale ────────────────── */
{
  const { beatInfo, countTagsIn, tailFrom, STALE_BEAT_MS } = diagLib
  const now = 1764000000000
  const beatLine = (msAgo, version, beat) => `${new Date(now - msAgo).toISOString()} ${JSON.stringify({ tag: 'beat', version, beat })}`
  const otherLine = `${new Date(now - 1000).toISOString()} ${JSON.stringify({ tag: 'open' })}`

  check('beatInfo：30 秒前的心跳算活着', (() => {
    const info = beatInfo([beatLine(30000, '0.51.1', 7)], now)
    return info && info.stale === false && info.ageMs === 30000 && info.version === '0.51.1' && info.beat === 7
  })(), null)

  check('beatInfo：超过 120 秒算 stale', (() => {
    const info = beatInfo([beatLine(STALE_BEAT_MS + 1, '0.51.1', 9)], now)
    return info && info.stale === true
  })(), null)

  check('beatInfo：只认 beat，不被别的 tag 冒充', (() => {
    const info = beatInfo([otherLine, beatLine(5000, '0.52.0', 2)], now)
    return info && info.version === '0.52.0'
  })(), null)

  check('beatInfo：没有心跳记录返回 null', beatInfo([otherLine], now) === null, null)

  check('tailFrom：按 tag 过滤且按时间正序', (() => {
    const lines = [beatLine(9000, 'a', 1), otherLine, beatLine(1000, 'b', 2)]
    const out = tailFrom(lines, 5, 'beat')
    return out.length === 2 && out[0].data.version === 'a' && out[1].data.version === 'b'
  })(), null)

  check('countTagsIn：逐行计数', (() => {
    const tags = countTagsIn([otherLine, beatLine(1000, 'b', 2), otherLine])
    return tags.open === 2 && tags.beat === 1
  })(), null)
}

console.log(`\n${failed === 0 ? '✓' : '✗'} smoke: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
