import { describe, it, expect } from 'vitest'
import { asLocalDate } from '@/core/localization'
import { calendarAllows, calendarInput } from '../lib/calendar'

describe('service calendar', () => {
  const fixed = { kind: 'monthly', from: 31, to: 31, start: '08:00', end: '13:00', dates: [] }
  const day = asLocalDate('1405-07-30')
  const raw = JSON.stringify(fixed)
  it('keeps ordinary services open to the existing slot rules', () => {
    expect(calendarAllows(null, day, '07:00', 30)).toBe(true)
  })
  it('clamps to the last day and includes only sessions that fit', () => {
    expect(calendarAllows(raw, day, '12:30', 30)).toBe(true)
    expect(calendarAllows(raw, day, '12:31', 30)).toBe(false)
    expect(calendarAllows(raw, day, '07:59', 30)).toBe(false)
    expect(calendarAllows(raw, asLocalDate('1405-07-29'), '08:00', 30)).toBe(false)
  })
  it('uses date-specific hours when present', () => {
    const schedule = JSON.stringify({
      ...fixed,
      kind: 'dates',
      dates: [day],
      overrides: { [day]: { start: '14:00', end: '15:00' } },
    })
    expect(calendarAllows(schedule, day, '14:00', 60)).toBe(true)
    expect(calendarAllows(schedule, day, '10:00', 30)).toBe(false)
  })
  it('accepts only explicit dates in custom mode', () => {
    const dates = JSON.stringify({ ...fixed, kind: 'dates', dates: [day] })
    expect(calendarAllows(dates, day, '11:00', 45)).toBe(true)
    expect(calendarAllows(dates, asLocalDate('1405-08-30'), '11:00', 45)).toBe(false)
    expect(() => calendarInput(JSON.stringify({ ...fixed, kind: 'dates' }))).toThrow()
  })
})
