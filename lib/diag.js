/**
 * 诊断日志的纯函数：读行、数 tag、取最近若干条、从心跳推页面状态。
 *
 * 单独成模块的理由：这些函数不碰 ctx，可以脱离 cordis 直接单测
 * （`tools/smoke.mjs` 会 import 它，把"心跳多久算 stale"这类判断锁住）。
 * 副作用只有一次 `readFile`，读不到就当空文件。
 */
import { readFile } from 'node:fs/promises'

/**
 * 读整份 `_diag.log` 并按行切开（空行丢掉）。
 * 读不动（文件不存在 / 权限）就当空文件，不让诊断失败把健康检查拖红。
 * @returns {Promise<string[]>}
 */
async function readDiagLines(file) {
  const raw = await readFile(file, 'utf8').catch(() => '')
  return raw.split(String.fromCharCode(10)).filter((line) => line.trim())
}

/**
 * 数每种 tag 各有多少条。
 * @param {string[]} lines readDiagLines() 的输出
 * @returns {Record<string, number>} 形如 `{ apply: 12, open: 3, 'leak-ok': 1 }`
 */
function countTagsIn(lines) {
  const tags = Object.create(null)
  const re = /"tag":"([^"]{1,40})"/u
  for (const line of lines) {
    const hit = re.exec(line)
    if (!hit) continue
    tags[hit[1]] = (tags[hit[1]] || 0) + 1
  }
  return tags
}

/**
 * 从行里取最近若干条；每行格式是 `ISO时间 空格 JSON`，
 * JSON 解析失败的行按原文带回，不丢证据。
 * @param {string[]} lines
 * @param {number} limit 取多少条
 * @param {string} tagFilter 只保留这个 tag（空串表示不过滤）
 * @returns {Array<{at: string, tag: string, data: object|null, raw?: string}>}
 */
function tailFrom(lines, limit, tagFilter) {
  const out = []
  for (let index = lines.length - 1; index >= 0 && out.length < limit; index -= 1) {
    const line = lines[index]
    const cut = line.indexOf(' ')
    const at = cut > 0 ? line.slice(0, cut) : ''
    const rest = cut > 0 ? line.slice(cut + 1) : line
    let data = null
    try { data = JSON.parse(rest) } catch { data = null }
    const tag = (data && typeof data.tag === 'string') ? data.tag : ''
    if (tagFilter && tag !== tagFilter) continue
    out.push(data ? { at, tag, data } : { at, tag, data: null, raw: rest.slice(0, 400) })
  }
  return out.reverse()
}

/** 超过这个岁数的心跳就不算「页面还活着」（心跳间隔是 60 秒）。 */
const STALE_BEAT_MS = 120000

/**
 * 从心跳条目推出「页面还在不在跑、跑的是哪一版」。
 * 没有心跳记录（页面还没刷新到带心跳的版本）返回 null。
 * @param {string[]} lines
 * @param {number} now 毫秒时间戳，测试时可注入
 */
function beatInfo(lines, now) {
  const entries = tailFrom(lines, 1, 'beat')
  const last = entries[entries.length - 1]
  if (!last || !last.data) return null
  const at = Date.parse(last.at)
  const ageMs = Number.isFinite(at) ? Math.max(0, now - at) : null
  const version = typeof last.data.version === 'string' ? last.data.version : ''
  return {
    version,
    ageMs,
    stale: ageMs === null ? true : ageMs > STALE_BEAT_MS,
    beat: typeof last.data.beat === 'number' ? last.data.beat : null,
  }
}


export { readDiagLines, countTagsIn, tailFrom, beatInfo, STALE_BEAT_MS }
