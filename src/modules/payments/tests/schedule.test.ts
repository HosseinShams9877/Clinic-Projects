import { describe, expect, it } from 'vitest'
import { asLocalDate, asLocalTime, toUtcInstant } from '@/core/localization'
import {
  advanceInstallmentSchedule,
  editInstallmentStage,
  installmentSchedule,
  type PlanRecord,
} from '../lib/schedule'

const plan: PlanRecord = {
  paidAmount: 0n,
  amount: 5_000_000n,
  totalPlanAmount: 20_000_000n,
  totalPlanCount: 4,
  dueAt: toUtcInstant(asLocalDate('1405-07-03'), asLocalTime('00:00')),
  intervalMonths: 2,
  note: 'existing note',
}
function pay(row: PlanRecord, payment: bigint): PlanRecord {
  const paidAmount = row.paidAmount + payment
  return { ...row, paidAmount, note: advanceInstallmentSchedule(row, paidAmount) }
}
describe('anchored recurring installments', () => {
  it.each([
    [15_000_000n, [5_000_000n]],
    [12_000_000n, [5_000_000n, 3_000_000n]],
  ] as const)(
    'restores the usual amount after an enlarged stage of %s rial',
    (amount, expected) => {
      const note = editInstallmentStage(plan, 0, amount, '1405-07-05')
      expect(note).toBeTruthy()
      const edited = { ...plan, note }
      const settled = pay(edited, amount)
      const rows = installmentSchedule(settled)
      expect(rows.map((row) => row.amount)).toEqual(expected)
      expect(rows[0]?.day).toBe('1405-09-03')
      expect(settled.note).toContain('existing note')
    },
  )
  it('keeps an edited due date on a partially paid stage and leaves later dates anchored', () => {
    const edited = { ...plan, note: editInstallmentStage(plan, 0, 12_000_000n, '1405-07-05') }
    const partial = pay(edited, 4_000_000n)
    expect(installmentSchedule(partial)[0]).toMatchObject({
      index: 0,
      amount: 8_000_000n,
      day: '1405-07-05',
    })
    const settled = pay(partial, 8_000_000n)
    expect(installmentSchedule(settled).map(({ day, amount }) => [day, amount])).toEqual([
      ['1405-09-03', 5_000_000n],
      ['1405-11-03', 3_000_000n],
    ])
  })
  it('edits a future stage while preserving preceding and following due dates', () => {
    const edited = { ...plan, note: editInstallmentStage(plan, 1, 5_000_000n, '1405-09-05') }
    expect(installmentSchedule(edited).map((row) => row.day)).toEqual([
      '1405-07-03',
      '1405-09-05',
      '1405-11-03',
      '1406-01-03',
    ])
    expect(editInstallmentStage(plan, 1, 16_000_000n, '1405-09-05')).toBeNull()
  })
})
