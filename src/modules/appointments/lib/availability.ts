/**
 * One doctor's bookable day — the single read behind every "is this time free".
 *
 * Four surfaces used to answer that question with four copies of the arithmetic: the
 * booking guard, the public wizard, the customer panel's reschedule form and the
 * staff popup. They disagreed in ways a clinic could see — a time the popup offered
 * and the booking refused, a holiday the panel ignored, a second shift nobody read.
 * This file is the one copy, and the rules are stated once:
 *
 * - **The clinic's hours are every shift of the weekday.** The shifts are merged, so
 *   a time is inside working hours when it is inside any of them.
 * - **The doctor's own ranges win.** `DoctorShiftRange` rows for the weekday replace
 *   the `DoctorWorkingHours` row, and each carries its own step; a doctor on the
 *   default week takes the clinic's configured slot length (`slotDurationMinutes`).
 * - **A holiday closes the day** unless the `BOOKING_ON_HOLIDAYS` toggle is on.
 * - **Busy is every live row.** A booking that is not cancelled or rescheduled and a
 *   closed hour that is still standing both hold their whole `[start, start +
 *   duration)`, and a new booking is refused when it overlaps any of them — not only
 *   when it starts at the same minute.
 */

import { AppointmentStatus } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import { jalaliWeekday, minutesToTime, type LocalDate, type LocalTime } from '@/core/localization'

import { clinicBooksHoliday, type BookingSettings } from './settings'
import {
  blockRanges,
  freeStarts,
  insideShifts,
  rangeOf,
  rangesOverlap,
  type Range,
  type SteppedRange,
} from './slots'

/** The statuses whose row no longer holds its time. */
export const RELEASED_STATUSES: readonly string[] = [
  AppointmentStatus.Cancelled,
  AppointmentStatus.Rescheduled,
]

/** One doctor's day, as the facts a slot decision is made from. */
export interface DoctorDayAvailability {
  /** Whether the day is one of the clinic's holidays. */
  readonly isHoliday: boolean
  /**
   * Whether the day takes bookings at all: the doctor has at least one working range
   * inside the clinic's shifts, and the day is not a holiday the clinic keeps closed.
   */
  readonly open: boolean
  /** The doctor's working ranges, each inside the clinic's shifts, in start order. */
  readonly ranges: readonly SteppedRange[]
  /** Every live appointment and closed hour on the doctor's day. */
  readonly busy: readonly Range[]
}

/** What the read needs to find one doctor's day. */
export interface DoctorDayArgs {
  readonly tx: TransactionClient
  readonly tenantId: string
  /** `null` reads every clinic of the tenant, as the manager's own page does. */
  readonly clinicId: string | null
  readonly doctorId: string
  readonly localDate: LocalDate
  readonly settings: BookingSettings
  /** A row to leave out of the busy set — the appointment being moved or edited. */
  readonly excludeAppointmentId?: string
}

/** Reads one doctor's day: the working ranges, the holiday, and what is already held. */
export async function loadDoctorDayAvailability(
  args: DoctorDayArgs,
): Promise<DoctorDayAvailability> {
  const weekday = jalaliWeekday(args.localDate)
  const [shifts, workingHours, shiftRanges, held, holiday] = await Promise.all([
    args.tx.clinicShift.findMany({
      where: { tenantId: args.tenantId, clinicId: args.clinicId ?? undefined, weekday },
      select: { startTime: true, endTime: true },
    }),
    args.tx.doctorWorkingHours.findMany({
      where: { tenantId: args.tenantId, doctorId: args.doctorId, weekday },
      select: { startTime: true, endTime: true },
    }),
    args.tx.doctorShiftRange.findMany({
      where: { tenantId: args.tenantId, doctorId: args.doctorId, weekday },
      select: { startTime: true, endTime: true, slotMinutes: true },
    }),
    args.tx.appointment.findMany({
      where: {
        tenantId: args.tenantId,
        doctorId: args.doctorId,
        localDate: args.localDate,
        status: { notIn: [...RELEASED_STATUSES] },
        ...(args.excludeAppointmentId === undefined
          ? {}
          : { id: { not: args.excludeAppointmentId } }),
      },
      select: { localTime: true, durationMinutes: true },
    }),
    args.tx.holiday.findFirst({
      where: { tenantId: args.tenantId, localDate: args.localDate },
      select: { id: true },
    }),
  ])

  const ranges = doctorRanges({
    shifts: shifts.map(rangeOf),
    shiftRanges,
    workingHours,
    defaultStep: args.settings.slotDurationMinutes,
  })
  const isHoliday = holiday !== null

  return {
    isHoliday,
    open: ranges.length > 0 && clinicBooksHoliday(args.settings, isHoliday),
    ranges,
    busy: blockRanges(held),
  }
}

/**
 * A doctor's working ranges on one weekday, cut to the clinic's shifts.
 *
 * Pure, so the day grid's own read (`doctorWindowsOnDay`) and this file build a
 * doctor's day the same way. The override rows win when any exists; the default row
 * takes `defaultStep`, which is the clinic's configured slot length.
 */
export function doctorRanges(args: {
  readonly shifts: readonly Range[]
  readonly shiftRanges: ReadonlyArray<{
    readonly startTime: string
    readonly endTime: string
    readonly slotMinutes: number
  }>
  readonly workingHours: ReadonlyArray<{ readonly startTime: string; readonly endTime: string }>
  readonly defaultStep: number
}): readonly SteppedRange[] {
  const windows =
    args.shiftRanges.length > 0
      ? args.shiftRanges.map((row) => ({ window: rangeOf(row), step: row.slotMinutes }))
      : args.workingHours.map((row) => ({ window: rangeOf(row), step: args.defaultStep }))

  const ranges: SteppedRange[] = []
  for (const { window, step } of windows) {
    for (const part of insideShifts(args.shifts, window)) {
      ranges.push({ start: part.start, end: part.end, step })
    }
  }
  return ranges.sort((a, b) => a.start - b.start)
}

/** Whether a booking's whole length sits inside one of the day's working ranges. */
export function fitsWorkingRanges(day: DoctorDayAvailability, slot: Range): boolean {
  return day.ranges.some((range) => slot.start >= range.start && slot.end <= range.end)
}

/** Whether nothing live overlaps the booking's `[start, end)`. */
export function isUnheld(day: DoctorDayAvailability, slot: Range): boolean {
  return !day.busy.some((held) => rangesOverlap(held, slot))
}

/**
 * The start times a booking of `durationMinutes` can still take on the day.
 *
 * Empty on a day that is closed. `durationMinutes` is the service's length, or `null`
 * for a caller with no service yet — then each candidate is one step long.
 */
export function freeTimesOf(
  day: DoctorDayAvailability,
  durationMinutes: number | null,
): readonly LocalTime[] {
  if (!day.open) return []
  return freeStarts({ ranges: day.ranges, busy: day.busy, durationMinutes }).map((start) =>
    minutesToTime(start),
  )
}
