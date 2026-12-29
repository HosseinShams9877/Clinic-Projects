/**
 * The public working-hours line is the clinic's own «ساعات کاری» rows.
 */

import { describe, expect, it } from 'vitest'

import { weekdayName } from '@/core/localization'

import { publicHoursText, type PublicShift } from '../lib/hours'

/**
 * The weekday names as the localization catalog spells them (۰ is شنبه). Read from
 * the catalog rather than retyped, because its spelling carries a zero-width
 * non-joiner («پنج‌شنبه») a retyped literal would silently differ from.
 */
const [SAT, SUN, MON, TUE, WED, THU, FRI] = ([0, 1, 2, 3, 4, 5, 6] as const).map(weekdayName)

const FALLBACK = 'شنبه تا پنجشنبه، ۹:۰۰ تا ۱۸:۰۰'

/** The same hours on each of the weekdays named (۰ is شنبه). */
function onDays(weekdays: readonly number[], startTime: string, endTime: string): PublicShift[] {
  return weekdays.map((weekday) => ({ weekday, startTime, endTime }))
}

describe('publicHoursText', () => {
  it('shows the catalog sentence only for a clinic with no shift rows', () => {
    expect(publicHoursText([], FALLBACK)).toBe(FALLBACK)
  })

  it('groups a run of consecutive days with the same hours', () => {
    expect(publicHoursText(onDays([0, 1, 2, 3, 4, 5], '09:00', '18:00'), FALLBACK)).toBe(
      `${SAT} تا ${THU}، ۰۹:۰۰ تا ۱۸:۰۰`,
    )
  })

  it('follows the settings: a different closing time is a different sentence', () => {
    expect(publicHoursText(onDays([0, 1, 2, 3, 4, 5], '10:00', '20:30'), FALLBACK)).toBe(
      `${SAT} تا ${THU}، ۱۰:۰۰ تا ۲۰:۳۰`,
    )
  })

  it('starts a new group when the hours change, in week order', () => {
    const shifts = [...onDays([5], '09:00', '13:00'), ...onDays([0, 1, 2, 3, 4], '09:00', '18:00')]

    expect(publicHoursText(shifts, FALLBACK)).toBe(
      `${SAT} تا ${WED}، ۰۹:۰۰ تا ۱۸:۰۰؛ ${THU}، ۰۹:۰۰ تا ۱۳:۰۰`,
    )
  })

  it('lists both shifts of a day that has a morning and an evening one', () => {
    const shifts = [...onDays([0, 1, 2], '16:00', '20:00'), ...onDays([0, 1, 2], '09:00', '13:00')]

    expect(publicHoursText(shifts, FALLBACK)).toBe(
      `${SAT} تا ${MON}، ۰۹:۰۰ تا ۱۳:۰۰ و ۱۶:۰۰ تا ۲۰:۰۰`,
    )
  })

  it('reads two shifts that touch as one stretch', () => {
    const shifts = [...onDays([0], '09:00', '13:00'), ...onDays([0], '13:00', '18:00')]

    expect(publicHoursText(shifts, FALLBACK)).toBe(`${SAT}، ۰۹:۰۰ تا ۱۸:۰۰`)
  })

  it('does not join days across a closed day, even with the same hours', () => {
    // The third day of the week is closed, so the days either side are two groups of two.
    expect(publicHoursText(onDays([0, 1, 3, 4], '09:00', '17:00'), FALLBACK)).toBe(
      `${SAT} و ${SUN}، ۰۹:۰۰ تا ۱۷:۰۰؛ ${TUE} و ${WED}، ۰۹:۰۰ تا ۱۷:۰۰`,
    )
  })

  it('names a single open day alone', () => {
    expect(publicHoursText(onDays([6], '10:00', '14:00'), FALLBACK)).toBe(`${FRI}، ۱۰:۰۰ تا ۱۴:۰۰`)
  })

  it('falls back when every row is unusable — an end that is not after its start', () => {
    expect(publicHoursText(onDays([0, 1], '18:00', '09:00'), FALLBACK)).toBe(FALLBACK)
  })
})
