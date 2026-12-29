/**
 * The staff calendar's free times — the page's map, the popup's own read, and the
 * holiday the grid is told about.
 *
 * What is asserted is that the desk is never offered a time the booking guard then
 * refuses: the step is the clinic's configured slot length, a time is gone when any
 * live row overlaps the booking's whole length, and a holiday the clinic keeps closed
 * offers nothing.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CustomerLifecycle, Role } from '@/core/constants'
import { runInTenantReadScope } from '@/core/db'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { asLocalDate, jalaliWeekday } from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import { asTenantId, asUserId } from '@/core/types'
import type { DoctorDayWindow } from '@/modules/appointments'

import {
  buildFreeSlots,
  loadDayGrid,
  loadDoctorFreeSlots,
  loadWeek,
  type DayGridData,
} from './page-data'

/* ── The pure map ──────────────────────────────────────────────────────────── */

const WINDOW: DoctorDayWindow = {
  id: 'D',
  name: 'پزشک',
  startMinute: 540,
  endMinute: 720,
  ranges: [{ startMinute: 540, endMinute: 720, slotMinutes: 45 }],
}

/** Rows as far as the map reads them. */
function rowsOf(
  ...rows: ReadonlyArray<{ id: string; localTime: string; durationMinutes: number }>
): DayGridData['rows'] {
  return rows.map((row) => ({ ...row, doctorId: 'D' })) as unknown as DayGridData['rows']
}

describe('buildFreeSlots', () => {
  it('steps a doctor day by the step its range carries', () => {
    expect(buildFreeSlots({ windows: [WINDOW], rows: [] })).toEqual({
      D: ['09:00', '09:45', '10:30', '11:15'],
    })
  })

  it('drops every time a row overlaps, using the row real length', () => {
    // A ۶۰-minute session at ۱۰:۰۰ covers the ۰۹:۴۵ slot's last half and all of ۱۰:۳۰.
    const rows = rowsOf({ id: 'x', localTime: '10:00', durationMinutes: 60 })

    expect(buildFreeSlots({ windows: [WINDOW], rows })).toEqual({ D: ['09:00', '11:15'] })
  })

  it('keeps only the starts the service length still fits', () => {
    expect(buildFreeSlots({ windows: [WINDOW], rows: [], durationMinutes: 90 })).toEqual({
      D: ['09:00', '09:45', '10:30'],
    })
  })

  it('treats the row being edited as free', () => {
    const rows = rowsOf({ id: 'mine', localTime: '09:00', durationMinutes: 45 })

    expect(buildFreeSlots({ windows: [WINDOW], rows }).D).not.toContain('09:00')
    expect(buildFreeSlots({ windows: [WINDOW], rows, excludeAppointmentId: 'mine' }).D).toContain(
      '09:00',
    )
  })

  it('offers nobody anything on a closed day', () => {
    expect(buildFreeSlots({ windows: [WINDOW], rows: [], closed: true })).toEqual({ D: [] })
  })
})

/* ── Against the database ──────────────────────────────────────────────────── */

const tenantId = asTenantId('free-slots-tenant')
const ctx: TenantContext = {
  tenantId,
  userId: asUserId('free-slots-manager'),
  clinicId: null,
  role: Role.Manager,
  overrides: { granted: [], revoked: [] },
}
const localDate = asLocalDate('1405-07-14')
const weekday = jalaliWeekday(localDate)

let database: TestDatabase

beforeAll(async () => {
  database = await createTestDatabase()
  const { unscoped } = database
  await unscoped.tenant.create({ data: { id: tenantId, slug: tenantId, name: 'Free slots' } })
  await unscoped.clinic.create({ data: { id: 'fs-clinic', tenantId, name: 'Clinic' } })
  await unscoped.user.create({
    data: {
      id: 'D',
      tenantId,
      mobile: '09120000301',
      firstName: 'D',
      lastName: '',
      passwordHash: 'x',
    },
  })
  await unscoped.membership.create({
    data: { userId: 'D', tenantId, role: Role.Doctor, isActive: true },
  })
  await unscoped.customer.create({
    data: {
      id: 'fs-customer',
      tenantId,
      mobile: '09130000301',
      firstName: 'C',
      searchName: 'c',
      lifecycle: CustomerLifecycle.Customer,
    },
  })
  await unscoped.service.createMany({
    data: [
      { id: 'short', durationMinutes: 30 },
      { id: 'long', durationMinutes: 90 },
    ].map((service) => ({
      ...service,
      tenantId,
      name: service.id,
      searchName: service.id,
      category: 'test',
      price: 0n,
    })),
  })
  await unscoped.clinicShift.create({
    data: { tenantId, clinicId: 'fs-clinic', weekday, startTime: '09:00', endTime: '12:00' },
  })
  await unscoped.doctorWorkingHours.create({
    data: { tenantId, doctorId: 'D', weekday, startTime: '09:00', endTime: '12:00' },
  })
})

afterAll(async () => {
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  const { unscoped } = database
  await unscoped.appointment.deleteMany()
  await unscoped.holiday.deleteMany()
  await unscoped.tenantSettings.deleteMany()
})

/** The settings row, with the slot length and holiday toggle a case names. */
async function settings(patch: {
  readonly slotDurationMinutes?: number
  readonly bookingOnHolidays?: boolean
}): Promise<void> {
  await database.unscoped.tenantSettings.create({
    data: {
      tenantId,
      utcOffsetMinutes: 210,
      appointmentSettings: JSON.stringify({ slotDurationMinutes: patch.slotDurationMinutes ?? 30 }),
      toggles: JSON.stringify({ BOOKING_ON_HOLIDAYS: patch.bookingOnHolidays ?? false }),
    },
  })
}

async function appointment(id: string, localTime: string, durationMinutes: number): Promise<void> {
  await database.unscoped.appointment.create({
    data: {
      id,
      tenantId,
      clinicId: 'fs-clinic',
      doctorId: 'D',
      customerId: 'fs-customer',
      serviceId: 'short',
      localDate,
      localTime,
      scheduledAt: new Date(`2026-10-06T0${localTime.slice(1, 2)}:00:00Z`),
      durationMinutes,
      priceAtBooking: 0n,
      status: 'BOOKED',
    },
  })
}

function day() {
  return runInTenantReadScope(ctx, database.client, (tx) =>
    loadDayGrid({ tx, ctx, clinicId: null, localDate }),
  )
}

function popup(
  patch: { readonly excludeAppointmentId?: string; readonly serviceId?: string } = {},
) {
  return runInTenantReadScope(ctx, database.client, (tx) =>
    loadDoctorFreeSlots({ tx, ctx, doctorId: 'D', localDate, ...patch }),
  )
}

describe('loadDayGrid', () => {
  it('cuts the day to thirty minutes for a clinic that never set a slot length', async () => {
    const data = await day()

    expect(data.slotDurationMinutes).toBe(30)
    expect(data.windows[0]?.ranges).toEqual([{ startMinute: 540, endMinute: 720, slotMinutes: 30 }])
    expect(data.freeSlotsByDoctorId.D).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
      '11:30',
    ])
  })

  it('cuts the same day to forty-five once the manager sets it, and keeps the old rows', async () => {
    await appointment('old', '10:00', 30)
    await settings({ slotDurationMinutes: 45 })

    const data = await day()

    expect(data.slotDurationMinutes).toBe(45)
    expect(data.slotMinutesByDoctorId).toEqual({ D: 45 })
    expect(data.windows[0]?.ranges).toEqual([{ startMinute: 540, endMinute: 720, slotMinutes: 45 }])
    // The row booked under thirty is still on the day …
    expect(data.rows.map((row) => row.id)).toEqual(['old'])
    // … and the ۰۹:۴۵ slot it now sits inside is not offered.
    expect(data.freeSlotsByDoctorId.D).toEqual(['09:00', '10:30', '11:15'])
    expect(data.holiday).toBeNull()
  })

  it('reports a closed holiday and offers nothing on it', async () => {
    await database.unscoped.holiday.create({
      data: { tenantId, localDate, title: 'تعطیلی', isOfficial: true },
    })

    const data = await day()

    expect(data.holiday).toEqual({ title: 'تعطیلی', isOfficial: true, bookable: false })
    expect(data.freeSlotsByDoctorId.D).toEqual([])
  })

  it('reports a holiday the clinic books as bookable, with its times', async () => {
    await settings({ bookingOnHolidays: true })
    await database.unscoped.holiday.create({
      data: { tenantId, localDate, title: 'تعطیلی', isOfficial: false },
    })

    const data = await day()

    expect(data.holiday).toEqual({ title: 'تعطیلی', isOfficial: false, bookable: true })
    expect(data.freeSlotsByDoctorId.D).toContain('09:00')
  })
})

describe('loadWeek', () => {
  it('marks the holiday on its own day only', async () => {
    await database.unscoped.holiday.create({
      data: { tenantId, localDate, title: 'تعطیلی', isOfficial: true },
    })

    const week = await runInTenantReadScope(ctx, database.client, (tx) =>
      loadWeek({ tx, ctx, clinicId: null, localDate }),
    )

    expect(week).toHaveLength(7)
    expect(week.filter((item) => item.holiday !== null).map((item) => item.localDate)).toEqual([
      localDate,
    ])
    expect(week.find((item) => item.localDate === localDate)?.holiday?.bookable).toBe(false)
  })
})

describe('loadDoctorFreeSlots', () => {
  it('offers one step per time while no service is chosen', async () => {
    await settings({ slotDurationMinutes: 45 })

    expect(await popup()).toEqual(['09:00', '09:45', '10:30', '11:15'])
  })

  it('offers only the times the chosen service whole length is free', async () => {
    await appointment('held', '10:30', 30)

    // Ninety minutes on thirty-minute steps, with ۱۰:۳۰ تا ۱۱:۰۰ held: only ۰۹:۰۰
    // ends before the held row begins, and nothing after it still fits by ۱۲:۰۰.
    expect(await popup({ serviceId: 'long' })).toEqual(['09:00'])
    expect(await popup({ serviceId: 'short' })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '11:00',
      '11:30',
    ])
  })

  it('keeps an edited appointment own time, at its own length', async () => {
    await appointment('mine', '09:00', 60)
    await appointment('other', '11:00', 30)

    const times = await popup({ excludeAppointmentId: 'mine' })

    // Sixty minutes — the row's own length — so ۱۰:۳۰ would run into ۱۱:۰۰.
    expect(times).toEqual(['09:00', '09:30', '10:00'])
  })

  it('measures an edited appointment by the new service when the service changes', async () => {
    await appointment('mine', '09:00', 60)
    await appointment('other', '11:00', 30)

    expect(await popup({ excludeAppointmentId: 'mine', serviceId: 'long' })).toEqual([
      '09:00',
      '09:30',
    ])
  })

  it('offers nothing on a holiday the clinic keeps closed', async () => {
    await database.unscoped.holiday.create({
      data: { tenantId, localDate, title: 'تعطیلی', isOfficial: true },
    })

    expect(await popup()).toEqual([])
  })
})
