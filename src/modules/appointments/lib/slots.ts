/**
 * Slot generation — the answer to "what times can this doctor be booked on this day".
 * (Same header as before; the change is the slot length.)
 */

import {
  addLocalDays,
  asLocalTime,
  jalaliWeekday,
  minutesToTime,
  timeToMinutes,
  type LocalDate,
  type LocalTime,
} from '@/core/localization'

import type { BookingSettings } from './settings'

/** The facts slot generation needs for one doctor on one day. */
export interface SlotDay {
  readonly doctorId: string
  readonly localDate: LocalDate
  readonly shift: { readonly startTime: string; readonly endTime: string } | null
  readonly hours: { readonly startTime: string; readonly endTime: string } | null
  /** The service's duration, which is the *booking*'s length. */
  readonly durationMinutes: number
  /**
   * The doctor's own slot step for this weekday, when they have one.
   *
   * `null` is the default: the slot step is the service's own duration, which is the
   * pre-override behaviour. A number is the doctor's own range step, which replaces
   * the service's duration as the *step* — a 30-minute step offers slots every 30
   * minutes, and a 60-minute service booked against a 30-minute step is a booking
   * the desk confirms as shorter.
   */
  readonly slotMinutes: number | null
  readonly blocks: readonly Range[]
  readonly isHoliday: boolean
}

/** A half-open `[start, end)` range of minutes. */
export interface Range {
  readonly start: number
  readonly end: number
}

/** A generated slot: the time it starts, and the minutes it holds. */
export interface Slot {
  readonly time: LocalTime
  readonly durationMinutes: number
  readonly available: boolean
}

/** Minutes since midnight for a stored time string. */
function minutes(value: string): number {
  return timeToMinutes(asLocalTime(value))
}

/** The intersection of the clinic's shift and the doctor's hours. */
export function workingRange(day: Pick<SlotDay, 'shift' | 'hours'>): Range | null {
  if (day.shift === null || day.hours === null) return null
  const start = Math.max(minutes(day.shift.startTime), minutes(day.hours.startTime))
  const end = Math.min(minutes(day.shift.endTime), minutes(day.hours.endTime))
  return end > start ? { start, end } : null
}

/** Whether a `[start, end)` range is covered by any block. */
function isCovered(slot: Range, blocks: readonly Range[]): boolean {
  return blocks.some((block) => block.start <= slot.start && block.end >= slot.end)
}

/**
 * The slots for one day.
 *
 * The step is the doctor's own `slotMinutes` when they have one, and the service's
 * duration otherwise — the same rule the pre-override product used. The step is what
 * changes; the *end* of each slot is `start + step`, and a service longer than the
 * step is a service the booking dialog confirms as shorter (the dialog's own
 * `SHORTEN_POPUP`), not a service that quietly overruns its own slot.
 */
export function generateSlots(day: SlotDay, settings: BookingSettings): readonly Slot[] {
  if (!day.isHoliday || settings.bookingOnHolidays) {
    const range = workingRange(day)
    if (range !== null) {
      return slotsInRange(range, day)
    }
  }
  return []
}

/**
 * The slots of one working range, cut to the doctor's step.
 *
 * The step is `day.slotMinutes ?? day.durationMinutes`. The last slot is the one
 * whose *step* does not overrun `range.end`, so a range that ends mid-step drops
 * the partial step rather than offering a slot that runs past the doctor's day.
 */
function slotsInRange(range: Range, day: SlotDay): Slot[] {
  const step = day.slotMinutes ?? day.durationMinutes
  const slots: Slot[] = []
  let cursor = range.start
  while (cursor + step <= range.end) {
    const slot: Range = { start: cursor, end: cursor + step }
    slots.push({
      time: minutesToTime(cursor),
      durationMinutes: step,
      available: !isCovered(slot, day.blocks),
    })
    cursor += step
  }
  return slots
}

/* ── Ranges: the arithmetic every slot surface shares ─────────────────────── */

/** A working range and the step its start times are cut to. */
export interface SteppedRange extends Range {
  /** The distance between two offered start times, in minutes. */
  readonly step: number
}

/** Whether two half-open ranges share at least one minute. */
export function rangesOverlap(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end
}

/** A stored `HH:mm` pair as a half-open minute range. */
export function rangeOf(row: { readonly startTime: string; readonly endTime: string }): Range {
  return { start: minutes(row.startTime), end: minutes(row.endTime) }
}

/**
 * The union of a set of ranges, as disjoint ranges in start order.
 *
 * Two shifts that touch — ۹ تا ۱۳ and ۱۳ تا ۱۷ — are one range, because a session
 * that starts in the first and ends in the second never leaves the clinic's hours.
 * An empty or inverted range contributes nothing.
 */
export function mergeRanges(ranges: readonly Range[]): readonly Range[] {
  const ordered = ranges
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start)
  const merged: Range[] = []
  for (const range of ordered) {
    const last = merged[merged.length - 1]
    if (last !== undefined && range.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, range.end) }
    } else {
      merged.push({ start: range.start, end: range.end })
    }
  }
  return merged
}

/**
 * The parts of one doctor window that fall inside the clinic's shifts.
 *
 * Every shift of the weekday counts: the clinic's hours are the union of its shifts,
 * and a doctor who works ۹ تا ۲۰ in a clinic open ۹ تا ۱۳ and ۱۶ تا ۲۰ has two
 * bookable parts with the afternoon break absent between them.
 */
export function insideShifts(shifts: readonly Range[], window: Range): readonly Range[] {
  const parts: Range[] = []
  for (const shift of mergeRanges(shifts)) {
    const start = Math.max(shift.start, window.start)
    const end = Math.min(shift.end, window.end)
    if (end > start) parts.push({ start, end })
  }
  return parts
}

/**
 * The start minutes a booking of `durationMinutes` can still take.
 *
 * One walk, used by every surface that offers a time, so the staff popup, the public
 * wizard and the customer panel cannot disagree with the booking guard:
 *
 * 1. The candidates are each range's start stepped by the range's own step.
 * 2. A candidate is kept only when the whole booking fits before the range ends.
 * 3. A candidate is dropped when **any** busy range overlaps `[start, start +
 *    duration)` — a booking, a closed hour, a longer session that began earlier.
 *
 * `durationMinutes` is the service's length; `null` is a caller that has no service
 * yet, and then the booking is taken to be one step long.
 */
export function freeStarts(args: {
  readonly ranges: readonly SteppedRange[]
  readonly busy: readonly Range[]
  readonly durationMinutes: number | null
}): readonly number[] {
  const starts = new Set<number>()
  for (const range of args.ranges) {
    if (!Number.isFinite(range.step) || range.step < 1) continue
    const length = args.durationMinutes ?? range.step
    for (let start = range.start; start + length <= range.end; start += range.step) {
      const candidate: Range = { start, end: start + length }
      if (!args.busy.some((held) => rangesOverlap(held, candidate))) starts.add(start)
    }
  }
  return [...starts].sort((a, b) => a - b)
}

/** The blocks covering `localDate` for this doctor, as minute ranges. */
export function blockRanges(
  rows: ReadonlyArray<{
    readonly localTime: string
    readonly durationMinutes: number
  }>,
): readonly Range[] {
  return rows.map((row) => ({
    start: minutes(row.localTime),
    end: minutes(row.localTime) + row.durationMinutes,
  }))
}

/** One day's skeleton. */
export interface DaySkeleton {
  readonly doctorId: string
  readonly localDate: LocalDate
  readonly weekday: number
}

/** Every day in `[start, end]` as a slot-day skeleton, in order. */
export function daySkeletons(start: LocalDate, end: LocalDate, doctorId: string): readonly DaySkeleton[] {
  const days: DaySkeleton[] = []
  let cursor: LocalDate = start
  for (;;) {
    days.push({ doctorId, localDate: cursor, weekday: jalaliWeekday(cursor) })
    if (cursor === end) break
    cursor = addLocalDays(cursor, 1)
  }
  return days
}

/** The number of slots a day would have, for the DoD 2 invariant. */
export function expectedSlotCount(range: Range, durationMinutes: number): number {
  return Math.floor((range.end - range.start) / durationMinutes)
}