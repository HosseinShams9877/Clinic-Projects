/**
 * The rule-based reader of the desk assistant.
 *
 * Typed text and recognised speech take the same path: `parse` turns one Persian
 * sentence into a tool, a customer, a doctor phrase, a target day and time, and
 * for a move the hints that name the appointment being moved. It decides nothing
 * about availability and writes nothing; the chat and the server actions do that.
 */

import {
  addLocalDays,
  asLocalDate,
  asLocalTime,
  jalaliWeekday,
  normalizeDigits,
} from '@/core/localization'
import { copy, folds, joins, monthDate, months, numbers, stops, weekdays, words } from './catalog'

export const tools = {
  move: { label: copy.move, needsCustomer: true, needsSource: true, write: true },
  book: { label: copy.book, needsCustomer: true, needsSource: false, write: true },
  slots: { label: copy.slots, needsCustomer: false, needsSource: false, write: false },
  search: { label: copy.search, needsCustomer: true, needsSource: false, write: false },
}
export type Tool = keyof typeof tools
export const keys = Object.keys(tools) as Tool[]

/** What a sentence says about a day and a time. `weekday` is -1 when none is named. */
export type When = { date: string; time: string; period: string; weekday: number; week: string }

const table = new Map(folds.map((pair) => [pair[0]!, pair[1]!]))
const stopSet = new Set<string>([...stops, ...weekdays])
const pad = (value: string | number) => String(value).padStart(2, '0')
const spaced = (text: string) => ' ' + text + ' '

/** One spelling per word: Latin digits, folded letters, no marks, single spaces. */
export function fold(message: string): string {
  let text = ''
  for (const char of normalizeDigits(message)) text += table.get(char) ?? char
  text = text
    .replace(/[\u064b-\u065f\u0640\u200d]/g, '')
    .replace(/[^\p{L}\p{N}:/-]+/gu, ' ')
    .trim()
  for (const [from, to] of joins) text = text.replace(from, to)
  return text
}

function spoken(token: string): number | undefined {
  const ordinal = /^(\d{1,2})ا?م$/.exec(token)
  if (ordinal) return Number(ordinal[1])
  if (Object.hasOwn(numbers, token)) return numbers[token]
  const stem = token.replace(/ا?م$/, '')
  return stem !== token && Object.hasOwn(numbers, stem) ? numbers[stem] : undefined
}

/** Spoken numbers and ordinals as digits: «بیست و پنجم» is 25, «دوم» is 2. */
function digits(text: string): string {
  const tokens = text.split(' ')
  const out: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const value = spoken(tokens[i]!)
    if (value === undefined) {
      out.push(tokens[i]!)
      continue
    }
    const unit = tokens[i + 1] === words.and ? spoken(tokens[i + 2] ?? '') : undefined
    const joined = value >= 20 && value % 10 === 0 && unit !== undefined && unit > 0 && unit < 10
    if (joined && tokens[i + 3] !== words.minute) {
      out.push(String(value + unit))
      i += 2
    } else out.push(String(value))
  }
  return out.join(' ')
}

/** The form every rule reads: folded, with numbers as digits. */
export const read = (message: string) => digits(fold(message))

function clock(text: string, bare: boolean) {
  const pattern =
    /(?:^| )(?:(ساعت|به) )?(\d{1,2})(?::(\d{1,2}))?(?: و (نیم|ربع|1 ربع|\d{1,2}(?= دقیقه)))?(?: دقیقه)?(?: (صبح|ظهر|عصر|بعدازظهر|شب|غروب))?(?= |$)/g
  for (const match of text.trim().matchAll(pattern)) {
    const [whole, lead, hour, colon, extra, tail] = match
    if (!lead && !colon && !extra && !tail && !(bare && whole.trim() === text.trim())) continue
    const part = extra === words.half ? 30 : /^\d+$/.test(extra ?? '') ? Number(extra) : 15
    return { hour: Number(hour), minute: colon ? Number(colon) : extra ? part : 0 }
  }
  return undefined
}

function when(segment: string, today: string, bare: boolean): When {
  const base = asLocalDate(today)
  let text = spaced(segment)
  const has = (word: string) => text.includes(spaced(word))
  let date = ''
  let week = ''
  let weekday = -1
  const explicit = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(text)
  const named = monthDate.exec(text)
  const later = / (\d{1,2}) روز (?:دیگه|دیگر|بعد) /.exec(text)
  if (explicit) {
    date = asLocalDate(explicit[1] + '-' + pad(explicit[2]!) + '-' + pad(explicit[3]!))
    text = text.replace(explicit[0], ' ')
  } else if (named) {
    const tail = '-' + pad(months.indexOf(named[2]!) + 1) + '-' + pad(named[1]!)
    const year = Number(named[3] ?? today.slice(0, 4))
    date = asLocalDate(year + tail)
    if (!named[3] && date < base) date = asLocalDate(year + 1 + tail)
    text = text.replace(named[0], ' ')
  } else if (later) {
    date = addLocalDays(base, Number(later[1]))
    text = text.replace(later[0], ' ')
  } else if (has(words.after)) date = addLocalDays(base, 2)
  else if (has(words.tomorrow)) date = addLocalDays(base, 1)
  else if (has(words.today) || has(words.tonight)) date = base
  else {
    weekday = weekdays.findIndex((day) => has(day))
    const now = jalaliWeekday(base)
    if (weekday >= 0)
      date = addLocalDays(
        base,
        has(words.nextWeek) ? 7 - now + weekday : (weekday - now + 7) % 7 || 7,
      )
    else if (has(words.nextWeek)) week = addLocalDays(base, 7 - now)
  }
  const said = weekdays.findIndex((name) => has(name))
  if (weekday < 0 && date && said >= 0 && jalaliWeekday(asLocalDate(date)) !== said)
    throw Error(copy.wrongDay)
  const late = / (عصر|بعدازظهر|شب|غروب|امشب) /.test(text)
  const period = late ? 'pm' : has(words.am) ? 'am' : ''
  const found = clock(text, bare)
  let time = ''
  if (found) {
    let { hour } = found
    const afternoon = late || (!period && hour >= 1 && hour <= 6)
    if (afternoon && hour < 12) hour += 12
    time = asLocalTime(pad(hour) + ':' + pad(found.minute))
  }
  return { date, time, period, weekday, week }
}

function run(tokens: readonly string[], start: number) {
  let end = start
  while (
    end < tokens.length &&
    end < start + 4 &&
    !stopSet.has(tokens[end]!) &&
    !/\d/.test(tokens[end]!)
  )
    end++
  return end
}

/** The customer a sentence names, and the sentence without that name. */
function customer(tokens: readonly string[]) {
  const cut = (from: number, start: number, end: number, named: boolean) => ({
    person: tokens.slice(start, end).join(' '),
    named,
    rest: [...tokens.slice(0, from), ...tokens.slice(end)],
  })
  for (let i = 0; i < tokens.length; i++) {
    if (!/^(خانم|اقای|اقا|مشتری|بیمار|مراجع)$/.test(tokens[i]!)) continue
    if (tokens[i + 1] === words.doctor) continue
    const end = run(tokens, i + 1)
    if (end > i + 1) return cut(i, i + 1, end, true)
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== words.appointment && tokens[i] !== words.for) continue
    const end = run(tokens, i + 1)
    if (end > i + 1) return cut(i + 1, i + 1, end, false)
  }
  const find = tokens.findIndex(
    (token, i) => /^(را|رو)$/.test(token) && /^(پیدا|جستجو|بگرد)$/.test(tokens[i + 1] ?? ''),
  )
  let start = find
  while (start > 0 && start > find - 4 && run(tokens, start - 1) > start - 1) start--
  if (find > 0 && start < find) return cut(start, start, find, false)
  return { person: '', named: false, rest: [...tokens] }
}

function detect(text: string): Tool | undefined {
  const has = (pattern: RegExp) => pattern.test(spaced(text))
  const slot = has(/ (نوبت|نوبتش|وقت|وقتش) /)
  if (has(/ (جابجا|جابجاش|منتقل|انتقال|موکول|ببر|ببرش|بنداز|بندازش) /)) return 'move'
  if (slot && has(/ (تغییر|عوض) /)) return 'move'
  // «نوبتِ … رو بده به دکتر …» and «نوبتِ … رو از شنبه بذار یکشنبه» move one that exists.
  if (has(/ نوبت (.+ )?(را|رو) (.+ )?بده به /)) return 'move'
  if (has(/ نوبت (.+ )?(را|رو) از .+ (به|بده|بذار|بگذار) /)) return 'move'
  if (
    has(/ رزرو /) ||
    has(/ نوبت (.+ )?(بزن|بده|بگیر|ثبت|بگذار|بذار|بنویس|میخوام|میخواهم|میخواد|میخواهد) /) ||
    has(/ وقت (.+ )?(بزن|بگیر|بده|بذار) /)
  )
    return 'book'
  if (
    has(/ (خالی|خالیه|ازاد) /) ||
    has(/ وقت (داره|دارد|دارن|دارند|هست) /) ||
    has(/ چه (وقتی|ساعتی|ساعتهایی|روزی|روزهایی|وقتهایی) /) ||
    has(/ کی وقت /)
  )
    return 'slots'
  if (has(/ (جستجو|پیدا|بگرد|مشتری|بیمار|خانم|اقای|اقا) /) || /^[\d\s-]{4,}$/.test(text))
    return 'search'
  return slot ? 'book' : undefined
}

export function parse(message: string, today: string) {
  const plain = fold(message)
  const text = digits(plain)
  if (/ (لغو|لغوش|حذف|حذفش|کنسل|کنسلش) /.test(spaced(text))) throw Error(copy.noChange)
  // A titled name is not a command: «خانم آزاد» asks for nobody's free time.
  const titled = customer(text.split(' '))
  const tool = titled.named ? (detect(titled.rest.join(' ')) ?? 'search') : detect(text)
  const split =
    tool === 'move'
      ? /(?:^| )از (.+?) (?=(?:به|ببر|ببرش|بنداز|بندازش|منتقل|جابجا|جابجاش|انتقال|موکول|تغییر|عوض|بده|بذار|بگذار)(?: |$))/.exec(
          text,
        )
      : null
  const target = split ? text.replace(split[0], ' ').trim() : text
  const to = when(target, today, true)
  const from = split
    ? when(split[1]!, today, true)
    : { date: '', time: '', period: '', weekday: -1, week: '' }
  const who = customer(target.split(' '))
  const mobile = /^[\d\s-]{4,}$/.test(text)
    ? text.replace(/\D/g, '')
    : text.replace(/[\s-]/g, '').match(/09\d{9}/)?.[0]
  const at = who.rest.indexOf(words.doctor)
  const pick = /^(?:گزینه )?([1-9])$/.exec(text)
  return {
    text: plain,
    tool,
    date: to.date,
    time: to.time,
    period: to.period,
    week: to.week,
    person: mobile ?? who.person,
    named: Boolean(mobile) || who.named,
    /** The words after «دکتر», and whether the title was said at all. */
    doctor: at < 0 ? '' : who.rest.slice(at + 1, run(who.rest, at + 1)).join(' '),
    saidDoctor: at >= 0,
    /** The sentence without the customer's name, for naming a doctor or a service. */
    rest: who.rest.join(' '),
    /** For a move: what the sentence says about the appointment being moved. */
    from: {
      date: from.weekday >= 0 ? '' : from.date,
      time: from.time,
      weekday: from.weekday,
      /** The words between «از» and «به», which may name its doctor or service. */
      text: split?.[1] ?? '',
    },
    first: / (اولین|نزدیکترین|زودترین) /.test(spaced(text)),
    choice: pick ? Number(pick[1]) : 0,
    /** A bare number: an option on most prompts, and an hour where times are offered. */
    bare: Boolean(pick) && !/^گزینه |(اول|ی|م)$/.test(plain),
  }
}

/** The items a sentence names best. A full name beats a part of one. */
export function matches<T extends { name: string }>(text: string, items: readonly T[]): T[] {
  const said = new Set(read(text).split(' '))
  let best = 0
  let out: T[] = []
  for (const item of items) {
    const tokens = read(item.name)
      .split(' ')
      .filter((token) => token.length > 1 && !stopSet.has(token))
    const hits = tokens.filter((token) => said.has(token)).length
    if (!hits) continue
    const score = hits === tokens.length ? 100 + hits : hits
    if (score > best) out = []
    if (score >= best) out.push(item)
    best = Math.max(best, score)
  }
  return out
}

/** The one item a sentence names, or nothing when it names none or several. */
export function identify<T extends { name: string }>(text: string, items: readonly T[]) {
  const found = matches(text, items)
  return found.length === 1 ? found[0] : undefined
}
