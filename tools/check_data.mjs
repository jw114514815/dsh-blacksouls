#!/usr/bin/env node
/**
 * 数据一致性检查：把「素材 / 台词 / 人设 / 打包清单」四套数据对一遍账。
 *
 *   node tools/check_data.mjs
 *   node tools/check_data.mjs --quiet     # 只在有问题时输出
 *
 * 只读、不写任何文件；有问题时退出码为 1，可以直接挂到提交前检查里。
 * 同时会把「人设不出现色情词汇（维多利亚 / 三月兔 / 赫伊尔除外）」这条硬约束
 * 当成一条断言来跑——以前只靠 build_personas.py 里的一次性扫描，容易忘。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve, dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, '..')
const LINES_DIR = resolve(PKG, '..', 'BLACKSOULS-台词')

const quiet = process.argv.includes('--quiet')
const rows = []
let failed = 0

function check(name, ok, detail) {
  rows.push({ name, ok, detail })
  if (!ok) failed += 1
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/* ── 1. 头像：清单 / 文件 / 名录 三处对齐 ─────────────────────────── */
let manifest = { count: 0, portraits: [] }
const facesDir = join(PKG, 'assets', 'faces')
try {
  manifest = readJson(join(facesDir, 'manifest.json'))
  const files = readdirSync(facesDir).filter((name) => name.endsWith('.png'))
  check('头像清单条数 = PNG 文件数', manifest.portraits.length === files.length,
    `${manifest.portraits.length} vs ${files.length}`)
  const missing = manifest.portraits.filter((row) => !existsSync(join(facesDir, `${row.id}.png`)))
  check('清单里每条都能找到 PNG', missing.length === 0, missing.length ? missing.slice(0, 5).map((m) => m.id) : '')
  const extraDeclared = manifest.count !== manifest.portraits.length
  check('manifest.count 与实际条数一致', !extraDeclared, `${manifest.count} vs ${manifest.portraits.length}`)
} catch (error) {
  check('读头像清单', false, String(error && error.message))
}

/* ── 2. 台词索引：插件侧汇总 vs 台词目录原始索引 ──────────────────── */
let lineIndex = null
try {
  lineIndex = readJson(join(PKG, 'assets', 'lines', 'index.json'))
  check('台词索引有角色', lineIndex.characters > 0, `${lineIndex.characters} 人 / ${lineIndex.totalLines} 行`)
  if (existsSync(join(LINES_DIR, '_index.json'))) {
    const raw = readJson(join(LINES_DIR, '_index.json'))
    // 旁白、_其他角色 这类是合集档，不是角色，不参与"每个角色都要有"的比对
    const isCharacter = (name) => !name.startsWith('_') && name !== '旁白' && name !== '其他角色'
    const rawNames = Object.keys(raw).filter(isCharacter)
    const missingInPlugin = rawNames.filter((name) => !lineIndex.counts[name])
    check('台词目录里的每个角色都在插件索引里', missingInPlugin.length === 0,
      missingInPlugin.slice(0, 6).join('、'))
    const rawTotal = rawNames.reduce((sum, name) => sum + (Number(raw[name].lines) || 0), 0)
    check('角色档总行数一致（不含旁白/合集）', rawTotal === lineIndex.totalLines,
      `${rawTotal} vs ${lineIndex.totalLines}`)
  } else {
    check('台词目录存在', false, LINES_DIR)
  }
} catch (error) {
  check('读台词索引', false, String(error && error.message))
}

/* ── 3. 人设：覆盖名录、样例非空、不出现禁用词 ────────────────────── */
const ALLOW_ADULT = new Set(['维多利亚', '三月兔', '赫伊尔'])
const BANNED = [
  '交尾', '交配', '性交', '性行为', '性器', '阴道', '阴部', '股间', '下体', '臀部',
  '肉棒', '肉壁', '射精', '内射', '中出', '高潮', '绝顶', '淫', '奸', '强暴', '强奸',
  '凌辱', '调教', '触手', '孕', '发情', '裸体', '媚肉', '荡妇', '呻吟', '舔', '勃起',
  '乳', '屁股', '色情', '性冲动', '性欲', '情色', '交合', '射出', '爱液', '淫乱',
  '破处', '初夜', '玩弄', '调情', '肉感', '湿了', '胸部', '吸一吸', '肉奴', '奴隶',
  '同床', '共寝', '脱衣', '全裸', '内衣',
]

try {
  const personas = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const names = Object.keys(personas)
  check('人设卡数量与头像角色数一致（可少不可多）', names.length <= manifest.portraits.length,
    `${names.length} 张卡 / ${manifest.portraits.length} 个头像`)

  const emptySamples = names.filter((name) => {
    const card = personas[name]
    return !Array.isArray(card.samples) || card.samples.length === 0
  })
  check('每张人设卡都有台词样例', emptySamples.length === 0, emptySamples.join('、'))

  const noVoice = names.filter((name) => !personas[name].voice)
  check('每张人设卡都有口吻描述', noVoice.length === 0, noVoice.join('、'))

  const offenders = []
  for (const name of names) {
    if (ALLOW_ADULT.has(name)) continue
    const card = personas[name]
    const text = [card.title, card.core, card.voice, card.toUser, card.taboo]
      .concat(Array.isArray(card.habits) ? card.habits : [])
      .concat(Array.isArray(card.samples) ? card.samples : [])
      .filter(Boolean)
      .join('\n')
    const hits = BANNED.filter((word) => text.includes(word))
    if (hits.length) offenders.push(`${name}:${hits.join('/')}`)
  }
  check('人设里没有色情词汇（维多利亚/三月兔/赫伊尔除外）', offenders.length === 0,
    offenders.slice(0, 6).join(' '))

  const low = names.filter((name) => personas[name].confidence === 'low')
  check('low 置信度角色有标注理由', low.every((name) => Boolean(personas[name].sampleNote)),
    low.filter((name) => !personas[name].sampleNote).join('、'))
} catch (error) {
  check('读人设卡', false, String(error && error.message))
}

/* ── 4. 打包清单：exports / files 指到的路径真的存在 ──────────────── */
try {
  const pkg = readJson(join(PKG, 'package.json'))
  const paths = Object.values(pkg.exports || {})
    .filter((value) => typeof value === 'string' && !value.includes('*'))
  const missing = paths.filter((rel) => !existsSync(join(PKG, rel)))
  check('exports 指向的文件都存在', missing.length === 0, missing.join('、'))
  check('files 含 assets（否则字体与头像不会随包分发）', (pkg.files || []).includes('assets'),
    JSON.stringify(pkg.files || []))
  check('files 里不含 tools / state（不把脚本与本机状态带走）',
    !(pkg.files || []).some((entry) => entry === 'tools' || entry === 'state'),
    JSON.stringify(pkg.files || []))
  const dsh = pkg.dsh || {}
  check('dsh.bundle.patch 指向存在的文件',
    Boolean(dsh.bundle && existsSync(join(PKG, dsh.bundle.patch || ''))), JSON.stringify(dsh.bundle || {}))
  const versionIndex = (readFileSync(join(PKG, 'index.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1]
  const versionClient = (readFileSync(join(PKG, 'client.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1]
  check('package.json / index.js / client.js 版本一致',
    pkg.version === versionIndex && pkg.version === versionClient,
    `${pkg.version} / ${versionIndex} / ${versionClient}`)
} catch (error) {
  check('读 package.json', false, String(error && error.message))
}

/* ── 5. 下发文本的总闸：任何 JSON / Markdown 都不许带裸控制字节 ──────── */
try {
  const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u
  const targets = [
    join(PKG, 'assets', 'personas', 'index.json'),
    join(PKG, 'assets', 'lines', 'index.json'),
    join(PKG, 'assets', 'faces', 'manifest.json'),
  ]
  const docsDir = join(PKG, 'docs')
  for (const name of readdirSync(docsDir)) {
    if (name.endsWith('.md')) targets.push(join(docsDir, name))
  }
  const dirty = []
  for (const file of targets) {
    if (!existsSync(file)) continue
    const raw = readFileSync(file, 'utf8')
    if (CONTROL.test(raw)) dirty.push(basename(file))
  }
  check('下发的 JSON / Markdown 不含裸控制字节', dirty.length === 0, dirty.join('、'))

  // 顺带把 U+FFFD（解码失败留下的替换符）也当成脏数据
  const broken = []
  for (const file of targets) {
    if (!existsSync(file)) continue
    if (readFileSync(file, 'utf8').includes('\ufffd')) broken.push(basename(file))
  }
  check('下发的文本不含 U+FFFD 替换符', broken.length === 0, broken.join('、'))
} catch (error) {
  check('扫描下发文本', false, String(error && error.message))
}

/* ── 输出 ─────────────────────────────────────────────────────────── */
// 第 11 轮：低置信度的卡不许硬凑样例
try {
  const cards7 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const low = Object.entries(cards7).filter(([, c]) => c.confidence === 'low')
  const badLow = low.filter(([, c]) => (c.samples || []).length > 2 || !String(c.sampleNote || '').trim())
  check('低置信度的卡样例不超过 2 条且写清推定', badLow.length === 0, badLow.slice(0, 3).map(([n]) => n).join(','))
  const noHit = Object.entries(cards7).filter(([, c]) => {
    const e = c.evidence || {}
    return Number(e.lines) <= 6 && Number(e.sampleHits) === 0
  })
  check('极短档案的样例必须能逐字回原文', noHit.length === 0, noHit.slice(0, 3).map(([n]) => n).join(','))
} catch (error) {
  check('低置信度闸', false, String(error && error.message))
}

// 台词语料的两道新闸（第 13 轮）：
// 1) 样例不许露骨（与 tools/textsan.py 的 EROTIC_TOKENS 同口径）
// 2) 语料够厚的卡，样例必须能逐字回到原文
{
  const cards9 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const EROTIC = /(鸡巴|鸡鸡|肉棒|阴茎|阴部|浴室|奶子|乳房|乳头|小宝宝|生孩子|小穴|屁股|顶住|硬硬|硬了|揉|插进|插入|发情|高潮|交合|色气|亲亲|\u2661|\u2665|〇鸡)/
  const hits = []
  for (const [name, card] of Object.entries(cards9)) {
    for (const line of card.samples || []) if (EROTIC.test(String(line))) hits.push(name + ' -> ' + line)
  }
  check('台词样例里没有露骨句子', hits.length === 0, hits.slice(0, 3).join(' | '))
  // 家庭向四卡：档案里绝大部分台词按政策（不含色情）要排除，样例一律手写，故豁免此闸
  const POLICY_HAND = new Set(['妹妹爱丽丝', '母亲爱丽丝', '女儿爱丽丝', '次女爱丽丝'])
  const fat = Object.entries(cards9)
    .filter(([n, c]) => !POLICY_HAND.has(n) && Number((c.evidence || {}).usable) >= 30 && Number((c.evidence || {}).sampleHits) === 0)
    .map(([n]) => n)
  check('可用 ≥30 行的卡样例至少 1 条逐字命中', fat.length === 0, fat.slice(0, 5).join(','))
  const verbatim = Object.values(cards9).filter((c) => Number((c.evidence || {}).sampleHits) > 0).length
  check('至少 30 张卡的样例逐字来自原文', verbatim >= 30, 'verbatim=' + verbatim)
}

// 「按来源」筛选与出处清单（第 15 轮）
{
  const html = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('总览页有「有来源 / 无来源」两枚按钮', html.includes('data-status="sourced"') && html.includes('data-status="inferred"'))
  const cards9 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const needChecked = Object.entries(cards9)
    .filter(([, c]) => !((c.community || {}).sources || []).length)
    .filter(([, c]) => !((c.community || {}).checked || []).length)
    .map(([n]) => n)
  check('无来源的卡都写了「查过哪些站点」', needChecked.length === 0, needChecked.slice(0, 5).join(','))
  const marked = (html.match(/data-status="/g) || []).length
  check('每张卡都带 data-status', marked >= Object.keys(cards9).length + 2, 'marked=' + marked)
}

const pad = (text, width) => String(text).padEnd(width, ' ')
const width = Math.max(...rows.map((row) => row.name.length)) + 2
// 第 18 轮：关系条目的台词支撑（spoken / setup）
try {
  const personaCards = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const allRel = []
  for (const [name, card] of Object.entries(personaCards)) {
    for (const rel of card.relations || []) allRel.push([name, rel])
  }
  const bad = allRel.filter(([, r]) => !r || (r.support !== 'spoken' && r.support !== 'setup'))
  check('关系条目：每条都有 support（spoken / setup）', bad.length === 0, `${allRel.length - bad.length}/${allRel.length}`)
  const spoken = allRel.filter(([, r]) => r.support === 'spoken')
  check('关系条目：至少 8 条有台词互称', spoken.length >= 8, `count=${spoken.length} / ${allRel.length}`)
  const badCounts = allRel.filter(([, r]) => !Number.isInteger(Number(r.said)) || !Number.isInteger(Number(r.heard)) || Number(r.said) < 0 || Number(r.heard) < 0)
  check('关系条目：said/heard 都是非负整数', badCounts.length === 0, badCounts.slice(0, 3).map(([n]) => n).join(','))
  const mismatch = allRel.filter(([, r]) => (r.support === 'spoken') !== ((Number(r.said) + Number(r.heard)) >= 2))
  check('关系条目：support 与互称次数自洽', mismatch.length === 0, mismatch.slice(0, 3).map(([n]) => n).join(','))
} catch (error) {
  check('关系支撑闸', false, String(error && error.message))
}

// 第 51 轮：人物志视频作为社区侧证据（status 三档）
try {
  const cards51 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const list51 = Object.entries(cards51)
  const st51 = list51.map(([, c]) => ((c.community || {}).status) || 'inferred')
  const bad51 = st51.filter((x) => !['sourced', 'video', 'inferred', 'wiki'].includes(x))
  check('视频证据：status 只能是 sourced/video/inferred/wiki', bad51.length === 0, bad51.slice(0, 3).join(','))
  const vids51 = list51.flatMap(([n, c]) => (((c.community || {}).videos) || []).map((v) => ({ n, v })))
  check('视频证据：至少 10 张带人物志视频', vids51.length >= 10, `count=${vids51.length}`)
  const badVid = vids51.filter(({ v }) => !String(v.url || '').startsWith('https://')
    || !(Number(v.episode) >= 1) || !String(v.title || '').trim())
  check('视频证据：每条都有 https + 正整数集数 + 标题', badVid.length === 0, badVid.slice(0, 2).map((x) => x.n).join(','))
  const videoOnly = list51.filter(([, c]) => ((c.community || {}).status) === 'video')
  check('视频证据：video 档卡数 ≥ 2 且每张都收录了视频',
      videoOnly.length >= 2 && videoOnly.every(([, c]) => ((c.community || {}).videos || []).length),
      `count=${videoOnly.length}`)
  const html51 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const vidDom = (html51.match(/class="vidlink"/g) || []).length
  check('视频证据：页面「人物志 第 N 集」数 = JSON 视频数', vidDom === vids51.length, `${vidDom} vs ${vids51.length}`)
} catch (error) {
  check('视频证据闸', false, String(error && error.message))
}

// 第 52 轮：台词关键词（keywords）
try {
  const cards52 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const list52 = Object.entries(cards52)
  const withKw = list52.filter(([, c]) => Array.isArray(c.keywords) && c.keywords.length > 0)
  check('关键词：至少 20 张卡有关键词', withKw.length >= 20, `count=${withKw.length}`)
  const names52 = new Set(list52.map(([n]) => n))
  const bad52 = withKw.flatMap(([n, c]) => c.keywords
    .filter((k) => !String(k.term || '').trim() || !(Number(k.count) >= 2) || names52.has(String(k.term)))
    .map((k) => `${n}:${k.term}`))
  check('关键词：词非空、≥2 次、且不是角色名', bad52.length === 0, bad52.slice(0, 3).join(','))
  const many52 = withKw.filter(([, c]) => c.keywords.length > 5)
  check('关键词：每张最多 5 个', many52.length === 0, many52.slice(0, 2).map(([n]) => n).join(','))
  const html52 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const chip52 = (html52.match(/<span class="kw( kw-auto)?">/g) || []).length
  const want52 = withKw.reduce((n, [, c]) => n + c.keywords.length, 0)
  check('关键词：页面 chip 数 = JSON 词数', chip52 === want52, `${chip52} vs ${want52}`)

  // 第 56 轮：关键词的场景拆分
  const scBad56 = []
  let scWith56 = 0
  let scBattle56 = 0
  for (const [n, c] of withKw) {
    for (const k of c.keywords) {
      const sc = k.scenes
      if (!sc || typeof sc !== 'object' || Array.isArray(sc)) { scBad56.push(n + ':' + k.term + ':no-object'); continue }
      let sum = 0
      for (const [t, v] of Object.entries(sc)) {
        if (t !== '剧情' && t !== '战斗') scBad56.push(n + ':' + k.term + ':key')
        if (!Number.isInteger(v) || v < 0) scBad56.push(n + ':' + k.term + ':value')
        sum += Number(v) || 0
      }
      if (sum > Number(k.count)) scBad56.push(n + ':' + k.term + ':' + sum + '>' + k.count)
      if (sc['剧情']) scWith56 += 1
      if (sc['战斗']) scBattle56 += 1
    }
  }
  check('关键词场景：结构合法且 ≤ 出现次数', scBad56.length === 0, scBad56.slice(0, 3).join(','))
  check('关键词场景：至少 8 个词出现于战斗', scBattle56 >= 8, String(scBattle56))
  const kwsc56 = (html52.match(/<i class="kwsc">/g) || []).length
  const want56 = withKw.reduce((n, [, c]) => n + c.keywords.filter((k) => k.scenes && Object.keys(k.scenes).length).length, 0)
  check('关键词场景：页面小字数 = 有场景的词数', kwsc56 === want56, `${kwsc56} vs ${want56}`)
  check('关键词场景：剧情档小字也在（≥20）', scWith56 >= 20, String(scWith56))

  // 第 59 轮：关系原话的行号（quoteLine）
  const cardsQ59 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const htmlQ59 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const rels59 = []
  for (const card of Object.values(cardsQ59)) {
    for (const rel of (card.relations || [])) rels59.push(rel)
  }
  const quoteWithLine59 = rels59.filter((r) => r.quote && Number.isInteger(r.quoteLine) && r.quoteLine > 0)
  check('原话行号：至少 10 条原话带行号', quoteWithLine59.length >= 10, String(quoteWithLine59.length))
  check('原话行号：编号都在 1..4000', quoteWithLine59.every((r) => r.quoteLine <= 4000), '')
  const relCite59 = (htmlQ59.match(/」 <a class="cite" href="lines[.]html[?]n=/g) || []).length
  check('原话行号：页面标注数 = 带行号的原话数', relCite59 === quoteWithLine59.length, relCite59 + ' vs ' + quoteWithLine59.length)

  // 第 58 轮：样例行号（sampleLines）
  const cards58 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withLine58 = Object.values(cards58).filter((c) => Array.isArray(c.sampleLines) && c.sampleLines.some((n) => Number.isInteger(n) && n > 0))
check('样例行号：至少 40 张有行号', withLine58.length >= 40, String(withLine58.length))
  let badLine58 = null
  for (const [name, card] of Object.entries(cards58)) {
    const rows = Array.isArray(card.sampleLines) ? card.sampleLines : []
    const samples = Array.isArray(card.samples) ? card.samples : []
    if (rows.length !== samples.length) { badLine58 = name + ' 长度不等'; break }
    const bad = rows.find((n) => n !== null && (!Number.isInteger(n) || n < 1 || n > 4000))
    if (bad) { badLine58 = name + ' 行号越界 ' + bad; break }
  }
  check('样例行号：与样例一一对应且落在合法范围', !badLine58, badLine58 || '')
  const html58 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const citeCount58 = (html58.match(/<a class="cite" href="lines[.]html[?]n=/g) || []).length
  const lineTotal58 = Object.values(cards58).reduce((n, c) => n + (Array.isArray(c.sampleLines) ? c.sampleLines.filter((x) => Number.isInteger(x) && x > 0).length : 0), 0)
check('样例行号：页面 #L 标注数 − 原话标注 = 有行号的样例数', citeCount58 - relCite59 === lineTotal58, (citeCount58 - relCite59) + ' vs ' + lineTotal58 + '（页 ' + citeCount58 + ' − 原话 ' + relCite59 + '）')

  // 第 61 轮：台词原文页（docs/lines.html）
  const linesPath61 = join(PKG, 'docs', 'lines.html')
  check('原文页：docs/lines.html 存在', existsSync(linesPath61))
  check('原文页：共享行号核心 tools/lines_core.py 存在', existsSync(join(PKG, 'tools', 'lines_core.py')))
  if (existsSync(linesPath61)) {
    const html61 = readFileSync(linesPath61, 'utf8')
    const cards61 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
    const names61 = Object.keys(cards61)
    const missOpt = names61.filter((n) => !html61.includes('<option value="' + n + '"'))
    check('原文页：49 个角色都能被选中', missOpt.length === 0, missOpt.slice(0, 3).join(','))
    const m61 = html61.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
    check('原文页：带内联数据', Boolean(m61))
    if (m61) {
      const data61 = JSON.parse(m61[1])
      check('原文页：数据覆盖的角色数 = 卡片数', Object.keys(data61).length === names61.length,
        `${Object.keys(data61).length} vs ${names61.length}`)
      const RED61 = '（这一句不宜展示）'
      const erotic61 = /(鸡巴|肉棒|阴茎|阴道|小穴|奶子|乳房|乳头|射精|口交|性交|做爱|高潮|发情|淫|强奸)/
      let bad61 = []
      let checked61 = 0
      for (const n of names61) {
        const rows = data61[n] || []
        for (const r of rows) {
          const body = r[0]
          const red = r[1]
          if (red) continue
          if (RED61 === body) continue
          if (erotic61.test(body)) bad61.push(n + ': ' + body.slice(0, 12))
          checked61 += 1
        }
      }
      check('原文页：可见句子不含色情词', bad61.length === 0, bad61.slice(0, 2).join(' | '))
      // 卡上的 #L 必须能在该角色行列表里指到同一句
      let alignOk = 0
      let alignBad = []
      for (const n of names61) {
        const rows = data61[n] || []
        const card = cards61[n] || {}
        const pairs = []
        for (const r of (card.relations || [])) pairs.push([r.quote, r.quoteLine])
        const samples = card.samples || []
        const lines = card.sampleLines || []
        samples.forEach((v, i) => pairs.push([v, lines[i]]))
        for (const [text, ln] of pairs) {
          if (!text || !Number.isInteger(ln)) continue
          const row = rows[ln - 1]
          if (!row) { alignBad.push(n + ' L' + ln + ' 越界'); continue }
          const key = String(text).replace(/\s+/g, '').slice(0, 12)
          if (row[1] || String(row[0]).replace(/\s+/g, '').includes(key)) alignOk += 1
          else alignBad.push(n + ' L' + ln)
        }
      }
      check('原文页：#L 与页面第 N 行逐条对得上', alignBad.length === 0, alignBad.slice(0, 3).join(','))
      check('原文页：可核对引文 ≥ 150 条', alignOk >= 150, String(alignOk))
    }
  }

  // 第 57 轮：小节截图工具（tools/shot_section.py）
  const shotPath57 = join(PKG, 'tools', 'shot_section.py')
  check('截图工具：shot_section.py 存在', existsSync(shotPath57))
  if (existsSync(shotPath57)) {
    const shot57 = readFileSync(shotPath57, 'utf8')
    check('截图工具：支持 --self-check', shot57.includes('--self-check'))
    check('截图工具：有自动裁边（trim）', shot57.includes('def trim(') && shot57.includes('WEBP'))
    check('截图工具：读的是 personas.html 生成物', shot57.includes('personas.html'))
  }
  const shotOut57 = join(PKG, 'docs', 'preview-persona-kwscene.webp')
  check('截图工具：已产出关键词小节预览图', existsSync(shotOut57), shotOut57)
} catch (error) {
  check('关键词闸', false, String(error && error.message))
}

// 第 54 轮：关键词留白说明（keywordsNote）
try {
  const cards = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const all = Object.values(cards)
  const withKw = all.filter((c) => Array.isArray(c.keywords) && c.keywords.length > 0)
  const withNote = all.filter((c) => typeof c.keywordsNote === 'string' && c.keywordsNote.trim())
  check('关键词说明：与关键词互斥', withNote.every((c) => !(Array.isArray(c.keywords) && c.keywords.length > 0)))
  check('关键词说明：数量 = 无关键词卡数', withNote.length === all.length - withKw.length, `${withNote.length} vs ${all.length - withKw.length}`)
  check('关键词说明：写明零命中依据', withNote.every((c) => c.keywordsNote.includes('关键词表') && c.keywordsNote.includes('零命中')))
  const notes = (html.match(/<span class="kw-n">/g) || []).length
  check('关键词说明：页面渲染数一致', notes === withNote.length, `${notes} vs ${withNote.length}`)
} catch (error) {
  check('关键词说明闸', false, String(error && error.message))
}

// 第 53 轮：字段表（persona_schema.md）
try {
  const schemaPath = join(PKG, 'docs', 'persona_schema.md')
  check('字段表：文件存在', existsSync(schemaPath))
  const schema = readFileSync(schemaPath, 'utf8')
  const rowCount = (schema.match(/^\| `[a-zA-Z]+` \|/gm) || []).length
  check('字段表：至少 20 个字段行', rowCount >= 20, `rows=${rowCount}`)
  const cards53 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const total53 = Object.keys(cards53).length
  const allKeys = new Set()
  for (const c of Object.values(cards53)) Object.keys(c).forEach((k) => allKeys.add(k))
  check('字段表：字段行数 = 数据里的字段数', rowCount === allKeys.size, `${rowCount} vs ${allKeys.size}`)
  const battle53 = Object.values(cards53).filter((c) => c.battle).length
  const kw53 = Object.values(cards53).filter((c) => Array.isArray(c.keywords) && c.keywords.length).length
  check('字段表：可选字段统计与数据一致',
    schema.includes('`battle` —— ' + battle53 + '/' + total53)
    && schema.includes('`keywords` —— ' + kw53 + '/' + total53),
    `battle=${battle53} keywords=${kw53}`)
  check('字段表：写明必备/可选与一致性段', schema.includes('## 可选字段一览') && schema.includes('## 一致性'))
} catch (error) {
  check('字段表闸', false, String(error && error.message))
}

// 第 50 轮：一条命令重建（verify_personas.py）
try {
  const vp = readFileSync(join(PKG, 'tools', 'verify_personas.py'), 'utf8')
  const stepNames = ['build', 'lint', 'audit', 'fields', 'matrix', 'pairs', 'pairs_view', 'schema', 'viewer']
  const stepCount = stepNames.filter((n) => vp.includes('("' + n + '"')).length
  check('重建入口：脚本存在且含 9 个步骤', stepCount === stepNames.length, `count=${stepCount}`)
  check('重建入口：失败会返回非零', /return 0 if ok_all else 1/.test(vp))
  check('重建入口：打印关键数字', vp.includes('关键数字') && /有社区\/人物志来源|有社区来源/.test(vp))
  check('重建入口：不吞子进程错误', vp.includes('returncode != 0') && vp.includes('stderr'))
} catch (error) {
  check('重建入口闸', false, String(error && error.message))
}

// 第 49 轮：对照表把注解也带上
try {
  const cards49 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  let pairs49 = 0, noted49 = 0
  for (const c of Object.values(cards49)) {
    for (const r of (c.relations || [])) {
      if (!r || !String(r.mirrorTie || '').trim()) continue
      pairs49 += 1
      if (String(r.mirrorNote || '').trim() || String(r.beyondNote || '').trim()) noted49 += 1
    }
  }
  const md49 = readFileSync(join(PKG, 'docs', 'persona_pairs_view.md'), 'utf8')
  const rows49 = md49.split('\n').filter((l) => /^\| \d\.\d\d \|/.test(l))
  check('对照表：行数 = 对数', rows49.length === pairs49, `${rows49.length} vs ${pairs49}`)
  check('对照表：注解列有内容', rows49.filter((l) => !/\| — \|$/.test(l.trim())).length >= noted49,
    `${rows49.filter((l) => !/\| — \|$/.test(l.trim())).length} vs ${noted49}`)
  check('对照表：写明分布与两类注解', md49.includes('互认·内容') && md49.includes('视角差') && md49.includes('句式之外'))
  check('对照表：每行都有重叠度', rows49.every((l) => /^\| \d\.\d\d \|/.test(l)))
} catch (error) {
  check('对照表闸', false, String(error && error.message))
}

// 第 48 轮：句式之外（beyondNote）
try {
  const cards48 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const tem48 = []
  for (const [name, c] of Object.entries(cards48)) {
    for (const r of (c.relations || [])) {
      if (r && r.agreeKind === '互认·措辞') tem48.push({ name, r })
    }
  }
  check('句式之外：每对措辞型都写了注解', tem48.every((x) => String(x.r.beyondNote || '').trim().length >= 12),
    String(tem48.filter((x) => String(x.r.beyondNote || '').trim().length < 12).length))
  check('句式之外：注解只出现在措辞型对上', Object.values(cards48).every((c) => (c.relations || []).every((r) => !String(r.beyondNote || '').trim() || r.agreeKind === '互认·措辞')))
  const h48 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('句式之外：页面渲染了注解', (h48.match(/class="beyondnote"/g) || []).length === tem48.length,
    `${(h48.match(/class="beyondnote"/g) || []).length} vs ${tem48.length}`)
} catch (error) {
  check('句式之外闸', false, String(error && error.message))
}

// 第 47 轮：一致的对再分「内容 / 措辞」
try {
  const cards47 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const agree47 = []
  for (const [name, c] of Object.entries(cards47)) {
    for (const r of (c.relations || [])) {
      if (r && r.tieView === '一致') agree47.push({ name, r })
    }
  }
  const kinds47 = ['互认·内容', '互认·措辞', '单向记录']
  check('互认分级：每对一致都有分级', agree47.every((x) => kinds47.includes(String(x.r.agreeKind || ''))),
    String(agree47.filter((x) => !kinds47.includes(String(x.r.agreeKind || ''))).length))
  check('互认分级：内容型至少 3 对', agree47.filter((x) => x.r.agreeKind === '互认·内容').length >= 3,
    String(agree47.filter((x) => x.r.agreeKind === '互认·内容').length))
  check('互认分级：分级只出现在一致的对上', Object.values(cards47).every((c) => (c.relations || []).every((r) => !String(r.agreeKind || '').trim() || r.tieView === '一致')))
  const h47 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('互认分级：页面渲染了分级小签', (h47.match(/互认·内容|互认·措辞|单向记录/g) || []).length >= agree47.length)
} catch (error) {
  check('互认分级闸', false, String(error && error.message))
}

// 第 46 轮：视角差注解
try {
  const cards46 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const low46 = []
  for (const [name, c] of Object.entries(cards46)) {
    for (const r of (c.relations || [])) {
      if (r && r.tieView === '几乎不重叠') low46.push({ name, r })
    }
  }
  check('视角差：每对低重叠都写了注解', low46.every((x) => String(x.r.mirrorNote || '').trim().length >= 10),
    String(low46.filter((x) => String(x.r.mirrorNote || '').trim().length < 10).length))
  check('视角差：注解只出现在低重叠的对上', Object.values(cards46).every((c) => (c.relations || []).every((r) => !String(r.mirrorNote || '').trim() || r.tieView === '几乎不重叠')))
  const h46 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('视角差：页面渲染了注解', (h46.match(/class="mirrornote"/g) || []).length === low46.length,
    `${(h46.match(/class="mirrornote"/g) || []).length} vs ${low46.length}`)
} catch (error) {
  check('视角差闸', false, String(error && error.message))
}

// 第 45 轮：双向对照（重叠度 + 报告）
try {
  const cards45 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withMirror45 = []
  for (const [name, c] of Object.entries(cards45)) {
    for (const r of (c.relations || [])) {
      if (r && String(r.mirrorTie || '').trim()) withMirror45.push({ name, r })
    }
  }
  check('双向对照：每对都有重叠度', withMirror45.every((x) => typeof x.r.tieOverlap === 'number' && x.r.tieOverlap >= 0 && x.r.tieOverlap <= 1),
    String(withMirror45.filter((x) => typeof x.r.tieOverlap !== 'number').length))
  check('双向对照：tieView 取值合法', withMirror45.every((x) => ['一致', '两套说法', '几乎不重叠'].includes(String(x.r.tieView || ''))),
    withMirror45.filter((x) => !['一致', '两套说法', '几乎不重叠'].includes(String(x.r.tieView || ''))).map((x) => x.name).join(','))
  const rpt45 = readFileSync(join(PKG, 'docs', 'persona_pairs_view.md'), 'utf8')
  const lineCount45 = rpt45.split('\n').filter((l) => /^\| \d\.\d\d \|/.test(l)).length
  check('双向对照：报告行数 = 对数', lineCount45 === withMirror45.length, `${lineCount45} vs ${withMirror45.length}`)
  check('双向对照：报告写明三种判定', rpt45.includes('几乎不重叠') && rpt45.includes('两套说法'))
  const h45 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('双向对照：页面渲染了重叠度标签', h45.includes('两边写法'))
} catch (error) {
  check('双向对照闸', false, String(error && error.message))
}

// 第 44 轮：镜像关系（对方怎么写）
try {
  const cards44 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  let withMirror = 0
  const missing44 = []
  for (const [name, c] of Object.entries(cards44)) {
    for (const r of (c.relations || [])) {
      if (!r || !String(r.mirrorTie || '').trim()) continue
      withMirror += 1
      const other = String(r.name || '').split(' / ')[0].trim()
      const oc = cards44[other]
      if (!oc) { missing44.push(name + '→' + other); continue }
      // 镜像必须真能反查：对方卡里得有一条写着她（或她的组合段）
      const back = (oc.relations || []).some((or) => String(or.name || '').split(' / ').map((x) => x.trim()).includes(name))
      if (!back) missing44.push(name + '→' + other)
    }
  }
  check('镜像关系：至少 15 条带「对方写的是」', withMirror >= 15, String(withMirror))
  check('镜像关系：每条都能在对方卡里反查到', missing44.length === 0, missing44.slice(0, 3).join(','))
  const h44 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('镜像关系：页面渲染了 class="mirror"', h44.includes('class="mirror"'))
} catch (error) {
  check('镜像关系闸', false, String(error && error.message))
}

// 第 43 轮：句式统计 + 隐语式色情拦阻
try {
  const cards43 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withSt = Object.entries(cards43).filter(([, c]) => c.style && c.style.lines)
  check('句式统计：至少 40 张卡有统计', withSt.length >= 40, String(withSt.length))
  const badNum = withSt.filter(([, c]) => {
    const st = c.style
    return !(typeof st.avgLen === 'number' && st.avgLen > 1 && st.avgLen < 80 && typeof st.ask === 'number' && st.ask >= 0 && st.ask <= 100 && typeof st.lines === 'number' && st.lines >= 8)
  })
  check('句式统计：数值在合理范围', badNum.length === 0, badNum.map(([n]) => n).join(','))
  // 隐语式色情：这三类句子不许出现在样例/口气原话/关系原话里
  const SLIP = /(和你做|做了|做过|那种事|要了我|给你生|脱\s*[下掉])/
  const slips = []
  for (const [name, c] of Object.entries(cards43)) {
    for (const key of ['samples', 'voiceQuotes']) {
      for (const q of (c[key] || [])) if (SLIP.test(q)) slips.push(name + '/' + key)
    }
    for (const r of (c.relations || [])) if (r && SLIP.test(String(r.quote || ''))) slips.push(name + '/quote')
  }
  check('隐语式色情：一句都不许漏进来', slips.length === 0, slips.slice(0, 3).join(','))
  const h43 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('句式统计：页面渲染了 class="st"', h43.includes('class="st"'))
} catch (error) {
  check('句式统计闸', false, String(error && error.message))
}

// 第 42 轮：口气原话（voiceQuotes）
try {
  const cards42 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const CORPUS42 = join(PKG, '..', 'BLACKSOULS-台词')
  const hit42 = (name, q) => {
    const file = join(CORPUS42, name + '.md')
    if (!existsSync(file)) return false
    const norm = (t) => t.replace(/`[^`]*`/g, '').replace(/^\s*-\s*/gm, '').replace(/\s+/g, '')
    return norm(readFileSync(file, 'utf8')).includes(norm(q))
  }
  const withVQ = Object.entries(cards42).filter(([, c]) => (c.voiceQuotes || []).length)
  check('口气原话：至少 35 张卡有原话', withVQ.length >= 35, String(withVQ.length))
  const tooMany = Object.entries(cards42).filter(([, c]) => (c.voiceQuotes || []).length > 3)
  check('口气原话：每张最多 3 条', tooMany.length === 0, tooMany.map(([n]) => n).join(','))
  const BAD42 = /(鸡巴|肉棒|奶子|乳房|乳头|小穴|屁股|插进|射精|口交|性交|裸|脱光)/
  const dirty = []
  const missing = []
  for (const [name, c] of withVQ) {
    for (const q of c.voiceQuotes) {
      if (BAD42.test(q)) dirty.push(name)
      if (!hit42(name, q)) missing.push(name + ':' + q.slice(0, 8))
    }
  }
  check('口气原话：没有色情字样', dirty.length === 0, dirty.join(','))
  check('口气原话：逐字出现在她的台词档里', missing.length === 0, missing.slice(0, 3).join(' | '))
  const h42 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('口气原话：页面渲染了 class="vq"', h42.includes('class="vq"'))
} catch (error) {
  check('口气原话闸', false, String(error && error.message))
}

// 第 41 轮：证据总表
try {
  const mtx = readFileSync(join(PKG, 'docs', 'persona_matrix.md'), 'utf8')
  const cards41 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const dataRows41 = mtx.split('\n').filter((line) => /^\| .+ \| .+ \| \d+ \|/.test(line))
  check('证据总表：行数 = 卡片数', dataRows41.length === Object.keys(cards41).length, `${dataRows41.length} vs ${Object.keys(cards41).length}`)
  check('证据总表：有等级分布行', /等级分布：5 级 \d+ 张/.test(mtx))
  const ranks41 = dataRows41.map((line) => Number((line.match(/\| (\d) \S+ \|$/) || [])[1] || 0))
  check('证据总表：每行都有 1–5 的等级', ranks41.every((n) => n >= 1 && n <= 5), ranks41.join(','))
  check('证据总表：按等级降序', ranks41.every((n, i) => i === 0 || ranks41[i - 1] >= n), ranks41.join(','))
  check('证据总表：档位列不是空的', dataRows41.every((line) => /\| (主要|次要|敌人) \|/.test(line)))
} catch (error) {
  check('证据总表闸', false, String(error && error.message))
}

// 第 40 轮：字段完整性 + quiet 卡
try {
  const cards40 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const need40 = ['title', 'identity', 'story', 'core', 'voice', 'toUser', 'taboo']
  const empty40 = []
  for (const [name, c] of Object.entries(cards40)) {
    for (const k of need40) if (!String(c[k] || '').trim()) empty40.push(name + '.' + k)
    if (!(c.wants || []).length) empty40.push(name + '.wants')
    if (!(c.habits || []).length) empty40.push(name + '.habits')
    if (!(c.samples || []).length) empty40.push(name + '.samples')
    if (!(c.relations || []).length) empty40.push(name + '.relations')
  }
  check('字段完整性：14 个必备字段无空缺', empty40.length === 0, empty40.slice(0, 6).join(','))
  const quiet40 = Object.entries(cards40).filter(([, c]) => c.quiet)
  check('quiet 卡：至少 2 张', quiet40.length >= 2, `count=${quiet40.length}`)
  const badQuiet = quiet40.filter(([, c]) => !String(c.quietNote || '').startsWith('台词里没有点到'))
  check('quiet 卡：都写明「台词里没有点到…」', badQuiet.length === 0, badQuiet.map(([n]) => n).join(','))
  check('quiet 卡：不能同时是 solo', quiet40.filter(([, c]) => c.solo).length === 0)
  const h40 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const shown40 = (h40.match(/class="sub quiet"/g) || []).length
  check('quiet 卡：页面渲染', shown40 >= quiet40.length, `shown=${shown40} quiet=${quiet40.length}`)
  check('字段完整性报告存在', existsSync(join(PKG, 'docs', 'persona_fields.md')))
} catch (error) {
  check('字段完整性闸', false, String(error && error.message))
}

// 第 39 轮：独处角色要有一句「设定层」说明
try {
  const cards39 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const solo39 = Object.entries(cards39).filter(([, c]) => c.solo)
  const noNote = solo39.filter(([, c]) => !String(c.soloNote || '').trim())
  check('独处说明：每张独处卡都有 soloNote', noNote.length === 0, noNote.map(([n]) => n).join(','))
  const badNote = solo39.filter(([, c]) => {
    const t = String(c.soloNote || '')
    return !t.startsWith('设定层：') || !(t.includes('（') || t.includes('('))
  })
  check('独处说明：以「设定层：」开头并标出依据', badNote.length === 0, badNote.map(([n]) => n).join(','))
  const h39 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const shown = (h39.match(/设定层：/g) || []).length
  check('独处说明：页面渲染出 soloNote', shown >= solo39.length, `shown=${shown} solo=${solo39.length}`)
} catch (error) {
  check('独处说明闸', false, String(error && error.message))
}

// 第 38 轮：独处角色（台词层面零人际）要写明，不许硬编关系
try {
  const cards38 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const solo38 = Object.entries(cards38).filter(([, c]) => c.solo)
  check('独处角色：至少 4 张', solo38.length >= 4, `count=${solo38.length}`)
  const badSolo = solo38.filter(([, c]) => (c.mentions || {}).by && (c.mentions.by || []).length > 0)
  check('独处角色：确实没人提到她', badSolo.length === 0, badSolo.map(([n]) => n).join(','))
  const badSolo2 = solo38.filter(([, c]) => (c.mentions || {}).references && (c.mentions.references || []).length > 0)
  check('独处角色：她确实没提到别人', badSolo2.length === 0, badSolo2.map(([n]) => n).join(','))
  const badSolo3 = solo38.filter(([, c]) => (c.relations || []).some((r) => r.quote))
  check('独处角色：关系里确实抽不到原话', badSolo3.length === 0, badSolo3.map(([n]) => n).join(','))
  const h38 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('独处角色：页面写出「没有出现任何别的角色」', h38.includes('她的台词里没有出现任何别的角色'))
} catch (error) {
  check('独处角色闸', false, String(error && error.message))
}

// 第 37 轮：「台词里点名一次」也要算一条有据可查的关系
try {
  const cards37 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels37 = []
  for (const [n, c] of Object.entries(cards37)) for (const r of c.relations || []) rels37.push([n, r])
  const men = rels37.filter(([, r]) => r.basis === 'mention')
  check('点名关系：至少 8 条', men.length >= 8, `count=${men.length}`)
  const badSaid = men.filter(([, r]) => Number(r.said) !== 1)
  check('点名关系：said 恒为 1', badSaid.length === 0, badSaid.slice(0, 2).map(([n]) => n).join(','))
  const noQuote = men.filter(([, r]) => !r.quote && !(r.why && r.why.weak))
  check('点名关系：带原话，或如实标成 weak', noQuote.length === 0, noQuote.slice(0, 2).map(([n]) => n).join(','))
  const h37 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('点名关系：页面写出「她的台词里点名过一次」', h37.includes('她的台词里点名过一次'))
  check('点名关系：希伏契→玛格丽塔 存在', rels37.some(([n, r]) => n === '希伏契' && r.name === '玛格丽塔' && r.basis === 'mention'))
} catch (error) {
  check('点名关系闸', false, String(error && error.message))
}

// 第 36 轮：证据最弱的几张要单独摊开并写明原因
try {
  const h36 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const ranks36 = (h36.match(/class="card"[^>]*data-rank="1"/g) || []).length
  // 第 85 轮：补了 rekowiki 来源后，原本 rank=1 的卡升到 3，这一节合理地消失了。
  // 真正的不变式是「有 1 档卡就必须有这一节，且条数够」。
  check('留白清单：有 1 档卡时 weakfive 区块必须在',
    ranks36 === 0 ? !h36.includes('id="weakfive"') : h36.includes('id="weakfive"'),
    `rank1=${ranks36} hasSection=${h36.includes('id="weakfive"')}`)
  const items = (h36.match(/<li><a href="\?only=[^"]+">[^<]+<\/a> —— /g) || []).length
  check('留白清单：条数 ≥ 1 档卡数', ranks36 === 0 || items >= ranks36, `items=${items} rank1=${ranks36}`)
  check('留白清单：每条都写了台词行数', ranks36 === 0 || (h36.includes('台词') && h36.includes('行、可用')))
  check('留白清单：只有一句台词的要写明', ranks36 === 0 || h36.includes('整份语料只有一句可用台词'))
  check('留白清单：不做价值评价', !h36.includes('这张卡没用') && !h36.includes('质量差'))
} catch (error) {
  check('留白清单闸', false, String(error && error.message))
}

// 第 35 轮：证据强弱排序（data-rank + 排序开关）
try {
  const h35 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('证据排序：有排序开关', h35.includes('data-sort="rank"') && h35.includes('function applySort'))
  const ranks = (h35.match(/class="card"[^>]*data-rank="(\d)"/g) || []).map((m) => Number(m.match(/data-rank="(\d)"/)[1]))
  check('证据排序：每张卡都带 data-rank', ranks.length === 50, `cards=${ranks.length}`)
  check('证据排序：档位在 1..5 之间', ranks.every((n) => n >= 1 && n <= 5), `min=${Math.min(...ranks)} max=${Math.max(...ranks)}`)
  check('证据排序：最高档至少 4 张', ranks.filter((n) => n === 5).length >= 4, `r5=${ranks.filter((n) => n === 5).length}`)
  const cards35 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withCtx35 = Object.values(cards35).filter((c) => (c.relations || []).some((r) => r.quote && (r.quoteBefore || r.quoteAfter))).length
  const top35 = ranks.filter((n) => n >= 4).length
  check('证据排序：4 档以上 = 有上下文的卡数', top35 === withCtx35, `${top35} vs ${withCtx35}`)
} catch (error) {
  check('证据排序闸', false, String(error && error.message))
}

// 第 34 轮：按原话筛选（data-quote）
try {
  const h34 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('原话筛选：有「按原话」这一排', h34.includes('data-quote="all"') && h34.includes('按原话'))
  const qCards = (h34.match(/class="card"[^>]*data-quote="(quoted|quoted-hidden|none)"/g) || []).length
  check('原话筛选：每张卡都带 data-quote', qCards === 50, `cards=${qCards}`)
  const cards34 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withCtx = Object.values(cards34).filter((c) => (c.relations || []).some((r) => r.quote && (r.quoteBefore || r.quoteAfter))).length
  const withQuote = Object.values(cards34).filter((c) => (c.relations || []).some((r) => r.quote)).length
  const nQuoted = (h34.match(/class="card"[^>]*data-quote="quoted"/g) || []).length
  const nAny = (h34.match(/class="card"[^>]*data-quote="(quoted|quoted-hidden)"/g) || []).length
  check('原话筛选：有原话的卡数对得上', nAny === withQuote, `${nAny} vs ${withQuote}`)
  check('原话筛选：有上下文的卡数对得上', nQuoted === withCtx, `${nQuoted} vs ${withCtx}`)
} catch (error) {
  check('原话筛选闸', false, String(error && error.message))
}

// 第 33 轮：被隐去的上下文要说明（quoteCtxHidden）
try {
  const cards33 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels33 = []
  for (const [name, card] of Object.entries(cards33)) for (const r of card.relations || []) rels33.push([name, r])
  const q33 = rels33.filter(([, r]) => r.quote)
  const hidden33 = q33.filter(([, r]) => r.quoteCtxHidden)
  check('隐去说明：至少 5 条标了「上下文已隐去」', hidden33.length >= 5, `count=${hidden33.length}/${q33.length}`)
  const bad33 = q33.filter(([, r]) => typeof r.quoteCtxHidden !== 'boolean')
  check('隐去说明：字段恒为布尔', bad33.length === 0, `${bad33.length} 条异常`)
  const h33 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('隐去说明：页面写出「已隐去」', (h33.match(/已隐去/g) || []).length >= hidden33.length)
} catch (error) {
  check('隐去说明闸', false, String(error && error.message))
}

// 第 32 轮：原话的前后文（quoteBefore/quoteAfter）——同样逐字、同样干净
try {
  const cards32 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels32 = []
  for (const [name, card] of Object.entries(cards32)) for (const r of card.relations || []) rels32.push([name, r])
  const ctx32 = rels32.filter(([, r]) => r.quoteBefore || r.quoteAfter)
  check('原话上下文：至少 6 条关系带前/后文', ctx32.length >= 6, `count=${ctx32.length}`)
  const CTX_DENY = ['做', '睡', '抱', '亲', '脱', '裸', '胸', '腿', '腰', '吻', '身']
  const dirty = ctx32.filter(([, r]) => [r.quoteBefore, r.quoteAfter].filter(Boolean).some((t) => CTX_DENY.some((w) => t.includes(w)) || t.includes('♡') || t.includes('♥')))
  check('原话上下文：不含擦边词', dirty.length === 0, dirty.slice(0, 2).map(([n]) => n).join(','))
  const norm32 = (raw) => raw.split('\n').map((l) => l.replace(/`/g, '').replace(/^-\s*/, '').trim()).join('\n')
  const notVerb = ctx32.filter(([n, r]) => {
    try {
      const raw = readFileSync(join(PKG, '..', 'BLACKSOULS-台词', n + '.md'), 'utf8')
      const text = norm32(raw)
      return [r.quoteBefore, r.quoteAfter].filter(Boolean).some((t) => !text.includes(t))
    } catch (e) { return true }
  })
  check('原话上下文：逐字出现在台词档里', notVerb.length === 0, `${notVerb.length} 条对不上`)
  const h32 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('原话上下文：页面有 ctx 样式', h32.includes('relquote ctx'))
} catch (error) {
  check('原话上下文闸', false, String(error && error.message))
}

// 第 31 轮：关系原话（quote）——必须是她的台词档原文、且过三道清洗闸
try {
  const cards31 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels31 = []
  for (const [name, card] of Object.entries(cards31)) for (const r of card.relations || []) rels31.push([name, r])
  const quoted = rels31.filter(([, r]) => r.quote)
  check('关系原话：至少 8 条关系附了原话', quoted.length >= 8, `count=${quoted.length}`)
  const BAD31 = ['淫', '情欲', '乳房', '乳头', '口交', '性交', '交尾', '强奸', '操', '射精', '私处', '下体', '臀', '精液']
  const bad31 = quoted.filter(([n, r]) => BAD31.some((w) => r.quote.includes(w)) || r.quote.includes('♡') || r.quote.includes('♥'))
  check('关系原话：没有色情字样', bad31.length === 0, bad31.slice(0, 2).map(([n]) => n).join(','))
  const DROP31 = new Set(['剧情', '战斗'])
  const norm31 = (raw) => raw
    .split('\n')
    .map((line) => line.replace(/`/g, '').replace(/^-\s*/, '').trim())
    .join('\n')
  const notInText = quoted.filter(([n, r]) => {
    const fp = join(PKG, '..', 'BLACKSOULS-台词', n + '.md')
    try {
      const raw = readFileSync(fp, 'utf8')
      return !norm31(raw).includes(r.quote)
    } catch (e) { return true }
  })
  check('关系原话：逐字出现在她的台词档里', notInText.length === 0, `${notInText.length} 条对不上`)
  const h31 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('关系原话：页面渲染 relquote 块', h31.includes('class="relquote"'))
} catch (error) {
  check('关系原话闸', false, String(error && error.message))
}

// 第 30 轮：同源童话（tale）——两边卡面都真的提到同一个童话/原型名词
try {
  const cards30 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels30 = []
  for (const [name, card] of Object.entries(cards30)) for (const r of card.relations || []) rels30.push([name, r])
  const tale30 = rels30.filter(([, r]) => r.basis === 'tale')
  check('同源童话：至少 8 条关系以「同源童话」为据', tale30.length >= 8, `count=${tale30.length}`)
  const blobOf = (n) => {
    const c = cards30[n] || {}
    const cm = c.community || {}
    return [c.title, c.identity, c.story, c.core, c.voice, c.toUser, (c.habits || []).join(' '), cm.summary, (cm.notes || []).join(' ')].join(' ')
  }
  const bad30 = tale30.filter(([n, r]) => {
    const t = (r.why || {}).tales || []
    if (!t.length) return true
    const theirs = String(r.name).split('/').map((x) => blobOf(x.trim())).join(' ')
    return t.some((term) => !blobOf(n).includes(term) || !theirs.includes(term))
  })
  check('同源童话：每条的童话词两边卡面都真的写着', bad30.length === 0, bad30.slice(0, 2).map(([n]) => n).join(','))
  const h30 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('同源童话：页面有「仅设定·同源童话」与「同源：」', h30.includes('仅设定·同源童话') && h30.includes('同源：'))
} catch (error) {
  check('同源童话闸', false, String(error && error.message))
}

// 第 29 轮：单向推断的「留白」也要如实标出来（weak / external / prose）
try {
  const cards29 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const inf29 = []
  for (const [name, card] of Object.entries(cards29)) {
    for (const r of card.relations || []) if (r.basis === 'inferred') inf29.push([name, r])
  }
  const bad29 = inf29.filter(([, r]) => !r.why || typeof r.why.weak !== 'boolean' || typeof r.why.external !== 'boolean' || !['none', 'self', 'other', 'both'].includes(String(r.why.prose)))
  check('推断留白：每条推断都有 weak/external/prose', bad29.length === 0, bad29.slice(0, 2).map(([n]) => n).join(','))
  const weak29 = inf29.filter(([, r]) => r.why.weak)
  check('推断留白：至少 12 条标成「无任何文字证据」', weak29.length >= 12, `weak=${weak29.length}/${inf29.length}`)
  const ext29 = inf29.filter(([, r]) => r.why.external)
  check('推断留白：外部角色（不在名录内）被标出', ext29.length >= 1, `external=${ext29.length}`)
  const h29 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('推断留白：页面写出「无互记 · 无共提」', h29.includes('无互记 · 无共提'))
  check('推断留白：页面写出「不在头像名录内」', h29.includes('不在头像名录内'))
} catch (error) {
  check('推断留白闸', false, String(error && error.message))
}

// 第 28 轮：推断关系的「依据」（why）——只记事实，不记推断内容
try {
  const cards28 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels28 = []
  for (const [name, card] of Object.entries(cards28)) for (const r of card.relations || []) rels28.push([name, r])
  const noWhy = rels28.filter(([, r]) => !r.why || typeof r.why !== 'object')
  check('推断依据：每条关系都带 why 对象', noWhy.length === 0, `${rels28.length - noWhy.length}/${rels28.length}`)
  const badWhy = rels28.filter(([, r]) => r.why && (typeof r.why.mutual !== 'boolean' || !Array.isArray(r.why.tiers) || !Array.isArray(r.why.scenes)))
  check('推断依据：why 的字段类型正确', badWhy.length === 0, badWhy.slice(0, 2).map(([n]) => n).join(','))
  const inferred28 = rels28.filter(([, r]) => r.basis === 'inferred')
  const withMutual = inferred28.filter(([, r]) => r.why && r.why.mutual)
  check('推断依据：至少 5 条推断是「两边都记了」', withMutual.length >= 5, `count=${withMutual.length}/${inferred28.length}`)
  const badTier = rels28.filter(([, r]) => (r.why && r.why.tiers || []).some((t) => !['main', 'sub', 'foe'].includes(t)))
  check('推断依据：档位只能是 main/sub/foe', badTier.length === 0, badTier.slice(0, 2).map(([n]) => n).join(','))
  const h28 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('推断依据：页面写出「推断自：…」', h28.includes('推断自：') && h28.includes('relsup why'))
} catch (error) {
  check('推断依据闸', false, String(error && error.message))
}

// 第 27 轮：同名（naming）——两个名字共用同一段实义片段
try {
  const cards27 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels27 = []
  for (const [name, card] of Object.entries(cards27)) for (const r of card.relations || []) rels27.push([name, r])
  const withNaming = rels27.filter(([, r]) => String(r.naming || '').length >= 2)
  check('同名：至少 6 条关系拿到同名证据', withNaming.length >= 6, `count=${withNaming.length}`)
  const badNaming = []
  for (const [name, r] of rels27) {
    const nm = String(r.naming || '')
    if (!nm) continue
    if (!String(name).includes(nm) && !String(r.name).includes(nm)) badNaming.push(`${name}→${r.name}:${nm}`)
    if (r.basis === 'naming' && nm.length < 2) badNaming.push(`${name}:short`)
  }
  check('同名：片段必须真的出现在双方名字里', badNaming.length === 0, badNaming.slice(0, 3).join(','))
  const h27 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('同名：页面有「仅设定·同名」与同名标注', h27.includes('仅设定·同名') && h27.includes('relsup naming'))
} catch (error) {
  check('同名闸', false, String(error && error.message))
}

// 第 26 轮：阵营标签（labels）与「同为……」这类说法必须两边都成立
try {
  const cards26 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels26 = []
  for (const [name, card] of Object.entries(cards26)) for (const r of card.relations || []) rels26.push([name, r])
  const missLabels = rels26.filter(([, r]) => !Array.isArray(r.labels))
  check('阵营：每条关系都有 labels 数组', missLabels.length === 0, `${rels26.length - missLabels.length}/${rels26.length}`)
  const badLabel = []
  for (const [name, r] of rels26) {
    const parts = String(r.name || '').split('/').map((x) => x.trim()).filter(Boolean)
    for (const lab of r.labels || []) {
      const mine = cards26[name] || {}
      const myBlob = [mine.title, mine.identity, mine.story, mine.core].join(' ')
      if (!myBlob.includes(lab)) badLabel.push(`${name}:${lab}`)
      for (const part of parts) {
        const pc = cards26[part]
        if (!pc) continue
        const blob = [pc.title, pc.identity, pc.story, pc.core].join(' ') + ' ' + String((pc.community || {}).summary || '')
        if (!blob.includes(lab)) badLabel.push(`${name}→${part}:${lab}`)
      }
    }
  }
  check('阵营：标出的标签在双方卡面文本里都成立', badLabel.length === 0, badLabel.slice(0, 3).join(','))
  const withLabels = rels26.filter(([, r]) => (r.labels || []).length > 0)
  check('阵营：至少 6 条关系拿到阵营证据', withLabels.length >= 6, `count=${withLabels.length}`)
  const h26 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('阵营：页面有「仅设定·阵营」与阵营标注', h26.includes('仅设定·阵营') && h26.includes('relsup label'))
} catch (error) {
  check('阵营闸', false, String(error && error.message))
}

// 第 25 轮：共话题（topics）——两边台词反复出现的同一个世界观名词
try {
  const cards25 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels25 = []
  for (const [name, card] of Object.entries(cards25)) for (const r of card.relations || []) rels25.push([name, r])
  const missTopics = rels25.filter(([, r]) => !Array.isArray(r.topics))
  check('共话题：每条关系都有 topics 数组', missTopics.length === 0, `${rels25.length - missTopics.length}/${rels25.length}`)
  const badTopic = []
  for (const [name, r] of rels25) {
    for (const t of r.topics || []) {
      const term = String((t || {}).term || '')
      if (!term) badTopic.push(`${name}:empty`)
      if (name.includes(term) || String(r.name).includes(term)) badTopic.push(`${name}→${r.name}:${term}`)
      if (!(Number(t.said) >= 2 && Number(t.heard) >= 2)) badTopic.push(`${name}→${r.name}:${term}:${t.said}/${t.heard}`)
    }
  }
  check('共话题：话题词不能是角色名、且两边各 ≥2 次', badTopic.length === 0, badTopic.slice(0, 3).join(','))
  const withTopics = rels25.filter(([, r]) => (r.topics || []).length > 0)
  check('共话题：至少 12 条关系拿到共话题证据', withTopics.length >= 12, `count=${withTopics.length}`)
  const labeledT = rels25.filter(([, r]) => r.basis === 'topic')
  check('共话题：basis=topic 与 topics 非空自洽', labeledT.every(([, r]) => (r.topics || []).length > 0), `labeled=${labeledT.length}`)
  const html25 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('共话题：页面有「仅设定·话题」与话题标注', html25.includes('仅设定·话题') && html25.includes('relsup topic'))
} catch (error) {
  check('共话题闸', false, String(error && error.message))
}

// 第 24 轮：卡片按「关系强弱」可筛（data-rel）
try {
  const html24 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const cards24 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const spoken = Object.values(cards24).filter((c) => (c.relations || []).some((r) => ['both', 'oneway-out', 'oneway-in'].includes(r.direction))).length
  const comention = Object.values(cards24).filter((c) => !(c.relations || []).some((r) => ['both', 'oneway-out', 'oneway-in'].includes(r.direction)) && (c.relations || []).some((r) => (r.comention || []).length)).length
  const setup = Object.keys(cards24).length - spoken - comention
  check('关系筛选：页面有「按关系」与 data-rel=all', html24.includes('data-rel="all"') && html24.includes('按关系'))
  const cardRel = (html24.match(/class="card"[^>]*data-rel="(spoken|comention|setup)"/g) || []).length
  check('关系筛选：每张卡都带 data-rel', cardRel === Object.keys(cards24).length,
    `${cardRel} vs ${Object.keys(cards24).length}`)
  check('关系筛选：三档数字之和 = 角色数', spoken + comention + setup === Object.keys(cards24).length, `${spoken}+${comention}+${setup}`)
  check('关系筛选：至少有 8 张有台词往来', spoken >= 8, `spoken=${spoken}`)
  check('关系筛选：JS 里真的有 okRel 判定', /var okRel = rel==='all'/.test(html24))
} catch (error) {
  check('关系筛选闸', false, String(error && error.message))
}

// 第 23 轮：共提第三方（comention）
try {
  const cards23 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels23 = []
  for (const [name, card] of Object.entries(cards23)) for (const r of card.relations || []) rels23.push([name, r])
  const missing = rels23.filter(([, r]) => !Array.isArray(r.comention))
  check('共提：每条关系都有 comention 数组', missing.length === 0, `${rels23.length - missing.length}/${rels23.length}`)
  const badSelf = []
  const badCount = []
  for (const [name, r] of rels23) {
    for (const c of r.comention || []) {
      if (!c || !c.name || c.name === name || c.name === r.name) badSelf.push(`${name}→${c && c.name}`)
      if (!(Number(c.said) >= 1 && Number(c.heard) >= 1)) badCount.push(`${name}→${c && c.name}:${c && c.said}/${c && c.heard}`)
    }
  }
  check('共提：第三方不能是关系双方', badSelf.length === 0, badSelf.slice(0, 3).join(','))
  check('共提：两边各至少提 1 次', badCount.length === 0, badCount.slice(0, 3).join(','))
  const withCom = rels23.filter(([, r]) => (r.comention || []).length > 0)
  const labeled = rels23.filter(([, r]) => r.basis === 'comention')
  check('共提：至少有 3 条关系拿到共提证据', withCom.length >= 3, `count=${withCom.length}`)
  // basis 有优先级（title>community>naming>tale>comention>label>topic>inferred），
  // 有共提证据但被更强依据盖掉是正常现象——这里只保证单向：标了 comention 就必须真有共提。
  check('共提：basis=comention 必须真有共提证据',
    labeled.every(([, r]) => (r.comention || []).length > 0) && labeled.length <= withCom.length,
    `labeled=${labeled.length} withCom=${withCom.length}`)
  const html23 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('共提：页面有「仅设定·共提」与共提标注', html23.includes('仅设定·共提') && html23.includes('relsup com'))
} catch (error) {
  check('共提闸', false, String(error && error.message))
}

// 第 22 轮：关系的「依据」从哪来（称号 / 社区 / 推断）
try {
  const cards22 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels22 = []
  for (const [name, card] of Object.entries(cards22)) for (const r of card.relations || []) rels22.push([name, r])
  const badBasis = rels22.filter(([, r]) => !['title', 'community', 'comention', 'naming', 'topic', 'label', 'tale', 'mention', 'inferred'].includes(r.basis))
  check('关系依据：取值只能是八种已知依据之一', badBasis.length === 0, `${rels22.length - badBasis.length}/${rels22.length}`)
  // 标 title 的必须在某一边的称号 / 身份 / 别名里真的出现对方的名字
  const badTitle = rels22.filter(([name, r]) => {
    if (r.basis !== 'title') return false
    const mine = cards22[name] || {}
    const theirs = cards22[r.name] || {}
    const bag = [
      String(mine.title || ''), String(mine.identity || ''), (mine.aliases || []).join(' '),
      String(theirs.title || ''), String(theirs.identity || ''), (theirs.aliases || []).join(' '),
    ].join(' ')
    return !bag.includes(String(r.name || '')) && !bag.includes(String(name))
  })
  check('关系依据：标「称号」的必须在称号里对得上', badTitle.length === 0, badTitle.slice(0, 3).map(([n, r]) => `${n}→${r.name}`).join(','))
  const solid = rels22.filter(([, r]) => ['title', 'community', 'comention', 'naming', 'topic', 'label'].includes(r.basis))
  check('关系依据：至少有 8 条不是纯推断', solid.length >= 8, `count=${solid.length}`)
  const html22 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('关系依据：页面区分「称号 / 社区 / 共提 / 推断」', html22.includes('仅设定·称号') && html22.includes('仅设定·推断'))
} catch (error) {
  check('关系依据闸', false, String(error && error.message))
}

// 第 21 轮：关系方向（双向 / 单向 / 仅设定）+ 报告页
try {
  const cards21 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rels21 = []
  for (const [name, card] of Object.entries(cards21)) for (const r of card.relations || []) rels21.push([name, r])
  const badDir = rels21.filter(([, r]) => !['both', 'oneway-out', 'oneway-in', 'none'].includes(r.direction))
  check('关系方向：取值只能是 both/oneway-*/none', badDir.length === 0, `${rels21.length - badDir.length}/${rels21.length}`)
  const mismatch = rels21.filter(([, r]) => {
    const s = Number(r.said) || 0, h = Number(r.heard) || 0
    const want = (s >= 2 && h >= 2) ? 'both' : (s >= 2 ? 'oneway-out' : (h >= 2 ? 'oneway-in' : 'none'))
    return r.direction !== want
  })
  check('关系方向：与 said/heard 自洽', mismatch.length === 0, mismatch.slice(0, 3).map(([n]) => n).join(','))
  const both = rels21.filter(([, r]) => r.direction === 'both')
  check('关系方向：双向至少 6 条', both.length >= 6, `count=${both.length}`)
  const reportPath = join(PKG, 'docs', 'persona_pairs.md')
  check('报告：docs/persona_pairs.md 存在', existsSync(reportPath))
  if (existsSync(reportPath)) {
    const md = readFileSync(reportPath, 'utf8')
    const mdRows = (md.match(/^\| .+ \| .+ \| /gm) || []).length - 2
    check('报告：行数 = 关系条数', mdRows === rels21.length, `${mdRows} vs ${rels21.length}`)
    check('报告：写明单向与仅设定两类', md.includes('单向') && md.includes('仅设定'))
  }
} catch (error) {
  check('关系方向闸', false, String(error && error.message))
}

// 第 20 轮：别名（台词里的另一个叫法）
try {
  const cards20 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const withAlias = Object.entries(cards20).filter(([, c]) => Array.isArray(c.aliases) && c.aliases.length > 0)
  check('别名：至少 1 张卡记了台词里的别名', withAlias.length >= 1, withAlias.map(([n]) => n).join(','))
  const dudu = cards20['渡渡']
  check('别名：渡渡记了「瓦尔佛格尔」', Array.isArray(dudu.aliases) && dudu.aliases.includes('瓦尔佛格尔'), JSON.stringify(dudu.aliases))
  const xixia = cards20['希夏']
  const back = ((xixia.mentions || {}).by || []).find((m) => m.name === '渡渡')
  check('别名：希夏对渡渡的提及被算进 by（≥2）', Boolean(back && back.count >= 2), JSON.stringify(back || null))
  const fwd = ((dudu.mentions || {}).references || []).find((m) => m.name === '希夏')
  check('别名：渡渡提到希夏仍成立（≥2）', Boolean(fwd && fwd.count >= 2), JSON.stringify(fwd || null))
  const html20 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('别名：页面写明了「别名：」', html20.includes('别名：'))
} catch (error) {
  check('别名闸', false, String(error && error.message))
}

// 第 19 轮：关系网（personas.html 的 relmap 段）
try {
  const html = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const cards19 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const relCount = Object.values(cards19).reduce((n, c) => n + ((c.relations || []).length), 0)
  check('关系网：页面里有 relmap 段', html.includes('id="relmap"'))
  const rowsHtml = (html.match(/<tr><td><a href="\?only=/g) || []).length
  check('关系网：行数 = 关系条数', rowsHtml === relCount, `${rowsHtml} vs ${relCount}`)
  check('关系网：有「仅设定」标注', html.includes('仅设定'))
  check('关系网：有「台词 a/b」标注', /台词 \d+\/\d+/.test(html))
} catch (error) {
  check('关系网闸', false, String(error && error.message))
}

// 第 16 轮：台词里被谁提到（mentions）
try {
  const personaCards = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const all = Object.entries(personaCards)
  const withMentions = all.filter(([, c]) => c && typeof c.mentions === 'object' && c.mentions !== null)
  check('人设卡：每张都带 mentions 对象', withMentions.length === all.length, `${withMentions.length}/${all.length}`)
  const withBy = all.filter(([, c]) => Array.isArray((c.mentions || {}).by) && c.mentions.by.length > 0)
  check('人设卡：至少 12 张有「被谁提到」', withBy.length >= 12, `count=${withBy.length}`)
  const badBy = all.filter(([, c]) => ((c.mentions || {}).by || []).some((m) => !m || typeof m.name !== 'string' || !m.name || !(Number(m.count) >= 2)))
  check('人设卡：被提到的条目 name 非空且 ≥2 次', badBy.length === 0, badBy.slice(0, 3).map(([n]) => n).join(','))
  const narr = all.filter(([, c]) => Number((c.mentions || {}).narration) > 0)
  const withRefs = all.filter(([, c]) => Array.isArray((c.mentions || {}).references) && c.mentions.references.length > 0)
  check('人设卡：至少 12 张写了「她自己提到谁」', withRefs.length >= 12, `count=${withRefs.length}`)
  const badRefs = all.filter(([, c]) => ((c.mentions || {}).references || []).some((m) => !m || !m.name || !(Number(m.count) >= 2)))
  check('人设卡：她自己提到的条目 name 非空且 ≥2 次', badRefs.length === 0, badRefs.slice(0, 3).map(([n]) => n).join(','))
  const asymmetry = all.filter(([n, c]) => {
    const refs = ((c.mentions || {}).references || []).map((m) => m.name)
    return refs.some((other) => {
      const back = ((all.find(([x]) => x === other) || [])[1] || {})
      return !((((back.mentions || {}).by) || []).some((m) => m.name === n))
    })
  })
  check('人设卡：提到的对象都反向记在 by 里（双向一致）', asymmetry.length === 0, asymmetry.slice(0, 3).map(([n]) => n).join(','))
  check('人设卡：至少 30 张有旁白提及次数', narr.length >= 30, `count=${narr.length}`)
} catch (error) {
  check('提及闸', false, String(error && error.message))
}

// 第 70 轮：社区侧要能自证——三档 status 与 basis 必须对得上，不许含糊
try {
  const cards70 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const VOCAB70 = ['词条', '流程', '人物志', '台词', '设定', '玩家讨论']
  const badStatus70 = []
  const badBasis70 = []
  const liar70 = []
  for (const [name, card] of Object.entries(cards70)) {
    const com = card.community || {}
    const status = com.status
    const basis = Array.isArray(com.basis) ? com.basis : []
    if (!['sourced', 'video', 'inferred', 'wiki'].includes(status)) badStatus70.push(name + ':' + status)
    if (basis.length === 0 || basis.some((b) => !VOCAB70.includes(b))) badBasis70.push(name + ':' + basis.join('/'))
    // 诚实性：有词条才能写「词条」；没来源的卡不许自称词条依据
    if (status === 'sourced' && !basis.includes('词条')) liar70.push(name + '→sourced 缺「词条」')
    if (status === 'video' && !basis.includes('人物志')) liar70.push(name + '→video 缺「人物志」')
    if (status === 'inferred' && basis.includes('词条')) liar70.push(name + '→inferred 却写「词条」')
    if (status === 'inferred' && (com.sources || []).length > 0) liar70.push(name + '→inferred 却有 sources')
  }
  check('第 70 轮：49 张卡的 community.status 都在四档内', badStatus70.length === 0, badStatus70.join(','))
  check('第 70 轮：community.basis 非空且只用固定词表', badBasis70.length === 0, badBasis70.join(','))
  check('第 70 轮：status 与 basis 不矛盾（不许把推断写成词条）', liar70.length === 0, liar70.join(','))
} catch (error) {
  check('第 70 轮：社区侧契约闸', false, String(error && error.message))
}

// 第 79 轮：零证据关系要单列成结论，不能和「推断」混在一起
try {
  const data79 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const badZero79 = []
  let zeroCount79 = 0
  for (const [name, card] of Object.entries(data79)) {
    for (const r of (card.relations || [])) {
      const ev = r.evidence || {}
      const zero = Boolean(ev.zero)
      const shouldZero = Number(ev.score || 0) === 0
      if (zero !== shouldZero) badZero79.push(name + '->' + r.name + ':zero=' + zero + ' score=' + ev.score)
      if (zero) {
        zeroCount79 += 1
        if (String(r.quote || '').trim()) badZero79.push(name + '->' + r.name + ':零证据却有原话')
        if (Number((r.coBoth || {}).mine || 0) || Number((r.coBoth || {}).theirs || 0)) badZero79.push(name + '->' + r.name + ':零证据却有同场')
        if (Number(r.heard || 0) >= 2) badZero79.push(name + '->' + r.name + ':零证据却被提到 ≥2 次')
      }
    }
  }
  check('第 79 轮：零证据标记与成分一致', badZero79.length === 0, badZero79.slice(0, 4).join(','))
  const html79 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const sec79 = (html79.match(/<section id="zeros"/g) || []).length
  const badge79 = (html79.match(/class="relsup zero79"/g) || []).length
  check('第 79 轮：零证据关系单列成一节', sec79 === 1 && zeroCount79 > 0, '零证据 ' + zeroCount79 + ' 条')
  check('第 79 轮：零证据结论在页面上逐条标出', badge79 >= zeroCount79 && badge79 > 0, '标出 ' + badge79 + ' 处')
} catch (error) {
  check('第 79 轮：零证据闸', false, String(error && error.message))
}

// 第 82 轮：「擦肩而过」的行号必须真的落在说话人或被提者那份台词档里
try {
  const data82 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const linesHtml82 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m82 = linesHtml82.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const rows82 = m82 ? JSON.parse(m82[1]) : {}
  const bad82 = []
  let n82 = 0
  for (const [name, card] of Object.entries(data82)) {
    const aliasesOf = (n) => [n].concat(Array.isArray(data82[n] && data82[n].aliases) ? data82[n].aliases : [])
    // 第 158 轮：有的角色台词里只出现短名（「爱丽丝姐姐」），护栏正则在 builder 里叫 ALIAS_PATTERNS
    const PAT82 = { '爱丽丝·利德尔': /(?<![妹母儿女])(?<!人偶)爱丽丝(?!·利德尔)/ }
    const hit82 = (n, text) => aliasesOf(n).some((x) => x && text.indexOf(x) >= 0) || (PAT82[n] ? PAT82[n].test(text) : false)
    for (const g of (card.graze || [])) {
      n82 += 1
      const table = rows82[name] || []
      const row = table[Number(g.l) - 1]
      if (!row) { bad82.push(name + '->' + g.name + ':行号越界'); continue }
      const text = String(row[0] || '')
      if (!hit82(g.name, text)) bad82.push(name + '->' + g.name + ':那一行没有这个名字')
    }
    for (const g of (card.grazedBy || [])) {
      n82 += 1
      const table = rows82[g.name] || []
      const row = table[Number(g.l) - 1]
      if (!row) { bad82.push(g.name + '->' + name + ':行号越界'); continue }
      const text = String(row[0] || '')
      if (!hit82(name, text)) bad82.push(g.name + '->' + name + ':那一行没有这个名字')
    }
  }
  check('第 82 轮：擦肩而过的行号都能点到那一句', bad82.length === 0, bad82.slice(0, 4).join(','))
  check('第 82 轮：擦肩而过不是空的', n82 >= 20, n82 + ' 条')
  const html82 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  check('第 82 轮：页面上每条擦肩而过都有行号链接', (html82.match(/class="cite gr-cite"/g) || []).length >= 20, '')
  check('第 82 轮：擦肩而过的链接不许空 n=', (html82.match(/lines[.]html[?]n=&l=/g) || []).length === 0, '')
} catch (error) {
  check('第 82 轮：擦肩而过闸', false, String(error && error.message))
}

// 第 81 轮：「弱在哪」必须是可复算的结论，不许是写死的文案
try {
  const data81 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const html81 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const weak81 = {}
  for (const [name, card] of Object.entries(data81)) {
    const rels = card.relations || []
    const levels = rels.map((r) => String(((r.evidence || {}).level) || ''))
    const top = levels.includes('E4') ? 'E4' : levels.includes('E3') ? 'E3' : levels.includes('E2') ? 'E2' : levels.length ? 'E1' : 'E0'
    if (top !== 'E1' && top !== 'E0') continue
    const expect = []
    const linesN = Number(card.lines || 0)
    if (linesN < 30) expect.push('lines:' + linesN)
    if (!rels.length) expect.push('rels:0')
    else if (!rels.some((r) => String(r.quote || '').trim())) expect.push('noquote:' + rels.length)
    if (rels.length && rels.every((r) => (r.evidence || {}).zero)) expect.push('allzero:' + rels.length)
    const st = String((card.community || {}).status || 'inferred')
    if (st !== 'sourced') expect.push('status:' + st)
    if ((card.voiceQuotes || []).length < 3) expect.push('vq:' + (card.voiceQuotes || []).length)
    weak81[name] = expect.slice(0, 3).join('|')
  }
  const got81 = {}
  for (const m of html81.matchAll(/data-ev="E[0-4]" data-weak="([^"]*)" data-q="([^ "]+)/g)) {
    got81[m[2]] = m[1]
  }
  const names81 = Object.keys(weak81)
  const miss81 = names81.filter((n) => !got81[n])
  const wrong81 = names81.filter((n) => got81[n] && got81[n] !== weak81[n])
  check('第 81 轮：弱卡都写了「弱在哪」', miss81.length === 0, miss81.slice(0, 4).join(','))
  check('第 81 轮：「弱在哪」能被数据复算', wrong81.length === 0,
        wrong81.slice(0, 3).map((n) => n + ':' + got81[n] + '≠' + weak81[n]).join(' , '))
  check('第 81 轮：强卡不许乱标理由', (() => {
    const strong = Object.keys(got81).filter((n) => !names81.includes(n))
    return strong.every((n) => !got81[n].length)
  })(), '')
  check('第 81 轮：筛选「弱」的张数与有理由的一致',
        (html81.match(/class="weakwhy"/g) || []).length === names81.length, names81.length + ' 张')
} catch (error) {
  check('第 81 轮：弱在哪闸', false, String(error && error.message))
}

// 第 80 轮：面板要有「按证据」筛选，且每张卡的最强档必须与它的关系条目一致
try {
  const data80 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const html80 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const order80 = { E1: 1, E2: 2, E3: 3, E4: 4 }
  const expect80 = {}
  for (const [name, card] of Object.entries(data80)) {
    let best = 0
    for (const r of (card.relations || [])) {
      const lv = String(((r.evidence || {}).level) || '')
      best = Math.max(best, order80[lv] || 0)
    }
    expect80[name] = best ? 'E' + best : 'E0'
  }
  const got80 = {}
  for (const m of html80.matchAll(/<article class="card"[^>]*?data-ev="(E[0-4])"[^>]*?data-q="([^ "]+)/g)) {
    got80[m[2]] = m[1]
  }
  const gotList = Object.keys(got80).map((k) => got80[k])
  const dist80 = {}
  for (const lv of gotList) dist80[lv] = (dist80[lv] || 0) + 1
  check('第 80 轮：每张卡都标了最强证据档', gotList.length === Object.keys(expect80).length,
        '卡片 ' + gotList.length + ' / 角色 ' + Object.keys(expect80).length)
  check('第 80 轮：每张卡的最强档与它的关系一致', (() => {
    const miss = Object.keys(expect80).filter((n) => got80[n] !== expect80[n])
    return miss.length === 0 && Object.keys(dist80).length >= 3
  })(), (() => {
    const miss = Object.keys(expect80).filter((n) => got80[n] !== expect80[n])
    return miss.slice(0, 4).map((n) => n + ':' + (got80[n] || '缺') + '≠' + expect80[n]).join(',')
  })())
  check('第 80 轮：面板上有「按证据」四档', (html80.match(/data-ev="(all|strong|mid|weak)"/g) || []).length === 4, '')
  check('第 80 轮：筛选用的档位与卡片一致', (() => {
    const strongCard = Object.keys(expect80).filter((n) => expect80[n] === 'E4' || expect80[n] === 'E3').length
    const midCard = Object.keys(expect80).filter((n) => expect80[n] === 'E2').length
    const weakCard = Object.keys(expect80).filter((n) => expect80[n] === 'E1' || expect80[n] === 'E0').length
    const bar = html80.match(/data-ev="strong"[^<]*<b>(\d+)<\/b>/)
    const mid = html80.match(/data-ev="mid"[^<]*<b>(\d+)<\/b>/)
    const weak = html80.match(/data-ev="weak"[^<]*<b>(\d+)<\/b>/)
    if (!bar || !mid || !weak) return false
    return Number(bar[1]) === strongCard && Number(mid[1]) === midCard && Number(weak[1]) === weakCard
  })(), '')
} catch (error) {
  check('第 80 轮：证据筛选闸', false, String(error && error.message))
}

// 第 77 轮：关系的证据强度必须能由成分复算（E1–E4）
try {
  const data77 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const KEYS77 = { '台词原话': 3, '双向同段': 2, '同段共现': 1, '被对方提到': 1, '共同话题': 1, '同名或头衔': 1 }
  const badEv77 = []
  const badItem77 = []
  const dist77 = { E1: 0, E2: 0, E3: 0, E4: 0 }
  for (const [name, card] of Object.entries(data77)) {
    for (const r of (card.relations || [])) {
      const ev = r.evidence || {}
      const items = Array.isArray(ev.items) ? ev.items : []
      let score = 0
      for (const it of items) {
        if (!(it.k in KEYS77)) badItem77.push(name + '->' + r.name + ':未知成分 ' + it.k)
        else if (Number(it.w) !== KEYS77[it.k]) badItem77.push(name + '->' + r.name + ':' + it.k + ' 权重 ' + it.w)
        else score += Number(it.w)
      }
      const expect = score >= 5 ? 'E4' : score >= 4 ? 'E3' : score >= 2 ? 'E2' : 'E1'
      if (String(ev.level || '') !== expect) badEv77.push(name + '->' + r.name + ':' + ev.level + '≠' + expect)
      if (Number(ev.score) !== score) badEv77.push(name + '->' + r.name + ':score ' + ev.score + '≠' + score)
      dist77[expect] = (dist77[expect] || 0) + 1
      // 成分必须真的对得上字段：有原话才给台词原话，同段共现得有 coScene，被对方提到得 heard≥2
      const has77 = (k) => items.some((x) => x.k === k)
      if (has77('台词原话') !== Boolean(String(r.quote || '').trim())) badItem77.push(name + '->' + r.name + ':台词原话与 quote 不符')
      const cb78 = r.coBoth || {}
      const both78 = Boolean(cb78.both)
      if (has77('双向同段') !== both78) badItem77.push(name + '->' + r.name + ':双向同段与 coBoth 不符')
      if (has77('同段共现') !== (!both78 && (Number((r.coScene || {}).count || 0) > 0 ||
          Number(cb78.mine || 0) > 0 || Number(cb78.theirs || 0) > 0)))
        badItem77.push(name + '->' + r.name + ':同段共现与 coScene/coBoth 不符')
      if (both78 && !(Number(cb78.mine || 0) > 0 && Number(cb78.theirs || 0) > 0)) badItem77.push(name + '->' + r.name + ':both 但单侧为 0')
      if (has77('被对方提到') !== (Number(r.heard || 0) >= 2)) badItem77.push(name + '->' + r.name + ':被对方提到与 heard 不符')
      if (has77('共同话题') !== Boolean((r.topics || []).length)) badItem77.push(name + '->' + r.name + ':共同话题与 topics 不符')
      if (has77('同名或头衔') !== Boolean(String(r.naming || '').trim())) badItem77.push(name + '->' + r.name + ':同名或头衔与 naming 不符')
    }
  }
  check('第 77 轮：证据档位能由成分复算', badEv77.length === 0, badEv77.slice(0, 4).join(','))
  check('第 77 轮：每条成分都对应真实字段', badItem77.length === 0, badItem77.slice(0, 4).join(','))
  check('第 77 轮：高档证据不是个例', (dist77.E3 + dist77.E4) >= 6, JSON.stringify(dist77))
  let both78count = 0
  for (const card of Object.values(data77)) for (const r of (card.relations || [])) if ((r.coBoth || {}).both) both78count += 1
  check('第 78 轮：双向同段确实两边都有', both78count >= 4, '双向 ' + both78count + ' 条')
  const html77 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  check('第 77 轮：页面上每条关系都挂了证据徽标', (html77.match(/class="relsup ev ev-/g) || []).length >= 60, '')
} catch (error) {
  check('第 77 轮：证据强度闸', false, String(error && error.message))
}

// 第 76 轮：原话的语气档位必须由「句式特征」判出，且判据能在原话里找到
try {
  const data76 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const TONES76 = ['求人', '命令', '挑衅', '客套', '亲昵', '试探', '陈述']
  const MARKS76 = {
    ask: ['请', '求你', '拜托', '帮帮', '救救我', '饶了', 'ください', 'くれ', 'お願い'],
    imperative: ['しろ', 'せよ', 'やめろ', '来い', '行け', '住手', '别动', '闭嘴', '滚', '退下', 'なさい'],
    sneer: ['丑陋', '肮脏', '也敢', '就凭', '算什么', '弱者', '废物', '蠢', '垃圾', '奴才', '拔下来'],
    polite: ['ございます', 'いたします', 'です', 'ます', 'さま', 'さん', '君', '大人', '先生', '小姐', '夫人', '殿', '阁下', '失礼'],
    warm: ['呢', '哟', '哦', '呀', '嘛', '啦', '好久不见'],
    ask2: ['为什么', '怎么', '难道', '什么样', '哪儿', '哪里'],
  }
  const badTone76 = []
  const badWhy76 = []
  const dist76 = {}
  let quoted76 = 0
  for (const [name, card] of Object.entries(data76)) {
    for (const r of (card.relations || [])) {
      const q = String(r.quote || '').trim()
      if (!q) continue
      quoted76 += 1
      const tone = String(r.tone || '')
      const why = String(r.toneWhy || '')
      if (TONES76.indexOf(tone) < 0) badTone76.push(name + '->' + r.name + ':' + tone)
      dist76[tone] = (dist76[tone] || 0) + 1
      const [rule, mark] = why.split(':')
      if (!rule) { badWhy76.push(name + '->' + r.name + ':no-why'); continue }
      if (rule === 'question') {
        if (q.indexOf('？') < 0 && q.indexOf('?') < 0) badWhy76.push(name + '->' + r.name + ':无问号')
      } else if (rule === 'self') {
        if (!/^我|我是|我会|我的/.test(q)) badWhy76.push(name + '->' + r.name + ':不是自述')
      } else if (rule === 'askword') {
        if (MARKS76.ask2.indexOf(mark) < 0) badWhy76.push(name + '->' + r.name + ':词不在表 ' + mark)
        else if (q.indexOf(mark) < 0) badWhy76.push(name + '->' + r.name + ':原话里没有 ' + mark)
      } else if (rule === 'none') {
        const bang = q.indexOf('！') >= 0 || q.indexOf('!') >= 0
        for (const key of Object.keys(MARKS76)) {
          if (key === 'warm' && !bang) continue
          for (const m of MARKS76[key]) if (q.indexOf(m) >= 0) badWhy76.push(name + '->' + r.name + ':漏判 ' + m)
        }
      } else {
        const marks = MARKS76[rule]
        if (!marks) badWhy76.push(name + '->' + r.name + ':未知规则 ' + rule)
        else if (marks.indexOf(mark) < 0) badWhy76.push(name + '->' + r.name + ':词不在表 ' + mark)
        else if (q.indexOf(mark) < 0) badWhy76.push(name + '->' + r.name + ':原话里没有 ' + mark)
        else if (rule === 'warm' && q.indexOf('！') < 0 && q.indexOf('!') < 0) badWhy76.push(name + '->' + r.name + ':亲昵缺感叹号')
      }
    }
  }
  check('第 76 轮：语气档位都在词表里', badTone76.length === 0, badTone76.slice(0, 4).join(','))
  check('第 76 轮：语气判据能在原话里找到', badWhy76.length === 0, badWhy76.slice(0, 4).join(','))
  check('第 76 轮：语气档位不是一档打天下', Object.keys(dist76).length >= 4 && quoted76 >= 20,
        JSON.stringify(dist76))
  const html76 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  check('第 76 轮：页面上每条原话都挂了语气', (html76.match(/class="relsup tone t-/g) || []).length >= quoted76, '')
} catch (error) {
  check('第 76 轮：语气闸', false, String(error && error.message))
}

// 第 75 轮：关系的上下文要标出「旁白 / 台词」，称呼必须真出现在语料里
try {
  const data75 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const linesHtml75 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m75 = linesHtml75.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const rows75 = m75 ? JSON.parse(m75[1]) : {}
  const badShape75 = []
  const badCall75 = []
  let ctx75 = 0
  let call75 = 0
  const k75 = (t) => (t ? (String(t).trim().startsWith('\u300c') ? 'dialogue' : 'narration') : '')
  for (const [name, card] of Object.entries(data75)) {
    const table = rows75[name] || []
    const all = table.map((r) => String(r[0] || '')).join('\n')
    for (const r of (card.relations || [])) {
      const shape = r.quoteShape || {}
      for (const side of ['before', 'after']) {
        const text = String(r['quote' + side.charAt(0).toUpperCase() + side.slice(1)] || '')
        if (!text) continue
        ctx75 += 1
        if (String(shape[side] || '') !== k75(text)) badShape75.push(name + '->' + r.name + ':' + side)
      }
      const call = String(r.callName || '')
      if (call) {
        call75 += 1
        if (call.indexOf(String(r.name || '').split(' / ')[0]) < 0) badCall75.push(name + '->' + r.name + ':不含名字')
        else if (all.indexOf(call) < 0) badCall75.push(name + '->' + r.name + ':语料里没有')
      }
    }
  }
  check('第 75 轮：上下文的旁白/台词标得对', badShape75.length === 0, badShape75.slice(0, 4).join(','))
  check('第 75 轮：称呼确实出现在她自己的台词里', badCall75.length === 0, badCall75.slice(0, 4).join(','))
  check('第 75 轮：称呼总量可信', call75 >= 4, '称呼 ' + call75 + ' 条 · 上下文 ' + ctx75 + ' 句')
  const html75 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  check('第 75 轮：页面上两类标注都渲染出来', (html75.match(/class="ctxlab"/g) || []).length >= ctx75 &&
        (html75.match(/relsup call/g) || []).length >= call75, '')
} catch (error) {
  check('第 75 轮：关系上下文闸', false, String(error && error.message))
}

// 第 74 轮：关键词要挂实例句，且标明来源是词表命中还是自动提词
try {
  const data74 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const linesHtml74 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m74 = linesHtml74.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const rows74 = m74 ? JSON.parse(m74[1]) : {}
  let entries74 = 0
  let withEx74 = 0
  let rows74n = 0
  const bad74 = []
  for (const [name, card] of Object.entries(data74)) {
    const table = rows74[name] || []
    for (const kw of (card.keywords || [])) {
      entries74 += 1
      const term = String(kw.term || '')
      if (kw.source !== 'topics' && kw.source !== 'auto') bad74.push(name + ':' + term + ':source=' + kw.source)
      const ex = kw.examples || []
      if (ex.length) withEx74 += 1
      for (const e of ex) {
        rows74n += 1
        const line = Number(e.l) || 0
        const text = String(e.t || '')
        const row = line >= 1 && line <= table.length ? String(table[line - 1][0] || '') : null
        if (row === null) { bad74.push(name + ':' + term + ':行号越界'); continue }
        if (row.indexOf(text.trim().slice(0, 12)) < 0) bad74.push(name + ':' + term + ':对不上第' + line + '行')
        if (text.indexOf(term) < 0) bad74.push(name + ':' + term + ':例句里没有这个词')
      }
    }
  }
  check('第 74 轮：关键词来源标注合法', bad74.length === 0, bad74.slice(0, 4).join(','))
  check('第 74 轮：多数关键词都挂了实例句', withEx74 >= Math.floor(entries74 * 0.8), '有例句 ' + withEx74 + ' / ' + entries74)
  check('第 74 轮：例句总量够用', rows74n >= 150, '例句 ' + rows74n + ' 条')
  const html74 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const kwLinks74 = (html74.match(/class="cite kw-cite"/g) || []).length
  check('第 74 轮：页面上关键词例句可点回原文', kwLinks74 >= 150, '链接 ' + kwLinks74 + ' 处')
} catch (error) {
  check('第 74 轮：关键词例句闸', false, String(error && error.message))
}

// 第 73 轮：句式统计要能逐条核对（每项三句，带行号，句子必须真在那一行）
try {
  const data73 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const linesHtml73 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m73 = linesHtml73.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const rows73 = m73 ? JSON.parse(m73[1]) : {}
  const cards73 = Object.entries(data73).filter(([, c]) => c && c.style)
  const missing73 = cards73.filter(([, c]) => !c.styleProof).map(([n]) => n)
  check('第 73 轮：有句式统计的卡都带样本句', missing73.length === 0, missing73.slice(0, 5).join(','))
  const bad73 = []
  let proofBlocks73 = 0
  let proofItems73 = 0
  for (const [name, card] of cards73) {
    const pf = card.styleProof
    if (!pf) continue
    proofBlocks73 += 1
    for (const key of ['longest', 'shortest', 'asks', 'exclaims']) {
      for (const item of (pf[key] || [])) {
        proofItems73 += 1
        const line = Number(item && item.l) || 0
        const text = String((item && item.t) || '')
        const table = rows73[name] || []
        const row = line >= 1 && line <= table.length ? String(table[line - 1][0] || '') : null
        if (row === null) { bad73.push(name + ':' + key + ':行号越界'); continue }
        if (row.indexOf(text.trim().slice(0, 12)) < 0) bad73.push(name + ':' + key + ':对不上第' + line + '行')
        if (key === 'asks' && !/[？?]/.test(text)) bad73.push(name + ':asks:不是问句')
      }
    }
  }
  check('第 73 轮：样本句都能在行表里找到', bad73.length === 0, bad73.slice(0, 4).join(','))
  check('第 73 轮：样本句总量够用', proofItems73 >= 300, '样本 ' + proofItems73 + ' 条 / 卡 ' + proofBlocks73 + ' 张')
  const html73 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const spLinks73 = (html73.match(/class="cite sp-cite"/g) || []).length
  check('第 73 轮：页面上样本句可点回原文', spLinks73 >= 300, '链接 ' + spLinks73 + ' 处')
} catch (error) {
  check('第 73 轮：句式样本闸', false, String(error && error.message))
}

// 第 72 轮：口气原话也要能点回原文（voiceLines 与 voiceQuotes 一一对应）
try {
  const data72 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const cards72 = Object.entries(data72)
  const badLen72 = []
  const noLine72 = []
  let quotes72 = 0
  for (const [name, card] of cards72) {
    const qs = Array.isArray(card.voiceQuotes) ? card.voiceQuotes : []
    const ls = Array.isArray(card.voiceLines) ? card.voiceLines : []
    quotes72 += qs.length
    if (qs.length !== ls.length) badLen72.push(name + ':' + qs.length + '/' + ls.length)
    qs.forEach((q, i) => { if (!ls[i] && String(q).trim()) noLine72.push(name + ':' + i) })
  }
  check('第 72 轮：voiceLines 与 voiceQuotes 等长', badLen72.length === 0, badLen72.slice(0, 5).join(','))
  check('第 72 轮：每句口气原话都有行号', noLine72.length === 0, noLine72.slice(0, 5).join(','))
  const html72 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  const vqLinks72 = (html72.match(/class="cite vq-cite" href="lines[.]html/g) || []).length
  check('第 72 轮：口气原话在页面上是可点链接', vqLinks72 >= 120, '链接 ' + vqLinks72 + ' 处 / 原话 ' + quotes72 + ' 句')
  // 行号必须真的落在台词原文页那一张卡的行表里（不是拿「可用行数」比，那个数不含 front matter 与遮蔽行）
  const linesHtml72 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m72 = linesHtml72.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const rows72 = m72 ? JSON.parse(m72[1]) : {}
  check('第 72 轮：口气原话行号不越过语料', (() => {
    if (!m72) return false
    const bad = []
    for (const [name, card] of cards72) {
      const table = rows72[name] || []
      for (const l of (card.voiceLines || [])) {
        if (!l) continue
        if (!(l >= 1 && l <= table.length)) bad.push(name + ':' + l + '/' + table.length)
      }
    }
    return bad.length === 0
  })(), '')
} catch (error) {
  check('第 72 轮：口气原话行号闸', false, String(error && error.message))
}

// 第 71 轮：台词里的世界观专名——每条都要有解释，且次数必须真的在语料里数得出来
try {
  const cards71 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const gloss71 = readJson(join(PKG, 'tools', 'glossary.json')).terms
  const badGloss71 = []
  const tooFew71 = []
  const selfRef71 = []
  const unknown71 = []
  for (const [name, card] of Object.entries(cards71)) {
    for (const t of card.worldterms || []) {
      const term = String(t.term || '')
      if (!gloss71[term]) unknown71.push(name + '→' + term)
      if (String(t.gloss || '').length < 8) badGloss71.push(name + '→' + term)
      if (Number(t.count) < 2) tooFew71.push(name + '→' + term + ':' + t.count)
      if (term === name) selfRef71.push(name)
    }
  }
  check('第 71 轮：worldterms 的 term 都在词表里', unknown71.length === 0, unknown71.slice(0, 6).join(','))
  check('第 71 轮：每条专名都有 ≥8 字解释', badGloss71.length === 0, badGloss71.slice(0, 6).join(','))
  check('第 71 轮：专名至少出现 2 次才收录', tooFew71.length === 0, tooFew71.slice(0, 6).join(','))
  check('第 71 轮：不把自己的名字当世界观词', selfRef71.length === 0, selfRef71.slice(0, 6).join(','))
  const withTerms71 = Object.values(cards71).filter((c) => (c.worldterms || []).length > 0).length
  check('第 71 轮：至少 30 张卡带世界观专名', withTerms71 >= 30, '有 ' + withTerms71 + ' 张')
  const html71 = String(readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8') || '')
  check('第 71 轮：页面上渲染了「她台词里的东西」', (html71.match(/她台词里的东西/g) || []).length >= 30,
    '出现 ' + (html71.match(/她台词里的东西/g) || []).length + ' 次')
} catch (error) {
  check('第 71 轮：世界观专名闸', false, String(error && error.message))
}

/* ── 打包清单：files 里写了的目录/文件必须真的存在（lib 就是这么漏过一次的）── */
{
  const meta = readJson(join(PKG, 'package.json'))
  const missing = []
  for (const entry of meta.files || []) {
    if (entry.includes('*')) continue
    if (!existsSync(join(PKG, entry))) missing.push(entry)
  }
  check('package.json files 里每一项都在', missing.length === 0, missing)
  check('package.json files 里包含 lib', (meta.files || []).includes('lib'), meta.files)
}

/* ── 人物志参考索引 refs.json ──只收确认过的集数，键必须真存在── */
{
  const refsPath = join(PKG, 'assets', 'personas', 'refs.json')
  const cardsPath = join(PKG, 'assets', 'personas', 'index.json')
  if (!existsSync(refsPath)) {
    check('refs.json 存在', false)
  } else {
    const refs = readJson(refsPath)
    const cards = readJson(cardsPath)
    const entries = Object.entries((refs && refs.refs) || {})
    check('refs.json 有条目', entries.length > 0, String(entries.length))
    const unknown = entries.filter(([name]) => !cards || !(name in cards)).map(([name]) => name)
    check('refs.json 的名字都在人设表里', unknown.length === 0, unknown.join('、'))
    const badEpisode = entries.filter(([, ref]) => !Number.isInteger(Number(ref && ref.episode)) || Number(ref.episode) < 1)
    check('refs.json 每条都有正整数集数', badEpisode.length === 0, badEpisode.map(([n]) => n).join('、'))
    const badUrl = entries.filter(([, ref]) => typeof (ref && ref.url) !== 'string' || !/^https:\/\//.test(ref.url))
    check('refs.json 每条都有 https 链接', badUrl.length === 0, badUrl.map(([n]) => n).join('、'))
  }
}

/* ── refs.json 的 orphans：只读参考行 ──不能冒充可换的头像，也不能点不开── */
{
  const refsPath = join(PKG, 'assets', 'personas', 'refs.json')
  const cardsPath = join(PKG, 'assets', 'personas', 'index.json')
  if (existsSync(refsPath)) {
    const refs = readJson(refsPath)
    const cards = readJson(cardsPath) || {}
    const orphans = Array.isArray(refs && refs.orphans) ? refs.orphans : []
    check('refs.json 有 orphans 段', Array.isArray(refs && refs.orphans), typeof (refs && refs.orphans))
    check('orphans 至少一条', orphans.length >= 1, String(orphans.length))
    const bad = orphans.filter((o) => !o || !Number.isInteger(Number(o.episode)) || Number(o.episode) < 1
      || !/^https:\/\//.test(String(o.url || '')) || !String(o.label || '').trim())
    check('每条 orphan 都有正整数集数、https 链接、非空名字', bad.length === 0, bad.map((o) => o && o.label).join('、'))
    const shadow = orphans.filter((o) => o && Object.prototype.hasOwnProperty.call(cards, o.label))
    check('orphan 不能和有头像的角色重名', shadow.length === 0, shadow.map((o) => o.label).join('、'))
    const eps = orphans.map((o) => Number(o && o.episode))
    check('orphans 集数不重复', new Set(eps).size === eps.length, eps.join(','))
    const refKeys = Object.keys((refs && refs.refs) || {})
    const dup = orphans.filter((o) => o && refKeys.includes(o.label))
    check('orphan 也不能出现在 refs 里（同一角色只走一条路）', dup.length === 0, dup.map((o) => o.label).join('、'))
  }
}

// 状态文件里的脏 id 自愈 + BOM 容错，两件事都得在源码里看得见
{
  const host = readFileSync(join(PKG, 'index.js'), 'utf8')
  check('Host 有 BOM 容错的 JSON 解析', /function parseJsonText\(raw\)/.test(host) && host.includes('0xfeff'))
  check('Host 用 parseJsonText 读盘', (host.match(/parseJsonText\(raw\)/g) || []).length >= 6)
  check('Host 有头像自愈', host.includes('state.repairs.push') && host.includes("field: 'portrait'"))
  check('头像名录缓存 promise 而非空 Map（并发调用不会拿到空表）',
    host.includes('let faceNamesPromise = null') && !host.includes('if (faceNames) return faceNames'))
  check('自愈先等状态读完（避免并发读盘抢跑）', host.includes('const stateLoaded = (async () => {') && /await stateLoaded\n      const names = await loadFaceNames\(\)/.test(host))
  check('config 暴露 repairs', host.includes('repairs: state.repairs.slice(-8)'))
  check('Client 有 resolvePortraitId', readFileSync(join(PKG, 'client.js'), 'utf8').includes('function resolvePortraitId(candidate, ids)'))
}

{
  const idx = readFileSync(join(PKG, 'index.js'), 'utf8')
  const code = idx.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  check('人设：不再注册 system prompt 段落', !/systemPrompt\s*\.\s*section\s*\(/.test(code))
  check('人设：inject 里没有 systemPrompt', !/inject\s*=\s*\[[^\]]*'systemPrompt'/.test(code))
  check('人设：点评提示词里仍带人设卡', /card\.voice/.test(code) && /recapSystemText/.test(code))
}

{
  /* 人设总览页：docs/personas.html 必须覆盖 index.json 里的每一个角色 */
  const viewerPath = join(PKG, 'docs', 'personas.html')
  const viewerExists = existsSync(viewerPath)
  check('人设总览页存在（docs/personas.html）', viewerExists)
  if (viewerExists) {
    const html = readFileSync(viewerPath, 'utf8')
    const cards = (html.match(/class="card"/g) || []).length
    const personas = readJson(join(PKG, 'assets', 'personas', 'index.json'))
    const names = Object.keys(personas)
    const missing = names.filter((name) => !html.includes('>' + name + '<'))
    check('人设总览页卡片数 = 人设卡数', cards === names.length, `${cards} vs ${names.length}`)
    check('人设总览页覆盖全部角色名', missing.length === 0, missing.slice(0, 3))
    check('人设总览页引用头像目录', html.includes('../assets/faces/'))
  }
}

// ── 人设卡 v3：字段齐、台词干净、社区来源只认 https ────────────────────────
try {
  const cards = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const names = Object.keys(cards)
  const erotic = ['魅魔', '淫魔', '榨取', '脱衣', '情欲', '淫荡', '妖艳', '色气', '挑逗',
    '欲火', '发浪', '猥亵', '插入', '抽插', '套弄', '自慰', '乳头', '肉体']
  const missingField = []
  const dirty = []
  let badSources = 0
  for (const name of names) {
    const card = cards[name] || {}
    for (const key of ['identity', 'story', 'core', 'voice', 'toUser', 'taboo']) {
      if (typeof card[key] !== 'string' || !card[key].trim()) missingField.push(name + ':' + key)
    }
    if (!Array.isArray(card.wants) || card.wants.length === 0) missingField.push(name + ':wants')
    // 第 11 轮：极短档案（可用 ≤ 6 行）只要求 1 条真原文，其余仍要 2 条
    const evUsable = Number((card.evidence || {}).usable)
    const needSamples = Number.isFinite(evUsable) && evUsable <= 6 ? 1 : 2
    if (!Array.isArray(card.samples) || card.samples.length < needSamples) missingField.push(name + ':samples')
    const hay = [card.title, card.identity, card.story, card.core, card.voice, card.toUser, card.taboo]
      .concat(card.wants || [], card.habits || [], card.samples || [])
      .join(' ')
    if (erotic.some((w) => hay.includes(w))) dirty.push(name)
    for (const url of (card.community || {}).sources || []) {
      if (!String(url).startsWith('https://')) badSources += 1
    }
  }
  check('人设卡 v3：50 张全在', names.length === 50, String(names.length))
  check('人设卡 v3：身份/来历/内核/口吻/称呼/禁区都在', missingField.length === 0, missingField.slice(0, 6).join(','))
  check('人设卡 v3：想要什么至少一条', !missingField.some((x) => x.endsWith(':wants')), '')
  check('人设卡 v3：台词样例至少两条', !missingField.some((x) => x.endsWith(':samples')), '')
  check('人设卡 v3：全域无色情词汇', dirty.length === 0, dirty.join('、'))
  check('人设卡 v3：社区来源只认 https', badSources === 0, String(badSources))
  const srcText = readFileSync(join(PKG, 'tools', 'personas_src.json'), 'utf8')
  check('底稿写明了「不含色情」的政策', srcText.includes('不含色情'))
} catch (error) {
  check('人设卡 v3 闸', false, String(error && error.message))
}

// ── 散文口味：不许出现「分析腔 / 套话 / 破折号滥用」（tools/lint_prose.py 同源规则）──
try {
  const cards2 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const QUOTE = /「[^」]*」/g
  const META = ['本质', '内核是', '象征', '隐喻', '某种意义上', '某种程度上', '一言以蔽之',
    '值得注意的是', '不仅仅是', '不只是', '可以说', '仿佛', '宛如', '如同', '宿命', '命运',
    '虚无', '救赎', '永恒', '孤独']
  const ABSTRACT = ['命运', '存在', '意义', '虚无', '宿命', '救赎', '永恒', '孤独', '灵魂', '自由', '真理']
  const ALLOW = ['虚无的少女', '白之女王']
  const strip = (t) => {
    let out = String(t).replace(QUOTE, '')
    for (const a of ALLOW) out = out.split(a).join('')
    return out
  }
  const hits = []
  for (const [name, card] of Object.entries(cards2)) {
    const fields = { title: card.title, identity: card.identity, story: card.story, core: card.core,
      voice: card.voice, toUser: card.toUser, taboo: card.taboo }
    const list = Object.assign({}, fields)
    ;(card.wants || []).forEach((x, i) => { list['wants' + i] = x })
    ;(card.habits || []).forEach((x, i) => { list['habits' + i] = x })
    // samples 是台词原文引用，不适用「自撰散文」口味规则（与 lint_prose.py 同步跳过）
    ;((card.community || {}).notes || []).forEach((x, i) => { list['notes' + i] = x })
    for (const [key, raw] of Object.entries(list)) {
      const text = String(raw || '')
      if (!text) continue
      const bare = strip(text)
      const meta = META.filter((w) => bare.includes(w))
      const abs = ABSTRACT.filter((w) => bare.includes(w))
      if (meta.length) hits.push(name + '.' + key + ':' + meta.join('/'))
      if (abs.length >= 2) hits.push(name + '.' + key + ':抽象堆叠')
      if (text.split('——').length - 1 >= 3) hits.push(name + '.' + key + ':破折号')
      if (/既是.{0,12}又是/.test(bare)) hits.push(name + '.' + key + ':既又')
      if (/不是.{0,14}而是/.test(bare)) hits.push(name + '.' + key + ':不是而是')
    }
  }
  check('散文口味：没有分析腔与套话', hits.length === 0, hits.slice(0, 6).join(' , '))
} catch (error) {
  check('散文口味闸', false, String(error && error.message))
}

// ── 人设体检表：docs/persona_audit.md 必须在、行数齐、合计对得上 ───────────────
try {
  const auditPath = join(PKG, 'docs', 'persona_audit.md')
  const audit = readFileSync(auditPath, 'utf8')
  const rowCount = audit.split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| 角色') && !line.startsWith('| ---')).length
  const cards3 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  check('体检表存在且 49 行', rowCount === Object.keys(cards3).length, String(rowCount))
  check('体检表写明了「已滤」与「样例命中」两栏', audit.includes('已滤') && audit.includes('样例命中'))
  const m = audit.match(/语料总行数 \*\*(\d+)\*\*/)
  check('体检表有合计段', Boolean(m), '')
  check('体检表声明了不取成人向台词', audit.includes('人设卡一律不取'))
} catch (error) {
  check('人设体检表', false, String(error && error.message))
}

// ── 社区的「共识 / 分歧」两栏：有来源的卡必须两边都写到 ─────────────────────
try {
  const cards4 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const sourced = Object.entries(cards4).filter(([, c]) => ((c.community || {}).sources || []).length > 0)
  const missing = sourced.filter(([, c]) => {
    const com = c.community || {}
    // 第 188 轮：词条里读到的「怎么遇到她 / 怎么打 / 掉什么」搬进了 mechanics 栏。
    // 判据还是同一个意思——「这张卡确实从词条里读到了东西」，只是现在分两栏放。
    const readSomething = (com.consensus || []).length || (com.mechanics || []).length
    // 第 85 轮：wiki 档允许没有分歧——条目本身没记争议，硬编一条就是造假
    if (com.status === 'wiki') return !readSomething
    return !readSomething || !(com.dispute || []).length
  }).map(([name]) => name)
  check('有来源的卡都写了共识（sourced 另需分歧；wiki 档允许无争议记录）', sourced.length > 0 && missing.length === 0,
    'sourced=' + sourced.length + ' missing=' + missing.slice(0, 4).join(','))
  const badUrl = []
  for (const [name, c] of Object.entries(cards4)) {
    for (const u of ((c.community || {}).sources || [])) if (!/^https:\/\//.test(String(u))) badUrl.push(name)
  }
  check('社区来源只允许 https', badUrl.length === 0, badUrl.slice(0, 4).join(','))
  const needNote = Object.entries(cards4).filter(([, c]) => Number((c.evidence || {}).sampleHits) === 0)
  const missingNote = needNote.filter(([, c]) => !/推演|推定|手写/.test(String(c.sampleNote || ''))).map(([n]) => n)
  check('样例未命中原文的卡都写清了推定依据', missingNote.length === 0,
    'need=' + needNote.length + ' missing=' + missingNote.slice(0, 4).join(','))

  // 覆盖度：第 5 轮 19 张（12 检索 + 7 moegirl），第 6 轮补 5 张 moegirl 词条 → 24 张，掉下去就是回归
  check('有社区来源的卡不少于 24 张', sourced.length >= 24, 'sourced=' + sourced.length)
  // 场景标签与来源状态：scenes 必须存在（可为空），status 必须与 sources 一致
  const noScenes = Object.entries(cards4).filter(([, c]) => !Array.isArray(c.scenes)).map(([n]) => n)
  check('每张卡都有 scenes 字段', noScenes.length === 0, noScenes.slice(0, 3).join(','))
  const badStatus = Object.entries(cards4).filter(([, c]) => {
    const com = c.community || {}
    const srcs = Array.isArray(com.sources) ? com.sources.filter((u) => String(u).startsWith('https://')) : []
    const vids = Array.isArray(com.videos) ? com.videos.filter((v) => String((v || {}).url || '').startsWith('https://')) : []
    if (com.status === 'wiki') return srcs.length === 0
    if (com.status === 'sourced') return srcs.length === 0
    if (com.status === 'video') return srcs.length > 0 || vids.length === 0
    if (com.status === 'inferred') return srcs.length > 0 || vids.length > 0
    return true
  }).map(([n]) => n)
  check('community.status 与 sources/videos 一致', badStatus.length === 0, badStatus.slice(0, 3).join(','))
  const srcStatus = Object.values(cards4).filter((c) => (c.community || {}).status === 'sourced').length
  check('标为 sourced 的卡不少于 24 张', srcStatus >= 24, 'sourced=' + srcStatus)
  const mg = sourced.filter(([, c]) =>
    ((c.community || {}).sources || []).some((u) => /zh\.moegirl\.org\.cn/.test(String(u))))
  check('其中包含 moegirl 词条来源（≥12 张）', mg.length >= 12, 'moegirl=' + mg.length)
} catch (error) {
  check('社区共识分歧闸', false, String(error && error.message))
}

// 场景筛选（第 8 轮）：页面必须有场景条，卡片必须带 data-scenes
try {
  const viewer = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('总览页有按场景筛选的按钮', /data-scene="all"/.test(viewer) && /data-scene="[^"]+"/.test(viewer))
  check('卡片带 data-scenes 属性', (viewer.match(/data-scenes="/g) || []).length >= 40)
  check('场景筛选接进了过滤逻辑', /okScene/.test(viewer))
} catch (error) {
  check('场景筛选闸', false, String(error && error.message))
}

// 战斗口气（第 9 轮）：有战斗场景的卡必须写一句，且不许带禁用词
try {
  const cards5 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const battleCards = Object.values(cards5).filter((c) => (c.scenes || []).includes('战斗'))
  const missingBattle = battleCards.filter((c) => !String(c.battle || '').trim())
  check('有战斗台词的卡都写了「战斗中的口气」', missingBattle.length === 0, 'missing=' + missingBattle.length)
  check('战斗口气至少有 21 张', battleCards.length >= 21, 'battle=' + battleCards.length)
  const badBattle = Object.entries(cards5).filter(([, c]) => {
    const b = String(c.battle || '')
    return b && (b.length < 12 || /淫|榨|肉欲|情欲|性交|乳房|乳头/.test(b))
  })
  check('战斗口气够长且干净', badBattle.length === 0, badBattle.slice(0, 3).map(([n]) => n).join(','))
} catch (error) {
  check('战斗口气闸', false, String(error && error.message))
}

// 依据（第 10 轮）：每张卡都要能回答「凭多少台词立起来」
try {
  const cards6 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const all = Object.entries(cards6)
  const noEv = all.filter(([, c]) => !(c.evidence && typeof c.evidence === 'object'))
  check('每张卡都有「依据」', noEv.length === 0, noEv.slice(0, 3).map(([n]) => n).join(','))
  const badEv = all.filter(([, c]) => {
    const e = c.evidence || {}
    return Number(e.usable) > Number(e.lines) || Number(e.sampleHits) > Number(e.samples) || Number(e.samples) < 1
  })
  check('依据的数字自洽（可用≤总行、命中≤样例）', badEv.length === 0, badEv.slice(0, 3).map(([n]) => n).join(','))
  const thin = all.filter(([, c]) => Number((c.evidence || {}).usable) <= 20 && !String(c.sampleNote || '').trim())
  check('语料稀薄的卡都写了推定说明', thin.length === 0, thin.slice(0, 3).map(([n]) => n).join(','))
} catch (error) {
  check('依据闸', false, String(error && error.message))
}

// 第 63 轮：四张补齐过的卡，story 要够长、且提到台词里真实出现过的东西
try {
  const cards63 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const want63 = {
    '希伏契': '大工',
    '雏鸟': '爸爸',
    '海因': '车票',
    '卡纳奇': '王冠',
    '尤妮丝': '雪花',
    '莱登': '敬意',
    '班达斯奈奇': '兔肉',
    '克缇': '骑士',
    '希夏': '老身',
    '假海龟': '尸肉',
    '格里菲': '同类',
    '比尔': '巫女',
    '洛德': '过家家',
    '贾布加布': '唱歌',
    '罗莉娜（长女）': '点心',
    '紫夜': '王',
    '布莱克维尔': '绅士',
    '山眠': '蝙蝠',
    '古兰·吉涅尔': '赝品',
    '次女爱丽丝': '约好',
    '妹妹爱丽丝': '便当',
    '兰洁莉娜': '救济',
    '弗洛伦斯': '南丁格尔',
    '女儿爱丽丝': '公主',
    '母亲爱丽丝': '摇篮曲',
  }
  const short63 = []
  const hollow63 = []
  for (const [name, token] of Object.entries(want63)) {
    const card = cards63[name] || {}
    const story = String(card.story || '')
    if (story.length < 90) short63.push(name + ':' + story.length)
    if (!story.includes(token)) hollow63.push(name + '→缺“' + token + '”')
  }
  check('第 63–69 轮：二十五张卡 story ≥ 90 字', short63.length === 0, short63.join(','))
  check('第 63–69 轮：story 里有台词中出现过的具体词', hollow63.length === 0, hollow63.join(','))
} catch (error) {
  check('第 63 轮：story 长度闸', false, String(error && error.message))
}

for (const row of rows) {
  if (!row.ok) console.log(`✗ ${row.name}  ${row.detail ? '→ ' + row.detail : ''}`)
}
// ---- 第 84 轮：社区段的「补记」必须自成一节，不能混进共识/分歧 ----
{
  // 分母来自数据（有 notes 的卡有多少张），不做「页面里出现过补记二字」这种自证式判断
  const data = JSON.parse(readFileSync(new URL('../assets/personas/index.json', import.meta.url), 'utf8'));
  // index.json 是「名字 → 卡」的字典（_meta 除外），不是带 name 的数组
  const entries = Array.isArray(data)
    ? data.map((c) => [c.name, c])
    : Object.entries(data).filter(([k, v]) => k !== '_meta' && v && typeof v === 'object');
  const want = entries
    .filter(([, c]) => ((c.community || {}).notes || []).length > 0)
    .map(([name]) => name);
  const page = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const cards = page.split('<article class="card"').slice(1);
  const byName = new Map();
  for (const c of cards) {
    const m = c.match(/data-q="([^"\s]+)/);
    if (!m) continue;
    byName.set(m[1], c);
  }
  const missing = [];
  const unordered = [];
  for (const name of want) {
    const c = byName.get(name) || '';
    const com = (c.match(/<dl class="community">[\s\S]*?<\/dl>/) || [''])[0];
    if (!/<dd class="nt"><span class="cd-h">补记<\/span>/.test(com)) {
      missing.push(name);
      continue;
    }
    const iNt = com.indexOf('class="nt"');
    const iCd = com.indexOf('class="cd"');
    const iBas = com.indexOf('class="basis"');
    if (!(iNt > 0 && (iCd < 0 || iNt > iCd) && (iBas < 0 || iNt < iBas))) unordered.push(name);
  }
  check('第 84 轮：有笔记的卡把「补记」单独成节', missing.length === 0, missing.slice(0, 6).join(','));
  check('第 84 轮：补记排在共识/分歧之后、依据之前', unordered.length === 0, unordered.slice(0, 6).join(','));
  check('第 84 轮：有笔记的卡不是个别现象', want.length >= 20, `cards=${want.length}`);
}

// ── 第 86 轮：rekowiki 同段引文（rekoNote）——必须可溯源、且不含成人内容 ──
{
  const rekoPath = new URL('../tools/_reko_sections.json', import.meta.url);
  let reko = {};
  try { reko = JSON.parse(readFileSync(rekoPath, 'utf8')); } catch { reko = {}; }
  const DENY86 = ['性病', '梅毒', '花柳', '性知識', '性知识', '性慾', '性欲', '裸', '胸', '腿',
    '腰', '吻', '淫', '乳', '侵犯', '交配', '生殖', '繁殖', '侍奉', '肉便', '相愛', '相爱',
    '本番', '肉體', '肉体', '發情', '发情'];
  const cards86 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const notes86 = [];
  for (const [name, card] of Object.entries(cards86)) {
    if (!card || typeof card !== 'object') continue;
    for (const r of card.relations || []) {
      const n = String((r && r.rekoNote) || '');
      if (n) notes86.push({ name, other: String(r.name || ''), note: n });
    }
  }
  check('第 86 轮：rekoNote 都以「rekowiki 的条目这么写：」开头并带引号原句',
    notes86.every((x) => /^rekowiki 的条目这么写：「.{8,}」$/.test(x.note)),
    notes86.filter((x) => !/^rekowiki 的条目这么写：「.{8,}」$/.test(x.note)).map((x) => x.name).slice(0, 3).join(','));
  check('第 86 轮：rekoNote 不含成人向词',
    notes86.every((x) => !DENY86.some((w) => x.note.includes(w))),
    notes86.filter((x) => DENY86.some((w) => x.note.includes(w))).map((x) => x.name).slice(0, 3).join(','));
  check('第 86 轮：rekoNote 的引句能在 rekowiki 小节里逐字找到',
    notes86.every((x) => {
      const inner = x.note.replace(/^rekowiki 的条目这么写：「/, '').replace(/」$/, '');
      const pools = [x.name, x.other].map((k) => ((reko[k] && reko[k].lines) || []).join('\n'));
      return pools.some((t) => t.includes(inner));
    }),
    notes86.filter((x) => {
      const inner = x.note.replace(/^rekowiki 的条目这么写：「/, '').replace(/」$/, '');
      const pools = [x.name, x.other].map((k) => ((reko[k] && reko[k].lines) || []).join('\n'));
      return !pools.some((t) => t.includes(inner));
    }).map((x) => x.name).slice(0, 3).join(','));
  const pageHtml86 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  check('第 86 轮：页面上每一条 rekoNote 都渲染出来',
    (pageHtml86.match(/class="rink"/g) || []).length === notes86.length && notes86.length >= 1,
    `页面 ${(pageHtml86.match(/class="rink"/g) || []).length} / 数据 ${notes86.length}`);
}


// ── 第 87 轮：wiki 档（2DFan 角色词条）——共识必须逐字来自抓到的条目 ──
{
  const cards87 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  let ent87 = {};
  try { ent87 = JSON.parse(readFileSync(new URL('../tools/_2dfan_entries.json', import.meta.url), 'utf8')); } catch { ent87 = {}; }
  const wikis = Object.entries(cards87).filter(([, c]) => c && ((c.community || {}).status === 'wiki'));
  const DENY87 = ['生殖', '交尾', '繁殖', '裸', '身體', '身体', '床上', '房間', '房间', '胸', '腿',
    '腰', '吻', '侍奉', '侵犯', '相愛', '相爱', '本番', '淫', '乳', '癡女', '肉便', '發情', '发情'];
  check('第 87 轮：wiki 档卡都有共识与 https 来源',
    wikis.length >= 3 && wikis.every(([, c]) => {
      const com = c.community || {}
      // 第 188 轮：机制条目搬进 mechanics 栏，两栏都算「读到了东西」
      const rows87 = (com.consensus || []).length + (com.mechanics || []).length
      return rows87 >= 1 && (com.sources || []).some((u) => /^https?:\/\//.test(String(u)))
    }),
    `wiki=${wikis.length}`);
  // wiki 档有两个词条来源：2DFan 角色介绍（第 87 轮）与 rekowiki 角色条目（第 85 轮）。
  let reko87 = {};
  try { reko87 = JSON.parse(readFileSync(new URL('../tools/_reko_sections.json', import.meta.url), 'utf8')); } catch { reko87 = {}; }
  const badTrace = [];
  // Round 187: compare punctuation-normalised. The gate is about "this sentence came
  // from the entry", not about keeping the entry's half-width commas; consensus lines
  // are normalised to full-width punctuation for display, so normalise both sides.
  const norm87 = (s) => String(s)
    .replace(/[\u3000 \t\r\n]+/g, '')
    .replace(/,/g, '\uFF0C')
    .replace(/;/g, '\uFF1B')
    .replace(/(?<![A-Za-z0-9])\.(?![A-Za-z0-9])/g, '\u3002');
  for (const [name, c] of wikis) {
    const pool = norm87([((ent87[name] && ent87[name].sents) || []).join('\n'),
      ((reko87[name] && reko87[name].lines) || []).join('\n')].join('\n'));
    for (const one of ((c.community || {}).consensus || [])) {
      if (!pool.includes(norm87(one))) badTrace.push(`${name}:${String(one).slice(0, 12)}`);
    }
  }
  check('第 87 轮：wiki 档每条共识都能在 2DFan 条目里逐字找到', badTrace.length === 0, badTrace.slice(0, 3).join(' | '));
  const bad87 = [];
  for (const [name, c] of wikis) {
    for (const one of ((c.community || {}).consensus || [])) {
      if (DENY87.some((w) => String(one).includes(w))) bad87.push(name);
    }
  }
  check('第 87 轮：wiki 档共识不含成人向词', bad87.length === 0, bad87.slice(0, 3).join(','));
}


// ── 第 88 轮：无来源的卡必须写清「查过哪些站、结果如何」 ──
{
  const cards88 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const SITES = ['moegirl', 'rekowiki', '2DFan', 'B 站专栏', 'B 站视频'];
  const need = Object.entries(cards88).filter(([, c]) => c && ['inferred', 'video'].includes((c.community || {}).status));
  const missing = need.filter(([, c]) => (((c.community || {}).searched) || []).length < 3).map(([n]) => n);
  check('第 88 轮：无来源的卡至少写了 3 条检索记录', missing.length === 0, missing.slice(0, 3).join(','));
  const badSite = [], badText = [], hasSrc = [];
  for (const [n, c] of need) {
    const rows = ((c.community || {}).searched) || [];
    for (const r of rows) {
      if (!SITES.includes(String(r.site || ''))) badSite.push(`${n}:${r.site}`);
      if (String(r.result || '').length < 8 || String(r.tried || '').length < 6) badText.push(n);
    }
    if (((c.community || {}).sources || []).length) hasSrc.push(n);
  }
  check('第 88 轮：检索记录只写实测过的站', badSite.length === 0, badSite.slice(0, 3).join(','));
  check('第 88 轮：每条检索记录都写了「试过什么」与「结果」', badText.length === 0, [...new Set(badText)].slice(0, 3).join(','));
  check('第 88 轮：写了检索记录就不许再挂 sources（否则档位该升级）', hasSrc.length === 0, hasSrc.slice(0, 3).join(','));
  const page88 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  // 第 99 轮：wiki 档也可能写检索记录（有词条但没争议），期望值按「有 searched 的卡数」算
  const withSrc88 = Object.values(cards88).filter((c) => c && (((c.community || {}).searched) || []).length > 0).length;
  check('第 88 轮：页面上逐卡渲染了检索清单',
    (page88.match(/class="srch"/g) || []).length === withSrc88 && withSrc88 >= 3,
    `页面 ${(page88.match(/class="srch"/g) || []).length} / 应有 ${withSrc88}`);
}


// ── 第 89 轮：只靠台词成立的卡，必须标出「写这段用的是这两句」并可点回原文 ──
{
  const cards89 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const linesHtml89 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8');
  const m89 = linesHtml89.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const LINE_DATA89 = m89 ? JSON.parse(m89[1]) : {};
  const DENY89 = ['生殖', '交尾', '繁殖', '裸', '身體', '身体', '床上', '房間', '房间', '胸', '腿',
    '腰', '吻', '淫', '乳', '侵犯', '交配', '侍奉', '相愛', '相爱', '本番', '發情', '发情'];
  const need89 = Object.entries(cards89).filter(([, c]) => c && ['inferred', 'video'].includes((c.community || {}).status));
  // 第 99 轮：只剩一句台词的卡（如「山眠（二）」）用 storyBasisNote 说明为什么没有第二句
  const missing89 = need89.filter(([, c]) => {
    if (((c.storyBasis) || []).length >= 2) return false;
    return String(c.storyBasisNote || '').trim().length < 12;
  }).map(([n]) => n);
  check('第 89 轮：只靠台词的卡都标了两句依据', missing89.length === 0, missing89.slice(0, 3).join(','));
  const bad89 = [];
  for (const [name, c] of need89) {
    const rows = Array.isArray(LINE_DATA89[name]) ? LINE_DATA89[name] : [];
    for (const it of (c.storyBasis || [])) {
      const row = rows[Number(it.l) - 1];
      const text = row === undefined ? '' : (Array.isArray(row) ? String(row[0]) : String(row));
      if (!text) { bad89.push(`${name}:L${it.l} 不存在`); continue; }
      const head = String(it.t).replace(/\s+/g, '').slice(0, 12);
      if (!text.replace(/\s+/g, '').includes(head)) bad89.push(`${name}:L${it.l} 对不上`);
      if (DENY89.some((w) => String(it.t).includes(w))) bad89.push(`${name}:L${it.l} 含禁词`);
    }
  }
  check('第 89 轮：依据句都能落到原文那一行且不含禁词', bad89.length === 0, bad89.slice(0, 3).join(' | '));
  const page89 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const withBasis89 = need89.filter(([, c]) => ((c.storyBasis) || []).length >= 2).length;
  check('第 89 轮：页面上逐卡渲染了依据块',
    (page89.match(/class="stb"/g) || []).length === withBasis89 && withBasis89 >= 3,
    `页面 ${(page89.match(/class="stb"/g) || []).length} / 应有 ${withBasis89}`);
}


// ── 第 90 轮：内核（core）必须有可点锚点，且写清支撑内核的哪半句 ──
{
  const cards90 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const html90 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8');
  const m90 = html90.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const LD90 = m90 ? JSON.parse(m90[1]) : {};
  const DENY90 = ['生殖', '交尾', '繁殖', '裸', '身體', '身体', '床上', '房間', '房间', '胸', '腿',
    '腰', '吻', '淫', '乳', '侵犯', '交配', '侍奉', '相愛', '相爱', '本番', '發情', '发情'];
  const withCore = Object.entries(cards90).filter(([, c]) => c && String(c.core || '').trim());
  const noAnchor = withCore.filter(([, c]) => !(c.coreBasis && c.coreBasis.l)
    && !String(c.coreNote || '').trim()).map(([n]) => n);
  check('第 90 轮：有内核的卡都配了锚点', noAnchor.length === 0, noAnchor.slice(0, 3).join(','));
  const bad90 = [];
  for (const [name, c] of withCore) {
    const it = c.coreBasis || {};
    if (!it.l) continue;
    const rows = Array.isArray(LD90[name]) ? LD90[name] : [];
    const row = rows[Number(it.l) - 1];
    const text = row === undefined ? '' : String(Array.isArray(row) ? row[0] : row);
    if (!text) { bad90.push(`${name}:L${it.l} 不存在`); continue; }
    if (!text.replace(/\s+/g, '').includes(String(it.t || '').replace(/\s+/g, '').slice(0, 12))) bad90.push(`${name}:L${it.l} 对不上`);
    if (DENY90.some((w) => String(it.t || '').includes(w))) bad90.push(`${name}:含禁词`);
    if (!String(c.core || '').includes(String(it.supports || ''))) bad90.push(`${name}:supports 不在内核里`);
  }
  check('第 90 轮：锚点句对得上原文、不含禁词、supports 真来自内核', bad90.length === 0, bad90.slice(0, 3).join(' | '));
  const page90 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const cnt90 = (page90.match(/class="cbcore/g) || []).length;
  check('第 90 轮：页面上逐卡渲染了内核锚点', cnt90 === withCore.length && cnt90 >= 40, `页面 ${cnt90} / 应有 ${withCore.length}`);
}


// ===== 第 91 轮：别名（语料实测 + 设定本名）=====
{
  const cards91 = JSON.parse(readFileSync(new URL('../assets/personas/index.json', import.meta.url), 'utf8'));
  const page91 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const withAlias = Object.entries(cards91).filter(([n, c]) => n !== '_meta' && Array.isArray(c.aliases) && c.aliases.length);
  const bad91 = withAlias.filter(([n, c]) => !c.aliases.every((a) => a && a !== n && String(a).trim().length >= 2));
  check('第 91 轮：别名非空、不是自己的名字、至少两个字', bad91.length === 0, bad91.map(([n]) => n).join(','));
  // 第 198 轮：原来 30 条别名里有 17 条只是 title 或键名的复述（搜索串本来就有，
  // 读者在卡上也已经看见），别名栏退化成 title 的复读。删掉后有余名的卡 22 -> 11 张、
  // 条目 30 -> 15 条，两处棘轮同步下调（留下的每一条都得是 title 之外的新名字）。
  check('第 91 轮：别名覆盖不少于 15 张卡', withAlias.length >= 15, `${withAlias.length}`);
  const cnt91 = (page91.match(/class="alias"/g) || []).length;
  check('第 91 轮：页面上逐卡渲染了别名', cnt91 === withAlias.length && cnt91 >= 15, `页面 ${cnt91} / 应有 ${withAlias.length}`);
}
// 第 92 轮：「怎么称呼你」有没有出处
{
  const cards92b = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const lines92b = (() => {
    const html = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8')
    const m = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
    return m ? JSON.parse(m[1]) : {}
  })()
  const page92b = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8')
  const DENY92 = ['生殖','交尾','繁殖','裸','身體','床上','房間','胸','腿','腰','吻','淫','乳','侵犯','交配','侍奉','相愛','本番','發情','肉块','交缠']
  const need = []
  let withB = 0, withN = 0
  for (const [nm, c] of Object.entries(cards92b)) {
    if (nm === '_meta') continue
    const b = c.toUserBasis, n = String(c.toUserNote || '')
    if (b && b.l) {
      withB++
      const rowsb = (lines92b[nm] || [])
      const rowB = rowsb[b.l - 1]
      const txt = Array.isArray(rowB) ? String(rowB[0] || '') : String((rowB && rowB.t) || '')
      const head = String(b.t || '').slice(0, 12)
      if (!head || !txt.includes(head)) need.push(`锚点对不上原文 ${nm}:L${b.l}`)
      if (!Array.isArray(rowB)) need.push(`行号越界 ${nm}:L${b.l}`)
      if (DENY92.some((w) => w && String(b.t || '').includes(w))) need.push(`锚点含禁词 ${nm}`)
    } else if (n.length >= 8) {
      withN++
    } else {
      need.push(`既无锚点也无说明 ${nm}`)
    }
  }
  check('第 92 轮：「怎么称呼我」有锚点或写明原因', need.length === 0, need.slice(0, 4).join('；'))
  check('第 92 轮：锚点覆盖足够多', withB >= 30, `basis ${withB} / note ${withN}`)
  const tob = (page92b.match(/<div class="tob/g) || []).length
  const tobNone = (page92b.match(/class="tob tobnone"/g) || []).length
  check('第 92 轮：页面逐卡渲染称呼锚点', tob === withB + withN && tob >= 40,
    `页面 ${tob} / 应有 ${withB + withN}（其中无锚点 ${tobNone}）`)
}

// 第 93 轮：不会做的事——有锚点或写明原因
{
  const cards93 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const page93 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const LH = readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8')
  const dm = LH.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const LINES = dm ? JSON.parse(dm[1]) : {}
  const DENY93 = ['生殖', '交尾', '繁殖', '裸', '身體', '床上', '房間', '胸', '腿', '腰', '吻', '淫', '乳', '侵犯', '交配', '侍奉', '相愛', '本番', '發情', '肉块', '交缠']
  let withB = 0, withN = 0
  const bad = []
  for (const [name, c] of Object.entries(cards93)) {
    if (name === '_meta') continue
    const b = c.tabooBasis, n = String(c.tabooNote || '')
    if (b && b.t) {
      withB += 1
      const rows = LINES[name] || []
      const row = rows[Number(b.l) - 1]
      const head = String(b.t).replace(/\s+/g, '').slice(0, 12)
      const body = row ? String(row[0]).replace(/\s+/g, '') : ''
      if (!row || !body.includes(head)) bad.push(`${name}:锚点对不上第${b.l}行`)
      if (DENY93.some((w) => String(b.t).includes(w))) bad.push(`${name}:锚点含禁词`)
    } else if (n.length >= 10) {
      withN += 1
    } else {
      bad.push(`${name}:既无锚点也无说明`)
    }
  }
  check('第 93 轮：每张卡「不会做的事」都有锚点或写明原因', bad.length === 0, bad.slice(0, 4).join(' / '))
  check('第 93 轮：锚点数量在合理区间', withB >= 2, `withBasis=${withB}`)
  const pageCnt = (page93.match(/<div class="tbb/g) || []).length
  const pageCite = (page93.match(/tb2-cite/g) || []).length
  check('第 93 轮：页面渲染了 49 处 taboo 证据块', pageCnt === withB + withN && pageCnt >= 45, `page=${pageCnt} expect=${withB + withN}`)
  check('第 93 轮：页面锚点链接数等于有锚点的卡数', pageCite === withB, `page=${pageCite} data=${withB}`)
}


// ---- 第 94 轮：口癖的来源（原句 / 推断）----
{
  const INDEX94 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const PAGE94 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const DENY94 = ['生殖', '交尾', '繁殖', '裸', '身體', '身体', '床上', '房間', '房间', '胸', '腿', '腰', '吻', '淫', '乳', '侵犯', '交配', '侍奉', '相愛', '相爱', '本番', '發情', '发情', '肉块', '交缠']
  const lines94 = {}
  const LINES94 = readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8')
  const m94 = LINES94.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  if (m94) {
    try { Object.assign(lines94, JSON.parse(m94[1])) } catch { /* 行表缺失时下面的断言会失败 */ }
  }
  let cards94 = 0
  let total94 = 0
  let lineN94 = 0
  let infN94 = 0
  const badAlign = []
  const badLine = []
  for (const [name, card] of Object.entries(INDEX94)) {
    if (name === '_meta' || !card || typeof card !== 'object') continue
    const habits = (card.habits || []).filter((h) => String(h).trim())
    if (!habits.length) continue
    cards94 += 1
    const proofs = card.habitsProof || []
    if (proofs.length !== habits.length) badAlign.push(`${name}:${proofs.length}/${habits.length}`)
    habits.forEach((h, i) => {
      const pr = proofs[i] || {}
      if (String(pr.w || '') !== String(h)) badAlign.push(`${name}:w#${i}`)
      total94 += 1
      if (pr.src === 'line') {
        lineN94 += 1
        const rows = lines94[name] || []
        const row = rows[Number(pr.l) - 1]
        const text = row ? String(row[0] || '') : ''
        if (!row || row[1] || !text.includes(String(h)) || DENY94.some((d) => text.includes(d))) {
          badLine.push(`${name}:${h}@L${pr.l}`)
        }
      } else {
        infN94 += 1
        if (pr.src !== 'inferred') badLine.push(`${name}:${h}:src`)
      }
    })
  }
  check('第 94 轮：每条口癖都有来源标记', badAlign.length === 0, badAlign.slice(0, 4).join(' / '))
  check('第 94 轮：标为原句的口癖能落到该行且不含禁词', badLine.length === 0, badLine.slice(0, 4).join(' / '))
  check('第 94 轮：页面「原句」徽标数 = 数据里 line 条数', PAGE94.split('class="hb"').length - 1 === lineN94, `${PAGE94.split('class="hb"').length - 1} vs ${lineN94}`)
  check('第 94 轮：页面「推断」徽标数 = 数据里 inferred 条数', PAGE94.split('class="hb hbinf"').length - 1 === infN94, `${PAGE94.split('class="hb hbinf"').length - 1} vs ${infN94}`)
  const ratio94 = total94 ? lineN94 / total94 : 0
  check('第 94 轮：可引原句的口癖 ≥50 条且占比 ≥25%', lineN94 >= 50 && ratio94 >= 0.25,
    `${lineN94} 条 / 共 ${total94} 条（${(ratio94 * 100).toFixed(0)}%），${cards94} 张卡`)
}


// ---- 第 96 轮：解读型段落必须自报「解读」----
{
  const INDEX96 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const PAGE96 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  let expect96 = 0
  let noIdentity96 = []
  for (const [name, card] of Object.entries(INDEX96)) {
    if (name === '_meta' || !card || typeof card !== 'object') continue
    if (String(card.identity || '').trim()) expect96 += 1
    else noIdentity96.push(name)
    if (String(card.core || '').trim()) expect96 += 1
    if (Array.isArray(card.wants) && card.wants.length) expect96 += 1
    if (String(card.battle || '').trim()) expect96 += 1
  }
  const got96 = PAGE96.split('class="rd"').length - 1
  check('第 96 轮：每张卡的身份段都标了「解读」', noIdentity96.length === 0, noIdentity96.slice(0, 4).join(' / '))
  check('第 96 轮：解读标签数 = 有内容的解读型段落数', got96 === expect96, `${got96} vs ${expect96}`)
  check('第 96 轮：页脚有「解读 / #L 原文」的图例',
    PAGE96.includes('的段落是从台词与社区材料读出来的判断') && PAGE96.includes('#L</code> 的链接可直接跳到那句台词'),
    '图例缺失')
}


// ---- 第 98 轮：别名与世界观词要能搜到 ----
{
  const INDEX98 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const PAGE98 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const chunks98 = PAGE98.split('<article class="card"').slice(1)
  const qByName98 = {}
  for (const ch of chunks98) {
    const m = ch.match(/data-q="([^"]*)"/)
    if (!m) continue
    // 第 198 轮：原来是 startsWith(名字)，于是前缀相同的名字会把搜索串记到错的人头上
    // （「山眠」吃掉了「山眠（二）」那张卡的 q，现在靠 sheet 里也含「眠り鼠」才没红）。
    // 搜索串是「名字 风格 头衔 …」用空格拼的，所以要求名字后面紧跟一个空格。
    for (const [name] of Object.entries(INDEX98)) {
      if (name === '_meta') continue
      if (m[1].toLowerCase().startsWith(String(name).toLowerCase() + ' ')) { qByName98[name] = m[1].toLowerCase(); break }
    }
  }
  const missAlias98 = []
  let aliasTotal98 = 0
  let aliasCards98 = 0
  for (const [name, card] of Object.entries(INDEX98)) {
    if (name === '_meta') continue
    const al = (card.aliases || []).filter((a) => String(a).trim())
    if (!al.length) continue
    aliasCards98 += 1
    const q = qByName98[name] || ''
    for (const a of al) {
      // 第 158 轮：以 (? 开头的是护栏正则别名，只参与计数，不进展示与搜索串
      if (String(a).startsWith('(?')) continue
      aliasTotal98 += 1
      if (!q.includes(String(a).toLowerCase())) missAlias98.push(`${name}:${a}`)
    }
  }
  const aliasBadges98 = PAGE98.split('class="alias"').length - 1
  check('第 98 轮：每个别名都进了该卡的搜索串', missAlias98.length === 0, missAlias98.slice(0, 4).join(' / '))
  check('第 98 轮：别名徽标数 = 有别名的卡数', aliasBadges98 === aliasCards98, `${aliasBadges98} vs ${aliasCards98}`)
  check('第 98 轮：别名条目不少于 20', aliasTotal98 >= 20, `${aliasTotal98} 条 / ${aliasCards98} 张卡`)
}

// ── 第 100 轮：句式统计的口径必须自洽（样本量受可用行数上界约束） ──
{
  const cards100 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const linesHtml100 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8');
  const m100 = linesHtml100.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const LINE100 = m100 ? JSON.parse(m100[1]) : {};
  const PRON100 = ['妾身', '本人', '老夫', '老子', '咱', '俺', '人家', '我', ''];
  const noStyle100 = [], badRange100 = [], detail100 = [];
  for (const [name, c] of Object.entries(cards100)) {
    if (!c || typeof c !== 'object') continue;
    const rows = Array.isArray(LINE100[name]) ? LINE100[name] : [];
    const usable = rows.filter((r) => {
      const t = Array.isArray(r) ? String(r[0]) : String(r);
      const red = Array.isArray(r) ? Boolean(r[1]) : false;
      return t !== '--' && !red && t.trim().length > 0;
    }).length;
    const st = c.style || null;
    if (!st) {
      // 台词太少（不足 8 句）的卡允许没有句式统计
      // 注意：style 只统计「- 」开头的台词条目，lines.html 里还含未加 - 的行，
      // 所以 9–11 行的短卡可能没有 style；只有可用行超过 12 才要求必须有统计。
      if (usable > 12) noStyle100.push(`${name}:${usable}`);
      continue;
    }
    const ok = Number.isFinite(st.lines) && st.lines >= 8 && st.lines <= usable
      && st.ask >= 0 && st.ask <= 100
      && st.exclPerLine >= 0 && st.exclPerLine <= 20
      && st.avgLen > 0 && st.avgLen <= 200
      && PRON100.includes(String(st.pronoun || ''));
    if (!ok) { badRange100.push(name); detail100.push(`${name}:lines=${st.lines},usable=${usable},ask=${st.ask},excl=${st.exclPerLine}`); }
  }
  check('第 100 轮：台词够 8 句的卡都有句式统计', noStyle100.length === 0, noStyle100.slice(0, 3).join(','));
  check('第 100 轮：句式统计的口径自洽（样本量 ≤ 可用行数，比率在合理区间）', badRange100.length === 0, detail100.slice(0, 3).join(' | '));
}

// ── 第 101 轮：每张卡都要写出「引文 / 解读」的构成，且数字与真实渲染一致 ──
{
  const page101 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const cards101 = page101.split('<article class="card"').slice(1);
  const miss = [], bad = [];
  for (const html of cards101) {
    const q = (html.match(/data-q="([^ "]*)/) || [])[1] || '?';
    const m = html.match(/class="evc[^"]*">([^<]*)</);
    if (!m) { miss.push(q); continue; }
    const inner = m[1];
    const cites = html.split('class="cite').length - 1;
    const rds = html.split('class="rd"').length - 1;
    const srchs = html.split('class="srch"').length - 1;
    const num = (label) => {
      const mm = inner.match(new RegExp(label + ' (\\d+)'));
      return mm ? Number(mm[1]) : 0;
    };
    if (num('引文') !== cites) bad.push(`${q}:引文 ${num('引文')}≠${cites}`);
    if (num('解读') !== rds) bad.push(`${q}:解读 ${num('解读')}≠${rds}`);
    if (srchs && !inner.includes('附检索清单')) bad.push(`${q}:有检索清单但没标注`);
  }
  check('第 101 轮：每张卡都写了证据构成', miss.length === 0, miss.slice(0, 3).join(','));
  check('第 101 轮：证据构成的数字与页面真实渲染一致', bad.length === 0, bad.slice(0, 3).join(' | '));
}

// ── 第 102 轮：标了「战斗」场景的卡必须写出战斗口气，且页面真正渲染了 ──
{
  const cards102 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const BATTLE102 = '\u6218\u6597';
  const need102 = Object.entries(cards102).filter(([, c]) => c && Array.isArray(c.scenes) && c.scenes.includes(BATTLE102));
  const empty102 = need102.filter(([, c]) => String(c.battle || '').trim().length < 10).map(([n]) => n);
  check('\u7b2c 102 \u8f6e\uff1a\u6807\u4e86\u300c\u6218\u6597\u300d\u7684\u5361\u90fd\u5199\u4e86\u6218\u6597\u53e3\u6c14', empty102.length === 0, empty102.slice(0, 3).join(','));
  const page102 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const blocks102 = page102.split('\u6218\u6597\u4e2d\u7684\u53e3\u6c14').length - 1;
  // 第 150 轮修：页面上这一行只对有 battle 文案的卡渲染，所以对比基准换成它们（原先对比 scenes 含战斗的卡）
  const wrote102 = Object.values(cards102).filter((c) => String((c && c.battle) || '').trim().length >= 10).length;
  check('\u7b2c 102 \u8f6e\uff1a\u9875\u9762\u4e0a\u9010\u5361\u6e32\u67d3\u4e86\u6218\u6597\u53e3\u6c14', blocks102 === wrote102 && wrote102 >= 15, `\u9875\u9762 ${blocks102} / \u5e94\u6709 ${need102.length}`);
}

// ── 第 103 轮：「两边台词里从未同时出现」的关系要写出共用标签 ──
{
  const cards103 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const termsOf = (c) => new Set((c.worldterms || []).map((t) => String((t && t.term) || '')));
  let zero103 = 0, tag103 = 0;
  for (const [name, c] of Object.entries(cards103)) {
    if (!c || typeof c !== 'object') continue;
    for (const rel of (c.relations || [])) {
      if (!((rel.evidence || {}).zero)) continue;
      zero103 += 1;
      const mine = termsOf(c), theirs = termsOf(cards103[rel.name] || {});
      let shared = 0;
      for (const t of mine) if (theirs.has(t)) shared += 1;
      if (shared) tag103 += 1;
    }
  }
  const page103 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const sec = page103.match(/data-withtag="(\d+)"/);
  check('\u7b2c 103 \u8f6e\uff1a零证据关系的共用标签数与页面一致',
    !!sec && Number(sec[1]) === tag103 && zero103 >= 30,
    `页面 ${sec ? sec[1] : 'none'} / 应有 ${tag103} (零证据 ${zero103})`);
  check('\u7b2c 103 \u8f6e\uff1a每条零证据关系都标了共用标签或「没有共用\u300d',
    (page103.match(/class="ztag/g) || []).length === zero103,
    `页面 ${(page103.match(/class="ztag/g) || []).length} / 应有 ${zero103}`);
}

// ── 第 104 轮：世界观词的区分度要真实，且页面按区分度排序 ──
{
  const cards104 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const spread104 = new Map();
  for (const [n, c] of Object.entries(cards104)) {
    if (!c || typeof c !== 'object') continue;
    for (const t of (c.worldterms || [])) {
      const k = String((t && t.term) || '');
      if (!k) continue;
      if (!spread104.has(k)) spread104.set(k, new Set());
      spread104.get(k).add(n);
    }
  }
  let bad104 = 0, solo104 = 0, pairs104 = 0;
  for (const [n, c] of Object.entries(cards104)) {
    if (!c || typeof c !== 'object') continue;
    for (const t of (c.worldterms || [])) {
      const k = String((t && t.term) || '');
      pairs104 += 1;
      const want = (spread104.get(k) || new Set()).size;
      if (Number(t.spread) !== want) bad104 += 1;
      if (want === 1) solo104 += 1;
    }
  }
  check('\u7b2c 104 \u8f6e\uff1a\u6bcf\u4e2a\u4e16\u754c\u89c2\u8bcd\u7684\u533a\u5206\u5ea6\u4e0e\u5b9e\u9645\u5361\u6570\u4e00\u81f4', bad104 === 0, `\u9519 ${bad104} \u6761`);
  const page104 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const badge104 = (page104.match(/class="wts"/g) || []).length;
  check('\u7b2c 104 \u8f6e\uff1a\u53ea\u5728\u4e00\u5f20\u5361\u91cc\u51fa\u73b0\u7684\u8bcd\u90fd\u6807\u4e86\u300c\u72ec\u6709\u300d',
    badge104 === solo104 && solo104 >= 5, `\u9875\u9762 ${badge104} / \u5e94\u6709 ${solo104}`);
}

// ── 第 105 轮：信度档的依据要写清楚，且不得与事实矛盾 ──
{
  const cards105 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const miss105 = [], contra105 = [];
  for (const [n, c] of Object.entries(cards105)) {
    if (!c || typeof c !== 'object') continue;
    const why = String(c.confidenceWhy || '');
    if (why.length < 8 || !why.includes('\u53f0\u8bcd')) { miss105.push(n); continue; }
    const conf = String(c.confidence || '');
    const hasEntry = why.includes('\u6709\u793e\u533a\u8bcd\u6761');
    const m = why.match(/\u9010\u5b57\u5f15\u6587 (\d+) \u5904/);
    const cites = m ? Number(m[1]) : 0;
    // 不可能的组合：无词条且引文 < 3，却标了最高档
    if (!hasEntry && cites < 3 && conf.includes('\u6709\u636e\u53ef\u4f9d')) contra105.push(`${n}:\u65e0\u8bcd\u6761+${cites}\u5904\u5374\u6807\u6709\u636e\u53ef\u4f9d`);
    // 有词条且引文 >= 10，却标了推演
    const lm = why.match(/\u53f0\u8bcd (\d+) \u884c/);
    const lns = lm ? Number(lm[1]) : 0;
    // 有词条 + 引文 >= 8 + 台词 >= 20，却标了低档
    if (hasEntry && cites >= 8 && lns >= 20 && conf === 'low') contra105.push(`${n}:有词条+${cites}处+${lns}行却标 low`);
    if (hasEntry && cites >= 10 && conf.includes('\u63a8\u6f14')) contra105.push(`${n}:\u6709\u8bcd\u6761+${cites}\u5904\u5374\u6807\u63a8\u6f14`);
  }
  check('\u7b2c 105 \u8f6e\uff1a\u6bcf\u5f20\u5361\u90fd\u5199\u4e86\u4fe1\u5ea6\u4f9d\u636e', miss105.length === 0, miss105.slice(0, 3).join(','));
  check('\u7b2c 105 \u8f6e\uff1a\u4fe1\u5ea6\u6863\u4e0e\u4f9d\u636e\u4e0d\u77db\u76fe', contra105.length === 0, contra105.slice(0, 2).join(' | '));
}

// ── 第 106 轮：引文密度要能算对，语料不足 20 行的卡要标「语料上限」 ──
{
  const page106 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const cards106 = page106.split('<article class="card"').slice(1);
  const bad106 = [], cap106 = [];
  let dens106 = 0;
  for (const html of cards106) {
    const q = (html.match(/data-q="([^ "]*)/) || [])[1] || '?';
    const m = html.match(/class="evc[^"]*">([^<]*)</);
    if (!m) continue;
    const inner = m[1];
    const cites = html.split('class="cite').length - 1;
    const d = inner.match(/\u6bcf 10 \u884c ([0-9.]+) \u5904/);
    if (d) {
      dens106 += 1;
      const lm = inner.match(/\u8bed\u6599\u4e0a\u9650 (\d+) \u884c/);
      // 密度必须 == cites / lines * 10；行数取自同一行里的标注或「台词 N 行」卡头
      const lm2 = html.match(/\u53f0\u8bcd (\d+) \u884c/);
      const lines = lm2 ? Number(lm2[1]) : 0;
      if (lines) {
        const want = Math.round(1000 * cites / lines) / 100;
        if (Math.abs(Number(d[1]) - want) > 0.06) bad106.push(`${q}:${d[1]}\u2260${want}`);
        if (lines < 20 && !lm) cap106.push(q);
      }
    }
  }
  check('\u7b2c 106 \u8f6e\uff1a\u5f15\u6587\u5bc6\u5ea6\u4e0e\u5f15\u6587\u6570/\u53f0\u8bcd\u884c\u6570\u4e00\u81f4', bad106.length === 0, bad106.slice(0, 3).join(' | '));
  check('\u7b2c 106 \u8f6e\uff1a\u8bed\u6599\u4e0d\u8db3 20 \u884c\u7684\u5361\u90fd\u6807\u4e86\u300c\u8bed\u6599\u4e0a\u9650\u300d', cap106.length === 0, cap106.slice(0, 3).join(','));
  check('\u7b2c 106 \u8f6e\uff1a\u5bc6\u5ea6\u6807\u6ce8\u8986\u76d6\u8db3\u591f\u591a\u7684\u5361', dens106 >= 40, `\u6709\u5bc6\u5ea6 ${dens106}`);
}

// ── 第 107 轮：「贴着语料上限」可筛选，且与数据一致 ──
{
  const cards107 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const page107 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const arts107 = page107.split('<article class="card"').slice(1);
  const want107 = Object.entries(cards107).filter(([, c]) => c && typeof c === 'object' && Number(c.lines) > 0 && Number(c.lines) < 20).map(([n]) => n);
  const got107 = arts107.filter((h) => h.slice(0, h.indexOf('>')).includes('data-cap="capped"'))
    .map((h) => (h.match(/data-q="([^ "]*)/) || [])[1]).filter(Boolean);
  const miss107 = want107.filter((n) => !got107.includes(n));
  const btn107 = page107.match(/<button data-cap="capped">[^<]*<b>(\d+)<\/b>/);
  check('\u7b2c 107 \u8f6e\uff1a\u8bed\u6599 < 20 \u884c\u7684\u5361\u90fd\u53ef\u4ee5\u88ab\u300c\u8d34\u7740\u8bed\u6599\u4e0a\u9650\u300d\u7b5b\u51fa', miss107.length === 0, `${miss107.slice(0, 3).join(',')} \u5171 ${want107.length} \u5f20`);
  check('\u7b2c 107 \u8f6e\uff1a\u7b5b\u9009\u6761\u4e0a\u7684\u6570\u5b57\u7b49\u4e8e\u5b9e\u9645\u5361\u6570', Boolean(btn107) && Number(btn107[1]) === got107.length, `\u6309\u94ae ${btn107 ? btn107[1] : '?'} vs ${got107.length}`);
}

// ── 第 108 轮：「已查过 N 站」必须等于 searched 条数 ──
{
  const cards108 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const page108 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  const arts108 = page108.split('<article class="card"').slice(1);
  const bad108 = [];
  let seen108 = 0;
  for (const html of arts108) {
    const q = (html.match(/data-q="([^ "]*)/) || [])[1] || '?';
    const m = html.match(/\u5df2\u67e5\u8fc7 (\d+) \u7ad9/);
    const card = cards108[q];
    const n = ((card && card.community && card.community.searched) || []).length;
    if (!m) continue;
    seen108 += 1;
    if (Number(m[1]) !== n) bad108.push(`${q}:${m[1]}\u2260${n}`);
  }
  check('\u7b2c 108 \u8f6e\uff1a\u300c\u5df2\u67e5\u8fc7 N \u7ad9\u300d\u4e0e searched \u6761\u6570\u4e00\u81f4', bad108.length === 0, bad108.slice(0, 3).join(' | '));
  check('\u7b2c 108 \u8f6e\uff1a\u6709\u68c0\u7d22\u8bb0\u5f55\u7684\u5361\u90fd\u6807\u4e86\u7ad9\u6570', seen108 >= 6, `\u6807\u6ce8 ${seen108} \u5f20`);
}

// ── 第 109 轮：与本体同名的形态卡必须说明为何不能搬资料 ──
{
  const cards109 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const c109 = cards109['\u5c71\u7720\uff08\u4e8c\uff09'];
  const NOTES109 = JSON.stringify((c109 && c109.community && c109.community.notes) || '');
  const why109 = NOTES109;
  check('\u7b2c 109 \u8f6e\uff1a\u5c71\u7720\uff08\u4e8c\uff09\u5199\u660e\u4e3a\u4f55\u4e0d\u80fd\u76f4\u63a5\u7528\u672c\u4f53\u6761\u76ee',
    why109.includes('\u672c\u4f53') && why109.length >= 20, why109.slice(0, 30));
  const page109 = readFileSync(new URL('../docs/personas.html', import.meta.url), 'utf8');
  check('\u7b2c 109 \u8f6e\uff1a\u9875\u9762\u4e0a\u8fd9\u53e5\u8bf4\u660e\u4e5f\u51fa\u73b0\u4e86',
    page109.includes('\u672c\u5361\u662f\u540c\u89d2\u8272\u7684\u53e6\u4e00\u5f62\u6001'), '\u9875\u9762\u672a\u627e\u5230');
}

// ── 第 110 轮：形态卡不得被合并成一个人 ──
{
  const cards110 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const trio = ['\u6b21\u5973\u7231\u4e3d\u4e1d', '\u6bcd\u4eb2\u7231\u4e3d\u4e1d', '\u59b9\u59b9\u7231\u4e3d\u4e1d'];
  const ids = trio.map((n) => String((cards110[n] || {}).identity || ''));
  const uniq = new Set(ids.filter((x) => x.length > 0));
  check('\u7b2c 110 \u8f6e\uff1a\u4e09\u5f20\u7231\u4e3d\u4e1d\u5f62\u6001\u5361\u7684\u8eab\u4efd\u4e32\u4e0d\u5f97\u91cd\u590d', uniq.size === 3, `\u53bb\u91cd\u540e ${uniq.size} \u6761`);
  check('\u7b2c 110 \u8f6e\uff1a\u4e09\u5f20\u90fd\u660e\u786e\u5199\u51fa\u300c\u62c6\u51fa\u6765\u7684\u7b2c\u51e0\u4efd\u300d', ids.every((x) => x.includes('\u7231\u4e3d\u4e1d') && x.length >= 12), ids.map((x) => x.length).join('/'));
  const c110 = cards110['\u5c71\u7720\uff08\u4e8c\uff09'];
  const n110 = JSON.stringify((c110 && c110.community && c110.community.notes) || '');
  check('\u7b2c 110 \u8f6e\uff1a\u53ea\u6709\u771f\u6709\u540c\u540d\u5c0f\u8282\u7684\u5361\u624d\u9700\u8981\u300c\u672c\u4f53\u300d\u514d\u8d23', n110.includes('\u672c\u4f53'), '\u5c71\u7720\uff08\u4e8c\uff09\u7f3a\u6ce8');
}

// ── 第 112 轮：台词够但 story 过短的卡要写到 150 字以上 ──
{
  const cards112 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const bad112 = [];
  for (const [n, c] of Object.entries(cards112)) {
    if (!c || typeof c !== 'object') continue;
    const lines = Number(c.lines) || 0;
    const st = String(c.story || '');
    // 台词 >= 20 行的卡有足够素材，story 不该再是一句话
    if (lines >= 20 && st.length < 150 && !String((c || {}).storyNote || '').trim()) bad112.push(`${n}:${st.length}`);
  }
  // 卡住上限而不是一刀切：每轮只能减不能增（当前 16）
  check('\u7b2c 112 \u8f6e\uff1a\u53f0\u8bcd >= 20 \u884c\u4e14 story < 150 \u5b57\u7684\u5361\u4e0d\u5f97\u589e加\uff08\u4e0a\u9650 0）', bad112.length <= 0, `\u5f53\u524d ${bad112.length}: ${bad112.slice(0, 4).join(',')}`);
}

// 第 122 轮：wants 的依据
{
  const hit = [], tot = [];
  const IDX = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const html122 = readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8');
  const m122 = html122.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const LINES122 = m122 ? JSON.parse(m122[1]) : {};
  const cards = Object.entries(IDX).filter(([k, v]) => typeof v === 'object' && v).map(([k, v]) => Object.assign({ name: k }, v));
  for (const r of cards) {
    const w = r.wants || [], wb = r.wantsBasis || [];
    if (w.length !== wb.length) hit.push(`${r.name}:wants ${w.length}≠basis ${wb.length}`);
    for (const b of wb) {
      tot.push(b);
      if (!b || !b.l) continue;
      if (!String(b.k || '').trim()) hit.push(`${r.name}:有行号没关键词`);
      const line = (LINES122[r.name] || [])[b.l - 1];
      if (!line) hit.push(`${r.name}:第${b.l}行不存在`);
      else if (!String(line[0]).includes(b.k)) hit.push(`${r.name}:${b.k} 不在第${b.l}行`);
      if (line && line[1]) hit.push(`${r.name}:依据落在遮蔽行`);
    }
  }
  const withWants = cards.filter((r) => (r.wants || []).length).length;
  const page = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const nWbt = (page.match(/class="wbt"/g) || []).length;
  const nHit = tot.filter((b) => b && b.l).length;
  check('第 122 轮：每条 wants 都有依据位（推断也算）', hit.length === 0, hit.slice(0, 4).join(' | '));
  check('第 122 轮：能对上原句的 wants 至少 10 条', nHit >= 10, `${nHit} 条`);
  check('第 122 轮：页面每张有 wants 的卡都写了依据行', nWbt === withWants, `页面 ${nWbt} / 应有 ${withWants}`);
}

// 第 123 轮：战斗口气的原始样本
{
  const IDX3 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const cards3 = Object.entries(IDX3).filter(([k, v]) => typeof v === 'object' && v).map(([k, v]) => Object.assign({ name: k }, v));
  const html3 = readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8');
  const m3 = html3.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const L3 = m3 ? JSON.parse(m3[1]) : {};
  const bad3 = [];
  let hit3 = 0, withBattle = 0;
  for (const c of cards3) {
    const bb = c.battleBasis || [];
    if (String(c.battle || '').trim()) withBattle += 1;
    for (const b of bb) {
      hit3 += 1;
      const line = (L3[c.name] || [])[b.l - 1];
      if (!line) { bad3.push(`${c.name}:第${b.l}行不存在`); continue; }
      if (line[1]) bad3.push(`${c.name}:样本落在遮蔽行`);
      if (!String(line[0]).startsWith(String(b.t).slice(0, 10))) bad3.push(`${c.name}:第${b.l}行对不上`);
      if (/^(name|tags|lines|sheet|title|\[tags|aliases):/.test(String(line[0]).trim())) bad3.push(`${c.name}:样本取到 front matter`);
    }
  }
  const page3 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const nB3 = (page3.match(/class="bbt( |")/g) || []).length;
  check('第 123 轮：战斗样本的行号与句子对得上', bad3.length === 0, bad3.slice(0, 3).join(' | '));
  check('第 123 轮：带杀气的样本至少 60 句', hit3 >= 60, `${hit3} 句`);
  check('第 123 轮：每张有 battle 的卡都有样本块或说明', nB3 >= withBattle, `页面 ${nB3} / 有 battle ${withBattle}`);
}

// 第 124 轮：身份与职能的自我介绍锚点
{
  const IDX4 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const cards4 = Object.entries(IDX4).filter(([k, v]) => typeof v === 'object' && v).map(([k, v]) => Object.assign({ name: k }, v));
  const html4 = readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8');
  const m4 = html4.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  const L4 = m4 ? JSON.parse(m4[1]) : {};
  const bad4 = [];
  let hit4 = 0;
  for (const c of cards4) {
    for (const b of (c.identityBasis || [])) {
      hit4 += 1;
      const line = (L4[c.name] || [])[b.l - 1];
      if (!line) { bad4.push(`${c.name}:第${b.l}行不存在`); continue; }
      if (line[1]) bad4.push(`${c.name}:锚点落在遮蔽行`);
      if (!String(line[0]).startsWith(String(b.t).slice(0, 10))) bad4.push(`${c.name}:第${b.l}行对不上`);
      if (/^(name|tags|lines|sheet|title|\[tags|aliases):/.test(String(line[0]).trim())) bad4.push(`${c.name}:锚点取到 front matter`);
    }
  }
  const page4 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const nI4 = (page4.match(/class="ibt( |")/g) || []).length;
  const nN4 = (page4.match(/class="ibt ibtnone"/g) || []).length;
  check('第 124 轮：身份锚点的行号与句子对得上', bad4.length === 0, bad4.slice(0, 3).join(' | '));
  check('第 124 轮：身份锚点至少 12 张', hit4 >= 12, `${hit4} 张（实测 15：多数角色从不自我介绍）`);
  check('第 124 轮：每张卡都有锚点或说明', nI4 + nN4 >= cards4.length, `锚点块 ${nI4} + 说明 ${nN4} / 卡 ${cards4.length}`);
}

// 第 125 轮：关系两侧写法的差异档可复算
{
  const IDX5 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const P5 = "\u201c\u201d\u2018\u2019\uff08\uff09()\u300c\u300d\u300e\u300f\u2026\u2014\u00b7,.;:!? \t\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f";
  const grams = (s) => {
    const cs = [...String(s || '')].filter((c) => !P5.includes(c));
    const g = new Set();
    for (let i = 0; i + 1 < cs.length; i++) g.add(cs[i] + cs[i + 1]);
    return g;
  };
  const bad5 = [];
  let n5 = 0;
  for (const [name, card] of Object.entries(IDX5)) {
    if (!card || typeof card !== 'object') continue;
    for (const r of (card.relations || [])) {
      const dv = r.divergence;
      if (!dv) continue;
      n5 += 1;
      const ga = grams(r.tie), gb = grams(r.mirrorTie);
      const inter = [...ga].filter((x) => gb.has(x)).length;
      const uni = new Set([...ga, ...gb]).size;
      const want = uni ? Math.round((inter / uni) * 100) / 100 : 0;
      if (Math.abs(want - Number(dv.ratio)) > 0.011) bad5.push(`${name}->${r.name}:${dv.ratio}≠${want}`);
      const kind = want >= 0.55 ? 'same' : (want >= 0.2 ? 'wording' : 'content');
      if (kind !== dv.kind) bad5.push(`${name}->${r.name}:${dv.kind}≠${kind}`);
    }
  }
  const page5 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const nDvg = (page5.match(/class="dvg"/g) || []).length;
  check('第 125 轮：两侧写法的差异档能复算', bad5.length === 0, bad5.slice(0, 3).join(' | '));
  check('第 125 轮：差异档数量 == 页面徽标数', nDvg === n5 && n5 >= 15, `页面 ${nDvg} / 数据 ${n5}`);
  check('第 125 轮：差异档能复算（变异哨）', n5 >= 15 && bad5.length === 0, `n=${n5}`);
}

// 第 126 轮：单向关系的「为什么是单向」必须可核
{
  const idx126 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const page126 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const bad126 = [];
  let n126 = 0;
  const pairSet = new Set();
  for (const nm of Object.keys(idx126)) {
    const c = idx126[nm];
    if (!c || typeof c !== 'object') continue;
    for (const r of (c.relations || [])) pairSet.add(nm + '\u0000' + (r.name || ''));
  }
  for (const nm of Object.keys(idx126)) {
    const c = idx126[nm];
    if (!c || typeof c !== 'object') continue;
    for (const r of (c.relations || [])) {
      const dir = String(r.direction || '');
      const w = r.onewayWhy;
      if (!dir.startsWith('oneway')) {
        if (w) bad126.push(nm + '->' + (r.name || '') + ':非单向却有 onewayWhy');
        continue;
      }
      n126++;
      if (!w) { bad126.push(nm + '->' + (r.name || '') + ':缺 onewayWhy'); continue; }
      // 第 196 轮：这里原来拿 coBoth 的段落数当「次」比，于是把「卡片写 1 次、
      // 数据写 49 次」的矛盾锁死了（共 27 条）。现在比的是 said/heard。
      if (Number(w.mine) !== Number(r.said || 0)) bad126.push(nm + ':mine ' + w.mine + '≠ said ' + (r.said || 0));
      if (Number(w.theirs) !== Number(r.heard || 0)) bad126.push(nm + ':theirs ' + w.theirs + '≠ heard ' + (r.heard || 0));
      const back = String(r.name || '').split('/').map((x) => x.trim()).filter(Boolean)
        .some((part) => pairSet.has(part + '\u0000' + nm));
      if (Boolean(w.mirrorEntry) !== back) bad126.push(nm + ':mirrorEntry 与实际不符');
      if (String(w.text || '').length < 12) bad126.push(nm + ':说明太短');
    }
  }
  if (n126 < 4) bad126.push('单向关系只有 ' + n126 + ' 条');
  const ow126 = (page126.match(/class="ow126"/g) || []).length;
  if (ow126 !== n126) bad126.push('页面 ow126 ' + ow126 + '≠' + n126);
  check('第 126 轮：单向关系都有可核说明', bad126.length === 0, bad126.slice(0, 5).join(' | '));
}
// 第 127 轮：E1 关系必须写「最弱的一环」，且页面徽标数与数据一致
{
  const bad127 = [];
  let n127 = 0;
  const cards127 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  for (const [nm, c] of Object.entries(cards127)) {
    if (!c || typeof c !== 'object') continue;
    for (const r of (c.relations || [])) {
      const lv = String(((r.evidence || {}).level) || '');
      const wk = String(r.weakest || '').trim();
      if (lv === 'E1') {
        n127 += 1;
        if (wk.length < 8) bad127.push(`${nm}->${r.name}:缺最弱说明`);
      } else if (wk) {
        bad127.push(`${nm}->${r.name}:${lv} 不该有最弱说明`);
      }
    }
  }
  const hp127 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const pg127 = (hp127.match(/class="wk126"/g) || []).length;
  if (pg127 !== n127) bad127.push(`页面 ${pg127} ≠ 数据 ${n127}`);
  if (n127 < 40) bad127.push(`E1 关系只有 ${n127} 条`);
  check('第 127 轮：E1 关系都写了「最弱的一环」', bad127.length === 0, bad127);
}


// 第 128 轮：tie 的措辞必须与证据强度对齐
{
  const RE_M = /(\u4e92\u4e3a|\u4e92\u76f8|\u5f7c\u6b64|\u6597\u5634|\u540c\u884c|\u65e7\u8bc6|\u8001\u76f8\u8bc6|\u5404\u81ea\u90fd\u63d0\u8fc7|\u4e24\u8fb9\u53f0\u8bcd\u91cc\u90fd\u7559\u8fc7|\u90fd\u7559\u8fc7\u5bf9\u65b9|\u4e92\u76f8\u70b9\u8fc7\u540d|\u5f53\u9762)/;
  const STRONG = new Set(['\u53f0\u8bcd\u539f\u8bdd', '\u53cc\u5411\u540c\u6bb5']);
  const RE_H = /(\u53f0\u8bcd\u91cc\u6ca1\u6709|\u6ca1\u6709\u5bf9\u767d|\u6ca1\u6709\u4e92\u6307|\u6ca1\u63d0\u8fc7|\u6ca1\u53eb\u8fc7|\u6ca1\u6709\u4ea4\u96c6|\u6ca1\u6709\u5f80\u6765|\u5199\u5728\u8bbe\u5b9a|\u53ea\u5728\u8bbe\u5b9a|\u662f\u8bbe\u5b9a|\u8bbe\u5b9a\u4e0a)/;
  const RE_D = /(\u70b9\u540d\u8fc7|\u53ea\u5728\u5979\u7684\u53f0\u8bcd|\u5355\u65b9\u9762|\u6ca1\u6709\u7167\u9762|\u4e00\u6b21\u6ca1\u558a|\u4e00\u6b21\u4e5f\u6ca1\u56de|\u5bf9\u65b9\u53f0\u8bcd\u91cc\u6ca1\u6709)/;
  let ov = 0, un = 0, ok = 0;
  const bad = [];
  for (const [name, c] of Object.entries(JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8')))) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    for (const r of (c.relations || [])) {
      const ta = r.tieAlign || {};
      const tie = String(r.tie || '');
      const kinds = ((r.evidence || {}).items || []).map((x) => String((x || {}).k || ''));
      const mutual = RE_M.test(tie);
      const hedged = RE_H.test(tie) || RE_D.test(tie);
      const strong = kinds.some((k) => STRONG.has(k));
      const want = (mutual && !strong && !hedged) ? 'overclaim' : (!mutual && strong && !hedged ? 'underclaim' : 'ok');
      if (want === 'overclaim') ov++;
      else if (want === 'underclaim') un++;
      else ok++;
      if (String(ta.kind || '') !== want) bad.push(`${name}->${r.name}:${ta.kind || '-'}!==${want}`);
      if (want !== 'ok' && String(ta.text || '').trim().length < 12) bad.push(`${name}->${r.name}:说明太短`);
    }
  }
  check('\u7b2c 130 \u8f6e\uff1atie \u4e0e\u8bc1\u636e\u5f3a\u5ea6\u5bf9\u9f50\uff08\u4e24\u6863\u5747\u987b\u4e3a 0\uff09', bad.length === 0 && ov === 0 && un === 0, bad.slice(0, 3).join('; '));
  {
    const idx = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'));
    let tAll = 0, tOv = 0, tUn = 0, tE1 = 0;
    for (const c of Object.values(idx)) {
      for (const r of ((c && c.relations) || [])) {
        tAll += 1;
        const k = String((r.tieAlign || {}).kind || 'ok');
        if (k === 'overclaim') tOv += 1; else if (k === 'underclaim') tUn += 1;
        if (String(((r.evidence || {}).level) || '') === 'E1') tE1 += 1;
      }
    }
    const page = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
    const m = page.match(/class="sub tie131">[\s\S]{0,220}?<\/div>/);
    const got = m ? (m[0].match(/<b>(\d+)<\/b>/g) || []).map((x) => Number(x.replace(/\D/g, ''))) : [];
    check('\u7b2c 131 \u8f6e\uff1a\u9875\u9762\u5173\u7cfb\u5bf9\u9f50\u5fbd\u6807\u5b58\u5728', !!m);
    check('\u7b2c 131 \u8f6e\uff1a\u5fbd\u6807\u6570\u5b57\u4e0e\u6570\u636e\u4e00\u81f4',
      got.length === 2 && got[0] === tAll && got[1] === tE1 && tOv === 0 && tUn === 0,
      `${got.join('/')} vs ${tAll}/${tE1} over=${tOv} under=${tUn}`);
    const pend = readFileSync(join(PKG, 'docs', 'tie_pending.md'), 'utf8');
    const rows2 = pend.split('\n').filter((l) => /^\| .+ \| .+ \| .+ \| .+ \| .+ \|$/.test(l) && !l.startsWith('| ---') && !l.startsWith('| \u5979 '));
    check('\u7b2c 131 \u8f6e\uff1a\u5f85\u8865\u53f0\u8bcd\u6e05\u5355\u6761\u6570', rows2.length === tE1, `${rows2.length} vs ${tE1}`);
    const withMention = rows2.filter((l) => /\u5979 #L|\u5bf9\u65b9 #L/.test(l));
    const badMention = withMention.filter((l) => !/#L\d+/.test(l));
    check('\u7b2c 132 \u8f6e\uff1a\u5f85\u8865\u53f0\u8bcd\u6e05\u5355\uff1a\u6709\u63d0\u53ca\u5c31\u5fc5\u987b\u5e26\u884c\u53f7', withMention.length >= 1 && badMention.length === 0, `${withMention.length} mentioned, ${badMention.length} bad`);
  }
  {
    const idx = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'));
    const bad = [];
    for (const [name, c] of Object.entries(idx)) {
      const com = (c && c.community) || {};
      const st = String(com.status || '');
      const hasSrc = (com.sources || []).length > 0;
      const hasVid = (com.videos || []).length > 0;
      if ((st === 'sourced' || st === 'wiki') && !hasSrc) bad.push(`${name}:${st}\u65e0\u8bcd\u6761\u6e90`);
      if (st === 'video' && !hasVid) bad.push(`${name}:video\u65e0\u4eba\u7269\u5fd7`);
      if (st === 'inferred' && hasSrc) bad.push(`${name}:inferred\u5374\u6709\u8bcd\u6761\u6e90`);
    }
    check('\u7b2c 134 \u8f6e\uff1astatus \u4e0e\u5b83\u58f0\u79f0\u7684\u6765\u6e90\u4e00\u81f4', bad.length === 0, bad.slice(0, 3).join('; '));
  }
  {
    const idx = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'));
    const md = readFileSync(join(PKG, 'docs', 'community_status.md'), 'utf8');
    const groups = { sourced: 0, wiki: 0, video: 0, inferred: 0 };
    for (const c of Object.values(idx)) {
      const st = String(((c && c.community) || {}).status || 'inferred');
      if (st in groups) groups[st] += 1;
    }
    const rowCount = (md.match(/^\| (?!角色|---)[^|]+\|/gm) || []).length;
    const heads = Object.keys(groups).map((k) => `${k} \u00b7 ${groups[k]} \u5f20`).filter((s2) => !md.includes(s2));
    check('\u7b2c 135 \u8f6e\uff1a\u793e\u533a\u5bf9\u7167\u8868\u884c\u6570 = 50', rowCount === 50, `rows ${rowCount}`);
    check('\u7b2c 135 \u8f6e\uff1a\u56db\u6863\u5c0f\u8ba1\u4e0e\u6570\u636e\u4e00\u81f4', heads.length === 0, heads.join('; '));
    const banned = /\u8272\u60c5|\u505a\u7231|\u81ea\u6170|\u5c04\u4e86|\u6e7f\u4e86/;
    check('\u7b2c 135 \u8f6e\uff1a\u5bf9\u7167\u8868\u65e0\u4e0d\u5b9c\u5c55\u793a\u7528\u8bcd', !banned.test(md), '');
  }
  {
    const idx = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'));
    const DENY137 = ['異裝癖', '异裝癖', '同性戀', '同性恋',
      '性病', '愛液', '爱液', '股間', '股间', '淫',
      '肉便', '発情', '发情', '癡女', '痴女', '乳', '生殖'];
    const bad = [];
    for (const [name, c] of Object.entries(idx)) {
      const com = (c && c.community) || {};
      const blob = [com.summary || '', (com.consensus || []).join(' '), (com.dispute || []).join(' '),
        (com.notes || []).join(' ')].join(' ');
      const hit = DENY137.filter((w) => blob.includes(w));
      if (hit.length) bad.push(`${name}:${hit.join('/')}`);
    }
    check('\u7b2c 137 \u8f6e\uff1a\u793e\u533a\u4fa7\u4e0d\u5e26\u8eab\u4efd\u8d2c\u8bcd', bad.length === 0, bad.slice(0, 3).join('; '));
  }
  const html = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
  const nAll = (html.match(/class="ta128 /g) || []).length;
  const nOv = (html.match(/ta128 overclaim/g) || []).length;
  const nUn = (html.match(/ta128 underclaim/g) || []).length;
  check('\u7b2c 128 \u8f6e\uff1a\u9875\u9762\u5f90\u6807\u6570\u4e00\u81f4', nAll === ov + un && nOv === ov && nUn === un, `\u9875\u9762 ${nAll}(\u8fc7 ${nOv}/\u4e0d\u8db3 ${nUn}) vs \u6570\u636e ${ov + un}(\u8fc7 ${ov}/\u4e0d\u8db3 ${un})`);
}


// 第 139 轮：索引页必须覆盖 49 张、材料档合计与数据一致、可用行不超过总行数
{
  const p = join(PKG, 'docs', 'persona_index.md');
  const md = readFileSync(p, 'utf8');
  const dataRows = (md.match(/^\| \*\*[^|]+\*\* \|.*$/gm) || []);
  check('第 139 轮：索引页 50 行', dataRows.length === 50, `${dataRows.length} 行`);
  const tier = {};
  for (const md2 of dataRows) {
    const cols = md2.split('|');
    const k = (cols[4] || '').trim();
    tier[k] = (tier[k] || 0) + 1;
  }
  const want = { '词条+流程': 0, '词条': 0, '人物志': 0, '推演': 0 };
  const cards139 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'));
  for (const c of Object.values(cards139)) {
    const st = (c.community || {}).status || 'inferred';
    const label = st === 'sourced' ? '词条+流程' : st === 'wiki' ? '词条' : st === 'video' ? '人物志' : '推演';
    want[label] = (want[label] || 0) + 1;
  }
  const bad = Object.keys(want).filter((k) => (tier[k] || 0) !== want[k]);
  check('第 139 轮：索引页材料档与数据一致', bad.length === 0,
        bad.map((k) => `${k} 页${tier[k] || 0}/据${want[k]}`).join(' '));
  const over = dataRows.filter((r2) => {
    const cells = r2.split('|');
    const cap = Number((cells[5] || '').trim());
    return !Number.isFinite(cap) || cap <= 0;
  });
  check('第 139 轮：可用行均为正数', over.length === 0, `${over.length} 行异常`);
}

{
  const c140 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const cards = Object.entries(c140).map(([name, v]) => Object.assign({ name }, v))
  const page = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const DENY140 = /色情|做爱|自慰|射了|湿了|爱液|股间|肉便/
  const withExtra = [], badLine = [], dup = [], dirty = []
  let sentTotal = 0
  for (const c of cards) {
    const list = Array.isArray(c.extraSamples) ? c.extraSamples : []
    if (list.length) withExtra.push(c.name)
    const used = new Set([
      ...(c.samples || []).map((x) => String(x).trim()),
      ...(c.voiceQuotes || []).map((x) => String(x).trim()),
      ...((c.relations || []).map((r) => String(r.quote || '').trim())),
    ])
    for (const item of list) {
      sentTotal += 1
      const l = item && item.l, t = String((item && item.t) || '').trim()
      if (!Number.isInteger(l) || l <= 0 || l > (((c.evidence || {}).lines) || c.lines || 0) + 20) badLine.push(`${c.name}:#${l}`)
      if (!t) badLine.push(`${c.name}:empty`)
      if (used.has(t)) dup.push(`${c.name}:${t.slice(0, 10)}`)
      if (DENY140.test(t)) dirty.push(`${c.name}:${t.slice(0, 10)}`)
    }
  }
  check('第 140 轮：46 张卡带「更多台词」', withExtra.length >= 45, `${withExtra.length} 张`)
  check('第 140 轮：每句行号都可解析', badLine.length === 0, badLine.slice(0, 3).join(' '))
  check('第 140 轮：不与样例/原话重复', dup.length === 0, dup.slice(0, 3).join(' '))
  check('第 140 轮：更多台词不含禁词', dirty.length === 0, dirty.slice(0, 3).join(' '))
  const dt = (page.match(/更多台词/g) || []).length
  const xc = (page.match(/class="x-cite"/g) || []).length
  check('第 140 轮：页面渲染与数据一致', dt === withExtra.length && xc === sentTotal, `页面 ${dt}/${xc} vs 数据 ${withExtra.length}/${sentTotal}`)
}


// 第 141 轮：有「战斗」场景的卡，必须给出战斗原句，或写明为什么没有
{
  const c141 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const rows141 = Object.entries(c141).map(([name, v]) => Object.assign({ name }, v))
  const battleCards = rows141.filter((c) => (Array.isArray(c.scenes) && c.scenes.includes('\u6218\u6597')))
  const noProof = battleCards.filter((c) => {
    const bb = c.battleBasis || []
    const note = String(c.battleNote || '').trim()
    return bb.length === 0 && note.length < 12
  })
  check('\u7b2c 141 \u8f6e\uff1a\u6218\u6597\u573a\u666f\u7684\u5361\u90fd\u6709\u6218\u6597\u539f\u53e5\u6216\u8bf4\u660e', noProof.length === 0,
    noProof.map((c) => c.name).join(',') || `${battleCards.length} \u5f20`)
  const withNote = rows141.filter((c) => String(c.battleNote || '').trim())
  // \u7b2c 184 \u8f6e\u8d77\uff1a\u6709 battleBasis \u4e5f\u53ef\u4ee5\u5199 battleNote\uff0c\u4f46\u90a3\u53ea\u80fd\u662f\u300c\u8fd9\u51e0\u53e5\u662f\u5267\u60c5\u53f0\u8bcd\u300d\u7684\u58f0\u660e\u3002
  const BATTLE_WORDS141 = /\u6ca1\u6709\u6218\u6597|\u4e0d\u662f\u6218\u6597|\u5267\u60c5\u53f0\u8bcd|\u5267\u60c5\u6bb5|\u5f52\u7eb3/
  check('\u7b2c 141 \u8f6e\uff1abattleNote \u53ea\u5728\u6ca1\u6709\u6218\u6597\u539f\u53e5\u65f6\u51fa\u73b0', withNote.every((c) => (c.battleBasis || []).length === 0 || BATTLE_WORDS141.test(String(c.battleNote || ''))),
    withNote.map((c) => c.name).join(','))
  const page141 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  check('\u7b2c 141 \u8f6e\uff1a\u9875\u9762\u6e32\u67d3\u4e86 battleNote', withNote.every((c) => page141.includes(String(c.battleNote).slice(0, 12))),
    `${withNote.length} \u5f20`)
}

// 第 142 轮：关系图页与数据对账
{
  const G = 'docs/relation_graph.md';
  const g = existsSync(join(PKG, G)) ? readFileSync(join(PKG, G), 'utf8') : '';
  const c142 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const nm = Object.keys(c142);
  const indeg = {}; nm.forEach(n => { indeg[n] = 0; });
  let edges = 0, only = 0;
  for (const [n, c] of Object.entries(c142)) {
    for (const r of (c.relations || [])) {
      edges += 1;
      if ((r.direction || 'none') === 'none') only += 1;
      for (const t of String(r.name || '').split(/\s*\/\s*/)) {
        const k = t.trim();
        if (k in indeg) indeg[k] += 1;
      }
    }
  }
  const ranked = Object.entries(indeg).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const lonely = ranked.filter(([, v]) => v === 0).length;
  const top1 = ranked[0];

  check('\u7b2c 142 \u8f6e\uff1a\u5173\u7cfb\u56fe\u9875\u5b58\u5728', g.length > 800, g.length + ' chars');
  check('\u7b2c 142 \u8f6e\uff1a\u9875\u9762\u603b\u8fb9\u6570 = \u6570\u636e\u8fb9\u6570', g.includes('**' + edges + '** \u6761\u5173\u7cfb'), edges + ' edges, only-setup ' + only);
  check('\u7b2c 142 \u8f6e\uff1a\u5165\u5ea6\u7b2c\u4e00\u540d\u4e00\u81f4',
    g.includes('| **' + top1[0] + '** | ' + top1[1] + ' |'), top1[0] + ' indeg=' + top1[1]);
  const lonelyRows = (g.split('\u6ca1\u4eba\u56de\u5934\u5199\u5979\u7684')[1] || '').match(/^\| \*\*/gm);
  check('\u7b2c 142 \u8f6e\uff1a\u65e0\u4eba\u6307\u5411\u7684\u884c\u6570\u4e00\u81f4',
    !!lonelyRows && lonelyRows.length === lonely, (lonelyRows ? lonelyRows.length : 0) + ' vs ' + lonely);
  check('\u7b2c 142 \u8f6e\uff1a\u9875\u9762\u4e0d\u542b\u4e0d\u5b9c\u7528\u8bcd',
    !/(\u8272\u60c5|\u505a\u7231|\u81ea\u6170|\u5c04\u4e86|\u6e7f\u4e86|\u7231\u6db2|\u80a1\u95f4|\u8089\u4fbf)/.test(g), 'clean');
}


/* ---------- 第 143 轮：内容厚度审计页 ---------- */
{
  const md = readFileSync(join(PKG, 'docs', 'depth_audit.md'), 'utf8')
  const idx = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const n = (x) => (Array.isArray(x) ? x.length : typeof x === 'string' ? x.length : 0)
  const scores = []
  let short = 0
  for (const [name, c] of Object.entries(idx)) {
    const prose = n(c.identity) + n(c.story) + n(c.core) + n(c.voice) + n(c.battle)
    const rel = n(c.relations)
    const lines = Number((c.evidence || {}).usable || c.lines || 0)
    const cites = n(c.samples) + n(c.extraSamples) + n(c.voiceQuotes) +
      (c.relations || []).filter((r) => r && r.quote).length
    const terms = n(c.worldterms), kws = n(c.keywords)
    scores.push(prose + rel * 12 + cites * 6 + terms * 4 + kws * 4)
    if (lines < 20) short += 1
  }
  scores.sort((a, b) => a - b)
  const med = scores[Math.floor(scores.length / 2)]
  check('第 143 轮：厚度页存在', md.length > 900, `${md.length} 字符`)
  // 第 153 轮：分箱表与「材料够却偏薄」表也是 | **名** | 行，统计时只数分箱标题之前的部分
  const md143 = md.split('## 按可用行分箱')[0]
  const rows = (md143.match(/^\| \*\*[^|]+\*\* \|/gm) || []).length
  check('第 143 轮：厚度页数据行 = 30 + 可用行不足名单', rows === 30 + short, `${rows} vs ${30 + short}`)
  check('第 143 轮：中位数与数据一致', md.includes(`中位数 **${med}**`), `数据 ${med}`)
  check('第 143 轮：可用行不足 20 的张数与数据一致', md.includes(`可用行不足 20（${short} 张）`), `数据 ${short}`)
  check('第 143 轮：厚度页不含不宜用词', !/(色情|做爱|自慰|射了|湿了|爱液|股间|肉便)/.test(md), '')
}

/* ---------- 第 149 轮：所有展示位不得出现露骨词与撒娇符号 ---------- */
if (process.env.SKIP149 !== "1") {
  const HARD149 = ["\u9e21\u9e21", "\u9e21\u5df4", "\u8089\u68d2", "\u9634\u830e", "\u9634\u90e8", "\u9634\u9053",
    "\u9634\u8487", "\u5c0f\u7a74", "\u4e73\u5934", "\u5976\u5b50", "\u4e73\u623f", "\u7cbe\u6db2", "\u5c04\u7cbe",
    "\u53e3\u4ea4", "\u6027\u4ea4", "\u4ea4\u5c3e", "\u505a\u7231", "\u60f3\u505a\u7231", "\u5185\u5c04", "\u4e2d\u51fa",
    "\u62bd\u63d2", "\u62bd\u9001", "\u5f3a\u5978", "\u6deb", "\u9ad8\u6f6e", "\u6f6e\u5439", "\u4e0b\u4f53", "\u79c1\u5904",
    "\u79d8\u5904", "\u80a1\u95f4", "\u3007\u9e21", "\u62d4\u51fa\u6765", "\u4eb2\u70ed\u751c\u871c"];
  const fields = ["story", "core", "voice", "toUser", "taboo", "identity", "battle", "title",
    "storyNote", "coreNote", "battleNote", "tabooNote", "toUserNote", "keywordsNote", "mirrorNote",
    "storyBasisNote", "confidenceWhy", "nameRule"];
  const bad = [];
  const scan = (where, text) => {
    const t = String(text == null ? "" : text);
    if (!t) return;
    for (const w of HARD149) if (t.includes(w)) bad.push(`${where}:${w}`);
    if (t.includes("\u2661") || t.includes("\u2665")) bad.push(`${where}:heart`);
  };
  const CARD149 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  for (const [name, card] of Object.entries(CARD149)) {
    for (const f of fields) scan(`${name}.${f}`, card[f]);
    for (const list of ["samples", "extraSamples", "voiceQuotes", "habits"]) {
      const arr = Array.isArray(card[list]) ? card[list] : [];
      arr.forEach((x, i) => scan(`${name}.${list}[${i}]`, typeof x === "string" ? x : x && (x.t || x.w || x.text)));
    }
    const rels = Array.isArray(card.relations) ? card.relations : [];
    rels.forEach((r, i) => {
      scan(`${name}.relations[${i}].tie`, r && r.tie);
      scan(`${name}.relations[${i}].quote`, r && r.quote);
      scan(`${name}.relations[${i}].mirrorNote`, r && r.mirrorNote);
      scan(`${name}.relations[${i}].weakest`, r && r.weakest);
      const co = (r && r.coScene) || {};
      (co.hits || []).forEach((h, j) => scan(`${name}.relations[${i}].coScene[${j}]`, h && h.t));
      const cb = (r && r.coBoth) || {};
      (cb.hits || []).forEach((h, j) => scan(`${name}.relations[${i}].coBoth[${j}]`, h && h.t));
    });
  }
  check("\u7b2c 149 \u8f6e\uff1a\u5c55\u793a\u4f4d\u6ca1\u6709\u9732\u9aa8\u8bcd\u4e0e\u2661", bad.length === 0, bad.slice(0, 6).join(" | "));
}


// ── 第 152 轮：世界观词表只增不减，且每个术语都要真在台词里出现过 ──
{
  const gl = readJson(join(PKG, 'tools', 'glossary.json'));
  const terms = Object.entries(gl.terms || {});
  const KINDS = ['地名', '组织', '人物', '物', '概念'];
  check('\u7b2c 152 \u8f6e\uff1a\u8bcd\u8868\u81f3\u5c11 43 \u6761', terms.length >= 43, `${terms.length}`);
  const badKind = terms.filter(([, v]) => !KINDS.includes(String(v.kind || ''))).map(([k]) => k);
  check('\u7b2c 152 \u8f6e\uff1a\u672f\u8bed\u7c7b\u578b\u90fd\u5728\u4e94\u7c7b\u5185', badKind.length === 0, badKind.slice(0, 4).join(','));
  const shortGloss = terms.filter(([, v]) => String(v.gloss || '').trim().length < 8).map(([k]) => k);
  check('\u7b2c 152 \u8f6e\uff1a\u6bcf\u6761\u91ca\u4e49\u81f3\u5c11 8 \u5b57', shortGloss.length === 0, shortGloss.slice(0, 4).join(','));
  const cards152 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
  const keys = new Set(terms.map(([k]) => k));
  const stray = [];
  let covered = 0;
  for (const [n, c] of Object.entries(cards152)) {
    const wt = c && c.worldterms;
    if (Array.isArray(wt) && wt.length) covered += 1;
    for (const w of (Array.isArray(wt) ? wt : [])) {
      if (!keys.has(String(w.t || w.term || ''))) stray.push(`${n}:${w.t || w.term}`);
    }
  }
  check('\u7b2c 152 \u8f6e\uff1a\u9875\u9762\u4e0a\u7684\u672f\u8bed\u90fd\u5728\u8bcd\u8868\u91cc', stray.length === 0, stray.slice(0, 4).join(','));
  check('\u7b2c 152 \u8f6e\uff1a\u81f3\u5c11 40 \u5f20\u5361\u6709\u4e16\u754c\u89c2\u672f\u8bed', covered >= 40, `${covered}`);
}

// ── 第 153 轮：厚度按可用行分箱 + 薄关系 × 厚度分交叉 ──
{
  const cards153 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const n153 = (x) => (Array.isArray(x) || typeof x === 'string') ? x.length : 0
  const score153 = (c) => {
    const prose = n153(c.identity) + n153(c.story) + n153(c.core) + n153(c.voice) + n153(c.battle)
    const rel = n153(c.relations)
    const cites = n153(c.samples) + n153(c.extraSamples) + n153(c.voiceQuotes) +
      (c.relations || []).filter((r) => r && r.quote).length
    return prose + rel * 12 + cites * 6 + n153(c.worldterms) * 4 + n153(c.keywords) * 4
  }
  const rows153 = Object.entries(cards153).map(([name, c]) => ({
    name, score: score153(c),
    lines: Number((c.evidence || {}).usable || c.lines || 0),
  }))
  const scores153 = rows153.map((r) => r.score).sort((a, b) => a - b)
  const med153 = scores153[Math.floor(scores153.length / 2)]

  const depth153 = readFileSync(new URL('../docs/depth_audit.md', import.meta.url), 'utf8')
  const bins = [[0, 19], [20, 39], [40, 69], [70, Infinity]].map(
    ([lo, hi]) => rows153.filter((r) => r.lines >= lo && r.lines <= hi).length)
  check('第 153 轮：厚度页有「按可用行分箱」', depth153.includes('按可用行分箱'), '')
  check('第 153 轮：分箱总数 = 卡数', bins.reduce((a, b) => a + b, 0) === rows153.length, bins.join('+'))

  const under153 = rows153.filter((r) => r.lines >= 40 && r.score < med153).map((r) => r.name)
  const sec153 = depth153.split('材料够、但还在中位数以下')[1] || ''
  const got153 = sec153.split('\n| **').length - 1
  check('第 153 轮：材料够却偏薄的名单与数据一致', got153 === under153.length, `${got153} vs ${under153.length}`)

  const graph153 = readFileSync(new URL('../docs/relation_graph.md', import.meta.url), 'utf8')
  const thin153 = Object.entries(cards153)
    .filter(([, c]) => (c.relations || []).length <= 1).map(([n2]) => n2)
  const gsecRaw = (graph153.split('关系只写得出一条的')[1] || '').split('\n## ')[0]
  const grows153 = gsecRaw.split('\n').filter((l) => l.startsWith('| **'))
  check('第 153 轮：薄关系交叉表行数 = 出度≤1 的卡数', grows153.length === thin153.length, `${grows153.length} vs ${thin153.length}`)
  const warns = thin153.filter((n2) => score153(cards153[n2]) < med153).length
  const gwarn = grows153.filter((l) => l.includes('⚠')).length
  check('第 153 轮：交叉表的警告数 = 低于中位数的薄关系卡', gwarn === warns, `${gwarn} vs ${warns}`)
}

// ── 第 168 轮：battle 里被「」引起来的话，必须是她台词里的逐字原句 ──
{
  const cards168 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const linesPath168 = join(PKG, 'docs', 'lines.html')
  let data168 = {}
  if (existsSync(linesPath168)) {
    const m168 = readFileSync(linesPath168, 'utf8').match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
    if (m168) data168 = JSON.parse(m168[1])
  }
  const PUNC168 = ' \u3000\u2026\u2025\u3001\uff0c\u3002\uff01\uff1f\uff1b\uff1a\u300c\u300d\u300e\u300f\uff08\uff09()"-~\u30fc\u266a\u2665\u2661\u00b7\u30fb\uff65.!,?;:'
  const norm168 = (x) => Array.from(String(x || '')).filter((c) => !PUNC168.includes(c)).join('')
  const bad168 = []
  let quotes168 = 0
  for (const n of Object.keys(cards168)) {
    const b = String(cards168[n].battle || '')
    const qs = [...b.matchAll(/\u300c([^\u300d]{2,40})\u300d/g)].map((m) => m[1])
    if (!qs.length) continue
    const txt = norm168((data168[n] || []).filter((r) => !r[1]).map((r) => r[0]).join(''))
    for (const q of qs) {
      quotes168 += 1
      if (!txt.includes(norm168(q))) bad168.push(n + ':' + q.slice(0, 10))
    }
  }
  check('\u7b2c 168 \u8f6e\uff1a\u6218\u6597\u6bb5\u91cc\u7684\u5f15\u6587\u90fd\u662f\u5979\u7684\u539f\u8bdd', bad168.length === 0, bad168.slice(0, 4).join(' | '))
  check('\u7b2c 168 \u8f6e\uff1a\u6218\u6597\u6bb5\u7684\u5f15\u6587\u81f3\u5c11 10 \u6761', quotes168 >= 10, String(quotes168))
}

// ── 第 171 轮：样例（samples / extraSamples / voiceQuotes）必须是未遮蔽的逐字原句 ──
{
  const cards171 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const linesPath171 = join(PKG, 'docs', 'lines.html')
  let data171 = {}
  if (existsSync(linesPath171)) {
    const m171 = readFileSync(linesPath171, 'utf8').match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
    if (m171) data171 = JSON.parse(m171[1])
  }
  const PUNC171 = ' \u3000\u2026\u2025\u3001\uff0c\u3002\uff01\uff1f\uff1b\uff1a\u300c\u300d\u300e\u300f\uff08\uff09()"-~\u30fc\u266a\u2665\u2661\u00b7\u30fb\uff65.!,?;:'
  const norm171 = (x) => Array.from(String(x || '')).filter((c) => !PUNC171.includes(c)).join('')
  const pick171 = (x) => (typeof x === 'string' ? x : String((x && (x.t || x.text)) || ''))
  const bad171 = []
  let quotes171 = 0
  for (const n of Object.keys(cards171)) {
    const c = cards171[n] || {}
    const items = []
      .concat(c.samples || [])
      .concat(c.extraSamples || [])
      .concat(c.voiceQuotes || [])
      .map(pick171)
      .filter((q) => String(q).trim().length >= 4)
    if (!items.length) continue
    const txt = norm171((data171[n] || []).filter((r) => !r[1]).map((r) => r[0]).join(''))
    for (const q of items) {
      quotes171 += 1
      if (!txt.includes(norm171(q))) bad171.push(n + ':' + String(q).slice(0, 12))
    }
  }
  check('\u7b2c 171 \u8f6e\uff1a\u53f0\u8bcd\u6837\u4f8b\u90fd\u662f\u672a\u906e\u853d\u7684\u9010\u5b57\u539f\u53e5', bad171.length === 0, bad171.slice(0, 4).join(' | '))
  check('\u7b2c 171 \u8f6e\uff1a\u6837\u4f8b\u81f3\u5c11 200 \u6761', quotes171 >= 200, String(quotes171))
}

// ── 第 173 轮：声称「台词里」的引文必须真在台词里；术语释文的长引文必须能核对 ──
{
  const cards173 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  let data173 = {}
  const linesPath173 = join(PKG, 'docs', 'lines.html')
  if (existsSync(linesPath173)) {
    const m173 = readFileSync(linesPath173, 'utf8').match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
    if (m173) data173 = JSON.parse(m173[1])
  }
  const PUNC173 = ' \u3000\u2026\u2025\u3001\uff0c\u3002\uff01\uff1f\uff1b\uff1a\u300c\u300d\u300e\u300f\uff08\uff09()"-~\u30fc\u266a\u2665\u2661\u00b7\u30fb\uff65.!,?;:'
  const norm173 = (x) => Array.from(String(x || '')).filter((c) => !PUNC173.includes(c)).join('')
  const RQ = /\u300c([^\u300d]{1,60})\u300d/g
  const clean173 = {}
  for (const n of Object.keys(cards173)) {
    clean173[n] = norm173((data173[n] || []).filter((r) => !r[1]).map((r) => r[0]).join(''))
  }
  const titles173 = []
  const refsPath173 = join(PKG, 'assets', 'personas', 'refs.json')
  if (existsSync(refsPath173)) {
    const rj = readJson(refsPath173)
    for (const v of Object.values(rj.refs || {})) titles173.push(norm173((v || {}).title || ''))
    for (const v of Object.values(rj.orphans || {})) titles173.push(norm173(Array.isArray(v) ? v.join('') : v || ''))
  }
  const titleHit173 = (t) => titles173.some((x) => x && (x.includes(t) || t.includes(x)))
  // 只在「声称这是她的台词」的上下文里核对引号；社区定性引用（「叙事层的破坏者」）不算
  const CLAIM = /(\u539f\u8bdd|\u8bf4\u8fc7|\u53e3\u5934\u7985|\u53f0\u8bcd\u91cc(?:\u76f4\u63a5)?(?:\u558a|\u8bf4))/
  const bad173 = []
  let checked173 = 0
  let quotes173 = 0
  let long173 = 0
  let short174 = 0
  const bad174short = []
  for (const n of Object.keys(cards173)) {
    const c = cards173[n] || {}
    const com = c.community || {}
    const blobs = [[com.summary || '', 'summary']].concat(
      (com.consensus || []).map((x) => [x, 'consensus']),
      (com.dispute || []).map((x) => [x, 'dispute']),
      (com.notes || []).map((x) => [x, 'note']),
    )
    for (const [text, where] of blobs) {
      const body = String(text)
      if (/(\u4e0d\u662f\u5979\u81ea\u5df1\u7684\u53f0\u8bcd|\u4e0d\u662f\u5979\u7684\u53f0\u8bcd|\u4e0d\u662f\u4ed6\u81ea\u5df1\u7684\u53f0\u8bcd)/.test(body)) continue
      const cm = body.match(CLAIM)
      if (!cm) continue
      const from = cm.index
      for (const q of body.matchAll(RQ)) {
        if (q.index < from || q.index - from > 30) continue
        const t = norm173(q[1])
        if (t.length < 4) continue
        checked173 += 1
        if (clean173[n].includes(t) || titleHit173(t)) continue
        bad173.push(n + '/' + where + ':' + q[1].slice(0, 14))
      }
    }
    for (const wt of c.worldterms || []) {
      for (const q of String(wt.gloss || '').matchAll(RQ)) {
        const t = norm173(q[1])
        quotes173 += 1
        // 第 174 轮：按长度分档。单字/双字不许用引号；3-5 字必须整串在本卡台词里；>=6 字可核对台词或材料标题
        if (t.length < 3) {
          bad174short.push(n + '/' + wt.term + ':' + q[1].slice(0, 14))
          continue
        }
        checked173 += 1
        if (t.length < 6) {
          short174 += 1
          if (clean173[n].includes(t)) continue
          bad173.push(n + '/' + wt.term + ':' + q[1].slice(0, 14))
          continue
        }
        long173 += 1
        if (clean173[n].includes(t) || titleHit173(t)) continue
        bad173.push(n + '/' + wt.term + ':' + q[1].slice(0, 14))
      }
    }
  }
  check('\u7b2c 173 \u8f6e\uff1a\u58f0\u79f0\u53f0\u8bcd\u7684\u5f15\u6587\u4e0e\u672f\u8bed\u91ca\u6587\u90fd\u80fd\u6838\u5bf9', bad173.length === 0 && long173 <= 2, checked173 + ' \u6761 / \u5e26\u5f15\u53f7\u91ca\u6587 ' + quotes173 + ' \u6761 | ' + bad173.slice(0, 5).join(' | '))
  check('\u7b2c 174 \u8f6e\uff1a\u77ed\u5f15\u6587\u4e0d\u5141\u8bb8\u62bd\u8c61\uff0c\u4e14\u5fc5\u987b\u80fd\u5728\u672c\u5361\u53f0\u8bcd\u91cc\u6574\u4e32\u627e\u5230', bad174short.length === 0 && short174 >= 15, short174 + ' \u6761 / \u8fc7\u77ed ' + bad174short.length + ' \u6761 | ' + bad174short.slice(0, 5).join(' | '))

  // \u2500\u2500 \u7b2c 175 \u8f6e\uff1a\u5361\u7247\u6b63\u6587\uff08identity/core/wants/habits/toUser/taboo/voice/story/battle\uff09\u91cc >=6 \u5b57\u7684\u5f15\u6587\uff0c\u5fc5\u987b\u662f\u539f\u53e5 \u2500\u2500
  const FIELDS175 = ['identity', 'core', 'habits', 'toUser', 'taboo', 'voice', 'story', 'battle', 'wants']
  const bad175 = []
  let checked175 = 0
  for (const n of Object.keys(cards173)) {
    const c = cards173[n] || {}
    for (const f of FIELDS175) {
      const v = c[f]
      const texts = Array.isArray(v) ? v : [v]
      for (const raw of texts) {
        if (typeof raw !== 'string') continue
        for (const q of raw.matchAll(/\u300c([^\u300d]{6,80})\u300d/g)) {
          const t = norm173(q[1])
          if (t.length < 6) continue
          checked175 += 1
          if (clean173[n].includes(t)) continue
          bad175.push(n + '/' + f + ':' + q[1].slice(0, 14))
        }
      }
    }
  }
  check('\u7b2c 175 \u8f6e\uff1a\u5361\u7247\u6b63\u6587\u91cc\u7684\u957f\u5f15\u6587\u5fc5\u987b\u662f\u539f\u53e5', bad175.length === 0, checked175 + ' \u6761 / \u4e0d\u7b26 ' + bad175.length + ' \u6761 | ' + bad175.slice(0, 5).join(' | '))

  // \u2500\u2500 \u7b2c 176 \u8f6e\uff1a\u5f15\u53f7\u53ea\u7559\u7ed9\u53f0\u8bcd\u539f\u6587\uff0c\u4e0d\u5206\u957f\u77ed \u2500\u2500
  const bad176 = []
  let checked176 = 0
  for (const n of Object.keys(cards173)) {
    const c = cards173[n] || {}
    for (const f of FIELDS175) {
      const v = c[f]
      const texts = Array.isArray(v) ? v : [v]
      for (const raw of texts) {
        if (typeof raw !== 'string') continue
        for (const q of raw.matchAll(/\u300c([^\u300d]{1,80})\u300d/g)) {
          const t = norm173(q[1])
          if (!t) continue
          checked176 += 1
          // 第 199 轮：这里原来是 `clean173[n].includes(t) || titleHit173(t)`。
          // 实测 486 条引文里靠 title 兜底活命的 0 条——全部能在本卡未遮蔽台词里
          // 逐字找到，于是把兜底删掉，门更严：引文就是台词，标题不是台词。
          if (clean173[n].includes(t)) continue
          bad176.push(n + '/' + f + ':' + q[1].slice(0, 12))
        }
      }
    }
  }
  check('\u7b2c 176 \u8f6e\uff1a\u6b63\u6587\u91cc\u7684\u5f15\u6587\u4e0d\u5206\u957f\u77ed\u90fd\u5fc5\u987b\u662f\u539f\u53e5', bad176.length === 0 && checked176 >= 460, checked176 + ' \u6761 / \u4e0d\u7b26 ' + bad176.length + ' \u6761 | ' + bad176.slice(0, 5).join(' | '))

  // \u2500\u2500 \u7b2c 177 \u8f6e\uff1atoUser \u91cc\u7684\u79f0\u547c\u5fc5\u987b\u5728\u672c\u5361\u53f0\u8bcd\u91cc\u771f\u51fa\u73b0\u8fc7 \u2500\u2500
  const GENERIC177 = new Set(['\u4f60', '\u60a8', '\u4f60\u4eec', '\u6211', '\u4ed6', '\u5979', '\u5b83', '\u540d\u5b57', '\u5168\u540d'])
  const bad177 = []
  let checked177 = 0
  for (const n of Object.keys(cards173)) {
    const tu = (cards173[n] || {}).toUser
    if (typeof tu !== 'string') continue
    const stripped177 = tu.replace(/\uff08[^\uff09]*\uff09/g, '').replace(/\([^)]*\)/g, '')
    for (const rawTok of stripped177.split(/[\u3001,\uff0c;\uff1b\/]/)) {
      const tok = rawTok.trim()
      if (!tok || GENERIC177.has(tok)) continue
      checked177 += 1
      const t = norm173(tok)
      if (clean173[n].includes(t) || titleHit173(t)) continue
      bad177.push(n + ':' + tok)
    }
  }
  check('\u7b2c 177 \u8f6e\uff1atoUser \u91cc\u7684\u79f0\u547c\u5fc5\u987b\u5728\u53f0\u8bcd\u91cc\u51fa\u73b0\u8fc7', bad177.length === 0 && checked177 >= 25, checked177 + ' \u6761 / \u4e0d\u7b26 ' + bad177.length + ' \u6761 | ' + bad177.slice(0, 5).join(' | '))
  // ── 第 178 轮：habits 里每条口头用语都必须在本人台词里出现过 ──
  const bad178 = []
  let habitsTotal178 = 0
  for (const n of Object.keys(cards173)) {
    const hs = (cards173[n] || {}).habits
    if (!Array.isArray(hs)) continue
    for (const h of hs) {
      const t = norm173(h)
      if (!t) continue
      habitsTotal178 += 1
      if (!clean173[n].includes(t)) bad178.push(n + ':' + h.slice(0, 10))
    }
  }
  check('第 178 轮：habits 的口头用语必须能在台词里找到', bad178.length === 0 && habitsTotal178 >= 55, habitsTotal178 + ' 条 / 不符 ' + bad178.length + ' 条 | ' + bad178.slice(0, 5).join(' | '))
  // ── 第 179 轮：identity 里点名的专名，必须在本卡台词或社区材料里出现过 ──
  // 「噩梦」是本作的社区并称（四大噩梦），台词与 rekowiki 条目里都没有逐字原文，
  // 属设定层事实而非引用，故不在本条射程内。
  const SKIP179 = new Set(['噩梦'])
  const T2S179 = {
    '紅': '红', '賽': '赛', '爾': '尔', '惡': '恶', '夢': '梦', '話': '话',
    '獨': '独', '獸': '兽', '純': '纯', '騎': '骑', '臟': '脏', '蘭': '兰',
    '麗': '丽', '庫': '库', '這': '这', '個': '个', '覺': '觉', '氣': '气',
    '點': '点', '樣': '样', '與': '与', '會': '会', '為': '为', '從': '从',
  }
  const t2s179 = (s) => String(s || '').replace(/[\u4e00-\u9fff]/g, (ch) => T2S179[ch] || ch)
  const gl179 = readJson(join(PKG, 'tools', 'glossary.json')).terms || {}
  const terms179 = Object.keys(gl179).filter((t) => t.length >= 2 && !SKIP179.has(t))
  const bad179 = []
  let checked179 = 0
  for (const n of Object.keys(cards173)) {
    const ident = String((cards173[n] || {}).identity || '')
    if (!ident) continue
    const comm179 = t2s179(norm173(JSON.stringify((cards173[n] || {}).community || '')))
    for (const t of terms179) {
      if (!ident.includes(t)) continue
      checked179 += 1
      const nt = norm173(t)
      if (clean173[n].includes(nt) || comm179.includes(nt)) continue
      bad179.push(n + ':' + t)
    }
  }
  check('第 179 轮：identity 里点名的专名必须在本卡台词或社区材料里出现过', bad179.length === 0 && checked179 >= 18, checked179 + ' 条 / 不符 ' + bad179.length + ' 条 | ' + bad179.slice(0, 5).join(' | '))
  // ── 第 180 轮：关系句 tie 里的专名，出处必须来自任一方；无据的必须自称「设定层」 ──
  // 关系描述的是两个人的关系，所以出处可以落在任意一方身上。
  // 两边都没有的，只要作者在 tie 里写明「设定层」，就承认这是归纳而不是引用。
  const comm180 = {}
  for (const n of Object.keys(cards173)) {
    comm180[n] = t2s179(norm173(JSON.stringify((cards173[n] || {}).community || '')))
  }
  const resolve180 = (nm) => {
    const parts = String(nm || '').split(/[/、，,]/).map((s) => s.trim()).filter(Boolean)
    const out = []
    for (const p of parts) {
      if (cards173[p]) { out.push(p); continue }
      for (const k of Object.keys(cards173)) if (k.startsWith(p) && p) out.push(k)
    }
    return out
  }
  const bad180 = []
  let checked180 = 0
  for (const n of Object.keys(cards173)) {
    const rels = (cards173[n] || {}).relations || []
    for (const rel of rels) {
      const tie = String(rel.tie || '')
      if (!tie) continue
      const others = resolve180(rel.name)
      const pool = clean173[n] + (comm180[n] || '') + others.map((o) => clean173[o] + (comm180[o] || '')).join('')
      for (const t of terms179) {
        if (!tie.includes(t)) continue
        checked180 += 1
        const nt = norm173(t)
        if (nt && pool.includes(nt)) continue
        if (tie.includes('设定层')) continue
        bad180.push(n + '→' + String(rel.name || '') + ':' + t)
      }
    }
  }
  check('第 180 轮：关系句里的专名必须能在任一方台词或社区材料里找到，或自称「设定层」', bad180.length === 0 && checked180 >= 15, checked180 + ' 条 / 不符 ' + bad180.length + ' 条 | ' + bad180.slice(0, 5).join(' | '))
  // ── 第 181 轮：voice 里的句长 / 问句断言，必须与台词实测统计对得上 ──
  // 判据一律用全库分位数现算，不写死数字：写作前先看实测，写作后也不会因为别处改动而失效。
  const st181 = {}
  for (const n of Object.keys(cards173)) {
    const raw = (data173[n] || []).filter((r) => !r[1]).map((r) => r[0]).join('')
    const segs = raw.match(/[^。！？!?…~～\n]*[。！？!?…~～]+/g) || []
    const sents = segs.map((s) => norm173(s)).filter(Boolean)
    if (!sents.length) continue
    const chars = sents.reduce((a, s) => a + s.length, 0)
    const q = segs.filter((s) => /[？?]/.test(s)).length
    st181[n] = { n: sents.length, avg: chars / sents.length, q: (100 * q) / sents.length }
  }
  const avgs181 = Object.values(st181).filter((s) => s.n >= 8).map((s) => s.avg).sort((a, b) => a - b)
  const q181 = (p) => avgs181[Math.floor((avgs181.length - 1) * p)]
  const Q1_181 = q181(0.25), Q3_181 = q181(0.75)
  const NEG181 = ['不用', '极少', '几乎不', '从不', '没有', '并不', '不是', '很少', '偶尔才']
  const QTY181 = ['连着', '三个', '几个', '两三个', '两句', '三句']
  const bad181 = []
  let checked181 = 0
  const claim181 = (voice, re181, kind, limit) => {
    for (const mt of voice.matchAll(re181)) {
      const pre = voice.slice(Math.max(0, mt.index - 7), mt.index)
      if (NEG181.some((w) => pre.includes(w))) continue
      if (QTY181.some((w) => pre.includes(w))) continue
      checked181 += 1
      const s = st181[kind]
      if (!s || s.n < 8) continue
      const ok = limit(s)
      if (!ok) bad181.push(kind + ':' + mt[0])
    }
  }
  for (const n of Object.keys(cards173)) {
    const voice = String((cards173[n] || {}).voice || '')
    if (!voice) continue
    const before = checked181
    claim181(voice, /句子极短|句子短|短句/g, n, (s) => s.avg <= Q3_181)
    claim181(voice, /句子偏长|句子长|长句/g, n, (s) => s.avg >= Q1_181)
    claim181(voice, /问句多/g, n, (s) => s.q >= 12)
    if (checked181 > before) {
      // 记录这张卡参与了几条断言，便于诊断里看清覆盖面
      st181[n].claims = (st181[n].claims || 0) + (checked181 - before)
    }
  }
  check('第 181 轮：voice 里的句长与问句断言必须与台词实测统计相符', bad181.length === 0 && checked181 >= 22, checked181 + ' 条 / 不符 ' + bad181.length + ' 条 | ' + bad181.slice(0, 5).join(' | '))
  // ── 第 182 轮：aliases（别名）必须能在某处找到出处 ──
  // 别名是给称呼和检索用的短名单。只存在于作者脑子里的名字，读者搜不到、也验证不了。
  // 合规出处：本卡未遮蔽台词 / 本卡 community+notes / title / sheet（游戏内日文名）/ 全库他人台词 /
  // 旁白与合集档。title 复述型别名（如「森林里的猎人」）不算错——它复述的是卡面已有的头衔。
  // 第 198 轮试过把 title 从池子里拿掉，结论是拿不掉：别名同时是关系计数用的「称呼词表」，
  // 「白兔」「列车长」「公爵夫人」这类只在 title 里出现的名字，一旦按 title 复述判成冗余删掉，
  // 关系边会从 122 掉到 115（详见 DETAIL 第 198 轮）。旁白与合集档是这一轮补进池子的：
  // 它们不是角色、进不了 LINE_DATA，但全名与旧译名常常只在那儿出现。
  const T2S182 = {
    ...T2S179,
    '愛': '爱', '絲': '丝', '達': '达', '烏': '乌', '獵': '猎', '藥': '药',
    '獅': '狮', '長': '长', '車': '车', '醫': '医', '師': '师', '館': '馆',
    '貴': '贵', '婦': '妇', '貝': '贝', '爾': '尔', '雙': '双', 'ト': 'ト',
  }
  const t2s182 = (s) => String(s || '').replace(/[\u4e00-\u9fff]/g, (ch) => T2S182[ch] || ch)
  // 第 198 轮：旁白与合集档是从台词目录直接读的（不在 lines.html 的 LINE_DATA 里）。
  const NARR182 = (() => {
    const parts = []
    for (const f of ['旁白.md', '_其他角色.md']) {
      try { parts.push(readFileSync(join(LINES_DIR, f), 'utf8')) } catch (e) { /* 缺档就少一份出处 */ }
    }
    return t2s182(norm173(parts.join('\n')))
  })()
  const bad182 = []
  let checked182 = 0
  for (const n of Object.keys(cards173)) {
    const c = cards173[n] || {}
    const al = Array.isArray(c.aliases) ? c.aliases : []
    if (!al.length) continue
    const own182 = [
      clean173[n],
      t2s182(norm173(JSON.stringify(c.community || ''))),
      t2s182(norm173(JSON.stringify(c.notes || ''))),
      t2s182(norm173(String(c.title || ''))),
      t2s182(norm173(String(c.sheet || ''))),
    ].join('')
    const others182 = Object.keys(cards173)
      .filter((k) => k !== n)
      .map((k) => clean173[k])
      .join('') + NARR182
    for (const a of al) {
      const na = t2s182(norm173(a))
      if (!na) continue
      checked182 += 1
      if (own182.includes(na) || others182.includes(na)) continue
      bad182.push(n + ':' + a)
    }
  }
  check('第 182 轮：aliases 里的每个别名都必须能在台词、社区材料、title、sheet、他人台词或旁白里找到', bad182.length === 0 && checked182 >= 20, checked182 + ' 条 / 不符 ' + bad182.length + ' 条 | ' + bad182.slice(0, 5).join(' | '))
}

// ── 第 183 轮：keywords / worldterms 的次数与自洽性，以及空栏必须有说明 ──
try {
  const cards = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html183 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const emptyWt = []
  const badKey183 = []
  let kwRows = 0
  let wtRows = 0
  for (const [n, c] of Object.entries(cards)) {
    if (n === '_meta' || !c || typeof c !== 'object') continue
    const kw = Array.isArray(c.keywords) ? c.keywords : []
    const wt = Array.isArray(c.worldterms) ? c.worldterms : []
    if (kw.length === 0) {
      if (!(typeof c.keywordsNote === 'string' && c.keywordsNote.trim())) badKey183.push(n + ':无关键词也无说明')
    }
    if (wt.length === 0) emptyWt.push(n)
    for (const k of kw) {
      kwRows += 1
      const cnt = Number(k.count || 0) || 0
      const sc = k.scenes && typeof k.scenes === 'object' ? Object.values(k.scenes).reduce((a, b) => a + (Number(b) || 0), 0) : null
      if (sc !== null && sc !== cnt) badKey183.push(n + ':' + k.term + ' 场景分箱 ' + sc + '≠' + cnt)
      if (cnt < 2) badKey183.push(n + ':' + k.term + ' 次数 ' + cnt + ' < 2')
    }
    for (const t of wt) {
      wtRows += 1
      if ((Number(t.count || 0) || 0) < 2) badKey183.push(n + ':' + t.term + ' 次数 < 2')
    }
  }
  const wtNotes183 = (html183.match(/<span class="wt-n">/g) || []).length
  check('第 183 轮：关键词与世界名词的次数、场景分箱必须自洽（次数 ≥2、分箱求和 = 次数）',
    badKey183.length === 0 && kwRows >= 100 && wtRows >= 100,
    kwRows + ' 关键词 / ' + wtRows + ' 世界词 / 不符 ' + badKey183.length + ' 条 | ' + badKey183.slice(0, 5).join(' | '))
  check('第 183 轮：世界名词为空的卡，页面上必须有「这一栏空着不是漏填」的说明',
    wtNotes183 === emptyWt.length, `${wtNotes183} vs ${emptyWt.length}`)
} catch (error) {
  check('第 183 轮闸', false, String(error && error.message))
}

// ── 第 184 轮：没有战斗台词的卡，战斗栏必须自己声明来源是剧情台词 ──
// 页面标签写「战斗中的口气」，读者会以为那是战斗场景的原话。
// 但 21 张卡（scenes 只有「剧情」）的 battle 是作者从剧情台词归纳的口气，battleBasis 引的也全是剧情行。
// 数据没错，错的是没说明白——所以要求 battleNote 里把这层意思写出来。
try {
  const cards184 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html184 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const BATTLE_WORDS = /没有战斗|不是战斗|剧情台词|剧情段|归纳/
  const noBattleScene184 = []
  const badBn184 = []
  for (const [n, c] of Object.entries(cards184)) {
    if (n === '_meta' || !c || typeof c !== 'object') continue
    if (!c.battle) continue
    const sc = Array.isArray(c.scenes) ? c.scenes : []
    if (sc.includes('战斗')) continue
    noBattleScene184.push(n)
    const note = String(c.battleNote || '')
    if (!BATTLE_WORDS.test(note)) badBn184.push(n + ':未声明来源')
  }
  const withBasis184 = Object.entries(cards184)
    .filter(([n, c]) => n !== '_meta' && c && c.battle && Array.isArray(c.battleBasis) && c.battleBasis.length
      && String(c.battleNote || '').trim())
    .length
  const bbNote184 = (html184.match(/<div class="bb-note">/g) || []).length
  check('第 184 轮：没有战斗台词的卡，战斗栏必须声明来源是剧情台词',
    badBn184.length === 0 && noBattleScene184.length >= 20,
    noBattleScene184.length + ' 张 / 不符 ' + badBn184.length + ' 条 | ' + badBn184.slice(0, 5).join(' | '))
  check('第 184 轮：battleNote 的说明必须渲染到页面上（有依据的卡才有这一行）',
    bbNote184 === withBasis184, `${bbNote184} vs ${withBasis184}`)
} catch (error) {
  check('第 184 轮闸', false, String(error && error.message))
}

// ── 第 185 轮：confidenceWhy 必须能由产物现算出来 ──
// 旧版把六类锚点（samples/voiceQuotes/graze/grazedBy/storyBasis/coreBasis）合成一个
// 「逐字引文 N 处」，读者会当成 N 条台词原句——第 105 轮的口径只写在 DETAIL 里，页面上看不见。
// 现在拆成三项：台词原句（样例 + 口气原话）/ 出处（story/core/battle 锚点）/ 关系引文（谁点名谁）。
try {
  const cards185 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const n185 = (v) => (Array.isArray(v) ? v.length : (v && typeof v === 'object' ? 1 : 0))
  const why185 = (c) => {
    const com = c.community || {}
    const has = (Array.isArray(com.sources) && com.sources.length > 0)
      || com.status === 'sourced' || com.status === 'wiki'
    const samp = n185(c.samples) + n185(c.voiceQuotes)
    const anc = n185(c.storyBasis) + n185(c.coreBasis) + n185(c.battleBasis)
    const rel = n185(c.graze) + n185(c.grazedBy)
    return (has ? '有社区词条' : '无社区词条')
      + '·台词原句 ' + samp + ' 条·出处 ' + anc + ' 处·关系引文 ' + rel + ' 条·台词 ' + (Number(c.lines) || 0) + ' 行'
  }
  let tot185 = 0
  let high185 = 0
  const badWhy185 = []
  const highNoSrc185 = []
  for (const [n, c] of Object.entries(cards185)) {
    if (n === '_meta' || !c || typeof c !== 'object') continue
    tot185 += 1
    const want = why185(c)
    if (String(c.confidenceWhy || '') !== want) badWhy185.push(n + ': ' + String(c.confidenceWhy || '') + ' ≠ ' + want)
    if (c.confidence === 'high') {
      high185 += 1
      const com = c.community || {}
      const has = (Array.isArray(com.sources) && com.sources.length > 0)
        || com.status === 'sourced' || com.status === 'wiki'
      if (!has) highNoSrc185.push(n)
    }
  }
  check('第 185 轮：confidenceWhy 的数字必须由产物现算得出（台词原句/出处/关系引文三项分开）',
    tot185 === 50 && badWhy185.length === 0,
    `${tot185} 张 / 不符 ${badWhy185.length} 条 | ` + badWhy185.slice(0, 3).join(' | '))
  // 「low 必须有 sampleNote」已由三条老闸守着（low 置信度角色有标注理由 /
  // 低置信度的卡样例不超过 2 条且写清推定 / 语料稀薄的卡都写了推定说明），不再重复。
  // 这里补的是反向：标「有据可依」却没有一条社区来源，那是自相矛盾。
  check('第 185 轮：标「有据可依」的卡必须真有社区来源',
    high185 > 0 && highNoSrc185.length === 0,
    `high ${high185} 张 / 无来源 ${highNoSrc185.length} 张 | ` + highNoSrc185.slice(0, 5).join(' | '))
} catch (error) {
  check('第 185 轮闸', false, String(error && error.message))
}

// ── 第 186 轮：补记里的否定结论不能跟 status 徽标打架 ──
// 页面徽标按 status 说话：sourced/wiki 是「有词条来源」，inferred 是「无来源·按台词与设定读」。
// 第 186 轮查出两张卡（伊迪斯（三女）/ 希伏契）徽标写着「有词条来源」，补记却写「暂无可靠社区解析」
// ——同一张卡上两个句子互相打脸。查下来那两条 sources 都不是角色条目（2DFan 的角色合集页只有
// 一次名字列举；rekowiki 那条是系列总条），所以补记改成「这条来源撑不起『有词条』」的说明。
// 闸门守两件事：① 徽标说「有词条」时补记不许宣布「没查到」；② 别靠删空 notes 过关。
try {
  const cards186 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const NEG186 = /暂无|没有检索到|没查到|未找到|查不到|没有独立词条|无可引用/
  const STRONG186 = new Set(['sourced', 'wiki'])
  const bad186 = []
  let notesTotal186 = 0
  for (const [name, c] of Object.entries(cards186)) {
    if (name === '_meta') continue
    const com = c.community || {}
    const notes = Array.isArray(com.notes) ? com.notes : []
    if (notes.length) notesTotal186 += 1
    const st = String(com.status || '')
    const hit = notes.filter((t) => NEG186.test(String(t || '')))
    if (hit.length && STRONG186.has(st)) bad186.push(`${name}:${st}:${String(hit[0]).slice(0, 22)}`)
  }
  check('第 186 轮：status 说「有词条」时，补记不许宣布「没查到」',
    notesTotal186 >= 45 && bad186.length === 0,
    `有补记 ${notesTotal186} 张 / 打架 ${bad186.length} 条 | ` + bad186.slice(0, 5).join(' | '))
} catch (error) {
  check('第 186 轮闸', false, String(error && error.message))
}

// ── 第 187 轮：共识/分歧两栏——不能是登场旁白，标点要统一 ──
{
  try {
    const cards187 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
    const list = Object.entries(cards187).filter(([n, c]) => n !== '_meta' && c);
    const bad187a = [], bad187b = [];
    let rows187 = 0;
    // half-width comma/semicolon: a comma directly followed by a digit is a thousands
    // separator (1,000) and stays; everything else in Chinese prose must be full-width.
    const halfPunct187 = (s) => /,(?![0-9])|;/.test(String(s));
    for (const [name, c] of list) {
      const com = c.community || {};
      for (const field of ['consensus', 'dispute']) {
        for (const one of (com[field] || [])) {
          rows187++;
          const s = String(one);
          // ① an on-stage roll-call line ("\u30fc\u30fc\u662f\u6211\u5fc3\u7231\u7684...") is plot, not community opinion
          if (s.startsWith('\u30fc\u30fc')) bad187a.push(`${name}:${field}`);
          if (halfPunct187(s)) bad187b.push(`${name}:${field}:${s.slice(0, 16)}`);
        }
      }
    }
    check('\u7b2c 187 \u8f6e\uff1a\u5171\u8bc6\u680f\u4e0d\u662f\u767b\u573a\u65c1\u767d',
      bad187a.length === 0, bad187a.slice(0, 5).join(' | '));
    check('\u7b2c 187 \u8f6e\uff1a\u5171\u8bc6/\u5206\u6b67\u680f\u4e0d\u7559\u534a\u89d2\u9017\u53f7\u5206\u53f7',
      rows187 >= 110 && bad187b.length === 0,
      `\u5171 ${rows187} \u6761 / \u8fdd\u89c4 ${bad187b.length} | ` + bad187b.slice(0, 5).join(' | '))
  } catch (error) {
    check('\u7b2c 187 \u8f6e\u95f8', false, String(error && error.message))
  }
}

// ── 第 188 轮：mechanics 栏（怎么遇到她 / 怎么打 / 掉什么）不许混进评价 ──
{
  try {
    const cards188 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
    const list188 = Object.entries(cards188).filter(([n, c]) => n !== '_meta' && c);
    // 流程词：命中至少一个，才算「这条路怎么走」。繁简都收，因为词条原文多是繁体。
    const FLOW188 = [
      '誓約', '誓约', '開放', '开放', '購買', '购买', '掉落', '回合', '擊殺', '击杀',
      'HP', 'MP', '攻擊力', '攻击力', '防禦力', '防御力', '魔力', '裝備', '装备',
      'DLC', '周目', 'BOSS', 'Boss', 'boss', '商店', '價格', '价格', '等級', '等级',
      '咒文', '魔法', '道具', '入手', '獲得', '获得', '通關', '通关', '結局', '结局',
      '存檔', '存档', '對話', '对话', '互動', '互动', '隊友', '队友', '召喚', '召唤',
      '支線', '支线', '迷宮', '迷宫', '傳送', '传送', '地圖', '地图', '掉', '魂',
      // 第 189 轮补：状态值与状态变化也是「怎么走」，上一版漏了这几类才让山眠那条没被扫到
      'SEN', '囚禁', '暴走', '戰神', '战神', '暴增', '同層', '同层',
    ];
    let mechTotal188 = 0, cardsWith188 = 0;
    const bad188 = [];
    for (const [name, c] of list188) {
      const com = c.community || {};
      const rows = com.mechanics || [];
      if (!rows.length) continue;
      cardsWith188++;
      for (const one of rows) {
        mechTotal188++;
        const s = String(one);
        // ① 太短的多半是标签而不是一句可核的流程记录
        if (s.trim().length < 12) { bad188.push(`${name}:短:${s.slice(0, 12)}`); continue; }
        // ② 一条机制记录至少要说清「怎么走」——命中流程词
        if (!FLOW188.some((w) => s.includes(w))) bad188.push(`${name}:无流程词:${s.slice(0, 16)}`);
      }
    }
    check('第 188 轮：玩法记录每条都得说清怎么走（含流程词、不短于 12 字）',
      mechTotal188 >= 38 && bad188.length === 0,
      `共 ${mechTotal188} 条 / ${cardsWith188} 张卡 / 不合格 ${bad188.length} | ` + bad188.slice(0, 5).join(' | '));
    // 展示层：有 mechanics 的卡，页面上必须都渲染出「玩法记录」段
    const html188 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8');
    const mcCount188 = (html188.match(/<dd class="mc">/g) || []).length;
    check('第 188 轮：玩法记录必须渲染到页面（有 mechanics 的卡才有这一段）',
      mcCount188 === cardsWith188,
      `页面 ${mcCount188} 段 vs 数据 ${cardsWith188} 张`);
  } catch (error) {
    check('\u7b2c 188 \u8f6e\u95f8', false, String(error && error.message))
  }
}

// ── 第 189 轮：共识栏 / 分歧栏有没有互相装错 ──────────────────────────
// 判据来自「词表扫一遍、再逐条读」的两步：宽词表只会给候选，判准得人读。
// 这两条门钉住的不是「词出现了」，而是「句式属于哪一栏」。
{
  try {
    const cards189 = readJson(join(PKG, 'assets', 'personas', 'index.json'));
    const list189 = Object.entries(cards189).filter(([n, c]) => n !== '_meta' && c);
    // 分歧句式：出现这些，说明这条在讲「有两种说法」
    // 「有人」单用会撞「有人氣」（繁体的“有人气”），只收后面跟动词的写法
    const DISP189 = /两派|两边|一边|各有|不统一|无定论|没有定论|说法不一|分歧|未必|不一定|存疑|推测|究竟|是否|还是|怎么选|习惯不一|事故|打转|论道|对不上|一种说法|有人说|有人认|有人读|有人觉|有人把|有人当|一派|该不该|算不算|多数人认为/;
    // 同句若已明确站在共识上（「无争议」「通行读法」），就不算装错
    const OK189 = /无争议|没有分歧|通行读法|普遍读成|一致认为|公认|这点没有分歧/;
    let cons189 = 0, disp189 = 0;
    const bad189a = [], bad189b = [];
    for (const [name, c] of list189) {
      const com = c.community || {};
      for (const s of com.consensus || []) {
        cons189++;
        const t = String(s);
        if (DISP189.test(t) && !OK189.test(t)) bad189a.push(`${name}:共识用分歧句式:${t.slice(0, 18)}`);
      }
      for (const s of com.dispute || []) {
        disp189++;
        const t = String(s);
        if (!DISP189.test(t)) bad189b.push(`${name}:分歧读不出两种说法:${t.slice(0, 18)}`);
      }
    }
    check('第 189 轮：共识栏不许写成分歧句式（同句写明「无争议/通行读法」的除外）',
      cons189 >= 70 && bad189a.length === 0,
      `共识 ${cons189} 条 / 违规 ${bad189a.length} | ` + bad189a.slice(0, 5).join(' | '));
    check('第 189 轮：分歧栏每条都得读得出「两种说法」',
      disp189 >= 30 && bad189b.length === 0,
      `分歧 ${disp189} 条 / 不合格 ${bad189b.length} | ` + bad189b.slice(0, 5).join(' | '));
  } catch (error) {
    check('\u7b2c 189 \u8f6e\u95f8', false, String(error && error.message))
  }
}

// ── 第 190 轮：社区栏里「照抄繁体原文」的条目，页面上要挂「原文」小标 ──────
// 三栏 156 条里 87 条是整条照抄词条原文、69 条是简体归纳，多数卡两种并存。
// 不转字（转了就等于改写引文），只在页面上把「这句能拿去词条里核对」与
// 「这句是我们的归纳」区分开。判据在第 195 轮从「非 GB 汉字 >= 3 个」换成
// 「拿 tools/_reko_sections.json 的语料逐字核」，所以条数从 85 变 87。
try {
  const html190 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  const q190 = (html190.match(/<span class="q" /g) || []).length
  const qLi = (html190.match(/<span class="q" [^>]*>\u539f\u6587<\/span>[^<]{12,}/g) || []).length
  check('\u7b2c 190 \u8f6e\uff1a\u7167\u6284\u7e41\u4f53\u539f\u6587\u7684\u793e\u533a\u6761\u76ee\u8981\u6302\u300c\u539f\u6587\u300d\u5c0f\u6807',
    q190 === 92 && qLi === q190,
    `\u5171 ${q190} \u5904\u539f\u6587\u6807 / \u5176\u4e2d ${qLi} \u5904\u540e\u9762\u8ddf\u7740\u4e00\u6574\u53e5`)
} catch (error) {
  check('\u7b2c 190 \u8f6e\u95f8', false, String(error && error.message))
}

// ── 第 191 轮：sampleNote 里的「候选池 N 行中的 K 行」必须等于现算值 ────────
// 45 张卡在这行里写了数字，其中 34 条是「候选池 N 行中的 K 行」形态。原数字
// 是当年手数的，按生成器口径（read_lines -> 8..34 字 -> 去敏感 -> 空则全量）
// 重算后 26 条 N 对不上、偏差双向。这一轮把底稿改成现算值，并让生成器输出
// samplePool：以后谁改了台词档，pool 会变，note 里的数字不变就会被这条咬住。
try {
  const idx191 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const RE191 = /\u5019\u9009\u6c60\s*(\d+)\s*\u884c\u4e2d\u7684\s*(\d+)\s*\u884c/
  let checked191 = 0
  const bad191 = []
  for (const [name, p] of Object.entries(idx191)) {
    if (name === '_meta' || !p || typeof p !== 'object') continue
    const sn = String(p.sampleNote || '')
    const m = RE191.exec(sn)
    if (!m) continue
    checked191++
    const wantN = Number(m[1])
    const wantK = Number(m[2])
    const pool = typeof p.samplePool === 'number' ? p.samplePool : -1
    const samp = (p.samples || []).length
    if (wantN !== pool || wantK !== samp) {
      bad191.push(`${name}:写${wantN}行/${wantK}条 实际${pool}行/${samp}条`)
    }
  }
  check('\u7b2c 191 \u8f6e\uff1asampleNote \u91cc\u7684\u5019\u9009\u6c60\u6570\u8981\u7b49\u4e8e\u73b0\u7b97\u503c',
    bad191.length === 0 && checked191 >= 30,
    `${checked191} \u6761 / \u4e0d\u7b26 ${bad191.length} \u6761${bad191.length ? ' \u00b7 ' + bad191.slice(0, 3).join(' \u00b7 ') : ''}`)
} catch (error) {
  check('\u7b2c 191 \u8f6e\u95f8', false, String(error && error.message))
}

// ── 第 192 轮：样例三条必须散在台词档里，不许挤在同一段 ────────────────
// 判据只看 sampleSpan / sampleLinesTotal（builder 用全等匹配算的），不看 sampleLines——
// 那个字段只比对前 12 个字，会撞到前置的相似句，拿它判「挤不挤」必然误伤。
// 台词档太短（<20 行）或样例不足 3 条的卡豁免：两条撑不出跨度，短档本来就没得挑。
try {
  const idx192 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  let checked192 = 0
  const bad192 = []
  for (const [name, p] of Object.entries(idx192)) {
    const n = (p.samples || []).length
    const total = p.sampleLinesTotal
    const span = p.sampleSpan
    if (n < 3 || !total || total < 20 || span == null) continue
    checked192++
    const ratio = span / total
    if (ratio < 0.2) {
      bad192.push(`${name}:跨度${span}/${total}行 ${(ratio * 100).toFixed(0)}%`)
    }
  }
  check('\u7b2c 192 \u8f6e\uff1a\u6837\u4f8b\u4e09\u6761\u8981\u6563\u5728\u53f0\u8bcd\u6863\u91cc',
    bad192.length === 0 && checked192 >= 35,
    `${checked192} \u5f20 / \u4e0d\u7b26 ${bad192.length} \u5f20${bad192.length ? ' \u00b7 ' + bad192.slice(0, 3).join(' \u00b7 ') : ''}`)
} catch (error) {
  check('\u7b2c 192 \u8f6e\u95f8', false, String(error && error.message))
}

// ── 第 193 轮：note 里写「逐字」还是「手写改写」，得和样例本身对得上 ──────────
// sampleVerbatim 由 builder 的 sample_verbatim() 算：只认全等（剥掉第 176 轮统一去掉的引号），
// 三条全命中 all、全不命中 none、其余 some。
// 判「逐字」时分句看：紫夜那句「其余逐字未改」是合法表述——三条里两条逐字、一条少个波浪号，
// 所以带「其余」「其中」「只截」「截出来」「少一个」的分句豁免，不带限定词的分句才要求 all。
try {
  const idx193 = JSON.parse(readFileSync(join(PKG, 'assets', 'personas', 'index.json'), 'utf8'))
  const LIMIT193 = ['\u5176\u4f59', '\u5176\u4e2d', '\u53ea\u622a', '\u622a\u51fa\u6765', '\u5c11\u4e00\u4e2a']
  let checked193 = 0
  const bad193 = []
  for (const [name, p] of Object.entries(idx193)) {
    const verb = p.sampleVerbatim
    const note = String(p.sampleNote || '')
    if (!verb || !note) continue
    checked193++
    if (note.includes('\u624b\u5199\u6539\u5199') || note.includes('\u4e0d\u4f5c\u539f\u6587\u5f15\u7528')) {
      if (verb !== 'none') bad193.push(`${name}:note 说不作原文引用，样例却是 ${verb}`)
      continue
    }
    const clauses = note.split(/[\uff1b\u3002]/).filter((x) => x.includes('\u9010\u5b57'))
    const strict = clauses.filter((x) => !LIMIT193.some((w) => x.includes(w)))
    if (strict.length && verb !== 'all') bad193.push(`${name}:note 说逐字，样例却是 ${verb}`)
  }
  check('\u7b2c 193 \u8f6e\uff1anote \u91cc\u7684\u300c\u9010\u5b57\u300d\u8981\u548c\u6837\u4f8b\u5bf9\u5f97\u4e0a',
    bad193.length === 0 && checked193 >= 40,
    `${checked193} \u5f20 / \u4e0d\u7b26 ${bad193.length} \u5f20${bad193.length ? ' \u00b7 ' + bad193.slice(0, 3).join(' \u00b7 ') : ''}`)
} catch (error) {
  check('\u7b2c 193 \u8f6e\u95f8', false, String(error && error.message))
}

// ── 第 194 轮：story 的引文、storyBasisNote 的行号与括注，都要在台词档里逐字对得上 ──
// 归一化 N194 = 去空白（含全角空格）+ 去引号字符（「」『』"'"），省略号与波浪号不归一化——
// 第 193 轮已经判定「少一个波浪号」算 some，所以引文要逐字，闸门不为标点放宽。
// 只查归一化后 >= 4 字的引文：「爱丽丝」「一起」这类 2–3 字短引会命中遮蔽行，查不了（见 DETAIL）。
// 遮蔽行在 lines.html 里是「（这一句不宜展示）」，所以引用遮蔽行原文的引文会当场对不上。
// 有注解的 13 张卡再加一层：引文必须落在注解列出的那些行里，不许「引了但没写行号」。
try {
  const idx194 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html194 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8')
  const m194 = html194.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const LD194 = m194 ? JSON.parse(m194[1]) : {}
  const N194 = (s) => String(s).replace(/[\s\u3000]+/g, '').replace(/[「」『』"'‘’“”]/g, '')
  let q194 = 0
  let n194 = 0
  let g194 = 0
  let c194 = 0
  const bad194a = []
  const bad194b = []
  const bad194c = []
  const bad194d = []
  for (const [name, p] of Object.entries(idx194)) {
    if (name === '_meta' || !p || typeof p !== 'object') continue
    const line194 = Array.isArray(LD194[name]) ? LD194[name] : []
    const body194 = line194.map((r) => N194(Array.isArray(r) ? r[0] : r))
    const joined194 = body194.join('\u0001')
    const note194 = String(p.storyBasisNote || '')
    const cited194 = new Set((note194.match(/#L(\d+)/g) || []).map((x) => Number(String(x).slice(2))))
    for (const m of String(p.story || '').matchAll(/「([^」]{2,})」/g)) {
      const q = N194(m[1])
      if (q.length < 4) continue
      q194++
      const hits = []
      for (let i = 0; i < body194.length; i++) if (body194[i].includes(q)) hits.push(i + 1)
      if (!joined194.includes(q)) {
        bad194a.push(`${name}:\u5f15\u6587\u5bf9\u4e0d\u4e0a\u300c${m[1].slice(0, 14)}\u300d`)
        continue
      }
      if (cited194.size) {
        c194++
        if (!hits.some((n) => cited194.has(n))) {
          bad194d.push(`${name}:\u5f15\u6587\u4e0d\u5728\u6ce8\u89e3\u5217\u7684\u884c\u91cc\u300c${m[1].slice(0, 14)}\u300d`)
        }
      }
    }
    if (!note194) continue
    for (const m of note194.matchAll(/#L(\d+)/g)) {
      n194++
      const k = Number(m[1])
      if (k < 1 || k > line194.length) bad194b.push(`${name}:#L${k} \u8d85\u51fa ${line194.length} \u884c`)
    }
    for (const m of note194.matchAll(/#L(\d+)(?:\s*[-–—]\s*#?L?(\d+))?\s*（([^）]*)）/g)) {
      const a = Number(m[1])
      const b = m[2] ? Number(m[2]) : a
      const pool = []
      for (let k = a; k <= Math.min(b, line194.length); k++) pool.push(body194[k - 1])
      for (const seg of m[3].split(/[/／]/)) {
        const g = N194(seg)
        if (!g) continue
        g194++
        if (!pool.some((t) => t.includes(g))) {
          bad194c.push(`${name}:#L${a}${b !== a ? '–' + b : ''} \u62ec\u6ce8\u300c${seg.slice(0, 12)}\u300d\u4e0d\u5728\u539f\u6587\u91cc`)
        }
      }
    }
  }
  check('第 194 轮：story 里的引文逐字可对（归一化 >= 4 字）',
    bad194a.length === 0 && q194 >= 240,
    `引文 ${q194} 条 / 对不上 ${bad194a.length} 条${bad194a.length ? ' · ' + bad194a.slice(0, 3).join(' · ') : ''}`)
  check('第 194 轮：注解卡的引文要落在注解列出的行里',
    bad194d.length === 0 && c194 >= 90,
    `注解卡引文 ${c194} 条 / 越出 ${bad194d.length} 条${bad194d.length ? ' · ' + bad194d.slice(0, 3).join(' · ') : ''}`)
  check('第 194 轮：storyBasisNote 的 #L 行号都落在台词档范围内',
    bad194b.length === 0 && n194 >= 120,
    `行号 ${n194} 处 / 超界 ${bad194b.length} 处${bad194b.length ? ' · ' + bad194b.slice(0, 3).join(' · ') : ''}`)
  check('第 194 轮：storyBasisNote 的括注能在那一行原文里逐字找到',
    bad194c.length === 0 && g194 >= 42,
    `括注 ${g194} 段 / 不符 ${bad194c.length} 段${bad194c.length ? ' · ' + bad194c.slice(0, 3).join(' · ') : ''}`)
} catch (error) {
  check('第 194 轮闸', false, String(error && error.message))
}

// ── 第 195 轮：社区三栏的「原文 / 归纳」两种文体——标记按语料判，归纳条不许带繁体 ──
// 第 190 轮数「GB2312 编不出的汉字 >= 3 个」就当原文，两个方向都会错：只抄了半句、
// 繁体只剩一两个字的是原文却漏标（崔德尔／希夏／母亲爱丽丝／海因），我们自己用繁体
// 写的归纳反倒被标成原文（比尔／赫伊尔）。现在拿 tools/_reko_sections.json 的语料逐字
// 核：剥掉空白与标点后能在词条里找到的才是原文条——原文一个字都不转，转了等于改写
// 引文，第 86／87 轮「逐字能在词条里找到」的门会跟着失去意义；找不到的是归纳条，
// 是我们自己写的，不许出现繁体字。
{
  try {
    const P195 = ' \u3000,，.。;；:：!！?？、·・~～…‥「」『』()（）[]【】<>《》"\'“”‘’-—ー'
    const TRAD195 = new Set(Array.from('並亂亞佈來係個們倖倫偉備傳傷僕兎兒內兩凱別則剛剝創劇動務勝勢勵勸區卻厭唄問啟喚單嗎嘆噁嚇國圍園圖團報場塊墮壇壞壺夠夢奪婦嬌嬰學宮實審寫寶將尋對導屍層屬嶺帶幾庫廚廢廳張強後從復惡愛態慾憐憫應懶懷戀戰戲拋掛採換揮搶擁擄擇擊擔據攔敗敘敵數斬斷於時暫書會東桿條棟棲業極槍樑樣橋機橫歡歷殘殺殼氣沒淚淵減測湯準溫滅滿漢漸潛潰濱瀕為烏無煙燈燒營燻爭爾牆狀猶獄獅獎獨獲獵獸獻現瑪環產畢畫異當瘋發盡監盤眾瞞確礙禦禮種稱穢穩筆節簡糞紀約紅紋純級紹終組結絕絞給統絲絶經維線緣緹縫繃繼續羅聖聯聲聽脈脫腦膠臉臟與興舊茲華菸萊萬蒐藍藝蘇蘭蘿處虛號蟲蠣蠻衛補裝裡製褲襪襲見視親覺觀觸計討託記設許訴評詛詞詢試詩話該誕誘語誤說課談請論諸諾謂講證識譚譯議護讀變讓貓貝貞負貴貶買資賈賞賠賣購賽贈贏跡蹤躍車較轉辭迴這連進遊運過達遜選遺還邊醜針銜錯錶鍵鎖鎮鏟鏡鐘鐮鑰長門閃閉開間闖關階際隨隱雖雙雛雜離難電霧靈響頂項領頭題顏類顧顯顱風飛餘館馮騎騙體髮鬥魚魯鳥鶯鷲鷹麗麥麼黃點龍龜'))
    const n195 = (s) => Array.from(String(s)).filter((c) => !P195.includes(c)).join('')
    const t195 = (s) => Array.from(String(s)).filter((c) => TRAD195.has(c)).length
    let reko195 = {}
    try { reko195 = JSON.parse(readFileSync(new URL('../tools/_reko_sections.json', import.meta.url), 'utf8')) } catch { reko195 = {} }
    const pool195 = {}
    const all195 = []
    for (const [k, v] of Object.entries(reko195)) {
      const ls = ((v && v.lines) || []).map(n195)
      pool195[k] = ls
      all195.push(...ls)
    }
    const cards195 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
    const COLS195 = ['consensus', 'dispute', 'mechanics']
    const idxTrad195 = t195(JSON.stringify(cards195))
    let quoted195 = 0
    let prose195 = 0
    let tradProse195 = 0
    const bad195a = []
    const bad195b = []
    const bad195c = []
    for (const [name, card] of Object.entries(cards195)) {
      if (!card || typeof card !== 'object') continue
      const com = card.community || {}
      const flags = com.quoted || {}
      for (const col of COLS195) {
        const items = (com[col] || []).map(String).filter((x) => x.trim())
        const f = (flags[col] || []).map(Boolean)
        if (f.length !== items.length) bad195c.push(`${name}/${col} ${f.length}≠${items.length}`)
        items.forEach((it, i) => {
          if (f[i]) {
            quoted195++
            const n = n195(it)
            const hit = (pool195[name] || []).some((x) => x.includes(n)) || all195.some((x) => x.includes(n))
            if (!hit) bad195b.push(`${name}/${col}:${it.slice(0, 14)}`)
          } else {
            prose195++
            tradProse195 += t195(it)
            if (t195(it)) bad195a.push(`${name}/${col}:${it.slice(0, 20)}`)
          }
        })
      }
    }
    check('第 195 轮：自己写的归纳条里不出现繁体字',
      bad195a.length === 0 && tradProse195 === 0 && prose195 >= 60,
      `归纳条 ${prose195} 条 / 带繁体 ${bad195a.length} 条${bad195a.length ? ' · ' + bad195a.slice(0, 3).join(' · ') : ''}`)
    check('第 195 轮：挂「原文」标的条目能在 rekowiki 语料里逐字找到',
      bad195b.length === 0 && quoted195 >= 85,
      `原文条 ${quoted195} 条 / 对不上 ${bad195b.length} 条${bad195b.length ? ' · ' + bad195b.slice(0, 3).join(' · ') : ''}`)
    check('第 195 轮：「原文」标记与条目数一一对应（原文 92 + 归纳 70 = 162）',
      bad195c.length === 0 && quoted195 === 92 && prose195 === 70,
      bad195c.length ? bad195c.slice(0, 3).join(' · ') : `原文 ${quoted195} + 归纳 ${prose195} = ${quoted195 + prose195} 条`)
    let srcTrad195 = 0
    const walk195 = (node) => {
      if (Array.isArray(node)) { node.forEach(walk195); return }
      if (node && typeof node === 'object') { Object.values(node).forEach(walk195); return }
      if (typeof node === 'string') srcTrad195 += t195(node)
    }
    walk195(JSON.parse(readFileSync(join(PKG, 'tools', 'personas_src.json'), 'utf8')))
    // 第 197 轮：底稿 1581→1582（给海因补的 rekowiki 标题里有一个「話」），索引 1385→1526
    // 是因为 40 条手写条目标题第一次真正进了产物（原先 checkedTitles 是 checked 的副本，
    // 这些标题被生成器丢掉）。两处都还是「原文/标题」，没有一个字被转成简体。
    check('第 195 轮：繁体字总数锁定（底稿 1641 / 索引 1584）——原文一个字都没转',
      srcTrad195 === 1641 && idxTrad195 === 1584,
      `底稿 ${srcTrad195} / 索引 ${idxTrad195}`)
  } catch (error) {
    check('第 195 轮闸', false, String(error && error.message))
  }
}

// ── 第 196 轮：关系的 direction / onewayWhy / quoteLine 与 tieAlign，四件事要互相对得上 ──
// 一、direction 与 support 都是从 said/heard 算出来的（>=2 才算开口），那就回去验一遍。
// 二、onewayWhy 里的两个数字必须是 said/heard，不能是 coBoth 的段落数；往回查对方卡要按 / 拆。
// 三、quoteLine 只被第 59 轮查过「在 1..4000 里」，从来没查那一行写的是不是这句话。行号指的是「说话人自己的台词档」。
// 四、tieAlign 是构建时算的「措辞与证据对不对」，存下来就得是 ok；有 overclaim 就说明台词证据撑不起那句话。
try {
  const idx196 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html196 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8')
  const m196 = html196.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const LD196 = m196 ? JSON.parse(m196[1]) : {}
  const P196 = ' \u3000,\uff0c.\u3002;\uff1b:\uff1a!\uff01?\uff1f\u3001\u00b7\u30fb~\uff5e\u2026\u2025\u300c\u300d\u300e\u300f()\uff08\uff09[]\u3010\u3011<>\u300a\u300b"\'\u201c\u201d\u2018\u2019-\u2014\u30fc'
  const N196 = (s) => {
    const drop = new Set(Array.from(P196))
    return Array.from(String(s == null ? '' : s)).filter((ch) => !drop.has(ch)).join('')
  }
  const edges196 = []
  for (const [name, p] of Object.entries(idx196)) {
    if (name === '_meta' || !p || typeof p !== 'object') continue
    for (const r of (p.relations || [])) if (r && typeof r === 'object') edges196.push([name, r])
  }
  const bad196a = []
  const bad196b = []
  const bad196c = []
  const bad196d = []
  let q196 = 0
  let dir196 = 0
  let ow196 = 0
  for (const [name, r] of edges196) {
    const said = Number(r.said || 0)
    const heard = Number(r.heard || 0)
    const dir = String(r.direction || '')
    const wantDir = said >= 2 && heard >= 2 ? 'both' : said >= 2 ? 'oneway-out' : heard >= 2 ? 'oneway-in' : 'none'
    dir196++
    if (dir !== wantDir) bad196a.push(`${name}->${r.name || ''}:direction ${dir} 应为 ${wantDir}（said/heard ${said}/${heard}）`)
    const wantSup = said + heard >= 2 ? 'spoken' : 'setup'
    if (String(r.support || '') !== wantSup) bad196a.push(`${name}->${r.name || ''}:support ${r.support} 应为 ${wantSup}`)
    const q = String(r.quote || '')
    const ql = Number(r.quoteLine || 0)
    if (q.trim() && ql > 0) {
      q196++
      const rows196 = Array.isArray(LD196[name]) ? LD196[name] : []
      const own = ql >= 1 && ql <= rows196.length ? N196(Array.isArray(rows196[ql - 1]) ? rows196[ql - 1][0] : rows196[ql - 1]) : ''
      if (!own || !own.includes(N196(q))) bad196b.push(`${name}->${r.name || ''}:quoteLine ${ql} 那一行找不到「${q.slice(0, 12)}」`)
    }
    const w = r.onewayWhy
    if (w) {
      ow196++
      if (Number(w.mine) !== said) bad196c.push(`${name}->${r.name || ''}:onewayWhy.mine ${w.mine} ≠ said ${said}`)
      if (Number(w.theirs) !== heard) bad196c.push(`${name}->${r.name || ''}:onewayWhy.theirs ${w.theirs} ≠ heard ${heard}`)
      const t = String(w.text || '')
      if (!t.includes(`她提对方 ${said} 次`) || !t.includes(`对方提她 ${heard} 次`)) {
        bad196c.push(`${name}->${r.name || ''}:卡片文字里的次数与 said/heard 不一致「${t.slice(0, 24)}」`)
      }
    }
    const ta = String(((r.tieAlign || {}).kind) || '')
    if (ta && ta !== 'ok') bad196d.push(`${name}->${r.name || ''}:tieAlign ${ta}`)
  }
  check('第 196 轮：direction 与 support 都能从 said/heard 重算回来',
    bad196a.length === 0 && dir196 >= 120, `${dir196} 条 / 不符 ${bad196a.length} 条 | ${bad196a.slice(0, 2).join(' ; ')}`)
  check('第 196 轮：quoteLine 那一行真的写着这句话（说话人自己的台词档）',
    bad196b.length === 0 && q196 >= 40, `引文 ${q196} 条 / 对不上 ${bad196b.length} 条 | ${bad196b.slice(0, 2).join(' ; ')}`)
  check('第 196 轮：onewayWhy 里写的次数就是 said/heard',
    bad196c.length === 0 && ow196 >= 25, `单向说明 ${ow196} 条 / 不符 ${bad196c.length} 条 | ${bad196c.slice(0, 2).join(' ; ')}`)
  check('第 196 轮：没有说法超出证据的关系（tieAlign 全是 ok）',
    bad196d.length === 0, `不符 ${bad196d.length} 条 | ${bad196d.slice(0, 3).join(' ; ')}`)
} catch (error) {
  check('第 196 轮闸', false, String(error && error.message))
}

// ── 第 197 轮：checkedTitles 与 sources 互相对得上 ──
// 一、checkedTitles 只许放标题：两条游戏名、本卡消歧义条目、或带来源标记的条目标题。
//     这一栏原来是 checked 的逐字副本 —— 49 张卡两栏完全相等，82 条「标题」其实是站点名与
//     说明句（rekowiki／百度贴吧／已剔除成年向原文段…），而底稿手写的 42 条条目标题一条都
//     没进产物，页面上「查过：」显示的是站点名。第 197 轮把两栏拆开，这条门守住拆分。
// 二、挂（rekowiki）的标题必须与那条 URL 的 slug 逐字相等（30 张卡共用一页 + 海因那页）。
// 三、（2DFan）／（cvNNN）／（BVxxx）／（opusNNN）必须对到对应站点的那条链接，反过来也要有。
// 四、来源链接集合锁定：70 条、去重 33、11 个域名。加链接就得改这里的数，改动要留痕。
try {
  const idx197 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const TAG197 = /（rekowiki）|（2DFan）|（cv\d+）|（BV[0-9A-Za-z]+）|（opus\d+）/
  const isTitle197 = (t) => (t === 'BLACK SOULS' || t === 'BLACK SOULS II'
    || /\(BLACK SOULS\)$/.test(t) || TAG197.test(t))
  const bad197a = []
  const bad197b = []
  const bad197c = []
  const bad197d = []
  let ct197 = 0
  let tag197 = 0
  let reko197 = 0
  const urlRows197 = []
  const host197 = new Set()
  const slugOf = (u) => { try { return decodeURIComponent(String(u).split('/').pop()) } catch (e) { return '' } }
  for (const [name, p] of Object.entries(idx197)) {
    if (!p || typeof p !== 'object') continue
    const com = p.community || {}
    const titles = (com.checkedTitles || []).map((x) => String(x))
    const seen = new Set()
    for (const t of titles) {
      ct197 += 1
      if (!isTitle197(t)) bad197a.push(`${name}:不是标题「${t}」`)
      if (seen.has(t)) bad197a.push(`${name}:重复「${t}」`)
      seen.add(t)
      if (TAG197.test(t)) tag197 += 1
    }
    for (const must of ['BLACK SOULS', 'BLACK SOULS II', `${name}(BLACK SOULS)`]) {
      if (!seen.has(must)) bad197a.push(`${name}:缺「${must}」`)
    }
    const srcs197 = (com.sources || []).map((x) => String(x)).filter((x) => /^https:\/\//.test(x))
    for (const u of srcs197) {
      urlRows197.push(u)
      try { host197.add(new URL(u).hostname) } catch (e) { bad197d.push(`${name}:解析不了 ${u}`) }
    }
    // rekowiki：标记的标题主体 == 某条 rekowiki URL 的 slug；反过来每条 rekowiki URL 都要有标题
    const rekoUrls = srcs197.filter((u) => /rekowiki\.org\//.test(u))
    const rekoTitles = titles.filter((t) => t.includes('（rekowiki）')).map((t) => t.replace('（rekowiki）', ''))
    reko197 += rekoTitles.length
    const rekoSlugs = rekoUrls.map(slugOf)
    for (const base of rekoTitles) {
      if (!rekoSlugs.includes(base)) bad197b.push(`${name}:标题「${base}」不在 ${rekoSlugs.join(' / ') || '（无链接）'} 里`)
    }
    for (const s of rekoSlugs) {
      if (!rekoTitles.includes(s)) bad197b.push(`${name}:链接 slug「${s}」没有对应标题`)
    }
    // 2DFan / cv / BV / opus：带标记的标题必须对到对应站点的那条链接
    for (const t of titles) {
      const m197 = t.match(/（(2DFan|cv\d+|BV[0-9A-Za-z]+|opus\d+)）$/)
      if (!m197) continue
      const mark = m197[1]
      const hostPat = mark === '2DFan' ? /2dfan\.com\// : /bilibili\.com\//
      const id = /^cv\d+$/.test(mark) ? mark.slice(2)
        : /^opus\d+$/.test(mark) ? mark.slice(4) : mark
      if (!srcs197.some((u) => hostPat.test(u) && (mark === '2DFan' || u.includes(id)))) {
        bad197c.push(`${name}:标题「${t}」没有对应链接`)
      }
    }
    // 反过来：bilibili 的每条链接都要有一条带标记的标题（cv / BV / opus 之一）
    for (const u of srcs197.filter((x) => /bilibili\.com\//.test(x))) {
      const id = (u.match(/\/cv(\d+)/) || u.match(/\/(BV[0-9A-Za-z]+)/) || u.match(/\/opus\/(\d+)/) || [])[1] || ''
      if (!id || !titles.some((t) => t.includes(id))) bad197c.push(`${name}:链接 ${u} 没有对应标题`)
    }
    for (const u of srcs197.filter((x) => /2dfan\.com\//.test(x))) {
      if (!titles.some((t) => t.includes('（2DFan）'))) bad197c.push(`${name}:2dfan 链接 ${u} 没有对应标题`)
    }
  }
  const urlUniq197 = new Set(urlRows197).size
  check('第 197 轮：checkedTitles 里只有标题，没有站点名与说明句',
    bad197a.length === 0 && ct197 === 193 && tag197 === 43,
    bad197a.length ? bad197a.slice(0, 3).join(' · ') : `标题 ${ct197} 条 / 带来源标记 ${tag197} 条`)
  check('第 197 轮：rekowiki 标记的标题与链接 slug 逐字相等',
    bad197b.length === 0 && reko197 === 32,
    bad197b.length ? bad197b.slice(0, 2).join(' ; ') : `rekowiki 标题 ${reko197} 条`)
  check('第 197 轮：2DFan / cv / BV / opus 标记都能对到对应站点的那条链接',
    bad197c.length === 0, `不符 ${bad197c.length} 条 | ${bad197c.slice(0, 3).join(' ; ')}`)
  check('第 197 轮：来源链接集合锁定（70 条 / 去重 33 / 11 个域名）',
    bad197d.length === 0 && urlRows197.length === 70 && urlUniq197 === 33 && host197.size === 11,
    `链接 ${urlRows197.length} 条 / 去重 ${urlUniq197} / 域名 ${host197.size} | ${bad197d.slice(0, 2).join(' ; ')}`)
} catch (error) {
  check('第 197 轮闸', false, String(error && error.message))
}

// ── 第 198 轮：名字属于谁 ──
// 一个名字只能属于一张卡。键名、title 的每一段、别名、sheet 全部归一化后放进同一张表里，
// 撞了就要么改名、要么在下面登记理由。括号不剥——「山眠（二）」的括号是形态标记，
// 剥掉它就和「山眠」撞在一起，那是自找的假阳性。
// 白名单说明：「千面之神的一面」是设定本身给的共同头衔（奈亚借爱丽丝的脸走进这个故事），
// 两张卡的 relations 里也写着「同一具面孔的两面」，这不是笔误。
try {
  const cards198 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const nm198 = (s) => String(s || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[·・／/]/g, '')
    .toLowerCase()
  const SHARED198 = {
    '千面之神的一面': ['奈亚·拉托提普', '爱丽丝·利德尔'],
  }
  const owner198 = new Map()
  const add198 = (key, card) => {
    if (!key) return
    if (!owner198.has(key)) owner198.set(key, new Set())
    owner198.get(key).add(card)
  }
  for (const [name, card] of Object.entries(cards198)) {
    if (name === '_meta') continue
    add198(nm198(name), name)
    for (const seg of String(card.title || '').split(/[\/／]/)) add198(nm198(seg), name)
    for (const a of (card.aliases || [])) {
      // 第 158 轮：以 (? 开头的是护栏正则，不是名字
      if (String(a).startsWith('(?')) continue
      add198(nm198(a), name)
    }
    add198(nm198(card.sheet), name)
  }
  const bad198a = []
  for (const [key, set] of owner198) {
    if (set.size < 2) continue
    const allow = SHARED198[key]
    if (allow && allow.length === set.size && allow.every((n) => set.has(n))) continue
    bad198a.push(`${key} -> ${[...set].join(' / ')}`)
  }
  check('第 198 轮：同一个名字只属于一张卡（键名 / title 段 / 别名 / sheet）',
    bad198a.length === 0 && owner198.size >= 160,
    `名字 ${owner198.size} 个 / 撞 ${bad198a.length} 个 | ${bad198a.slice(0, 3).join(' ; ')}`)

  const sheets198 = Object.entries(cards198).filter(([n]) => n !== '_meta').map(([, c]) => nm198(c.sheet))
  const dupSheet198 = sheets198.length - new Set(sheets198).size
  check('第 198 轮：sheet（游戏内日文名）50 张各不同',
    dupSheet198 === 0 && sheets198.length === 50 && sheets198.every((s) => s),
    `${sheets198.length} 张 / 重复 ${dupSheet198}`)

  // 别名里不许藏另一张卡的键名：称呼词表是按子串数进关系的，藏一个别卡的名字，
  // 会把「提到那张卡」的台词算到自己头上。
  // 白名单：「罗丽娜姐姐」「罗丽娜·利德尔」这两个别名里的「罗丽娜」确实指长女
  // （台词原文「这栋房子里除了伊迪丝和罗丽娜姐姐」「长女罗丽娜・利德尔」），
  // 而且「姐姐」与「·利德尔」正是让它们与心脏女王分开的部分。
  const ALIAS_KEY198 = {
    '罗莉娜（长女）': ['罗丽娜姐姐', '罗丽娜·利德尔'],
  }
  const names198 = Object.keys(cards198).filter((n) => n !== '_meta')
  const bad198d = []
  let cross198 = 0
  for (const [name, card] of Object.entries(cards198)) {
    if (name === '_meta') continue
    const allow = new Set(ALIAS_KEY198[name] || [])
    for (const a of (card.aliases || [])) {
      if (String(a).startsWith('(?') || allow.has(String(a))) continue
      const other = names198.find((k) => k !== name && String(a).includes(k))
      if (other) { bad198d.push(`${name}:${a} 含 ${other}`); continue }
      cross198 += 1
    }
  }
  check('第 198 轮：别名里不许藏另一张卡的键名',
    bad198d.length === 0 && cross198 >= 30,
    `别名 ${cross198} 条 / 越界 ${bad198d.length} 条 | ${bad198d.slice(0, 3).join(' ; ')}`)

  // rekowiki 语料的键就是卡名，只有一处例外：心脏女王在 harvest_reko.py 里写的是
  // 「罗莉娜」（wiki 标题却是「心臟女王羅麗娜」）。
  // 「普利凯特」第 203 轮起有了自己的卡（第 50 张），键名与卡名正好相等，不再需要桥表条目。
  // 这张表与 tools/build_personas.py 的 REKO_KEY_198 是同一张表，改一边就得改另一边。
  const REKO_BRIDGE198 = { '罗莉娜': '罗丽娜' }
  let key198 = 0
  let bridge198 = 0
  const bad198c = []
  let reko198 = {}
  try {
    reko198 = readJson(join(PKG, 'tools', '_reko_sections.json'))
  } catch (e) {
    bad198c.push('读不到 tools/_reko_sections.json')
  }
  const nameSet198 = new Set(names198)
  for (const key of Object.keys(reko198)) {
    key198 += 1
    if (nameSet198.has(key)) continue
    const mapped = REKO_BRIDGE198[key]
    if (mapped === undefined) { bad198c.push(`${key} 没有对应卡也没登记`); continue }
    if (mapped && !nameSet198.has(mapped)) { bad198c.push(`${key} 登记到不存在的卡 ${mapped}`); continue }
    bridge198 += 1
  }
  check('第 198 轮：rekowiki 语料的键都对得上卡名或登记在桥表里',
    bad198c.length === 0 && key198 === 32 && bridge198 === 1,
    `语料键 ${key198} 个 / 桥 ${bridge198} 个 | ${bad198c.slice(0, 3).join(' ; ')}`)
} catch (error) {
  check('第 198 轮闸', false, String(error && error.message))
}

// ── 第 199 轮：生成字段里的引文 ──
// 第 175/176 轮只看 9 个手写字段（identity/core/habits/toUser/taboo/voice/story/battle/wants）。
// 但产物里还有一批字段是生成器**从台词里抄出来的**：styleProof（最长句/最短句）、
// extraSamples、keywords.examples、coreBasis.supports、voiceQuotes、worldterms.gloss。
// 这些字段一旦抄错（截断、换了引号、混进标题）没有任何门会响——它们不在 175/176 的名单里。
// 这一轮把它们收进来：每条「」引文都必须在本卡未遮蔽台词里逐字出现。
// 查不到的是：community.* 与 relations.* 里的引文——那些引的是 rekowiki 词条或对方的台词，
// 不是本卡台词（实测 355 条里一大半属于这种），硬套这条门会全红。
try {
  const P199 = " \u3000…‥、，。！？；：「」『』（）()\"'-~ー♪♥♡·・､.!,?;:"
  const n199 = (s) => Array.from(String(s || '')).filter((c) => !P199.includes(c)).join('')
  const GEN199 = ['styleProof', 'extraSamples', 'keywords', 'coreBasis', 'voiceQuotes', 'worldterms']
  const cards199 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html199 = String(readFileSync(join(PKG, 'docs', 'lines.html'), 'utf8') || '')
  const m199 = html199.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const data199 = m199 ? JSON.parse(m199[1]) : {}
  const own199 = {}
  for (const n of Object.keys(data199)) {
    own199[n] = n199((data199[n] || []).filter((r) => !r[1]).map((r) => r[0]).join(''))
  }
  const bad199 = []
  let q199 = 0
  const walk199 = (n, path, val) => {
    if (typeof val === 'string') {
      for (const mm of val.matchAll(/「([^」]{1,80})」/g)) {
        const q = n199(mm[1])
        if (!q) continue
        q199 += 1
        if (!(own199[n] || '').includes(q)) bad199.push(n + '/' + path + ':' + mm[1].slice(0, 12))
      }
      return
    }
    if (Array.isArray(val)) { val.forEach((x, i) => walk199(n, path + '[' + i + ']', x)); return }
    if (val && typeof val === 'object') {
      for (const k of Object.keys(val)) walk199(n, path + '.' + k, val[k])
    }
  }
  for (const n of Object.keys(cards199)) {
    if (n === '_meta') continue
    for (const f of GEN199) {
      if (cards199[n][f] !== undefined) walk199(n, f, cards199[n][f])
    }
  }
  check('第 199 轮：生成字段里的引文必须是本卡台词原句',
    bad199.length === 0 && q199 >= 40,
    `生成字段引文 ${q199} 条 / 对不上 ${bad199.length} 条 | ${bad199.slice(0, 3).join(' ; ')}`)
} catch (error) {
  check('第 199 轮闸', false, String(error && error.message))
}



// ── 第 200 轮：sources 与「查过」同源 ──
// 第 197 轮把 checkedTitles 从 checked 里拆了出来，但只管「标题与链接对得上」。
// 这一轮管另一半：引用的每个链接，其站点必须在「查过」里留过痕迹
// （checked 里的站点名，或 checkedTitles 里的带标记标题）——否则我们引了一个
// 从未声明查过的地方。另外：rekowiki / 2DFan / bilibili 这三站有条目标题机制，
// 引了就必须记标题（实测 32 / 5 / 5 张全对得上）；moegirl / erogewiki / 贴吧 / 百科 / steam
// 只记站点与链接（有的页面根本没有条目名，只有帖子 id），登记在白名单里。
try {
  const DOM2SITE200 = {
    'rekowiki.org': 'rekowiki', 'zh.moegirl.org.cn': 'moegirl', 'moegirl.icu': 'moegirl', 'moegirl.uk': 'moegirl',
    'www.2dfan.com': '2dfan', 'www.bilibili.com': 'bilibili', 'm.bilibili.com': 'bilibili',
    'tieba.baidu.com': '百度贴吧', 'baike.baidu.com': '百度百科',
    'erogewiki.org': 'erogewiki', 'steamcommunity.com': 'steam'
  }
  const ALIAS200 = {
    rekowiki: ['rekowiki'], moegirl: ['moegirl'], '2dfan': ['2dfan', '2DFan'], bilibili: ['bilibili'],
    '百度贴吧': ['百度贴吧', '贴吧'], '百度百科': ['百度百科', '百科'],
    erogewiki: ['erogewiki'], steam: ['steam']
  }
  // 这五站只记站点，不记条目标题（页面上没有可引的条目名）
  const NOTITLE200 = ['moegirl', 'erogewiki', '百度贴吧', '百度百科', 'steam']
  const cards200 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const bad200a = []
  const bad200b = []
  const bad200c = []
  let nCards200 = 0
  let reko200 = 0
  let df200 = 0
  let bili200 = 0
  const doms200 = new Set()
  for (const n of Object.keys(cards200)) {
    const com = (cards200[n] || {}).community || {}
    const srcs = [].concat(com.sources || []).map(String)
    if (!srcs.length) continue
    nCards200 += 1
    const chk = [].concat(com.checked || []).map(String)
    const tit = [].concat(com.checkedTitles || []).map(String)
    const have = new Set()
    for (const x of chk) {
      for (const site of Object.keys(ALIAS200)) {
        if (ALIAS200[site].some((a) => x.indexOf(a) >= 0)) have.add(site)
      }
    }
    const tagged = tit.join('\u0001')
    if (/（rekowiki）/.test(tagged)) have.add('rekowiki')
    if (/（2DFan）/.test(tagged)) have.add('2dfan')
    if (/（(cv\d+|BV[0-9A-Za-z]+|opus\d+)）/.test(tagged)) have.add('bilibili')
    const want = new Set()
    for (const u of srcs) {
      let host = ''
      try { host = new URL(u).hostname.toLowerCase() } catch (e) { host = '' }
      doms200.add(host)
      const site = DOM2SITE200[host]
      if (!site) { bad200c.push(n + ':' + host + ' 不在来源白名单里'); continue }
      want.add(site)
    }
    for (const site of want) {
      if (!have.has(site)) bad200a.push(n + ':' + site + ' 引了但没写查过')
    }
    if (want.has('rekowiki')) {
      reko200 += 1
      if (!/（rekowiki）/.test(tagged)) bad200b.push(n + ':rekowiki 没记条目标题')
    }
    if (want.has('2dfan')) {
      df200 += 1
      if (!/（2DFan）/.test(tagged)) bad200b.push(n + ':2DFan 没记条目标题')
    }
    if (want.has('bilibili')) {
      bili200 += 1
      if (!/（(cv\d+|BV[0-9A-Za-z]+|opus\d+)）/.test(tagged)) bad200b.push(n + ':bilibili 没记条目标题')
    }
  }
  for (const site of NOTITLE200) {
    if (!Object.keys(ALIAS200).includes(site)) bad200c.push(site + ' 不在站点白名单里')
  }
  check('第 200 轮：sources 里引的站，都能在「查过」里找到痕迹',
    bad200a.length === 0 && nCards200 === 45,
    `有 sources 的卡 ${nCards200} 张 / 缺痕迹 ${bad200a.length} 处 | ${bad200a.slice(0, 3).join(' ; ')}`)
  check('第 200 轮：有 rekowiki / 2DFan / bilibili 链接的卡，都记了该站条目标题',
    bad200b.length === 0 && reko200 === 32 && df200 === 5 && bili200 === 5,
    `rekowiki ${reko200} / 2DFan ${df200} / bilibili ${bili200} | ${bad200b.slice(0, 3).join(' ; ')}`)
  check('第 200 轮：来源域名只有这 11 个',
    bad200c.length === 0 && doms200.size === 11,
    `域名 ${doms200.size} 个 | ${bad200c.slice(0, 3).join(' ; ')}`)
} catch (error) {
  check('第 200 轮闸', false, String(error && error.message))
}

// ── 第 201 轮：关系卡上的 quote，引的那一句得真的在说对方 ──
// 第 196 轮只核了「quoteLine 那一行里有没有这句话」，没核那句话是不是在说对方 ——
// 把 quoteLine 指到一张卡开头那句独白上，只要字对得上，门就不响。
// 这里补两条能机器判的：①引的那一行必须提到对方的名号（键名 / title 段 / 别名 / sheet /
// callName，去括号注释与去姓简称都算）；②切片引用必须切在句读边界上，不能从词中间切
// （「不好」切成「好」这种，字数没变、意思反了，任何按字数核的门都看不出来）。
try {
  const idx201 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const html201 = readFileSync(new URL('../docs/lines.html', import.meta.url), 'utf8')
  const m201 = html201.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)
  const LD201 = m201 ? JSON.parse(m201[1]) : {}
  const cell201 = (n, i) => {
    const rows = Array.isArray(LD201[n]) ? LD201[n] : []
    const row = rows[i - 1]
    return Array.isArray(row) ? String(row[0] == null ? '' : row[0]) : String(row == null ? '' : row)
  }
  const short201 = (x) => {
    const base = String(x == null ? '' : x).replace(/[（(][^)）]*[)）]/g, '').trim()
    const out = new Set()
    if (base) out.add(base)
    for (const sep of ['\u00b7', '\u30fb', ' ', '\u3000']) {
      if (base.includes(sep)) {
        const parts = base.split(sep).filter(Boolean)
        for (const one of [parts[0], parts[parts.length - 1]]) {
          if (one && Array.from(one).length >= 2) out.add(one)
        }
      }
    }
    return [...out].filter((one) => Array.from(one).length >= 2)
  }
  const pool201 = {}
  for (const [n, p] of Object.entries(idx201)) {
    if (n === '_meta' || !p || typeof p !== 'object') continue
    const bag = new Set([n])
    for (const part of String(p.title || '').split('/')) if (part.trim()) bag.add(part.trim())
    for (const a of (p.aliases || [])) if (!String(a).startsWith('(?')) bag.add(String(a))
    if (p.sheet) bag.add(String(p.sheet))
    const pool = new Set()
    for (const one of bag) for (const w of short201(one)) pool.add(w)
    pool201[n] = pool
  }
  const BOUND201 = new Set(Array.from(' \u3000,\uff0c.\u3002;\uff1b:\uff1a!\uff01?\uff1f\u3001\u00b7\u30fb~\uff5e\u2026\u2025\u300c\u300d\u300e\u300f()\uff08\uff09[]\u3010\u3011<>\u300a\u300b"\'\u201c\u201d\u2018\u2019-\u2014\u30fc\u266a\u2665\u2661'))
  const bad201a = []
  const bad201b = []
  let q201 = 0
  let named201 = 0
  let slice201 = 0
  for (const [name, p] of Object.entries(idx201)) {
    if (name === '_meta' || !p || typeof p !== 'object') continue
    for (const r of (p.relations || [])) {
      const q = String((r && r.quote) || '')
      const ql = Number((r && r.quoteLine) || 0)
      if (!q.trim() || !(ql > 0)) continue
      q201++
      const line = cell201(name, ql)
      const pool = new Set()
      for (const one of String(r.name || '').split('/')) {
        const key = one.trim()
        if (!key) continue
        for (const w of (pool201[key] || short201(key))) pool.add(w)
      }
      if (r.callName) for (const w of short201(r.callName)) pool.add(w)
      const hit = [...pool].filter((w) => line.includes(w))
      if (hit.length) named201++
      else bad201a.push(`${name}->${r.name || ''}:L${ql} 那一行没提对方「${line.slice(0, 20)}」`)
      if (r.quoteBefore || r.quoteAfter) {
        slice201++
        const pos = line.indexOf(q)
        if (pos >= 0) {
          const pre = line.slice(0, pos)
          const post = line.slice(pos + q.length)
          const preOk = !pre || BOUND201.has(pre[pre.length - 1])
          const postOk = !post || BOUND201.has(post[0])
          if (!preOk || !postOk) {
            bad201b.push(`${name}->${r.name || ''}:L${ql} 切片切断「${(pre.slice(-1) || '') + q.slice(0, 10) + (post.slice(0, 1) || '')}」`)
          }
        }
      }
    }
  }
  check('第 201 轮：带 quote 的关系，引的那一行都提到了对方',
    bad201a.length === 0 && q201 >= 45 && named201 === q201,
    `引文 ${q201} 条 / 提到对方 ${named201} 条 / 没提 ${bad201a.length} 条 | ${bad201a.slice(0, 2).join(' ; ')}`)
  check('第 201 轮：切片引用切在句读边界上，不从词中间切',
    bad201b.length === 0 && slice201 >= 20,
    `切片 ${slice201} 条 / 切断 ${bad201b.length} 条 | ${bad201b.slice(0, 2).join(' ; ')}`)
} catch (error) {
  check('第 201 轮闸', false, String(error && error.message))
}

// ── 第 202 轮：卡名取哪套写法，得写在卡面上 ──
// 伊迪斯/伊迪丝、罗莉娜/罗丽娜 这两组，卡名与台词档正文用字不同。第 198 轮把两种写法都收进
// 别名、把原因写进 notes —— 但 notes 默认折叠，读者看到「伊迪斯（三女）」时不知道她为什么
// 不叫「伊迪丝」。这一轮把它变成卡面字段 nameRule：一张卡一条，写在别名下面。
// 三条门：①该写的两张卡写了，且里面两种写法都在；②别的卡不许写（防止这栏变成随手记水文）；
// ③写进去的变体写法必须真在台词档或旁白里出现过（不许凭记忆写）。
try {
  const NAME_RULE202 = { '\u4f0a\u8fea\u65af\uff08\u4e09\u5973\uff09': '\u4f0a\u8fea\u4e1d', '\u7f57\u8389\u5a1c\uff08\u957f\u5973\uff09': '\u7f57\u4e3d\u5a1c' }
  const cards202 = readJson(join(PKG, 'assets', 'personas', 'index.json'))
  const page202 = readFileSync(join(PKG, 'docs', 'personas.html'), 'utf8')
  let ruled202 = 0
  const bad202a = []
  const bad202b = []
  const bad202c = []
  // 台词档正文 + 旁白，用来核变体写法确实存在
  const corpus202 = []
  for (const f of ['\u65c1\u767d.md', '_\u5176\u4ed6\u89d2\u8272.md', '_index.json']) {
    try { corpus202.push(readFileSync(join(LINES_DIR, f), 'utf8')) } catch (e) { /* 缺档就少一份语料 */ }
  }
  for (const [nm, card] of Object.entries(cards202)) {
    const rule = String((card && card.nameRule) || '').trim()
    if (rule) ruled202++
    const want = NAME_RULE202[nm]
    if (want) {
      if (!rule) bad202a.push(nm + ':没有 nameRule')
      else {
        if (!rule.includes(nm.replace(/[（(].*?[)）]/, ''))) bad202a.push(nm + ':nameRule 里没写卡名')
        if (!rule.includes(want)) bad202a.push(nm + ':nameRule 里没写变体写法 ' + want)
      }
      let own = ''
      try { own = readFileSync(join(LINES_DIR, nm + '.md'), 'utf8') } catch (e) { own = '' }
      const hay = own + corpus202.join('\n')
      if (!hay.includes(want)) bad202c.push(nm + ':变体写法「' + want + '」在台词档里找不到')
    } else if (rule) {
      bad202b.push(nm + ':不该有 nameRule（卡名与台词档写法一致）')
    }
  }
  check('第 202 轮：卡名与台词档写法不一的卡，卡面写明了取哪套',
    bad202a.length === 0 && ruled202 === 2,
    `写了 ${ruled202} 张 / 不符 ${bad202a.length} 处 | ${bad202a.slice(0, 2).join(' ; ')}`)
  check('第 202 轮：nameRule 只出现在该出现的卡上',
    bad202b.length === 0, `${bad202b.length} 处 | ${bad202b.slice(0, 2).join(' ; ')}`)
  check('第 202 轮：nameRule 里写的变体写法在台词档里真出现过',
    bad202c.length === 0, `${bad202c.length} 处 | ${bad202c.slice(0, 2).join(' ; ')}`)
  check('第 202 轮：页面上渲染出了「名字取法」',
    (page202.match(/\u540d\u5b57\u53d6\u6cd5\uff1a/g) || []).length === 2,
    `渲染 ${(page202.match(/\u540d\u5b57\u53d6\u6cd5\uff1a/g) || []).length} 处`)
} catch (error) {
  check('第 202 轮闸', false, String(error && error.message))
}

console.log(`\n${failed === 0 ? '✓' : '✗'} check_data: ${rows.length - failed} passed, ${failed} failed`)
for (const row of rows) {
  if (!row.ok) console.log(`✗ ${row.name}  ${row.detail ? '→ ' + row.detail : ''}`)
}

process.exit(failed === 0 ? 0 : 1)
