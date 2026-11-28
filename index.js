/**
 * dsh-blacksouls —— Host 半区
 * ============================================================================
 * 这一半只做四件事：
 *   1. 把 cordis.patch.yml 里的 config 收敛成一份确定的运行时设置；
 *   2. 用 webServer 挂"素材 / 头像 / 设置"三条只读路由；
 *   3. 挂一层带版本号的可扩展端口 `/dsh-blacksouls/api/v1/*`：
 *        端口本身能被发现（`GET routes` 自描述），别的插件可以 POST 进来
 *        登记自己的头像来源、切换皮肤、设定当前头像 —— 这就是"端口可扩展"。
 *   4. 留好后续功能（命令 / 工具 / 派生状态 / 存储）的挂点，暂不启用。
 *
 * 约定：外观（配色、装饰、文案）全部在 client.js 里实现；
 *      这里不要碰 DOM，也不要写 profile 的 patch 文件。
 *
 * 经验：webServer 的 named route 只有 `handler`（node 的 req/res）会被 HTTP
 *      请求派发；`resource` 那条形态只服务 readResource 的内部读取。别的插件
 *      （dsh-my-guardian、dsh-feiyu-mood）也一律用 handler，照这个来。
 * ============================================================================
 */
import { readFile, writeFile, appendFile, mkdir, readdir, rename, stat } from 'node:fs/promises'
import { readDiagLines, countTagsIn, tailFrom, beatInfo } from './lib/diag.js'
import { fileURLToPath } from 'node:url'
import { basename, dirname, extname, isAbsolute, join, normalize, resolve } from 'node:path'

/** 包名：必须与 package.json 的 name 完全一致（Client 加载器也用这个名字）。 */
const PKG = 'dsh-blacksouls'

/** 设置路由。改这里要同步改 client.js 的 CONFIG_URL。 */
const CONFIG_ROUTE = '/dsh-blacksouls/config'

/** 素材路由前缀。改这里要同步改 client.js 的 ASSET。 */
// Host 的 prefix 路由是"注册串 + '/' + 余下部分"匹配的：
// 注册时多写一个结尾斜杠，就会要求请求里出现双斜杠（/a//frame.png）。
// 所以这两个常量故意不带结尾斜杠。
const ASSET_ROUTE = '/dsh-blacksouls/a'

/** 头像路由前缀。改这里要同步改 client.js 的 FACE_BASE / FACE_MANIFEST_URL。 */
const FACE_ROUTE = '/dsh-blacksouls/faces'

/**
 * 对外端口（v1）。所有跨插件/跨设备的入口都收在这一棵子树下，
 * 名字带版本，将来加 v2 不影响老调用方。
 */
const API_ROOT = '/dsh-blacksouls/api/v1'
const API_ROUTES = (name) => `${API_ROOT}/${name}`

/** 支持的皮肤 id；新增皮肤时同时要在 client.js 的 SKINS 里补一套配色。 */
const SKIN_IDS = ['souls', 'candle', 'ashen']

/** config 缺字段时的兜底值。 */
const DEFAULTS = {
  skin: 'souls',
  showSkins: true,
  portrait: null,
  debug: false,
  fontFile: null,
  fontFamily: 'BS Game Font',
  persona: false,
  recapProvider: null,
  recapModel: null,
  recapStyle: 'comment',
  recapSentences: 2,
}

/** 允许当字体文件用的扩展名（按扩展名给 content-type）。 */
const FONT_TYPES = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

/**
 * 没配 fontFile 时按顺序试这几个位置（都是 BLACK SOULS II 自己的字体）。
 * 想换字体就在 cordis.patch.yml 里写 config.fontFile 覆盖，不必改代码。
 */
const FONT_CANDIDATES = [
  'D:/114514/steamapps/common/BLACK SOULS II/fonts/lolita.ttf',
  'D:/114514/steamapps/common/BLACK SOULS II/fonts/VL-Gothic-Regular.ttf',
  'C:/Program Files (x86)/Steam/steamapps/common/BLACK SOULS II/fonts/lolita.ttf',
]

/** 字体文件最大 40 MiB：BLACK SOULS 的 lolita.ttf 是 11.9 MiB。 */
const MAX_FONT_BYTES = 40 * 1024 * 1024

/** 当前版本，同步给设置路由（Client 用它判断 Host 有没有跟上）。 */
const VERSION = '5.60.0'

/** 端口协议版本：加字段不涨，改语义才涨。 */
const API_VERSION = 1

/** 本进程启动时刻：`/api/v1/health` 用它算 uptime，重启过一眼看得出来。 */
const STARTED_AT = new Date().toISOString()
const startedMs = Date.now()

/** 本包 assets 目录的绝对路径（由本文件位置推导，安装到哪都对）。 */
const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'assets')

/** 头像目录：tools/build_faces.py 把游戏表情表拆进来的位置。 */
const FACES_DIR = join(ASSETS_DIR, 'faces')
/** 运行期状态与日志放这里（不进 package.json 的 files，打包不会带出去）。 */
const STATE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'state')
/** 包内自带字体放这里：assets/fonts/*.ttf|otf|woff2，随插件一起分发。 */
const FONTS_DIR = join(ASSETS_DIR, 'fonts')

/**
 * 服务端状态的落盘位置（跨会话记住皮肤与头像；写在包内，源码直连时同步）。
 *
 * `DSBS_STATE_FILE` 是给测试用的：工具脚本会把状态指到临时目录，
 * 免得跑一遍冒烟测试就把你手上的真实选择改掉。
 */
const STATE_FILE = process.env.DSBS_STATE_FILE
  ? resolve(process.env.DSBS_STATE_FILE)
  : join(STATE_DIR, '_state.json')

/** 头像目录里点名的非 png 文件。 */
const FACE_TYPES = {
  'manifest.json': 'application/json; charset=utf-8',
}

/** 允许对外提供的素材：白名单，避免把任意文件名拼进路径。 */
const ASSET_TYPES = {
  'frame.png': 'image/png',
  'pattern.png': 'image/png',
  'suit.png': 'image/png',
  'window.png': 'image/png',
  'bg.png': 'image/png',
}

/** 头像文件名：只允许 id 形态，穿越写法在正则这关就过不去。 */
const FACE_NAME_RE = /^[A-Za-z0-9_-]{1,40}\.png$/u

/** 外部来源 id：字母数字下划线连字符，避免和内置的 cast/foe 撞名。 */
const SOURCE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/u

/** POST 请求体上限：只收元数据，1MB 足够，超出直接 413。 */
const MAX_BODY = 1 << 20

/** 浏览器半区发的自定义头，用来识别自己人的变更请求。 */
const CLIENT_ID = 'dsh-blacksouls'

/** 诊断日志：浏览器里看不到 Host 的 console，只能落到文件。 */
let debugEnabled = DEFAULTS.debug

function trace(line) {
  if (!debugEnabled) return
  try {
    void appendFile(join(STATE_DIR, '_apply.log'), `${new Date().toISOString()} ${line}\n`).catch(() => {})
  } catch { /* 诊断失败不影响功能 */ }
}
/** Host 侧诊断：写进 state/_diag.log，与客户端上报同一份文件 */
function hostDiag(tag, extra) {
  try {
    const line = `${new Date().toISOString()} ${JSON.stringify({ tag, host: true, ...extra })}\n`
    void appendFile(join(STATE_DIR, '_diag.log'), line).catch(() => {})
  } catch { /* 诊断失败不影响功能 */ }
}


/**
 * 读盘出来的 JSON 可能带 UTF-8 BOM —— Windows 记事本、PowerShell 的
 * `Set-Content -Encoding UTF8` 都会写 BOM，而 JSON.parse 见到 \uFEFF 直接抛。
 * 这里统一剥掉再解析：状态文件、人名表、人设卡、台词统计都走它。
 * @param {string} raw
 */
function parseJsonText(raw) {
  const text = String(raw == null ? '' : raw)
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
}

/**
 * 把用户写在 patch 里的 config 收敛成确定形状，脏值一律落回默认。
 * 这里同时是"config 端口"的形状定义：新增字段必须在这里有明确的类型与兜底。
 * @param {unknown} raw 行配置（可能是 undefined、null 或任意对象）
 */
function normalizeConfig(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const skin = typeof source.skin === 'string' && SKIN_IDS.includes(source.skin)
    ? source.skin
    : DEFAULTS.skin
  const showSkins = typeof source.showSkins === 'boolean' ? source.showSkins : DEFAULTS.showSkins
  const portrait = typeof source.portrait === 'string' && /^[A-Za-z0-9_:.-]{1,64}$/u.test(source.portrait)
    ? source.portrait
    : DEFAULTS.portrait
  const debug = typeof source.debug === 'boolean' ? source.debug : DEFAULTS.debug
  // 人设注入默认关闭：它会改变所有回复的措辞，不该悄悄生效
  const persona = typeof source.persona === 'boolean' ? source.persona : DEFAULTS.persona
  // 字体文件：必须是绝对路径 + 认识的扩展名。把游戏目录里的 ttf 指过来即可，
  // 文件仍留在你自己磁盘上，插件只负责按需读出来喂给浏览器。
  const fontFile = typeof source.fontFile === 'string'
    && source.fontFile.length > 0
    && source.fontFile.length < 512
    && isAbsolute(source.fontFile)
    && Object.prototype.hasOwnProperty.call(FONT_TYPES, extname(source.fontFile).toLowerCase())
    ? normalize(source.fontFile)
    : DEFAULTS.fontFile
  const fontFamily = typeof source.fontFamily === 'string'
    && /^[A-Za-z][A-Za-z0-9 _-]{0,39}$/u.test(source.fontFamily)
    ? source.fontFamily
    : DEFAULTS.fontFamily
  // 点评浮窗用的模型路由：留空就自动挑第一个可用的 provider/model
  const idRe = /^[A-Za-z0-9_.:\/-]{1,64}$/u
  const recapProvider = typeof source.recapProvider === 'string' && idRe.test(source.recapProvider)
    ? source.recapProvider
    : DEFAULTS.recapProvider
  const recapModel = typeof source.recapModel === 'string' && idRe.test(source.recapModel)
    ? source.recapModel
    : DEFAULTS.recapModel
  const recapStyle = ['comment', 'summary', 'taunt'].includes(source.recapStyle)
    ? source.recapStyle
    : DEFAULTS.recapStyle
  const recapSentences = Number.isInteger(source.recapSentences)
    && source.recapSentences >= 1
    && source.recapSentences <= 4
    ? source.recapSentences
    : DEFAULTS.recapSentences
  return { skin, showSkins, portrait, debug, fontFile, fontFamily, persona, recapProvider, recapModel, recapStyle, recapSentences }
}

/**
 * 取请求路径的最后一段：`/a/../../index.js` 这种写法走不到白名单里。
 * @param {string} rawUrl req.url（可能是完整 URL，也可能只是路径）
 */
function lastSegment(rawUrl) {
  try {
    const pathname = decodeURIComponent(new URL(rawUrl, 'http://localhost').pathname)
    const segments = pathname.split('/').filter(Boolean)
    return segments.length > 0 ? normalize(segments[segments.length - 1]) : ''
  } catch {
    return ''
  }
}

/**
 * 写一个字节响应（node 的 res 是原生的 IncomingMessage / ServerResponse）。
 */
function send(res, status, type, body, extra) {
  const isText = typeof body === 'string'
  const payload = isText
    ? Buffer.from(body, 'utf8')
    : Buffer.from(body.buffer ?? body, body.byteOffset ?? 0, body.byteLength ?? body.length)
  res.writeHead(status, {
    'content-type': type,
    'content-length': String(payload.length),
    'x-content-type-options': 'nosniff',
    ...(extra ?? {}),
  })
  res.end(payload)
}

/** JSON 响应：统一 no-store，避免浏览器把可变状态缓存住。 */
function sendJson(res, status, value, extra) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(value), {
    'cache-control': 'no-store',
    ...(extra ?? {}),
  })
}

/**
 * 统一错误信封：{ error: { code, message, allow? } }。
 * 端口调用方可以只看 code，不用匹配自然语言。
 */
function sendError(res, status, code, message, extra) {
  sendJson(res, status, { error: { code, message } }, extra)
}

/**
 * 变更类请求的准入检查（C1）。
 *
 * 目标：挡住"别的网页用简单请求偷偷改我的皮肤"，同时不挡住自己的页面。
 * 判据三条，全部宽松——拿不到证据就算可疑，不放过：
 *   1. 必须带自定义头 x-dsbs-client: dsh-blacksouls。
 *      表单提交、<img>、简单 fetch 都加不了自定义头，所以这一条就挡住了跨站伪造；
 *      加了自定义头会触发 CORS 预检，跨源预检过不去。
 *   2. 有 sec-fetch-site 时必须是 same-origin / none（老浏览器不发这个头）。
 *   3. 有 origin 时必须是本机同源（host 头对得上）。
 * @returns {boolean} true = 放行
 */
function trustedMutation(req) {
  const client = String(req.headers['x-dsbs-client'] || '')
  if (client !== CLIENT_ID) return false

  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase()
  if (site && site !== 'same-origin' && site !== 'none') return false

  const origin = String(req.headers.origin || '')
  if (origin) {
    let expected = ''
    try {
      const host = String(req.headers.host || '')
      const proto = String(req.headers['x-forwarded-proto'] || 'http')
      if (host) expected = `${proto}://${host}`
    } catch { /* host 头畸形就当没有 */ }
    // 带了 origin 却拼不出本机同源（例如没有 host 头）→ 一样拒绝
    if (!expected || origin !== expected) return false
  }
  return true
}

/**
 * 往 index.html 里塞一段"版本看门狗"：Host 的 version 一变，
 * 已经打开的页面就自己刷一次，省掉手动刷新这一步。
 * 只在版本真的变了才 reload，且先把新版本写进 sessionStorage，不会刷成循环。
 */
function injectWatcher(html) {
  if (typeof html !== 'string' || html.includes('dsh-blacksouls:watch')) return html
  const lines = [
    '<script>/* dsh-blacksouls:watch */ (() => {',
    "  const KEY = 'dsh-blacksouls:seen-version'",
    '  const tick = () => {',
    "    fetch('/dsh-blacksouls/config', { cache: 'no-store' })",
    '      .then((r) => (r.ok ? r.json() : null))',
    '      .then((j) => {',
    '        if (!j || !j.version) return',
    '        const seen = sessionStorage.getItem(KEY)',
    '        if (!seen || seen === j.version) { sessionStorage.setItem(KEY, j.version); return }',
    '        // 先 reload；成功的话新页面自己把 seen 写成当前版本。',
    '        // reload 万一被拦（自定义协议下偶发），下一轮 tick 会再试，不会自锁。',
    '        try { location.reload() } catch (e) {}',
    '        setTimeout(() => { if (sessionStorage.getItem(KEY) !== j.version) location.href = location.href }, 1500)',
    '      })',
    '      .catch(() => {})',
    '  }',
    '  setInterval(tick, 4000)',
    '})()</script>',
  ]
  const script = lines.join(String.fromCharCode(10))
  return html.includes('</body>') ? html.replace('</body>', script + '</body>') : html + script
}

/** 405：把允许的方法写进 allow 头，调用方能自解释。 */
function methodNotAllowed(res, allow) {
  sendError(res, 405, 'method_not_allowed', `只允许 ${allow.join(' / ')}`, { allow: allow.join(', ') })
}

/**
 * 从磁盘读一个文件并作为图片/JSON 下发；读不到就 404（不抛给框架）。
 */
async function sendFile(res, dir, file, type) {
  try {
    const bytes = await readFile(join(dir, file))
    // 素材随插件版本走，可以放心长缓存。
    send(res, 200, type, bytes, { 'cache-control': 'public, max-age=86400' })
  } catch {
    send(res, 404, 'text/plain; charset=utf-8', 'not found', { 'cache-control': 'no-store' })
  }
}

/**
 * 读 JSON 请求体：限长、限类型，任何异常都变成确定的状态码。
 * @returns {Promise<{ ok: true, value: unknown } | { ok: false, status: number, code: string, message: string }>}
 */
function readJsonBody(req) {
  return new Promise((resolve) => {
    const type = String(req.headers['content-type'] || '')
    if (!/^application\/json\b/iu.test(type)) {
      resolve({ ok: false, status: 415, code: 'unsupported_media_type', message: 'content-type 必须是 application/json' })
      return
    }
    let size = 0
    const chunks = []
    let done = false
    const finish = (value) => { if (!done) { done = true; resolve(value) } }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        finish({ ok: false, status: 413, code: 'payload_too_large', message: `请求体超过 ${MAX_BODY} 字节` })
        try { req.destroy() } catch { /* 已经断开 */ }
        return
      }
      chunks.push(chunk)
    })
    req.on('error', () => finish({ ok: false, status: 400, code: 'bad_request', message: '读取请求体失败' }))
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) { finish({ ok: true, value: {} }); return }
      try {
        finish({ ok: true, value: JSON.parse(text) })
      } catch {
        finish({ ok: false, status: 400, code: 'invalid_json', message: '请求体不是合法 JSON' })
      }
    })
  })
}

/**
 * 依赖声明：等 webServer 就绪再 apply。
 *
 * 这里是踩过坑的写法。早先只用 `ctx.get('webServer')`（不声明 inject），
 * 结果 apply 在服务挂载之前就跑完了 —— `assets/_apply.log` 里留下三条
 * `webServer 不可用，跳过 …`，浏览器侧所有 /dsh-blacksouls/* 一律 404。
 * 声明 inject 之后 cordis 会把 apply 排到 webServer 可用之后；
 * dsh-feiyu-mood 也是这么写的（`export const inject = [..., 'webServer', ...]`）。
 */
export const inject = ['webServer']

/**
 * Host 入口。只有这一种导出形式：具名 apply(ctx, config)。
 */
export function apply(ctx, config) {
  const settings = normalizeConfig(config)
  debugEnabled = settings.debug
  trace(`apply start pid=${process.pid} settings=${JSON.stringify(settings)}`)

  /* ── 0) 运行时状态：patch 配置是底，落盘状态是上面那层 ───────────────── */
  const state = {
    // 本次启动修过哪些脏值（只记最近几条，/config 里能看见）
    repairs: [],
    skin: settings.skin,
    showSkins: settings.showSkins,
    portrait: settings.portrait,
    /** 外部登记的头像来源元数据：{ id, label, count?, base? } */
    sources: new Map(),
    /** 人设注入是否打开（把选中的人物写进系统提示词）。 */
    persona: settings.persona,
    /** 版本号：每次状态变化 +1，调用方可据此判断要不要重取。 */
    rev: 0,
  }

  /**
   * 当前实际使用的字体文件。优先级：
   *   1. cordis.patch.yml 里的 config.fontFile（绝对路径）
   *   2. 包内自带 assets/fonts/*（随插件分发；lolita.woff2 优先，体积只有 ttf 的一半）
   *   3. 机器上的游戏目录候选路径
   * 都没有就 null。
   */
  let resolvedFont = undefined
  let fontOrigin = 'none'
  /* 字体切片：main = 拉丁/标点/假名/GB2312 一级汉字，ext = 其余生僻字。
     浏览器先取 main，正文里出现 main 没有的字时才会回退去取 ext，
     于是首屏只付 1 MB 而不是 5.6 MB。切片由 tools/build_font.py 产出。 */
  const SLICE_IDS = ['main', 'ext']
  const SLICE_RE = /^(main|ext)$/u
  const fontState = { single: null, slices: null, origin: 'none', ready: false }
  async function bundledFont() {
    let names = []
    try { names = await readdir(FONTS_DIR) } catch { return null }
    const usable = names
      .filter((name) => Object.prototype.hasOwnProperty.call(FONT_TYPES, extname(name).toLowerCase()))
      .sort((a, b) => {
        // woff2 优先（比 ttf 小三到五成），其次按名字挑 lolita，剩下的按字典序
        const rank = (n) => {
          const lower = n.toLowerCase()
          if (lower === 'lolita.woff2') return 0
          if (lower === 'lolita.otf') return 1
          if (lower === 'lolita.ttf') return 2
          return extname(lower) === '.woff2' ? 3 : 4
        }
        return rank(a) - rank(b) || a.localeCompare(b)
      })
    for (const name of usable) {
      const full = join(FONTS_DIR, name)
      try {
        const info = await stat(full)
        if (info.isFile() && info.size <= MAX_FONT_BYTES) return normalize(full)
      } catch { /* 读不到就换下一个 */ }
    }
    return null
  }
  async function bundledSlices() {
    const found = []
    for (const id of SLICE_IDS) {
      const full = join(FONTS_DIR, `lolita-${id}.woff2`)
      try {
        const info = await stat(full)
        if (info.isFile() && info.size <= MAX_FONT_BYTES) {
          found.push({ id, file: normalize(full), bytes: info.size })
        }
      } catch { /* 这一片没打出来就算了 */ }
    }
    return found.length ? found : null
  }

  /**
   * 解析"这次要给浏览器什么字体"：config.fontFile → 包内切片 → 包内单片 → 机器候选。
   * 结果缓存在 fontState；文件是否还在每次都重新 stat（删掉要能立刻 404）。
   */
  async function refreshFont() {
    if (settings.fontFile) {
      resolvedFont = settings.fontFile
      fontOrigin = 'config'
      fontState.single = settings.fontFile
      fontState.slices = null
    } else {
      const slices = await bundledSlices()
      if (slices) {
        resolvedFont = slices[0].file
        fontOrigin = 'bundled'
        fontState.single = slices[0].file
        fontState.slices = slices
      } else {
        const single = await resolveFontFile()
        fontState.single = single
        fontState.slices = null
      }
    }
    fontState.origin = fontOrigin
    fontState.ready = true
    return fontState
  }

  async function resolveFontFile() {
    if (settings.fontFile) { fontOrigin = 'config'; return settings.fontFile }
    if (resolvedFont !== undefined) return resolvedFont
    resolvedFont = await bundledFont()
    if (resolvedFont) { fontOrigin = 'bundled'; return resolvedFont }
    for (const candidate of FONT_CANDIDATES) {
      try {
        const info = await stat(candidate)
        if (info.isFile() && info.size <= MAX_FONT_BYTES) {
          resolvedFont = normalize(candidate)
          fontOrigin = 'external'
          break
        }
      } catch { /* 这个位置没有，接着试下一个 */ }
    }
    return resolvedFont
  }

  /* ── 人设注入（m00712 里的"依据人设来回答"） ──────────────────────
     打开后，界面上选的那个人物会被写进系统提示词的 persona 前缀位置：
     模型照常干活，只是用那个角色的口吻说话。
     默认关闭 —— 它会改变每一条回复的措辞，不该悄悄生效。 */
  /* 缓存的是 **promise**，不是结果 —— 早先缓存 Map 本体时，第二个并发调用者会
     在第一次 readFile 还没回来的时候，`if (faceNames)` 命中那个刚建好的空 Map
     直接返回：于是「谁先来谁得空表」。人设昵称、/portrait 名字、头像自愈都踩这条。 */
  let faceNamesPromise = null
  /* 同步可读的副本：人设段与 /portrait 的名字是同步拼出来的，拿不到 promise。
     只在 promise 兑现后赋值，所以「还没读完」= null，各调用点都有兜底。 */
  let faceNamesResolved = null
  function loadFaceNames() {
    if (!faceNamesPromise) {
      faceNamesPromise = (async () => {
        const names = new Map()
        try {
          const raw = await readFile(join(FACES_DIR, 'manifest.json'), 'utf8')
          const data = parseJsonText(raw)
          const list = data && Array.isArray(data.portraits) ? data.portraits : []
          // 两套 id 都要认：清单里的 g001…，以及内联进 client 的 b0…
          // （tools/build_builtin.py 按 manifest 顺序取 tier = main/sub，b{i} 即第 i 个）
          let builtinIndex = 0
          for (const item of list) {
            if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue
            names.set(item.id, item.name)
            if (item.tier === 'main' || item.tier === 'sub') {
              names.set(`b${builtinIndex}`, item.name)
              builtinIndex += 1
            }
          }
        } catch { /* 没有清单就退化成人设不具名 */ }
        faceNamesResolved = names
        return names
      })()
    }
    return faceNamesPromise
  }

  function personaWho() {
    const id = state.portrait
    if (!id) return '一位来自《BLACK SOULS》的居民'
    const name = faceNamesResolved && faceNamesResolved.get(id)
    return name ? `《BLACK SOULS》里的「${name}」` : `《BLACK SOULS》里的「${id}」`
  }

  /* 每个角色的对话人设：tools/build_personas.py 由台词档 + 人工底稿合成 */
  let personaCards = null
  /** 名字 → 人物志参考（勇者手写的 refs.json，可能为空） */
  let personaRefs = null
  /** 有人物志视频、但头像表里没有的角色：只做只读参考行，不能换人 */
  let personaOrphans = []
  async function loadPersonaCards() {
    if (personaCards) return personaCards
    personaCards = new Map()
    try {
      const raw = await readFile(join(ASSETS_DIR, 'personas', 'index.json'), 'utf8')
      const data = parseJsonText(raw)
      for (const [name, card] of Object.entries(data || {})) {
        if (card && typeof card === 'object') personaCards.set(name, card)
      }
    } catch { /* 没有人设表就只用通用前缀 */ }
    personaRefs = new Map()
    try {
      const raw = await readFile(join(ASSETS_DIR, 'personas', 'refs.json'), 'utf8')
      const data = parseJsonText(raw)
      for (const [name, ref] of Object.entries((data && data.refs) || {})) {
        if (!ref || typeof ref !== 'object') continue
        const episode = Number(ref.episode)
        if (!Number.isFinite(episode) || episode < 1) continue
        personaRefs.set(name, {
          episode,
          title: typeof ref.title === 'string' ? ref.title : '',
          url: typeof ref.url === 'string' ? ref.url : '',
        })
      }
    } catch { /* 没有参考索引就不显示人物志 */ }
    personaOrphans = []
    try {
      const raw = await readFile(join(ASSETS_DIR, 'personas', 'refs.json'), 'utf8')
      const data = parseJsonText(raw)
      for (const item of Array.isArray(data && data.orphans) ? data.orphans : []) {
        if (!item || typeof item !== 'object') continue
        const episode = Number(item.episode)
        const url = typeof item.url === 'string' ? item.url.trim() : ''
        if (!Number.isFinite(episode) || episode < 1) continue
        if (!/^https:\/\//i.test(url)) continue
        personaOrphans.push({
          episode,
          label: typeof item.label === 'string' ? item.label.trim() : '',
          title: typeof item.title === 'string' ? item.title.trim() : '',
          url,
        })
      }
    } catch { /* 没有 orphans 段就只显示有头像的 */ }
    return personaCards
  }

  function currentPersonaCard() {
    const id = state.portrait
    const name = id && faceNamesResolved ? faceNamesResolved.get(id) : null
    if (!name || !personaCards) return null
    return personaCards.get(name) || null
  }

  /* 每个角色的台词行数（tools/sync_lines_index.py 生成），给面板提示补充语料底气 */
  let lineCounts = null
  async function loadLineCounts() {
    if (lineCounts) return lineCounts
    lineCounts = new Map()
    try {
      const raw = await readFile(join(ASSETS_DIR, 'lines', 'index.json'), 'utf8')
      const data = parseJsonText(raw)
      for (const [name, info] of Object.entries(data.counts || {})) {
        if (info && typeof info.lines === 'number') {
          lineCounts.set(name, { lines: info.lines, thin: Boolean(info.thin) })
        }
      }
    } catch { /* 没有语料表就不显示台词数 */ }
    return lineCounts
  }

  /* 名字 → 身份一句话，给选择面板做悬停提示用 */
  function personaTitles() {
    const out = {}
    if (!personaCards) return out
    for (const [name, card] of personaCards) {
      if (card && typeof card.title === 'string' && card.title.trim()) out[name] = card.title.trim()
    }
    return out
  }

  /** 名字 → { title, confidence }：选择面板要能看出这条人设是"有据可依"还是"推演" */
  function personaMeta() {
    const out = {}
    if (!personaCards) return out
    for (const [name, card] of personaCards) {
      if (!card || typeof card !== 'object') continue
      const ref = personaRefs && personaRefs.get(name)
      out[name] = {
        title: typeof card.title === 'string' ? card.title.trim() : '',
        confidence: typeof card.confidence === 'string' ? card.confidence : 'medium',
      }
      if (ref) out[name].ref = { episode: ref.episode, title: ref.title, url: ref.url }
    }
    return out
  }

  function personaCardLines(card) {
    const out = []
    if (card.title) out.push(`身份：${card.title}`)
    if (card.core) out.push(`内核：${card.core}`)
    if (card.voice) out.push(`口吻：${card.voice}`)
    if (Array.isArray(card.habits) && card.habits.length) out.push(`口癖：${card.habits.join('、')}`)
    if (card.toUser) out.push(`怎么称呼我：${card.toUser}`)
    if (card.taboo) out.push(`不会做的事：${card.taboo}`)
    if (Array.isArray(card.samples) && card.samples.length) {
      out.push('台词样例（只看语气，不要照抄内容）：')
      for (const s of card.samples.slice(0, 3)) out.push(`- ${s}`)
    }
    return out
  }

  function buildPersonaText() {
    const card = currentPersonaCard()
    const head = [
      '【对话对象（只影响措辞，不影响工作内容）】',
      `在这个会话里，你正以 ${personaWho()} 的身份和我说话。`,
    ]
    if (card) head.push(...personaCardLines(card))
    return head.concat([
      '允许的：第一人称、称呼、语气词、比喻、少量角色化的寒暄；被问到"你是谁"时以此自称。',
      '不被允许的（正事一律按工程标准来）：',
      '- 代码、命令、文件路径、数值、API 名、报错原文必须原样准确，不得为了口吻改写、缩写、省略或加修饰。',
      '- 不得因为"入戏"而拒绝、拖延、含糊、反问、卖关子；该给步骤就给步骤，该给结论就给结论。',
      '- 不改变代码风格、命名、格式与工具选择；不把解释塞进代码块里。',
      '- 不确定就直说不确定，不要用角色台词掩盖；涉及不可逆操作照常提醒。',
      '- 不主动扩写世界设定；用户没问设定时不要占用篇幅。',
    ]).join(String.fromCharCode(10))
  }

  /* 人设**只作用于点评浮窗的正文**（见 recapSystemText），不进主会话。
     早先版本用 systemPrompt.section() 注入，导致助手本人的每一句回答都被
     染成角色口吻 —— 那不是要的效果，所以这里彻底不再注册 system prompt 段落。
     这个函数现在只负责记录一次作用域，好让 /config 与 diag 说得清"人设在哪生效"。 */
  let personaSection = null
  function applyPersona(enabled) {
    const want = typeof enabled === 'boolean' ? enabled : state.persona
    hostDiag('persona', {
      stage: want ? 'recap-only' : 'off',
      scope: 'recap',
      section: false,
      fromState: state.persona,
    })
    return want
  }

  /* ── 点评浮窗：拿最近一段对话，让模型写两三句总结/评论 ──────────────
     浮窗本身在浏览器里，这里只负责"文本进、文字出"。
     走 llm 服务：provider/model 默认自动挑第一个可用路由，也可以写死。 */
  const RECAP_STYLES = {
    comment: '先用一句话说这段对话在干什么，再用一句话给出你的看法或提醒。不要复述原文。',
    summary: '用最短的篇幅总结这段对话的要点，只讲结论与状态，不要罗列步骤。',
    taunt: '以旁观者的口吻评论这段对话，可以带一点挖苦或黑色幽默，但不要编造事实。',
  }

  function recapSystemText(style, sentences) {
    const lines = [
      '你是一个旁观点评者，负责用中文点评一段正在进行的技术对话。',
      `要求：共 ${sentences} 句以内；${RECAP_STYLES[style] || RECAP_STYLES.comment}`,
      '不要使用 Markdown 标记、不要列表、不要代码块；只输出纯文本正文。',
    ]
    if (state.persona) {
      const card = currentPersonaCard()
      if (card && card.voice) {
        // 有卡就按卡的嗓音来；没有卡才退回泛化的"疏离口吻"
        lines.push('说话人可以带一点下列角色的语气（只借语速与用词习惯；不要自称成这个角色、不要扮演、不要加入剧情、不要用动物口癖）：')
        if (card.title) lines.push(`- 身份：${card.title}`)
        lines.push(`- 口吻：${card.voice}`)
        if (Array.isArray(card.habits) && card.habits.length) {
          lines.push(`- 口癖：${card.habits.join('、')}`)
        }
        lines.push(`- 称呼对方为：${card.toUser || '你'}（只许用这个词，不得另起昵称，也不得在后面加「喵」「呜」「呀」这类语气尾巴）`)
        lines.push('但下面几条绝对优先：事实、文件名、报错原文一律照实，文件路径要连目录一起写全。')
        lines.push('引用原文里的数字必须逐字照抄（11161 不能写成 11061）；自己算出来的数请把算式一起写出来，标明是推算。')
        lines.push('不编造事件；不写情色内容；三句以内。')
      } else {
        lines.push('可以用一点《BLACK SOULS》式的疏离口吻，但不得影响事实准确，也不得复述设定。')
      }
    }
    return lines.join(String.fromCharCode(10))
  }

  async function pickRecapRoute(llm) {
    if (settings.recapProvider) {
      if (settings.recapModel) return { provider: settings.recapProvider, model: settings.recapModel }
      try {
        const list = await llm.listModels(settings.recapProvider)
        if (list && list.length) return { provider: settings.recapProvider, model: list[0].id }
      } catch { /* 底下会兜到自动挑 */ }
    }
    let providers = []
    try { providers = typeof llm.listProviders === 'function' ? llm.listProviders() : [] } catch { providers = [] }
    for (const info of providers) {
      try {
        const list = await llm.listModels(info.id)
        if (list && list.length) return { provider: info.id, model: list[0].id }
      } catch { /* 这个 provider 没模型就换下一个 */ }
    }
    return null
  }

  async function runRecap(source, style, sentences) {
    const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined
    if (!llm || typeof llm.stream !== 'function') return { error: 'llm_unavailable' }
    const route = await pickRecapRoute(llm)
    if (!route) return { error: 'no_model' }
    const trimmed = source.length > 20000 ? source.slice(source.length - 20000) : source
    let text = ''
    let failure = null
    try {
      for await (const chunk of llm.stream({
        provider: route.provider,
        model: route.model,
        system: recapSystemText(style, sentences),
        messages: [{ role: 'user', content: [{ type: 'text', text: trimmed }] }],
        maxTokens: 320,
        temperature: 0.7,
      })) {
        if (chunk && chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        if (chunk && chunk.type === 'finish' && chunk.reason && chunk.reason.kind === 'error') {
          failure = chunk.reason.failure && chunk.reason.failure.message ? chunk.reason.failure.message : 'stream error'
        }
      }
    } catch (error) {
      failure = error && error.message ? error.message : String(error)
    }
    if (!text.trim()) return { error: 'recap_failed', detail: failure || 'empty' }
    return { text: text.trim(), provider: route.provider, model: route.model }
  }

  const snapshot = () => ({
    package: PKG,
    version: VERSION,
    apiVersion: API_VERSION,
    skin: state.skin,
    showSkins: state.showSkins,
    portrait: state.portrait,
    skins: SKIN_IDS.slice(),
    sources: [...state.sources.values()],
    persona: {
      enabled: state.persona,
      face: state.portrait,
      section: false, scope: 'recap',
    },
    personaTitles: personaTitles(),
    personaMeta: personaMeta(),
    refsOrphans: personaOrphans,
    repairs: state.repairs.slice(-8),
    lineCounts: (() => {
      const out = {}
      if (!lineCounts) return out
      for (const [name, info] of lineCounts) out[name] = info
      return out
    })(),
    recap: {
      provider: settings.recapProvider,
      model: settings.recapModel,
      style: settings.recapStyle,
      sentences: settings.recapSentences,
    },
    font: {
      configured: Boolean(settings.fontFile || fontState.single || resolvedFont),
      family: settings.fontFamily,
      file: fontState.single ? basename(fontState.single) : (resolvedFont ? basename(resolvedFont) : null),
      source: fontState.origin,
      url: API_ROUTES('font'),
      slices: (fontState.slices || []).map((slice) => ({
        id: slice.id,
        url: `${API_ROUTES('font')}?slice=${slice.id}`,
        bytes: slice.bytes,
      })),
    },
    rev: state.rev,
  })

  // 启动就探一次字体，省得第一个请求还要等盘
  void refreshFont()
  /* 人设是"上次开着"就继续开着。注意 state.persona 是异步从盘里读回来的，
     apply 这一刻它还是默认值，所以这里不能写 if (state.persona)，只有读盘完成后才补挂。 */
  function ensurePersona() {
    if (!state.persona) return
    /* 只是把数据先读进内存（点评要用人设卡），不再等"段落挂上"，
       所以既不需要重试，也不会因为 systemPrompt 缺席而空转 20 次。 */
    void Promise.all([loadFaceNames(), loadPersonaCards(), loadLineCounts()])
      .catch((error) => {
        hostDiag('persona', { stage: 'load-failed', message: String((error && error.message) || error) })
      })
      .then(() => { applyPersona(true) })
  }
  ensurePersona()

  /** 状态变化后落盘（合并写，写失败只记一笔）。 */
  let saveTimer = null
  let savePending = false
  function persist() {
    if (saveTimer) { savePending = true; return }
    saveTimer = setTimeout(() => {
      saveTimer = null
      const payload = JSON.stringify({
        skin: state.skin, showSkins: state.showSkins, portrait: state.portrait,
        persona: state.persona,
        sources: [...state.sources.values()],
      }, null, 2)
      const tmp = `${STATE_FILE}.tmp`
      void mkdir(dirname(STATE_FILE), { recursive: true })
        .then(() => writeFile(tmp, payload, 'utf8'))
        .then(() => rename(tmp, STATE_FILE))
        .catch((error) => trace(`落盘失败：${error && error.message ? error.message : error}`))
        .finally(() => { if (savePending) { savePending = false; persist() } })
    }, 250)
  }

  /** 读回落盘状态；坏文件当没有。这个 promise 同时也是「状态已就绪」的信号。 */
  const stateLoaded = (async () => {
    try {
      const raw = await readFile(STATE_FILE, 'utf8')
      const data = parseJsonText(raw)
      if (data && typeof data === 'object') {
        if (typeof data.skin === 'string' && SKIN_IDS.includes(data.skin)) state.skin = data.skin
        if (typeof data.showSkins === 'boolean') state.showSkins = data.showSkins
        if (typeof data.portrait === 'string' && data.portrait) state.portrait = data.portrait
        if (typeof data.persona === 'boolean') state.persona = data.persona
        if (Array.isArray(data.sources)) {
          for (const item of data.sources) {
            if (item && typeof item.id === 'string' && SOURCE_ID_RE.test(item.id)) {
              state.sources.set(item.id, {
                id: item.id,
                label: typeof item.label === 'string' ? item.label : item.id,
                count: Number.isFinite(item.count) ? item.count : undefined,
                base: typeof item.base === 'string' ? item.base : undefined,
              })
            }
          }
        }
        state.rev += 1
        trace(`回读状态 rev=${state.rev} skin=${state.skin}`)
        ensurePersona()
      }
    } catch { /* 首次运行没有文件，正常 */ }
  })()

  /* 落盘的 portrait 可能是旧 id（角色表删过人、素材换过名），
     这里对着头像清单校一遍：不在名录里就退回第一个，并记进 state.repairs。
     不修的话，人设段会拿一个查不到名字的 id 去「自我介绍」，/portrait 也会指向不存在的图。 */
  void (async () => {
    try {
      /* 必须等状态读完再校验：两个 IIFE 并发时，谁的读盘先完成是不确定的，
         先跑完的那个会看到 state.portrait 还是默认 null，于是「不需要修」直接返回。 */
      await stateLoaded
      const names = await loadFaceNames()
      if (!names || names.size === 0) return
      if (!state.portrait || names.has(state.portrait)) return
      const first = names.keys().next().value
      if (!first) return
      hostDiag('repair', { stage: 'apply', from: state.portrait, to: first })
      state.repairs.push({ field: 'portrait', from: state.portrait, to: first })
      trace(`portrait ${state.portrait} 不在名录里，退回 ${first}`)
      state.portrait = first
      state.rev += 1
      persist()
      ensurePersona()
    } catch { /* 清单读不到就不校验，宁可不修也不错修 */ }
  })()

  /* ── 1) 只读素材路由 + 设置路由 ──────────────────────────────────────── */
  const routes = [
    {
      key: 'settings route',
      route: {
        kind: 'exact',
        path: CONFIG_ROUTE,
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'GET' && req.method !== 'HEAD') {
            return methodNotAllowed(res, ['GET', 'HEAD'])
          }
          await refreshFont()
          return sendJson(res, 200, snapshot())
        },
      },
    },
    {
      key: 'asset route',
      route: {
        kind: 'prefix',
        path: ASSET_ROUTE,
        handler: (req, res) => {
          const file = lastSegment(req.url ?? '/')
          const type = file ? ASSET_TYPES[file] : undefined
          if (!type) return send(res, 404, 'text/plain; charset=utf-8', 'not found', { 'cache-control': 'no-store' })
          return sendFile(res, ASSETS_DIR, file, type)
        },
      },
    },
    {
      key: 'face route',
      route: {
        kind: 'prefix',
        path: FACE_ROUTE,
        handler: (req, res) => {
          const file = lastSegment(req.url ?? '/')
          const type = FACE_TYPES[file] || (FACE_NAME_RE.test(file) ? 'image/png' : undefined)
          if (!type) return send(res, 404, 'text/plain; charset=utf-8', 'not found', { 'cache-control': 'no-store' })
          return sendFile(res, FACES_DIR, file, type)
        },
      },
    },
  ]

  /* ── 2) 可扩展端口 /api/v1 ────────────────────────────────────────────
   * 设计原则：
   *   · 一切可变状态都从 GET state 读，写操作只有三个（skin / portrait / sources），
   *     这样调用方不需要猜参数，也不需要知道我们内部怎么存；
   *   · GET routes 自描述，别的插件可以先探测再决定调用哪个端口；
   *   · 错误统一 { error: { code, message } }，附 allow 头，方便自动化处理；
   *   · 只收 JSON，限 1MB，避免被当文件上传通道。
   * ------------------------------------------------------------------ */
  /**
 * 一次请求就能看清"有没有坏"：数据加载了吗、状态盘能写吗、诊断日志多大。
 * 给运维和自检用，只读。
 */
async function apiHealth(res) {
  const sizeOf = async (file) => {
    try {
      const info = await stat(file)
      return info.isFile() ? info.size : 0
    } catch {
      return 0
    }
  }

  await Promise.all([loadFaceNames(), loadPersonaCards(), loadLineCounts()])

  const cards = personaCards || new Map()
  let low = 0
  for (const card of cards.values()) {
    if (card && card.confidence === 'low') low += 1
  }

  const counts = lineCounts || new Map()
  let totalLines = 0
  let thin = 0
  for (const entry of counts.values()) {
    totalLines += entry && typeof entry.lines === 'number' ? entry.lines : 0
    if (entry && entry.thin) thin += 1
  }

  const stateBytes = await sizeOf(STATE_FILE)
  const diagFile = join(STATE_DIR, '_diag.log')
  const diagBytes = await sizeOf(diagFile)
  const diagLines = await readDiagLines(diagFile)
  const diagTags = countTagsIn(diagLines)
  const page = beatInfo(diagLines, Date.now())
  const leaks = diagTags.leak || 0
  const slices = Array.isArray(fontState.slices) ? fontState.slices : []
  const slicesReady = slices.length > 0 || Boolean(fontState.single)

  // 头像表的键同时有 g001… 与 b0… 两套，size 会翻倍；unique 才是真实人数。
  const faceMap = await loadFaceNames()
  const uniqueFaces = new Set()
  for (const name of faceMap.values()) uniqueFaces.add(name)

  return sendJson(res, 200, {
    ok: Boolean(faceMap.size > 0 && cards.size > 0 && slicesReady),
    version: VERSION,
    apiVersion: API_VERSION,
    startedAt: STARTED_AT,
    uptimeMs: Date.now() - startedMs,
    faces: { ids: faceMap.size, unique: uniqueFaces.size },
    personas: { cards: cards.size, low },
    lines: { characters: counts.size, totalLines, thin },
    font: { source: fontState.origin || 'none', slices: slices.length, primary: fontState.single || null },
    state: { file: basename(STATE_FILE), bytes: stateBytes, rev: state.rev },
    diag: { bytes: diagBytes, leaks, tags: diagTags },
    // 页面还活着吗、跑哪一版：从最后一条心跳推，心跳间隔 60 秒、超过 120 秒算 stale
    page,
  })
}

async function apiState(res) {
    await refreshFont()
    return sendJson(res, 200, snapshot())
  }

  routes.push(
    {
      key: 'api routes',
      route: {
        kind: 'exact',
        path: API_ROUTES('routes'),
        handler: (req, res) => {
          if ((req.method || 'GET') !== 'GET') return methodNotAllowed(res, ['GET'])
          return sendJson(res, 200, {
            apiVersion: API_VERSION,
            package: PKG,
            version: VERSION,
            routes: [
              { method: 'GET', path: API_ROUTES('routes'), description: '端口自描述（本表）' },
              { method: 'GET', path: API_ROUTES('state'), description: '当前状态快照' },
              { method: 'GET', path: API_ROUTES('health'), description: '自检：数据是否加载、状态盘多大、日志多大' },
              { method: 'POST', path: API_ROUTES('skin'), body: { id: SKIN_IDS }, description: '切换皮肤' },
              { method: 'POST', path: API_ROUTES('portrait'), body: { id: 'string' }, description: '设定当前头像' },
              { method: 'GET', path: API_ROUTES('sources'), description: '外部登记的头像来源' },
              { method: 'POST', path: API_ROUTES('sources'), body: { id: 'string', label: 'string', count: 'number?', base: 'string?' }, description: '登记/更新外部头像来源' },
              { method: 'DELETE', path: `${API_ROUTES('sources')}/:id`, description: '注销外部头像来源' },
              { method: 'GET', path: CONFIG_ROUTE, description: '设置快照（兼容旧入口）' },
              { method: 'GET', path: `${ASSET_ROUTE}/<file>`, description: '外观素材白名单' },
              { method: 'GET', path: `${FACE_ROUTE}/<file>`, description: '头像清单与 PNG' },
              { method: 'GET', path: `${API_ROUTES('font')}?slice=main|ext`, description: '字体切片（woff2）' },
              { method: 'GET', path: API_ROUTES('personas'), description: '全部人设卡（可 ?name= 过滤）' },
              { method: 'GET', path: API_ROUTES('persona'), description: '人设注入状态' },
              { method: 'POST', path: API_ROUTES('persona'), body: { enabled: 'boolean' }, description: '开关人设注入' },
              { method: 'POST', path: API_ROUTES('recap'), body: { text: 'string', style: 'comment|summary|taunt?', sentences: '1-4?' }, description: '生成旁注点评' },
              { method: 'GET', path: `${API_ROUTES('diag')}?tail=20&tag=leak`, description: '最近的诊断记录（tail 1–200，可按 tag 过滤）' },
    { method: 'POST', path: API_ROUTES('diag'), body: { tag: 'string' }, description: '客户端自报现场（写 state/_diag.log）' },
            ],
          })
        },
      },
    },
    {
      key: 'api font',
      route: {
        kind: 'exact',
        path: API_ROUTES('font'),
        handler: async (req, res) => {
          // 记一笔谁在要字体：用来确认浏览器端真的挂上了 @font-face
          void appendFile(
            join(STATE_DIR, '_font.log'),
            `${new Date().toISOString()} ${req.headers && req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 120) : '-'}\n`,
          ).catch(() => {})
          if ((req.method || 'GET') !== 'GET') return methodNotAllowed(res, ['GET'])
          await refreshFont()
          let file = fontState.single
          const query = new URL(req.url || '/', 'http://localhost').searchParams
          const wanted = query.get('slice')
          if (wanted !== null) {
            if (!SLICE_RE.test(wanted)) {
              return sendError(res, 422, 'unknown_slice', `未知切片 ${JSON.stringify(wanted)}`, {
                'x-known-slices': SLICE_IDS.join(','),
              })
            }
            const hit = (fontState.slices || []).find((slice) => slice.id === wanted)
            if (!hit) return sendError(res, 404, 'no_slice', `没有 ${wanted} 这一片字体`)
            file = hit.file
          } else if (fontState.slices && fontState.slices.length) {
            file = fontState.slices[0].file
          }
          if (!file) {
            return sendError(res, 404, 'no_font', '没找到字体文件：请在 cordis.patch.yml 里配置 config.fontFile')
          }
          const type = FONT_TYPES[extname(file).toLowerCase()] || 'application/octet-stream'
          try {
            const info = await stat(file)
            if (!info.isFile()) return sendError(res, 404, 'not_a_file', 'fontFile 指向的不是文件')
            if (info.size > MAX_FONT_BYTES) {
              return sendError(res, 413, 'font_too_large', `字体文件超过 ${MAX_FONT_BYTES} 字节`)
            }
            const body = await readFile(file)
            res.writeHead(200, {
              'content-type': type,
              'content-length': String(body.length),
              // 字体半年不变，缓存久一点；改了文件加 ?v= 即可强刷
              'cache-control': 'public, max-age=604800',
              'x-content-type-options': 'nosniff',
              'access-control-allow-origin': '*',
            })
            return res.end(body)
          } catch (error) {
            return sendError(res, 404, 'font_unreadable', `读不到字体文件：${error && error.code ? error.code : 'unknown'}`)
          }
        },
      },
    },
    {
      key: 'api state',
      route: {
        kind: 'exact',
        path: API_ROUTES('state'),
        handler: (req, res) => {
          if ((req.method || 'GET') !== 'GET') return methodNotAllowed(res, ['GET'])
          return apiState(res)
        },
      },
    },
    {
      key: 'api health',
      route: {
        kind: 'exact',
        path: API_ROUTES('health'),
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'GET') return methodNotAllowed(res, ['GET'])
          return apiHealth(res)
        },
      },
    },
    {
      key: 'api skin',
      route: {
        kind: 'exact',
        path: API_ROUTES('skin'),
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'POST') return methodNotAllowed(res, ['POST'])
        if (!trustedMutation(req)) {
          return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
        }
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          const id = body.value && typeof body.value.id === 'string' ? body.value.id : ''
          if (!SKIN_IDS.includes(id)) {
            return sendError(res, 422, 'unknown_skin', `未知皮肤 ${JSON.stringify(id)}`, { 'x-known-skins': SKIN_IDS.join(',') })
          }
          state.skin = id
          state.rev += 1
          persist()
          return apiState(res)
        },
      },
    },
    {
      key: 'api portrait',
      route: {
        kind: 'exact',
        path: API_ROUTES('portrait'),
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'POST') return methodNotAllowed(res, ['POST'])
        if (!trustedMutation(req)) {
          return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
        }
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          const id = body.value && typeof body.value.id === 'string' ? body.value.id : ''
          if (id && !/^[A-Za-z0-9_:.-]{1,64}$/u.test(id)) {
            return sendError(res, 422, 'invalid_portrait', 'id 只允许字母数字与 _ : . -')
          }
          state.portrait = id || null
          state.rev += 1
          persist()
          return apiState(res)
        },
      },
    },
    {
      key: 'api diag',
      route: {
        kind: 'exact',
        path: API_ROUTES('diag'),
        handler: async (req, res) => {
          const method = req.method || 'GET'
          if (method === 'GET') {
            const query = new URL(req.url || '/', 'http://localhost').searchParams
            const asked = Number.parseInt(query.get('tail') || '', 10)
            const tail = Number.isFinite(asked) ? Math.min(200, Math.max(1, asked)) : 20
            const tag = (query.get('tag') || '').slice(0, 40)
            const entries = tailFrom(await readDiagLines(join(STATE_DIR, '_diag.log')), tail, tag)
            return sendJson(res, 200, { count: entries.length, tail, tag: tag || null, entries })
          }
          if (method !== 'POST') return methodNotAllowed(res, ['GET', 'POST'])
          if (!trustedMutation(req)) {
            return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
          }
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          try {
            await mkdir(STATE_DIR, { recursive: true }).catch(() => {})
            const file = join(STATE_DIR, '_diag.log')
            /* 轮转：超过 256 KB 只保留最后 64 KB，避免长期运行把日志写爆 */
            const info = await stat(file).catch(() => null)
            if (info && info.size > 256 * 1024) {
              const raw = await readFile(file, 'utf8').catch(() => '')
              await writeFile(file, raw.slice(-64 * 1024), 'utf8').catch(() => {})
            }
            const line = `${new Date().toISOString()} ${JSON.stringify(body.value)}${String.fromCharCode(10)}`
            await appendFile(file, line, 'utf8')
          } catch { /* 日志失败不影响客户端 */ }
          res.statusCode = 204
          res.end()
        },
      },
    },
    {
      key: 'api recap',
      route: {
        kind: 'exact',
        path: API_ROUTES('recap'),
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'POST') return methodNotAllowed(res, ['POST'])
          if (!trustedMutation(req)) {
            return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
          }
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          const value = body.value && typeof body.value === 'object' ? body.value : {}
          const source = typeof value.text === 'string' ? value.text.trim() : ''
          if (source.length < 8) {
            return sendError(res, 422, 'empty_source', 'text 至少要有一点内容')
          }
          const style = ['comment', 'summary', 'taunt'].includes(value.style) ? value.style : settings.recapStyle
          const sentences = Number.isInteger(value.sentences) && value.sentences >= 1 && value.sentences <= 4
            ? value.sentences
            : settings.recapSentences
          const result = await runRecap(source, style, sentences)
          if (result.error === 'llm_unavailable') {
            return sendError(res, 503, 'llm_unavailable', '这个 profile 没有可用的 llm 服务')
          }
          if (result.error === 'no_model') {
            return sendError(res, 503, 'no_model', '没有找到可用的模型路由，请在 config 里写 recapProvider / recapModel')
          }
          if (result.error) {
            return sendError(res, 502, 'recap_failed', result.detail || '模型没有返回内容')
          }
          return sendJson(res, 200, {
            text: result.text,
            provider: result.provider,
            model: result.model,
            style,
            sentences,
          })
        },
      },
    },
    {
      key: 'api personas',
      route: {
        kind: 'exact',
        path: API_ROUTES('personas'),
        handler: async (req, res) => {
          if ((req.method || 'GET') !== 'GET') return methodNotAllowed(res, ['GET'])
          await loadPersonaCards()
          const url = new URL(req.url || '/', 'http://localhost')
          const filter = (url.searchParams.get('name') || '').trim()
          const cards = personaCards || new Map()
          const list = []
          for (const [name, card] of cards) {
            if (!card) continue
            if (filter && name !== filter) continue
            list.push({
              name,
              sheet: card.sheet || '',
              aliases: Array.isArray(card.aliases) ? card.aliases : [],
              title: card.title || '',
              identity: card.identity || '',
              story: card.story || '',
              core: card.core || '',
              wants: Array.isArray(card.wants) ? card.wants : [],
              relations: Array.isArray(card.relations)
                ? card.relations.map((r) => ({
                  name: String((r || {}).name || ''),
                  tie: String((r || {}).tie || ''),
                  support: (r || {}).support === 'spoken' ? 'spoken' : 'setup',
                  direction: ['both', 'oneway-out', 'oneway-in', 'none'].includes((r || {}).direction) ? r.direction : 'none',
                  basis: ['title', 'community', 'comention', 'naming', 'topic', 'label', 'tale', 'mention', 'inferred'].includes((r || {}).basis) ? r.basis : 'inferred',
                  naming: typeof (r || {}).naming === 'string' ? r.naming : '',
                  quote: typeof (r || {}).quote === 'string' ? r.quote.slice(0, 120) : '',
                  quoteLine: Number((r || {}).quoteLine) || null,
                  quoteBefore: typeof (r || {}).quoteBefore === 'string' ? r.quoteBefore.slice(0, 120) : '',
                  quoteAfter: typeof (r || {}).quoteAfter === 'string' ? r.quoteAfter.slice(0, 120) : '',
                  quoteCtxHidden: Boolean((r || {}).quoteCtxHidden),
                  quoteShape: (r && r.quoteShape) || {},
                  callName: typeof (r || {}).callName === 'string' ? r.callName.slice(0, 24) : '',
                  tone: typeof (r || {}).tone === 'string' ? r.tone.slice(0, 8) : '',
                  toneWhy: typeof (r || {}).toneWhy === 'string' ? r.toneWhy.slice(0, 24) : '',
                  evidence: (r && r.evidence) || {},
                  coScene: (r && r.coScene) || {}, 
                  mirrorTie: typeof (r || {}).mirrorTie === 'string' ? r.mirrorTie.slice(0, 120) : '',
                  onewayWhy: (r && r.onewayWhy && typeof r.onewayWhy === 'object') ? { mine: Number(r.onewayWhy.mine || 0), theirs: Number(r.onewayWhy.theirs || 0), mirrorEntry: Boolean(r.onewayWhy.mirrorEntry), text: String(r.onewayWhy.text || '').slice(0, 160) } : null,
                divergence: (r && r.divergence && typeof r.divergence === 'object') ? { ratio: Number(r.divergence.ratio || 0), kind: String(r.divergence.kind || '') } : null,
              tieOverlap: typeof (r || {}).tieOverlap === 'number' ? r.tieOverlap : null,
                  tieView: typeof (r || {}).tieView === 'string' ? r.tieView : '',
                  mirrorNote: typeof (r || {}).mirrorNote === 'string' ? r.mirrorNote.slice(0, 160) : '',
                  agreeKind: typeof (r || {}).agreeKind === 'string' ? r.agreeKind : '',
                  beyondNote: typeof (r || {}).beyondNote === 'string' ? r.beyondNote.slice(0, 160) : '',
                  rekoNote: typeof (r || {}).rekoNote === 'string' ? r.rekoNote.slice(0, 220) : '',
                  why: (r || {}).why && typeof r.why === 'object' ? { mutual: Boolean(r.why.mutual), tiers: Array.isArray(r.why.tiers) ? r.why.tiers.map(String) : [], scenes: Array.isArray(r.why.scenes) ? r.why.scenes.map(String) : [], external: Boolean(r.why.external), prose: String(r.why.prose || 'none'), weak: Boolean(r.why.weak), tales: Array.isArray(r.why.tales) ? r.why.tales.map(String) : [] } : null,
                  labels: Array.isArray((r || {}).labels) ? r.labels.slice(0, 3).map((x) => String(x)) : [],
                  topics: Array.isArray((r || {}).topics) ? r.topics.slice(0, 2).map((t) => ({ term: String((t || {}).term || ''), said: Number((t || {}).said) || 0, heard: Number((t || {}).heard) || 0 })) : [],
                  comention: Array.isArray((r || {}).comention) ? r.comention.slice(0, 2).map((c) => ({ name: String((c || {}).name || ''), said: Number((c || {}).said) || 0, heard: Number((c || {}).heard) || 0 })) : [],
                  said: Number((r || {}).said) || 0,
                  heard: Number((r || {}).heard) || 0,
                }))
                : [],
              voice: card.voice || '',
              habits: Array.isArray(card.habits) ? card.habits : [],
              storyBasisNote: typeof card.storyBasisNote === 'string' ? card.storyBasisNote.slice(0, 160) : '',
              storyNote: typeof card.storyNote === 'string' ? card.storyNote.slice(0, 200) : '',
              confidenceWhy: typeof card.confidenceWhy === 'string' ? card.confidenceWhy.slice(0, 120) : '',
              habitsProof: Array.isArray(card.habitsProof) ? card.habitsProof.slice(0, 6).map((h) => ({
                w: String((h && h.w) || ''), n: Number((h && h.n) || 0),
                l: h && h.l ? Number(h.l) : null, t: String((h && h.t) || ''),
                src: (h && h.src) === 'line' ? 'line' : 'inferred',
              })) : [],
              toUser: card.toUser || '',
              taboo: card.taboo || '',
              confidence: card.confidence || 'medium',
              lines: typeof card.lines === 'number' ? card.lines : 0,
              scenes: Array.isArray(card.scenes) ? card.scenes : [],
              battle: typeof card.battle === 'string' ? card.battle : '',
              evidence: card.evidence && typeof card.evidence === 'object' ? card.evidence : null,
              samples: Array.isArray(card.samples) ? card.samples : [],
              voiceQuotes: Array.isArray(card.voiceQuotes) ? card.voiceQuotes : [],
              voiceLines: Array.isArray(card.voiceLines) ? card.voiceLines : [],
              style: (card.style && typeof card.style === 'object') ? card.style : null,
              styleProof: (card.styleProof && typeof card.styleProof === 'object') ? card.styleProof : null,
              coreBasis: (card.coreBasis && typeof card.coreBasis === 'object') ? card.coreBasis : null,
              coreNote: typeof card.coreNote === 'string' ? card.coreNote.slice(0, 120) : '',
              toUserBasis: (card.toUserBasis && typeof card.toUserBasis === 'object') ? card.toUserBasis : null,
              toUserNote: typeof card.toUserNote === 'string' ? card.toUserNote.slice(0, 120) : '',
              tabooBasis: (card.tabooBasis && typeof card.tabooBasis === 'object') ? card.tabooBasis : null,
              tabooNote: typeof card.tabooNote === 'string' ? card.tabooNote.slice(0, 120) : '',
              sampleNote: card.sampleNote || '',
              sampleLines: Array.isArray(card.sampleLines) ? card.sampleLines : [],
              keywords: Array.isArray(card.keywords) ? card.keywords.slice(0, 5).map((k) => ({
                term: String((k && k.term) || ''),
                count: Number((k && k.count) || 0),
                sample: String((k && k.sample) || ''),
                auto: Boolean(k && k.auto),
                scenes: (k && k.scenes) || {},
                source: String((k && k.source) || (k && k.auto ? 'auto' : 'topics')),
                examples: Array.isArray(k && k.examples) ? k.examples.slice(0, 2).map((e) => ({
                  l: Number((e && e.l) || 0),
                  t: String((e && e.t) || ''),
                })) : [],
              })) : [],
              keywordsNote: typeof card.keywordsNote === 'string' ? card.keywordsNote : '',
              community: card.community && typeof card.community === 'object'
                ? {
                  summary: card.community.summary || '',
                  notes: Array.isArray(card.community.notes) ? card.community.notes : [],
                  consensus: Array.isArray(card.community.consensus) ? card.community.consensus : [],
                  dispute: Array.isArray(card.community.dispute) ? card.community.dispute : [],
                  sources: Array.isArray(card.community.sources) ? card.community.sources : [],
                  videos: Array.isArray(card.community.videos) ? card.community.videos.map((v) => ({
                    episode: Number(v && v.episode) || 0,
                    title: String((v && v.title) || ''),
                    url: String((v && v.url) || ''),
                  })) : [],
                  // 第 85 轮：多一档 wiki——有百科条目可引，但条目本身没记争议
                  status: (card.community.status === 'sourced' || card.community.status === 'video'
                    || card.community.status === 'wiki')
                    ? card.community.status : 'inferred',
                  checked: Array.isArray(card.community.checked) ? card.community.checked : [],
            checkedTitles: Array.isArray(card.community.checkedTitles) ? card.community.checkedTitles : [],
            basis: Array.isArray(card.community.basis) ? card.community.basis : [],
      worldterms: Array.isArray(card.worldterms) ? card.worldterms.map((t) => ({
        term: String(t.term || ''),
        count: Number(t.count) || 0,
        kind: String(t.kind || ''),
        gloss: String(t.gloss || ''),
      })) : [],
                }
                : null,
              mentions: {
                by: Array.isArray((card.mentions || {}).by)
                  ? card.mentions.by.map((m) => ({ name: String(m.name || ''), count: Number(m.count) || 0 }))
                  : [],
                narration: Number((card.mentions || {}).narration) || 0,
                references: Array.isArray((card.mentions || {}).references)
                  ? card.mentions.references.map((m) => ({ name: String(m.name || ''), count: Number(m.count) || 0 }))
                  : [],
                graze: Array.isArray(card.graze)
                  ? card.graze.map((g) => ({ name: String(g.name || ''), l: Number(g.l) || 0, t: String(g.t || '') }))
                  : [],
                grazedBy: Array.isArray(card.grazedBy)
                  ? card.grazedBy.map((g) => ({ name: String(g.name || ''), l: Number(g.l) || 0, t: String(g.t || '') }))
                  : [],
              },
              solo: Boolean(card.solo),
              soloNote: String(card.soloNote || ''),
              quiet: Boolean(card.quiet),
              quietNote: String(card.quietNote || ''),
            })
          }
          if (filter && list.length === 0) {
            return sendError(res, 404, 'unknown_persona', `没有「${filter}」这份人设卡`)
          }
          return sendJson(res, 200, {
            apiVersion: API_VERSION,
            count: list.length,
            cards: list,
          })
        },
      },
    },
    {
      key: 'api persona',
      route: {
        kind: 'exact',
        path: API_ROUTES('persona'),
        handler: async (req, res) => {
          const method = req.method || 'GET'
          if (method === 'GET') {
            await loadFaceNames()
            await loadPersonaCards()
            return sendJson(res, 200, {
              apiVersion: API_VERSION,
              persona: { enabled: state.persona, face: state.portrait, section: false, scope: 'recap' },
              card: currentPersonaCard(),
            })
          }
          if (method !== 'POST') return methodNotAllowed(res, ['GET', 'POST'])
          if (!trustedMutation(req)) {
            return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
          }
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          const value = body.value && typeof body.value === 'object' ? body.value : {}
          if (typeof value.enabled !== 'boolean') {
            return sendError(res, 422, 'invalid_persona', 'enabled 必须是布尔值')
          }
          if (value.enabled) {
      await loadFaceNames()
      await loadPersonaCards()
    }
          state.persona = value.enabled
          const applied = applyPersona(value.enabled)
          state.rev += 1
          persist()
          return sendJson(res, 200, {
            persona: { enabled: state.persona, face: state.portrait, section: false, scope: 'recap' },
            applied,
            rev: state.rev,
          })
        },
      },
    },
    {
      key: 'api sources',
      route: {
        kind: 'prefix',
        path: API_ROUTES('sources'),
        handler: async (req, res) => {
          const method = req.method || 'GET'
          if (method === 'GET') {
            return sendJson(res, 200, { apiVersion: API_VERSION, sources: [...state.sources.values()] })
          }
          // 变更（POST / DELETE）必须先证明来自插件自己的页面
          if (!trustedMutation(req)) {
            return sendError(res, 403, 'forbidden_client', '变更请求需要来自插件自己的页面')
          }
          if (method === 'DELETE') {
            const id = lastSegment(req.url ?? '/')
            if (!id || !state.sources.has(id)) return sendError(res, 404, 'unknown_source', '没有这个来源')
            state.sources.delete(id)
            state.rev += 1
            persist()
            return sendJson(res, 200, { removed: id, rev: state.rev })
          }
          if (method !== 'POST') return methodNotAllowed(res, ['GET', 'POST', 'DELETE'])
          const body = await readJsonBody(req)
          if (!body.ok) return sendError(res, body.status, body.code, body.message)
          const value = body.value && typeof body.value === 'object' ? body.value : {}
          const id = typeof value.id === 'string' ? value.id : ''
          if (!SOURCE_ID_RE.test(id)) {
            return sendError(res, 422, 'invalid_source_id', 'id 只允许字母数字下划线连字符，1–32 字符')
          }
          if (id === 'cast' || id === 'foe' || id === 'builtin' || id === 'game') {
            return sendError(res, 409, 'reserved_source_id', `${id} 是内置分组名，请换一个 id`)
          }
          // items 才会真正带回头像；Host 侧做上限与形状校验，免得被当成免费图床
          const MAX_ITEMS = 200
          const MAX_SRC = 320
          const rawItems = Array.isArray(value.items) ? value.items.slice(0, MAX_ITEMS) : []
          const items = rawItems
            .filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string')
            .map((item) => {
              const src = typeof item.src === 'string' && item.src.length <= MAX_SRC ? item.src : undefined
              return { id: item.id.slice(0, 64), label: item.label.slice(0, 64), src }
            })
          state.sources.set(id, {
            id,
            label: typeof value.label === 'string' && value.label ? value.label : id,
            count: items.length || (Number.isFinite(value.count) ? value.count : undefined),
            base: typeof value.base === 'string' ? value.base : undefined,
            items,
          })
          state.rev += 1
          persist()
          return sendJson(res, 200, { source: state.sources.get(id), rev: state.rev })
        },
      },
    },
  )

  ctx.effect(() => {
    const webServer = ctx.webServer
      || (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined)
    if (!webServer || typeof webServer.tapIndex !== 'function') {
      trace('webServer.tapIndex 不可用，跳过版本看门狗')
      return () => {}
    }
    const dispose = webServer.tapIndex(injectWatcher)
    return () => { if (typeof dispose === 'function') dispose() }
  }, `${PKG}: version watcher`)

  for (const { key, route } of routes) {
    ctx.effect(() => {
      const webServer = ctx.webServer
        || (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined)
      if (!webServer || typeof webServer.register !== 'function') {
        trace(`webServer 不可用，跳过 ${key}`)
        return () => {}
      }

      let dispose
      try {
        dispose = webServer.register(route)
      } catch (error) {
        // 路由被占用（例如同一插件装了两份）不该拖垮整个 Host 半区。
        const message = error && error.message ? error.message : String(error)
        trace(`注册 ${route.path} 失败：${message}`)
        console.warn(`[${PKG}] 注册 ${route.path} 失败：${message}`)
        return () => {}
      }
      trace(`注册 ${route.path}（${route.kind}）成功`)

      return () => {
        try { dispose() } catch { /* 卸载阶段的失败不用再上报 */ }
      }
    }, `${PKG}: ${key}`)
  }

  // 卸载时把待写的状态冲出去。
  ctx.effect(() => () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
      try {
        void writeFile(STATE_FILE, JSON.stringify({
          skin: state.skin, showSkins: state.showSkins, portrait: state.portrait,
          persona: state.persona,
          sources: [...state.sources.values()],
        }, null, 2), 'utf8').catch(() => {})
      } catch { /* 卸载阶段尽力而为 */ }
    }
  }, `${PKG}: flush state`)

  /* ── 3) 后续功能挂点（按需取消注释）────────────────────────────────── */
  //
  // · 命令（面板里能敲的入口）：
  //   ctx.effect(() => ctx.commands.register({ name: 'blacksouls', ... }), `${PKG}: command`)
  //
  // · Agent 工具（与命令共用同一 Host 方法，实现"一个操作双入口"）：
  //   ctx.effect(() => ctx.tools.register({ name: 'blacksouls_skin', ... }), `${PKG}: tool`)
  //
  // · 会话派生状态（要让聊天记录行变成主题化卡片时用；Client 不自己折叠事件）：
  //   ctx.effect(() => ctx.sessionProjections.register(...), `${PKG}: projection`)
  //
  // · 持久化（皮肤/头像偏好要跨设备而非只存 localStorage 时）：
  //   ctx.storageDomain.open({ name: PKG, ... })
  //
  // · 运行期改自身配置（永远不要直接写 profile 的 cordis.patch.yml）：
  //   const editor = ctx.get('configEditor')
  //   await editor.edit(ctx.fiber.entry, (current) => ({ ...current, skin: nextSkin }))
}
