/**
 * The reads the three scheduling pages share, in one place.
 *
 * `02-architecture.md` §6 puts composition in `src/app/`, and the composition these
 * three pages have in common is not the grid — each page renders its own — but the
 * reads behind it: a day's rows, its doctors, and the options the booking popup
 * offers. Those are one transaction's worth of queries, and writing them once is what
 * keeps the reception desk and the manager's oversight page from drifting apart on
 * which doctors a day holds.
 */

import {
  asLocalTime,
  jalaliWeekday,
  minutesToTime,
  timeToMinutes,
  type LocalDate,
} from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import type { TransactionClient } from '@/core/db/scope'

import {
  clinicDay,
  doctorsOnDay,
  doctorWindowsOnDay,
  freeStarts,
  freeTimesOf,
  loadDoctorDayAvailability,
  readBookingSettings,
  slotMinutesByDoctor,
  unrecordedCartable,
  unrecordedOnDay,
  weekDays,
  type DoctorColumn,
  type DoctorDayWindow,
} from '@/modules/appointments'
import type { CustomerOption, ServiceOption } from './booking-dialog'
import { loadPopupOptions } from './options'

/** The views the reception page's tab bar offers, keyed as the search param is. */
export type AppointmentsView = 'day' | 'week' | 'cartable'

/** The search-param values the tab bar writes, in the tab bar's own order. */
export const VIEW_VALUES: readonly AppointmentsView[] = ['day', 'week', 'cartable']

/** The rows a day grid renders, as the module's own query answers them. */
export type DayRows = Awaited<ReturnType<typeof clinicDay>>

/** The columns a day grid renders, as the module's own query answers them. */
export type DayDoctors = Awaited<ReturnType<typeof doctorsOnDay>>

/**
 * A holiday on the day a grid shows, and whether the clinic still books it.
 *
 * `bookable` is the `BOOKING_ON_HOLIDAYS` toggle's answer for this day. When it is
 * `false` the day is closed: the grid offers no free cell, the popup no time, and the
 * booking guard would refuse one anyway — the three agree because they read the same
 * two facts.
 */
export interface DayHoliday {
  readonly title: string
  readonly isOfficial: boolean
  readonly bookable: boolean
}

export interface DayGridData {
  readonly doctors: DayDoctors
  readonly rows: DayRows
  readonly windows: readonly DoctorDayWindow[]
  readonly services: readonly ServiceOption[]
  readonly customers: readonly CustomerOption[]
  readonly slotMinutesByDoctorId: Readonly<Record<string, number | null>>
  readonly servicesByDoctorId: Readonly<Record<string, readonly string[]>>
  readonly workingDaysByDoctorId: Readonly<Record<string, readonly number[]>>
  readonly doctorsByServiceId: Readonly<Record<string, readonly DoctorColumn[]>>
  readonly freeSlotsByDoctorId: Readonly<Record<string, readonly string[]>>
  /** The day's holiday, or `null` on an ordinary day. */
  readonly holiday: DayHoliday | null
  /** The clinic's configured slot length — the step of a doctor with no own range. */
  readonly slotDurationMinutes: number
}

export interface ReminderCard {
  readonly id: string
  readonly time: string
  readonly text: string
  readonly customerName: string
  readonly badge: string | null
  readonly badgeTone: 'brand' | 'warn' | 'info' | 'neutral'
  readonly actionHref: string | null
  readonly actionLabel: string | null
}

export interface WeekDayData {
  readonly localDate: LocalDate
  readonly doctors: DayGridData['doctors']
  readonly rows: DayGridData['rows']
  /** The day's holiday, or `null` on an ordinary day. */
  readonly holiday: DayHoliday | null
}

export interface AppointmentsPageData {
  readonly day: DayGridData
  readonly week: readonly WeekDayData[]
  readonly cartable: DayGridData['rows']
}

export async function loadDayGrid(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly clinicId: string | null
  readonly localDate: LocalDate
}): Promise<DayGridData> {
  const weekday = jalaliWeekday(args.localDate)
  const [doctors, windows, rows, unrecorded, options, settings, holidays] = await Promise.all([
    doctorsOnDay({ tx: args.tx, tenantId: args.ctx.tenantId, weekday }),
    doctorWindowsOnDay({
      tx: args.tx,
      tenantId: args.ctx.tenantId,
      clinicId: args.clinicId,
      weekday,
    }),
    clinicDay({ tx: args.tx, ctx: args.ctx, clinicId: args.clinicId, localDate: args.localDate }),
    unrecordedOnDay({
      tx: args.tx,
      ctx: args.ctx,
      clinicId: args.clinicId,
      localDate: args.localDate,
    }),
    loadPopupOptions({ tx: args.tx, ctx: args.ctx }),
    readBookingSettings(args.tx, args.ctx.tenantId),
    loadHolidays(args.tx, args.ctx.tenantId, [args.localDate]),
  ])

  const allRows = [...rows, ...unrecorded]
  const holiday = holidayOn(holidays, args.localDate, settings.bookingOnHolidays)

  const doctorIds = doctors.map((doctor) => doctor.id)
  const mapping = { tx: args.tx, tenantId: args.ctx.tenantId, doctorIds }
  const [serviceMaps, workingDaysByDoctorId, slotMinutesByDoctorId] = await Promise.all([
    loadServiceMaps({ ...mapping, serviceIds: options.services.map((service) => service.id) }),
    loadWorkingDaysByDoctor(mapping),
    slotMinutesByDoctor({ ...mapping, weekday }),
  ])

  const freeSlotsByDoctorId = buildFreeSlots({
    windows,
    rows: allRows,
    closed: holiday !== null && !holiday.bookable,
  })

  return {
    doctors,
    windows,
    rows: allRows,
    services: options.services,
    customers: options.customers,
    slotMinutesByDoctorId,
    ...serviceMaps,
    workingDaysByDoctorId,
    freeSlotsByDoctorId,
    holiday,
    slotDurationMinutes: settings.slotDurationMinutes,
  }
}

export async function loadWeek(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly clinicId: string | null
  readonly localDate: LocalDate
}): Promise<readonly WeekDayData[]> {
  const days = weekDays(args.localDate)
  const [settings, holidays] = await Promise.all([
    readBookingSettings(args.tx, args.ctx.tenantId),
    loadHolidays(args.tx, args.ctx.tenantId, days),
  ])
  return Promise.all(
    days.map(async (localDate) => {
      const [doctors, rows] = await Promise.all([
        doctorsOnDay({ tx: args.tx, tenantId: args.ctx.tenantId, weekday: jalaliWeekday(localDate) }),
        clinicDay({ tx: args.tx, ctx: args.ctx, clinicId: args.clinicId, localDate }),
      ])
      return {
        localDate,
        doctors,
        rows,
        holiday: holidayOn(holidays, localDate, settings.bookingOnHolidays),
      }
    }),
  )
}

/**
 * One day's holiday with the toggle's answer, for a page that draws no grid of its
 * own — the desk's first-free-slot card — and still must not offer a closed day.
 */
export async function loadDayHoliday(
  tx: TransactionClient,
  tenantId: string,
  localDate: LocalDate,
): Promise<DayHoliday | null> {
  const [settings, holidays] = await Promise.all([
    readBookingSettings(tx, tenantId),
    loadHolidays(tx, tenantId, [localDate]),
  ])
  return holidayOn(holidays, localDate, settings.bookingOnHolidays)
}

/** The tenant's holiday rows for the days named, in one read. */
async function loadHolidays(
  tx: TransactionClient,
  tenantId: string,
  days: readonly LocalDate[],
): Promise<ReadonlyArray<{ localDate: string; title: string; isOfficial: boolean }>> {
  return tx.holiday.findMany({
    where: { tenantId, localDate: { in: [...days] } },
    select: { localDate: true, title: true, isOfficial: true },
  })
}

/** The holiday on one day, with the toggle's answer for whether it is still booked. */
function holidayOn(
  holidays: ReadonlyArray<{ localDate: string; title: string; isOfficial: boolean }>,
  localDate: LocalDate,
  bookingOnHolidays: boolean,
): DayHoliday | null {
  const row = holidays.find((holiday) => holiday.localDate === localDate)
  if (row === undefined) return null
  return { title: row.title, isOfficial: row.isOfficial, bookable: bookingOnHolidays }
}

export async function loadAppointmentsPage(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly clinicId: string | null
  readonly localDate: LocalDate
  readonly view: AppointmentsView
}): Promise<AppointmentsPageData> {
  const [day, week, cartable] = await Promise.all([
    loadDayGrid(args),
    args.view === 'week' ? loadWeek(args) : Promise.resolve([]),
    unrecordedCartable({ tx: args.tx, tenantId: args.ctx.tenantId }),
  ])
  return { day, week, cartable }
}

/* ── The free-slot map ─────────────────────────────────────────────────────── */

/**
 * The times each doctor on the day is free to be booked at.
 *
 * The arithmetic is the appointments module's own `freeStarts`, which the booking
 * guard, the public wizard and the customer panel also use, so the popup's time step
 * cannot offer a time the booking then refuses:
 *
 * 1. The candidate starts are each of the doctor's working ranges stepped by that
 *    range's own `slotMinutes` — the doctor's own range step, or the clinic's
 *    configured slot length for a doctor on the default week. The windows already
 *    carry both, and every clinic shift of the weekday.
 * 2. A candidate is kept only when the whole booking fits before its range ends.
 *    The booking's length is `durationMinutes` — the chosen service's — or one step
 *    when no service is known yet.
 * 3. A candidate is dropped when **any** row of the doctor's day overlaps the
 *    booking's `[start, start + duration)` — a booking, a closed hour, or a longer
 *    session that began earlier. The rows the grid is drawn from are the live ones:
 *    cancelled and rescheduled rows are not among them.
 * 4. A row named by `excludeAppointmentId` is not treated as occupied — the row the
 *    desk is editing is the row whose own time must stay in the list.
 * 5. On a day that is `closed` — a holiday the clinic does not book — nobody is free.
 *
 * The output is keyed by doctor and sorted ascending.
 */
export function buildFreeSlots(args: {
  readonly windows: readonly DoctorDayWindow[]
  readonly rows: DayGridData['rows']
  /** The booking's length in minutes; one step when absent. */
  readonly durationMinutes?: number | null
  /** A holiday the clinic keeps closed: every doctor's list is empty. */
  readonly closed?: boolean
  /** A row to treat as free — the edit dialog's own appointment, when editing. */
  readonly excludeAppointmentId?: string
}): Readonly<Record<string, readonly string[]>> {
  const map: Record<string, readonly string[]> = {}

  for (const window of args.windows) {
    if (args.closed === true) {
      map[window.id] = []
      continue
    }

    // The occupied ranges of this doctor's day, as [start, end) minutes.
    const busy = args.rows
      .filter((row) => row.doctorId === window.id && row.id !== args.excludeAppointmentId)
      .map((row) => {
        const start = timeToMinutes(asLocalTime(row.localTime))
        return { start, end: start + row.durationMinutes }
      })

    map[window.id] = freeStarts({
      ranges: window.ranges.map((range) => ({
        start: range.startMinute,
        end: range.endMinute,
        step: range.slotMinutes,
      })),
      busy,
      durationMinutes: args.durationMinutes ?? null,
    }).map((start) => minutesToTime(start))
  }

  return map
}

/**
 * One doctor's free times on one day, for the popup's time step.
 *
 * The day the popup asks about is rarely the day the page loaded — the desk taps
 * another weekday in the strip — so this is its own read, and it is the booking
 * guard's read (`loadDoctorDayAvailability`): the clinic's every shift, the doctor's
 * ranges, the configured slot length, the holiday toggle and every live row.
 *
 * The booking's length decides what "free" means, so the read finds it:
 *
 * - an appointment being edited keeps its own length unless its service is changing;
 * - otherwise the chosen service's duration;
 * - and one step when the popup has no service yet.
 */
export async function loadDoctorFreeSlots(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly doctorId: string
  readonly localDate: LocalDate
  /** The appointment being edited: left out of the busy set. */
  readonly excludeAppointmentId?: string
  /** The service the popup has chosen, when it has one. */
  readonly serviceId?: string
}): Promise<readonly string[]> {
  const tenantId = args.ctx.tenantId
  const settings = await readBookingSettings(args.tx, tenantId)
  const [day, edited, service] = await Promise.all([
    loadDoctorDayAvailability({
      tx: args.tx,
      tenantId,
      clinicId: args.ctx.clinicId,
      doctorId: args.doctorId,
      localDate: args.localDate,
      settings,
      excludeAppointmentId: args.excludeAppointmentId,
    }),
    args.excludeAppointmentId === undefined
      ? null
      : args.tx.appointment.findFirst({
          where: { id: args.excludeAppointmentId, tenantId },
          select: { serviceId: true, durationMinutes: true },
        }),
    args.serviceId === undefined || args.serviceId === ''
      ? null
      : args.tx.service.findFirst({
          where: { id: args.serviceId, tenantId },
          select: { id: true, durationMinutes: true },
        }),
  ])

  const keepsOwnLength = edited !== null && (service === null || service.id === edited.serviceId)
  const durationMinutes = keepsOwnLength
    ? edited.durationMinutes
    : (service?.durationMinutes ?? null)

  return freeTimesOf(day, durationMinutes)
}

/* ── The filter maps ───────────────────────────────────────────────────────── */

async function loadServiceMaps(args: {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly doctorIds: readonly string[]
  readonly serviceIds: readonly string[]
}) {
  const servicesByDoctorId: Record<string, string[]> = {}
  const doctorsByServiceId: Record<string, DoctorColumn[]> = {}
  if (args.doctorIds.length === 0 && args.serviceIds.length === 0) {
    return { servicesByDoctorId, doctorsByServiceId }
  }
  const rows = await args.tx.serviceDoctor.findMany({
    where: {
      tenantId: args.tenantId,
      OR: [
        { doctorId: { in: [...args.doctorIds] } },
        { serviceId: { in: [...args.serviceIds] } },
      ],
    },
    select: {
      doctorId: true,
      serviceId: true,
      doctor: { select: { firstName: true, lastName: true } },
    },
    orderBy: { doctor: { firstName: 'asc' } },
  })
  const doctors = new Set(args.doctorIds)
  const services = new Set(args.serviceIds)
  for (const { doctorId, serviceId, doctor } of rows) {
    if (doctors.has(doctorId)) (servicesByDoctorId[doctorId] ??= []).push(serviceId)
    if (services.has(serviceId)) {
      const name = [doctor.firstName, doctor.lastName].filter(Boolean).join(' ')
      const held = (doctorsByServiceId[serviceId] ??= [])
      held.push({ id: doctorId, name })
    }
  }
  return { servicesByDoctorId, doctorsByServiceId }
}

async function loadWorkingDaysByDoctor(args: {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly doctorIds: readonly string[]
}): Promise<Readonly<Record<string, readonly number[]>>> {
  if (args.doctorIds.length === 0) return {}
  const rows = await args.tx.doctorWorkingHours.findMany({
    where: { tenantId: args.tenantId, doctorId: { in: [...args.doctorIds] } },
    select: { doctorId: true, weekday: true },
    distinct: ['doctorId', 'weekday'],
  })
  const map: Record<string, number[]> = {}
  for (const row of rows) {
    const held = map[row.doctorId] ?? []
    held.push(row.weekday)
    map[row.doctorId] = held
  }
  for (const key of Object.keys(map)) map[key] = [...new Set(map[key])].sort((a, b) => a - b)
  return map
}
