#!/usr/bin/env node
// 把版本号一次改到三处：package.json / index.js / client.js。
//
//   node tools/bump.mjs 0.4.1
//
// 只做纯文本替换，改完会打印新的三处版本号，方便核对。
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const next = process.argv[2]
if (!next || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$/u.test(next)) {
  console.error('用法: node tools/bump.mjs <semver>   例: node tools/bump.mjs 0.4.1')
  process.exit(1)
}

const edits = [
  { file: 'package.json', from: /"version"\s*:\s*"[^"]*"/u, to: `"version": "${next}"` },
  { file: 'index.js', from: /const VERSION = '[^']*'/u, to: `const VERSION = '${next}'` },
  { file: 'client.js', from: /const VERSION = '[^']*'/u, to: `const VERSION = '${next}'` },
]

for (const edit of edits) {
  const path = join(root, edit.file)
  const text = await readFile(path, 'utf8')
  if (!edit.from.test(text)) {
    console.error(`✗ ${edit.file} 里没找到版本号锚点，未改动`)
    process.exit(1)
  }
  await writeFile(path, text.replace(edit.from, edit.to), 'utf8')
  console.log(`✓ ${edit.file} → ${next}`)
}
