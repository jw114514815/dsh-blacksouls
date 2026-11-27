/**
 * 回归汇总的判定逻辑：把「子脚本跑出来的一行统计」翻译成一个明确结论。
 *
 * 抽出来的理由：`tools/check.mjs` 原来只会算 `ok = parsed && failed===0 && status===0`，
 * 于是子脚本**崩溃**时（退出码非 0、但末行统计是 0 failed）表格打出
 * 「✗ 数据一致性 0 passed, 0 failed」，合计也写「0 failed」——
 * 数字与结论互相打脸，看不出到底是崩溃还是断言失败。这里把四种情况分开。
 *
 * 纯函数，不碰文件系统，`tools/smoke.mjs` 直接 import 来测。
 */

/** 结论取值：ok / failed / crashed / unparsed。 */
export const VERDICTS = ['ok', 'failed', 'crashed', 'unparsed']

/**
 * @param {{parsed: boolean, failed: number, status: number|null}} input
 *   parsed：末行是否符合「✓ xxx: N passed, M failed」
 *   failed：解析出的失败断言数
 *   status：子进程退出码（null 表示被信号杀掉）
 * @returns {'ok'|'failed'|'crashed'|'unparsed'}
 */
export function classify(input) {
  const parsed = Boolean(input && input.parsed)
  const failed = Number(input && input.failed) || 0
  const status = input ? input.status : null

  // 末行不是统计、进程又没正常退：脚本自己炸了（抛异常时根本走不到打印统计那行）
  if (!parsed) return status === 0 ? 'unparsed' : 'crashed'
  if (failed > 0) return 'failed'
  // 统计说 0 failed，但进程没正常退：同样是崩溃，不是通过
  if (status !== 0) return 'crashed'
  return 'ok'
}

/**
 * 汇总多套结果。
 * @param {Array<{title: string, passed: number, failed: number, verdict: string}>} results
 */
export function summarize(results) {
  const list = Array.isArray(results) ? results : []
  const totalPassed = list.reduce((sum, item) => sum + (Number(item.passed) || 0), 0)
  const totalFailed = list.reduce((sum, item) => sum + (Number(item.failed) || 0), 0)
  const crashed = list.filter((item) => item.verdict === 'crashed').map((item) => item.title)
  const unparsed = list.filter((item) => item.verdict === 'unparsed').map((item) => item.title)
  const failedTitles = list.filter((item) => item.verdict === 'failed').map((item) => item.title)
  return {
    ok: list.length > 0 && list.every((item) => item.verdict === 'ok'),
    passed: totalPassed,
    failed: totalFailed,
    crashed,
    unparsed,
    failedTitles,
  }
}

/**
 * 一行给终端看的结论说明；`ok` 时返回空串（不占篇幅）。
 * @param {{verdict: string, status: number|null, failed: number}} item
 */
export function reasonText(item) {
  const verdict = item && item.verdict
  if (verdict === 'crashed') {
    const code = item.status === null ? '被信号终止' : `退出码 ${item.status}`
    return `崩溃：${code}（统计里 0 failed 不代表通过）`
  }
  if (verdict === 'failed') return `断言失败：${Number(item.failed) || 0} 条`
  if (verdict === 'unparsed') return '看不懂输出：末行不是「✓ xxx: N passed, M failed」'
  return ''
}

/**
 * 合计行的那句话，把「崩溃」与「断言失败」分开说。
 * @param {ReturnType<typeof summarize>} summary
 */
export function summaryText(summary) {
  const head = `${summary.ok ? '✓' : '✗'} 合计 ${summary.passed} passed, ${summary.failed} failed`
  const notes = []
  if (summary.crashed.length) notes.push(`崩溃 ${summary.crashed.length} 个子脚本（${summary.crashed.join('、')}）`)
  if (summary.failedTitles.length) notes.push(`断言失败 ${summary.failedTitles.length} 个（${summary.failedTitles.join('、')}）`)
  if (summary.unparsed.length) notes.push(`输出无法解析 ${summary.unparsed.length} 个（${summary.unparsed.join('、')}）`)
  return notes.length ? `${head}　— ${notes.join('；')}` : head
}
