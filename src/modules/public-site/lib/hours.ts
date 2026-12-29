/**
 * The clinic's working hours, as the one line the public footer and the contact page
 * show.
 *
 * The line used to be a fixed sentence in the catalog — «شنبه تا پنجشنبه، ۹:۰۰ تا
 * ۱۸:۰۰» — for every clinic, whatever the «ساعات کاری» settings tab held. A manager
 * who closed Thursdays, or added an evening shift, still told visitors the catalog's
 * hours. The line is now built from the same `ClinicShift` rows the booking guard
 * reads, so the hours a visitor is told are the hours they can book.
 *
 * ## How the rows become a sentence
 *
 * 1. Each weekday's shifts are merged, so two rows that touch or overlap read as one
 *    stretch and a morning and an evening shift read as two.
 * 2. **Consecutive** weekdays with exactly the same hours are grouped: شنبه تا
 *    چهارشنبه. A day with no shift is closed; it is not listed and it ends a group.
 * 3. Each group is its days, then its hours; the groups are joined in week order.
 *
 * A clinic with no shift rows has not told the product its hours, and the catalog's
 * sentence is what is shown — as a fallback, and only then.
 */

import {
  asLocalTime,
  formatTime,
  minutesToTime,
  timeToMinutes,
  weekdayName,
} from '@/core/localization'
import { mergeRanges } from '@/modules/appointments'

import { PUBLIC_HOURS } from '../catalog'

/** One `ClinicShift` row, as far as the sentence reads it. */
export interface PublicShift {
  readonly weekday: number
  readonly startTime: string
  readonly endTime: string
}

/** The week in the clinic's own order — شنبه first. */
const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

/** Consecutive weekdays that share one set of hours. */
interface HoursGroup {
  readonly first: (typeof WEEK)[number]
  last: (typeof WEEK)[number]
  /** The hours, already rendered — also what two days are compared by. */
  readonly hours: string
}

/**
 * The working-hours line for a clinic's shifts, or `fallback` when it has none.
 *
 * @param shifts every shift row of one clinic, in any order.
 * @param fallback the catalog's sentence, shown only when no usable shift exists.
 */
export function publicHoursText(shifts: readonly PublicShift[], fallback: string): string {
  const groups: HoursGroup[] = []

  for (const weekday of WEEK) {
    const hours = hoursOfDay(shifts.filter((shift) => shift.weekday === weekday))
    if (hours === null) continue

    const previous = groups[groups.length - 1]
    if (previous !== undefined && previous.last === weekday - 1 && previous.hours === hours) {
      previous.last = weekday
    } else {
      groups.push({ first: weekday, last: weekday, hours })
    }
  }

  if (groups.length === 0) return fallback
  return groups
    .map((group) => `${daysOf(group)}${PUBLIC_HOURS.daysThenHours}${group.hours}`)
    .join(PUBLIC_HOURS.betweenGroups)
}

/** One day's merged hours as text, or `null` for a day with no usable shift. */
function hoursOfDay(shifts: readonly PublicShift[]): string | null {
  const merged = mergeRanges(
    shifts.map((shift) => ({
      start: timeToMinutes(asLocalTime(shift.startTime)),
      end: timeToMinutes(asLocalTime(shift.endTime)),
    })),
  )
  if (merged.length === 0) return null
  return merged
    .map(
      (range) =>
        `${formatTime(minutesToTime(range.start))} ${PUBLIC_HOURS.to} ${formatTime(minutesToTime(range.end))}`,
    )
    .join(PUBLIC_HOURS.betweenShifts)
}

/** A group's days: one name, two names joined, or the first and last of a longer run. */
function daysOf(group: HoursGroup): string {
  const first = weekdayName(group.first)
  if (group.last === group.first) return first
  const last = weekdayName(group.last)
  return group.last === group.first + 1
    ? `${first} ${PUBLIC_HOURS.and} ${last}`
    : `${first} ${PUBLIC_HOURS.to} ${last}`
}
