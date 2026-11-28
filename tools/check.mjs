/**
 * 一条命令跑完所有回归：smoke（Host 端口）/ client（浏览器半区纯函数）/ data（数据一致性）。
 *
 *   node tools/check.mjs              # 跑全部，末尾给汇总表
 *   node tools/check.mjs --json       # 只输出一份 JSON（给 CI 或其它脚本吃）
 *   node tools/check.mjs --only data  # 只跑指定几项，逗号分隔：smoke,client,data
 *   node tools/check.mjs --verbose    # 顺带把每个子检查的原话打出来
 *
 * 为什么不用 stdio:'pipe'：沙箱下 spawn 捕获子进程输出会 EPERM（打不开命名管道），
 * 所以子进程的标准输出重定向到临时文件，跑完再读。exit code 仍可正常取到。
 */
import { spawnSync } from 'node:child_process'
import { openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classify, reasonText, summarize, summaryText } from '../lib/report.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, '..')

const argv = process.argv.slice(2)
const wantJson = argv.includes('--json')
const verbose = argv.includes('--verbose')

// 两种写法都收：--only=data,client 与 --only data,client
let only = null
const inline = argv.find((item) => item.startsWith('--only='))
if (inline) {
  only = inline.slice('--only='.length)
} else {
  const at = argv.indexOf('--only')
  if (at >= 0 && argv[at + 1] && !argv[at + 1].startsWith('--')) only = argv[at + 1]
}
only = only ? only.split(',').map((item) => item.trim()).filter(Boolean) : null

const SUITES = [
  {
    key: 'smoke',
    title: 'Host 端口',
    script: join(HERE, 'smoke.mjs'),
    covers: '17 个 HTTP 端点、守卫（403/405/415/422/503）、状态持久化',
  },
  {
    key: 'client',
    title: '浏览器半区',
    script: join(HERE, 'check_client.mjs'),
    covers: 'faceGroups/safeSrc/placeRecap 等纯函数真跑（含变异验证过的断言）',
  },
  {
    key: 'dom',
    title: '真浏览器焦点',
    script: join(HERE, 'check_focus_dom.mjs'),
    covers: '无头 Edge 里真跑 focusDescriptor/focusPolicy/stopIdOf（真 activeElement/contains/contenteditable）',
  },
  {
    key: 'ring',
    title: '真浏览器抽屉',
    script: join(HERE, 'check_ring_dom.mjs'),
    covers: '无头 Edge 里真跑 startRingStage：悬停开合、按住内腔取戒指、拖动、重力、落盘、卸载',
  },
  {
    key: 'data',
    title: '数据一致性',
    script: join(HERE, 'check_data.mjs'),
    covers: '头像↔名录↔台词↔人设卡、敏感词、控制字节、打包清单、三处版本',
  },
]

const picks = only ? SUITES.filter((suite) => only.includes(suite.key)) : SUITES
if (!picks.length) {
  console.error(`--only 里没有可跑的项目：${only.join(',')}`)
  process.exit(2)
}

const results = []
for (const suite of picks) {
  const outFile = join(tmpdir(), `dsbs-check-${suite.key}-${process.pid}.log`)
  const fd = openSync(outFile, 'w')
  const started = Date.now()
  const child = spawnSync(process.execPath, [suite.script], {
    cwd: PKG,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', fd, fd],
  })
  const ms = Date.now() - started

  let output = ''
  try {
    output = readFileSync(outFile, 'utf8')
  } catch {
    output = ''
  }
  try {
    rmSync(outFile, { force: true })
  } catch {
    /* 临时文件删不掉不影响结果 */
  }

  // 各脚本末行格式统一为「✓ xxx: N passed, M failed」
  const tail = output.trim().split(/\r?\n/).pop() || ''
  const parsed = /(\d+)\s+passed,\s+(\d+)\s+failed/.exec(tail)
  const passed = parsed ? Number(parsed[1]) : 0
  const failed = parsed ? Number(parsed[2]) : 0

  const verdict = classify({ parsed: Boolean(parsed), failed, status: child.status })
  const record = {
    key: suite.key,
    title: suite.title,
    covers: suite.covers,
    passed,
    failed,
    verdict,
    ok: verdict === 'ok',
    status: child.status,
    ms,
    detail: '',
    output: verbose ? output : undefined,
  }
  // 崩溃要留证据：抓输出里第一段像报错的行（Node 栈顶/Error: …），否则只报个退出码没法查
  if (verdict === 'crashed') {
    const lines = output.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    // 先找「真正像报错的那一段」（`TypeError: …` / `Error: …`），别把 ESM loader 的栈尾当证据
    const at = lines.findIndex((line) => /^(?:[A-Z]\w*)?Error\b|^Thrown at|\bCannot find\b/u.test(line))
    const head = at >= 0 ? lines.slice(at, at + 3) : lines.slice(-3)
    record.detail = [reasonText(record), ...head].join(' ⏎ ')
  } else if (verdict === 'failed' || verdict === 'unparsed') {
    record.detail = reasonText(record)
    if (verdict === 'unparsed') record.detail += ' ⏎ ' + output.trim().split(/\r?\n/).slice(-4).join(' ⏎ ')
  }
  results.push(record)
}

const summary = summarize(results)
const totalPassed = summary.passed
const totalFailed = summary.failed
const allOk = summary.ok

if (wantJson) {
  console.log(JSON.stringify({
    ok: allOk,
    passed: totalPassed,
    failed: totalFailed,
    crashed: summary.crashed,
    unparsed: summary.unparsed,
    suites: results.map(({ output, ...rest }) => rest),
  }, null, 2))
} else {
  for (const item of results) {
    const mark = item.ok ? '✓' : '✗'
    const verdictTag = item.verdict === 'ok' ? '' : `[${item.verdict}] `
    console.log(`${mark} ${verdictTag}${item.title.padEnd(6, ' ')} ${String(item.passed).padStart(3)} passed, ${String(item.failed).padStart(2)} failed   ${item.ms} ms  — ${item.covers}`)
    if (!item.ok && item.detail) console.log(`    ${item.detail}`)
    if (item.output) console.log(item.output.trimEnd())
  }
  console.log(`\n${summaryText(summary)}`)
}

process.exit(allOk ? 0 : 1)
