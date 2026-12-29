/**
 * The chat box's own rules: what a stored question is made of, how long it may
 * be, and who may do what to it. Pure, so the panel, the public action and the
 * tests read one statement of each.
 */

import { normalizeDigits } from '@/core/localization'

import { copy } from './catalog'
import { key, type Entry } from './search'

export const FaqStatus = {
  Pending: 'PENDING',
  Published: 'PUBLISHED',
  Rejected: 'REJECTED',
} as const
export type FaqStatus = (typeof FaqStatus)[keyof typeof FaqStatus]

/** The longest sentence a visitor may send, and the longest title or phrasing. */
export const QUESTION_MAX = 200
export const ANSWER_MAX = 1500
export const ALTERNATES_MAX = 10
/** How many published questions the chat box searches. */
export const FAQ_CAP = 500
/** How many unanswered questions a tenant keeps; past this only the counts move. */
export const MISSED_CAP = 200

/** A stored row's `question` column as its phrasings, the title first. */
export function phrasings(question: string): string[] {
  return question
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
}

export function entryOf(row: { id: string; question: string; answer: string }): Entry {
  return { id: row.id, phrasings: phrasings(row.question), answer: row.answer }
}

export interface Draft {
  /** The column as stored: the title, then one phrasing per line. */
  readonly question: string
  readonly answer: string
  readonly searchText: string
}

/** What a person typed into the form as the row to store, or the sentence saying why not. */
export function check(input: {
  readonly question: string
  readonly alternates: string
  readonly answer: string
}): Draft | string {
  const title = one(input.question)
  const answer = String(input.answer ?? '').trim()
  const searchText = key(title)
  if (searchText.length < 2 || answer.length < 2) return copy.short

  const seen = new Set([searchText])
  const lines: string[] = []
  for (const line of String(input.alternates ?? '').split('\n')) {
    const text = one(line)
    const folded = key(text)
    if (folded === '' || seen.has(folded)) continue
    seen.add(folded)
    lines.push(text)
  }
  const tooLong = [title, ...lines].some((line) => line.length > QUESTION_MAX)
  if (tooLong || lines.length > ALTERNATES_MAX || answer.length > ANSWER_MAX) return copy.long
  return { question: [title, ...lines].join('\n'), answer, searchText }
}

function one(text: string): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The fewest digits in a row that are a phone, an identity number or a card, and not a price or an hour. */
const PRIVATE_DIGITS = 8

/** A visitor's sentence as it may be kept: cut to length, and with no run of digits that could be a phone or an identity number. */
export function scrub(text: string): string {
  return one(text)
    .slice(0, QUESTION_MAX)
    .replace(/\p{Nd}[\p{Nd}\s-]*\p{Nd}/gu, (run) =>
      run.replace(/[^\p{Nd}]/gu, '').length >= PRIVATE_DIGITS ? '…' : run,
    )
}

/** A typed phone as stored: `''` for an empty field, `null` for one that is no phone. */
export function phoneOf(text: string): string | null {
  const digits = normalizeDigits(String(text ?? '')).replace(/[\s()-]/g, '')
  if (digits === '') return ''
  return /^\+?\d{4,14}$/.test(digits) ? digits : null
}

/**
 * Whether a person may change or delete a stored question.
 *
 * Someone who may publish may touch any row. Anyone else may touch only a row
 * they wrote, and only while it is not published: what the site already answers
 * with is the manager's to change.
 */
export function mayChange(
  row: { readonly status: string; readonly createdById: string | null },
  me: { readonly userId: string; readonly publisher: boolean },
): boolean {
  if (me.publisher) return true
  return row.createdById === me.userId && row.status !== FaqStatus.Published
}
