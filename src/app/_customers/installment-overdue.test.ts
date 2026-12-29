/**
 * The profile pages' overdue rule — the clinic's grace days are obeyed.
 */

import { describe, expect, it } from 'vitest'

import { installmentOverdueFrom, isPastDueWithGrace } from './installment-overdue'

const DAY_MS = 24 * 60 * 60 * 1000
const DUE = new Date('2026-10-01T20:30:00Z')

/** `days` after the due date (fractions allowed). */
function after(days: number): Date {
  return new Date(DUE.getTime() + days * DAY_MS)
}

describe('isPastDueWithGrace', () => {
  it('is overdue the moment the due date passes when the clinic gives no grace', () => {
    const stage = { standardDueAt: DUE, shownDueAt: DUE, graceDays: 0 }

    expect(isPastDueWithGrace({ ...stage, now: after(-0.5) })).toBe(false)
    expect(isPastDueWithGrace({ ...stage, now: DUE })).toBe(false)
    expect(isPastDueWithGrace({ ...stage, now: after(0.01) })).toBe(true)
  })

  it('waits out the grace days the manager set', () => {
    const stage = { standardDueAt: DUE, shownDueAt: DUE, graceDays: 5 }

    // Three days late with five days of grace: not overdue yet.
    expect(isPastDueWithGrace({ ...stage, now: after(3) })).toBe(false)
    expect(isPastDueWithGrace({ ...stage, now: after(5) })).toBe(false)
    expect(isPastDueWithGrace({ ...stage, now: after(5.01) })).toBe(true)
  })

  it('changes its answer when the setting changes, for the same stage and day', () => {
    const stage = { standardDueAt: DUE, shownDueAt: DUE, now: after(3) }

    expect(isPastDueWithGrace({ ...stage, graceDays: 0 })).toBe(true)
    expect(isPastDueWithGrace({ ...stage, graceDays: 2 })).toBe(true)
    expect(isPastDueWithGrace({ ...stage, graceDays: 7 })).toBe(false)
  })

  it('gives a due date the desk moved by hand no grace — it is a promise', () => {
    const promised = after(10)
    const stage = { standardDueAt: DUE, shownDueAt: promised, graceDays: 5 }

    expect(installmentOverdueFrom(stage)).toEqual(promised)
    expect(isPastDueWithGrace({ ...stage, now: after(9) })).toBe(false)
    expect(isPastDueWithGrace({ ...stage, now: after(10.5) })).toBe(true)
  })
})
