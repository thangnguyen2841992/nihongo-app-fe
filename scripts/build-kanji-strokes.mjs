// Builds public/kanji-strokes/<code point hex>.json (stroke paths in writing order) for every kanji of the course
// vocabulary decks, from KanjiVG (https://kanjivg.tagaini.net, CC BY-SA 3.0).
//
//   npm pack @madcat/kanjivg && tar xzf madcat-kanjivg-*.tgz      (or any KanjiVG checkout with kanji/*.svg)
//   node scripts/build-kanji-strokes.mjs <folder with KanjiVG .svg files> [<deck json> ...]
//
// Deck files default to the nihongo-user content decks next to this repository.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [svgDir, ...deckArgs] = process.argv.slice(2)
if (!svgDir) {
  console.error('usage: node scripts/build-kanji-strokes.mjs <kanjivg svg folder> [deck.json ...]')
  process.exit(1)
}
const content = join(root, '..', 'nihongo-user', 'src', 'main', 'resources', 'content')
const decks = deckArgs.length ? deckArgs
  : readdirSync(content).filter((f) => f.endsWith('-vocabulary.json')).map((f) => join(content, f))

const kanji = new Set()
for (const deck of decks) {
  for (const card of JSON.parse(readFileSync(deck, 'utf8')).cards ?? []) {
    for (const ch of `${card.word ?? ''}`) if (/\p{Script=Han}/u.test(ch) && ch !== '々') kanji.add(ch)
  }
}

const out = join(root, 'public', 'kanji-strokes')
mkdirSync(out, { recursive: true })
let written = 0
const missing = []
for (const ch of [...kanji].sort()) {
  const hex = ch.codePointAt(0).toString(16).padStart(5, '0')
  const file = join(svgDir, `${hex}.svg`)
  if (!existsSync(file)) { missing.push(ch); continue }
  const svg = readFileSync(file, 'utf8')
  const strokes = [...svg.matchAll(/<path[^>]*\bid="kvg:[0-9a-f]+-s(\d+)"[^>]*\bd="([^"]+)"/g)]
    .sort((a, b) => Number(a[1]) - Number(b[1])).map((m) => m[2])
  if (!strokes.length) { missing.push(ch); continue }
  writeFileSync(join(out, `${hex}.json`), JSON.stringify({ c: ch, s: strokes }))
  written++
}
writeFileSync(join(out, 'LICENSE.txt'),
  'Stroke data derived from KanjiVG (https://kanjivg.tagaini.net), copyright (C) 2009-2023 Ulrich Apel.\n' +
  'Licensed under Creative Commons Attribution-Share Alike 3.0: https://creativecommons.org/licenses/by-sa/3.0/\n' +
  'Changes: only the stroke paths of each character are kept, one JSON file per character.\n')
console.log(`${written} kanji written to public/kanji-strokes, ${missing.length} missing: ${missing.join('')}`)
