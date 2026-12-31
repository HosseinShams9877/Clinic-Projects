import { describe, expect, it } from 'vitest'
import {
  inView,
  insideRange,
  matchesLedgerState,
  presentation,
} from '@/app/_operation-views/catalog'
import { ledgerText, type Row } from './catalog'

describe('V26 operation views', () => {
  it('uses the same visible ledger columns for claims and bills', () => {
    expect(presentation.receivables.views[0]?.columns.map((column) => column.key)).toEqual([
      'party',
      'title',
      'amount',
      'remainingAmount',
      'due',
      'method',
      'status',
    ])
    expect(presentation.receivables.views[0]?.columns).toEqual(
      presentation.payables.views[0]?.columns,
    )
  })

  it('separates late, upcoming and settled amounts while keeping history in all', () => {
    const today = '1405-07-10'
    const part = (status: string, due: string): Row => ({
      ref: 'part',
      kind: 'part',
      data: { status, due },
    })
    expect(matchesLedgerState(part(ledgerText.pending, '1405-07-09'), 'late', today)).toBe(true)
    expect(matchesLedgerState(part(ledgerText.partial, today), 'pending', today)).toBe(true)
    expect(matchesLedgerState(part(ledgerText.done, today), 'paid', today)).toBe(true)
    expect(matchesLedgerState(part(ledgerText.rescheduled, today), 'late', today)).toBe(false)
    expect(matchesLedgerState(part(ledgerText.rescheduled, today), 'all', today)).toBe(true)
  })

  it('includes the end of a seven-day window and keeps explicit dates exact', () => {
    expect(insideRange('1405-08-04', 'week', '1405-07-28')).toBe(true)
    expect(insideRange('1405-08-05', 'week', '1405-07-28')).toBe(false)
    expect(insideRange('1405-08-02', '1405-08-03', '1405-07-28')).toBe(false)
    expect(insideRange('1405-08-03', '1405-08-03', '1405-07-28')).toBe(true)
  })

  it('keeps articles and scheduled recipients reachable through their own views', () => {
    const article = { ref: 'a', kind: 'content', data: { type: 'مقاله' } }
    expect(inView(article, 'content', 'content')).toBe(false)
    expect(inView(article, 'article', 'content')).toBe(true)
    expect(
      inView({ ref: 'r', kind: 'recipient', data: { sendAt: '1' } }, 'queue', 'recipient'),
    ).toBe(true)
    expect(inView({ ref: 'r', kind: 'recipient', data: {} }, 'queue', 'recipient')).toBe(false)
  })
})
