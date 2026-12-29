/**
 * The day grid's cell arithmetic — which minutes a column's cell spans, and which rows
 * it draws.
 *
 * Kept out of `day-grid.tsx` so it is plain TypeScript with no React in it: the grid
 * is a client component, and the rules below are the part of it a test can state.
 *
 * ## What the rules are for
 *
 * The step a day is cut into is a *setting* — the clinic's «مدت هر نوبت», or a
 * doctor's own range step — and it can change after appointments were booked under
 * the old one. A grid that only looked for a row at each slot's own start minute
 * dropped every booking that no longer sat on the new step. So:
 *
 * 1. **A row is looked up first.** Every row that starts inside a cell's span is
 *    drawn in that cell, on the step or off it.
 * 2. **A slot an earlier row is still running through is not free.** A ۶۰-minute
 *    session at ۱۰:۰۰ reaches into the ۱۰:۳۰ slot; that slot shows the session
 *    carrying on, not a «+».
 */

import { asLocalTime, timeToMinutes } from '@/core/localization'
import type { AppointmentRow, DoctorDayWindow } from '@/modules/appointments'

/** A range's own step, or the clinic's configured slot length when it carries none. */
export function stepOf(slotMinutes: number, fallbackStep: number): number {
  return slotMinutes >= 1 ? slotMinutes : fallbackStep
}

/**
 * The cell a doctor's column draws at one axis minute, as the minutes it spans.
 *
 * - Outside every working range the cell is that minute alone.
 * - Inside a range, the cell is the whole slot — `[start, start + step)`, cut at the
 *   range's end — and only the minute a slot *starts* on draws it. A minute inside a
 *   slot answers `null`: the slot's own cell, a few rows up, already spans it.
 */
export function cellAt(
  window: DoctorDayWindow | null,
  minute: number,
  fallbackStep: number,
): { readonly start: number; readonly end: number } | null {
  const range = window?.ranges.find((r) => minute >= r.startMinute && minute < r.endMinute)
  if (range === undefined) return { start: minute, end: minute + 1 }
  const step = stepOf(range.slotMinutes, fallbackStep)
  if ((minute - range.startMinute) % step !== 0) return null
  return { start: minute, end: Math.min(minute + step, range.endMinute) }
}

/**
 * Every row of a doctor that starts inside `[start, end)`, in start order.
 *
 * This is what keeps a booking on the grid after the clinic changes its slot length:
 * a session booked at ۱۰:۰۰ under thirty-minute slots starts *inside* the ۰۹:۴۵ slot
 * once the step is forty-five, and it is drawn there rather than dropped.
 */
export function rowsStartingIn(
  rows: readonly AppointmentRow[],
  doctorId: string,
  start: number,
  end: number,
): readonly AppointmentRow[] {
  return rows
    .filter((row) => {
      if (row.doctorId !== doctorId) return false
      const at = timeToMinutes(asLocalTime(row.localTime))
      return at >= start && at < end
    })
    .sort((a, b) => a.localTime.localeCompare(b.localTime))
}

/**
 * The row of a doctor that began before `minute` and is still running at it.
 *
 * A slot such a row reaches into is not free, even though nothing starts in it.
 */
export function rowCoveringMinute(
  rows: readonly AppointmentRow[],
  doctorId: string,
  minute: number,
): AppointmentRow | null {
  return (
    rows.find((row) => {
      if (row.doctorId !== doctorId) return false
      const at = timeToMinutes(asLocalTime(row.localTime))
      return at < minute && at + row.durationMinutes > minute
    }) ?? null
  )
}

/**
 * The minutes the grid's time column lists, ascending.
 *
 * Every slot start of every doctor's ranges, at each range's own step, plus the start
 * of every row — so a row that sits outside the working ranges, or off the step,
 * still has a line of its own to be read against.
 */
export function axisMinutes(
  windows: readonly DoctorDayWindow[],
  rows: readonly AppointmentRow[],
  fallbackStep: number,
): readonly number[] {
  const set = new Set<number>()

  for (const window of windows) {
    for (const range of window.ranges) {
      const step = stepOf(range.slotMinutes, fallbackStep)
      for (let minute = range.startMinute; minute < range.endMinute; minute += step) {
        set.add(minute)
      }
    }
  }
  for (const row of rows) set.add(timeToMinutes(asLocalTime(row.localTime)))
  return [...set].sort((a, b) => a - b)
}
