/**
 * The public chat box's search: which stored question a visitor's sentence means.
 *
 * It runs no model. A sentence is folded to one spelling, split into words, and
 * each word is read as the thing it names (`concepts` in the catalog: «هزینه»,
 * «تعرفه» and «چنده» are all «قیمت»). Two sentences are close when they name the
 * same things, with a rare thing counting for more than a common one, and the
 * spelling of what is left compared three letters at a time so a typo or an
 * unlisted ending still lands. What this cannot do is see that two sentences mean
 * the same when they share no listed word; the panel's «شکل‌های دیگر پرسش» is how
 * the clinic teaches it one.
 */

import { normalizeDigits } from '@/core/localization'

import { concepts, endings, folds, joins, stops, treatments } from './catalog'

export interface Entry {
  readonly id: string
  /** The question's phrasings, the title first. */
  readonly phrasings: readonly string[]
  readonly answer: string
}

export type Found =
  | { readonly kind: 'answer'; readonly entry: Entry; readonly score: number }
  | { readonly kind: 'suggest'; readonly entries: readonly Entry[] }
  | { readonly kind: 'none' }
  | { readonly kind: 'empty' }

/** At or above this a question is answered. */
export const ANSWER = 0.62
/** At or above this a question is offered as «منظورتان این است؟». */
export const SUGGEST = 0.42
/** Two answers closer than this are a question the visitor has to pick between. */
const TIE = 0.06

const letters = new Map(folds.split(' ').map((pair) => [pair[0] ?? '', pair[1] ?? '']))

/** One spelling for a sentence: digits, letter variants, marks and punctuation. */
export function fold(text: string): string {
  let out = ''
  for (const char of normalizeDigits(text).normalize('NFKC').toLowerCase()) {
    out += letters.get(char) ?? char
  }
  out = out
    .replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  let padded = ` ${out} `
  for (const [from, to] of joins) padded = padded.replaceAll(` ${fold0(from)} `, ` ${to} `)
  return padded.trim()
}

/** `fold` for the catalog's own words, which need no joining. */
function fold0(text: string): string {
  let out = ''
  for (const char of text) out += letters.get(char) ?? char
  return out.replace(/\u200c/g, '')
}

const stop = new Set(stops.split(' ').map(fold0))
const plural = endings.plural.split(' ').map(fold0)
const other = endings.other.split(' ').map(fold0)
const meaning = new Map<string, string>()
/** The things `concepts` names: what a sentence is about, as against which treatment it is about. */
export const general = new Set<string>()
/** The things `treatments` names. */
export const treatment = new Set<string>()
for (const [lines, heads] of [
  [concepts, general],
  [treatments, treatment],
] as const) {
  for (const line of lines) {
    const words = line.split(' ').map(fold0)
    const head = words[0] ?? ''
    heads.add(head)
    for (const word of words) meaning.set(word, head)
  }
}

/**
 * The thing one word names, or `null` for a word that names nothing.
 *
 * `known` is every word the stored questions use; an ending such as «م» or «ش»
 * comes off only when what is left is one of those or a listed word, because
 * «نوبتم» is «نوبت» and «چشم» is not «چش».
 */
function read(word: string, known?: ReadonlySet<string>): string | null {
  if (stop.has(word)) return null
  const direct = meaning.get(word)
  if (direct !== undefined) return direct
  for (const ending of plural) {
    if (word.length - ending.length >= 2 && word.endsWith(ending)) {
      return read(word.slice(0, -ending.length), known)
    }
  }
  for (const ending of other) {
    if (word.length - ending.length < 2 || !word.endsWith(ending)) continue
    const base = word.slice(0, -ending.length)
    if (stop.has(base)) return null
    const named = meaning.get(base)
    if (named !== undefined) return named
    if (known?.has(base)) return base
  }
  return word
}

/** The things a sentence names, each once, in the order it names them. */
export function things(text: string, known?: ReadonlySet<string>): string[] {
  const out: string[] = []
  for (const word of fold(text).split(' ')) {
    if (word === '') continue
    const thing = read(word, known)
    if (thing !== null && !out.includes(thing)) out.push(thing)
  }
  return out
}

/** The folded title a tenant may hold only once. */
export function key(question: string): string {
  return fold(question)
}

/** How many single-letter edits turn one word into the other, capped at `limit + 1`. */
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + cost))
    }
    row = next
  }
  return row[b.length] ?? limit + 1
}

/** A word nobody stored, read as the stored word it is a typo of, when there is one. */
function repair(word: string, known: ReadonlySet<string>): string {
  if (known.has(word) || word.length < 4 || /^\d+$/.test(word)) return word
  const limit = word.length >= 7 ? 2 : 1
  let best = word
  let bestDistance = limit + 1
  for (const candidate of known) {
    if (candidate.length < 4) continue
    const d = distance(word, candidate, limit)
    if (d < bestDistance) {
      best = candidate
      bestDistance = d
    }
  }
  return best
}

function grams(words: readonly string[]): Set<string> {
  const text = ` ${words.join(' ')} `
  const out = new Set<string>()
  for (let i = 0; i + 3 <= text.length; i += 1) out.add(text.slice(i, i + 3))
  return out
}

function dice(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const gram of a) if (b.has(gram)) shared += 1
  return (2 * shared) / (a.size + b.size)
}

/** The stored question a sentence is, letter for letter once both are folded. */
export function same(question: string, entries: readonly Entry[]): Entry | undefined {
  const asked = key(question)
  if (asked === '') return undefined
  return entries.find((entry) => entry.phrasings.some((phrasing) => key(phrasing) === asked))
}

/**
 * The stored question a visitor's sentence means.
 *
 * `answer` when one question is clearly it, `suggest` when a few are close or two
 * are equally it, `none` when nothing is, and `empty` when the sentence names
 * nothing at all («سلام»).
 */
export function find(question: string, entries: readonly Entry[]): Found {
  // The stored sentence itself is its own answer, whatever else is close to it.
  const exact = same(question, entries)
  if (exact !== undefined) return { kind: 'answer', entry: exact, score: 1 }

  const ranked = rank(question, entries)
  if (ranked === null) return { kind: 'empty' }
  const [first, second] = ranked.rows
  if (first === undefined || first.score < SUGGEST) return { kind: 'none' }

  // «نوبت» alone is a word three questions are about: the visitor picks.
  const tied = second !== undefined && first.score - second.score < TIE
  if (first.score >= ANSWER && !tied && !ranked.vague) {
    return { kind: 'answer', entry: first.entry, score: first.score }
  }
  return {
    kind: 'suggest',
    entries: ranked.rows
      .filter((row) => row.score >= SUGGEST)
      .slice(0, 3)
      .map((row) => row.entry),
  }
}

/**
 * Every stored question with how close the sentence is to it, closest first, or
 * `null` for a sentence that names nothing. `vague` is a sentence naming one thing
 * that more than one stored question is about.
 */
export function rank(
  question: string,
  entries: readonly Entry[],
): {
  readonly rows: readonly { readonly entry: Entry; readonly score: number }[]
  readonly vague: boolean
} | null {
  // First pass with no vocabulary, so the vocabulary itself is built the way a
  // stored phrasing is read; second pass lets «نوبتم» lose its ending.
  const vocabulary = new Set<string>()
  for (const entry of entries) {
    for (const phrasing of entry.phrasings)
      for (const thing of things(phrasing)) vocabulary.add(thing)
  }
  const docs = entries.map((entry) => ({
    entry,
    bags: entry.phrasings.map((phrasing) => things(phrasing, vocabulary)),
  }))

  const asked = things(question, vocabulary).map((thing) => repair(thing, vocabulary))
  const query = [...new Set(asked)]
  if (query.length === 0) return null
  if (docs.length === 0) return { rows: [], vague: false }

  // A thing few questions name tells them apart; a thing no question names is
  // meaning the visitor asked for and nobody stored, so it weighs as the rarest.
  const holders = new Map<string, number>()
  for (const doc of docs) {
    for (const thing of new Set(doc.bags.flat())) holders.set(thing, (holders.get(thing) ?? 0) + 1)
  }
  const weight = (thing: string) => Math.log(1 + docs.length / (holders.get(thing) ?? 1)) ** 2
  const total = (bag: readonly string[]) => bag.reduce((sum, thing) => sum + weight(thing), 0)

  const queryWeight = total(query)
  const queryGrams = grams(query)
  const rows = docs
    .map((doc) => {
      let best = 0
      for (const bag of doc.bags) {
        if (bag.length === 0) continue
        const shared = total(bag.filter((thing) => query.includes(thing)))
        const cosine = shared / Math.sqrt(queryWeight * total(bag))
        const covered = shared / queryWeight
        const score = 0.8 * (0.6 * cosine + 0.4 * covered) + 0.2 * dice(queryGrams, grams(bag))
        if (score > best) best = score
      }
      return { entry: doc.entry, score: best }
    })
    .sort((a, b) => b.score - a.score)
  return { rows, vague: query.length === 1 && (holders.get(query[0] ?? '') ?? 0) > 1 }
}
