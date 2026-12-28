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

import { jalaliWeekday, timeToMinutes, asLocalTime, type LocalDate } from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import type { TransactionClient } from '@/core/db/scope'

import {
  clinicDay,
  doctorsOnDay,
  doctorWindowsOnDay,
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

/** The default slot step, in minutes, when a doctor has no override. */
const DEFAULT_SLOT_MINUTES = 30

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
  const [doctors, windows, rows, unrecorded, options] = await Promise.all([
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
  ])

  const allRows = [...rows, ...unrecorded]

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
    slotMinutesByDoctorId,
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
  }
}

export async function loadWeek(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly clinicId: string | null
  readonly localDate: LocalDate
}): Promise<readonly WeekDayData[]> {
  const days = weekDays(args.localDate)
  return Promise.all(
    days.map(async (localDate) => {
      const [doctors, rows] = await Promise.all([
        doctorsOnDay({ tx: args.tx, tenantId: args.ctx.tenantId, weekday: jalaliWeekday(localDate) }),
        clinicDay({ tx: args.tx, ctx: args.ctx, clinicId: args.clinicId, localDate }),
      ])
      return { localDate, doctors, rows }
    }),
  )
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
 * The rules are the ones the grid is drawn with, kept in one place so the popup's
 * time step and the grid's own cells cannot disagree about what a slot is:
 *
 * 1. The candidate starts are the doctor's own range starts stepped by their own
 *    `slotMinutes` (default 30) — the same walk `generateSlots` in the module
 *    performs, done here over the window the page already read rather than a second
 *    query.
 * 2. A candidate whose slot would overrun the range's end is dropped, which is the
 *    same rule `slotsInRange` states.
 * 3. A candidate that any row already holds (a booking, a block, a `slotBlock`) is
 *    dropped, including a *partial* overlap — the slot is at the step's own start,
 *    so a row starting at the same minute is the row that holds it, and a row
 *    starting earlier is checked by its own duration.
 * 4. A candidate whose minute is inside a previous slot's span is dropped by the
 *    step walk itself, because the walk advances by the step.
 * 5. A row named by `excludeAppointmentId` is not treated as occupied. The edit
 *    dialog is the one caller that passes it — the row the desk is correcting is
 *    the row whose own slot must stay in the list, because the desk is editing
 *    *that* slot and the slot it is holding is the slot it was holding.
 *
 * The output is keyed by doctor and sorted ascending, and it is what the popup's
 * time step renders as its options.
 */
export function buildFreeSlots(args: {
  readonly windows: readonly DoctorDayWindow[]
  readonly rows: DayGridData['rows']
  readonly slotMinutesByDoctorId: Readonly<Record<string, number | null>>
  /** A row to treat as free — the edit dialog's own appointment, when editing. */
  readonly excludeAppointmentId?: string
}): Readonly<Record<string, readonly string[]>> {
  const map: Record<string, readonly string[]> = {}

  for (const window of args.windows) {
    const step = args.slotMinutesByDoctorId[window.id] ?? DEFAULT_SLOT_MINUTES
    const doctorRows = args.rows.filter(
      (row) => row.doctorId === window.id && row.id !== args.excludeAppointmentId,
    )

    // The occupied ranges of this doctor's day, as [start, end) minutes.
    const occupied = doctorRows.map((row) => {
      const start = timeToMinutes(asLocalTime(row.localTime))
      const end = start + Math.max(row.durationMinutes, step)
      return { start, end }
    })

    const free: string[] = []
    for (const range of window.ranges) {
      let cursor = range.startMinute
      while (cursor + step <= range.endMinute) {
        const candidate = { start: cursor, end: cursor + step }
        const taken = occupied.some(
          (busy) => busy.start < candidate.end && busy.end > candidate.start,
        )
        if (!taken) {
          const hours = Math.floor(cursor / 60)
          const minutes = cursor % 60
          free.push(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`)
        }
        cursor += step
      }
    }

    map[window.id] = free
  }

  return map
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
