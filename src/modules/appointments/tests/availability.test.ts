/**
 * One doctor's bookable day — the rules every slot surface now shares, against a real
 * SQLite file.
 *
 * The four behaviours this suite exists for were each a setting or a row the product
 * stored and did not obey:
 *
 * - **The slot length is the clinic's setting.** `appointmentSettings.slotDurationMinutes`
 *   set to ۴۵ cuts a default-week doctor's day to ۴۵-minute steps everywhere the day
 *   is read — the free times, the grid's windows, the per-doctor step — and a doctor's
 *   own range keeps its own step.
 * - **A booking holds its whole length.** A ۶۰-minute session at ۱۰:۰۰ refuses a
 *   second one at ۱۰:۳۰, on the create, the reschedule and the edit path, and the row
 *   being moved is not counted against itself.
 * - **Every shift of the weekday counts**, not only the first row the database returns.
 * - **A holiday closes the day** in the free times exactly as it does in the guard.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { AppointmentSource, AppointmentStatus, Role } from '@/core/constants'
import { CustomerLifecycle } from '@/core/constants'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import type { TenantContext } from '@/core/tenant'
import type { PrismaClient } from '@prisma/client'

import { freeTimesOf, loadDoctorDayAvailability } from '../lib/availability'
import {
  blockHours,
  bookAppointment,
  cancelAppointment,
  rescheduleAppointment,
  updateAppointment,
} from '../lib/book'
import { doctorWindowsOnDay } from '../lib/queries'
import { readBookingSettings } from '../lib/settings'
import { slotMinutesByDoctor, slotMinutesForDoctor } from '../lib/shift-ranges'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { asLocalDate, asLocalTime, type LocalTime } from '@/core/localization'

const NOW = new Date('2026-10-04T10:00:00Z')

/** A Wednesday in ۱۴۰۵, as the day every booking below is on. */
const DAY = asLocalDate('1405-01-04')
const DAY_WEEKDAY = 3

const TENANT_ID: TenantId = asTenantId('tenant-avail')
const CLINIC_ID = asClinicId('clinic-avail')
const DOCTOR_ID: UserId = asUserId('doctor-avail')
const RANGE_DOCTOR_ID: UserId = asUserId('doctor-ranges')
const CUSTOMER_ID = 'customer-avail'
const SHORT_SERVICE = 'service-30'
const LONG_SERVICE = 'service-60'

let database: TestDatabase
let unscoped: PrismaClient

beforeAll(async () => {
  database = await createTestDatabase()
  unscoped = database.unscoped
})

afterAll(async () => {
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  await unscoped.$transaction([
    unscoped.appointment.deleteMany(),
    unscoped.holiday.deleteMany(),
    unscoped.service.deleteMany(),
    unscoped.customer.deleteMany(),
    unscoped.doctorShiftRange.deleteMany(),
    unscoped.doctorWorkingHours.deleteMany(),
    unscoped.clinicShift.deleteMany(),
    unscoped.membership.deleteMany(),
    unscoped.user.deleteMany(),
    unscoped.clinic.deleteMany(),
    unscoped.tenantSettings.deleteMany(),
    unscoped.tenant.deleteMany(),
  ])

  await unscoped.tenant.create({
    data: { id: TENANT_ID, slug: 'avail', name: 'الف', isActive: true },
  })
  await unscoped.clinic.create({
    data: { id: CLINIC_ID, tenantId: TENANT_ID, name: 'کلینیک الف', isActive: true },
  })
  await unscoped.tenantSettings.create({ data: { tenantId: TENANT_ID, utcOffsetMinutes: 210 } })
  await unscoped.user.createMany({
    data: [DOCTOR_ID, RANGE_DOCTOR_ID].map((id, index) => ({
      id,
      tenantId: TENANT_ID,
      mobile: `0912000010${index}`,
      firstName: 'پزشک',
      lastName: String(index),
      passwordHash: 'x',
      isActive: true,
    })),
  })
  await unscoped.membership.createMany({
    data: [DOCTOR_ID, RANGE_DOCTOR_ID].map((userId) => ({
      userId,
      tenantId: TENANT_ID,
      role: Role.Doctor,
      isActive: true,
    })),
  })
  // One shift, ۰۹ تا ۱۴; the multi-shift cases add the afternoon themselves.
  await unscoped.clinicShift.create({
    data: {
      tenantId: TENANT_ID,
      clinicId: CLINIC_ID,
      weekday: DAY_WEEKDAY,
      startTime: '09:00',
      endTime: '14:00',
    },
  })
  await unscoped.doctorWorkingHours.create({
    data: {
      tenantId: TENANT_ID,
      doctorId: DOCTOR_ID,
      weekday: DAY_WEEKDAY,
      startTime: '09:00',
      endTime: '20:00',
    },
  })
  await unscoped.customer.create({
    data: {
      id: CUSTOMER_ID,
      tenantId: TENANT_ID,
      mobile: '09130000101',
      firstName: 'مشتری',
      searchName: 'مشتری',
      lifecycle: CustomerLifecycle.Customer,
    },
  })
  await unscoped.service.createMany({
    data: [
      { id: SHORT_SERVICE, durationMinutes: 30 },
      { id: LONG_SERVICE, durationMinutes: 60 },
    ].map((service) => ({
      ...service,
      tenantId: TENANT_ID,
      name: service.id,
      searchName: service.id,
      category: 'عمومی',
      price: 1000000n,
      depositAmount: 0n,
      isActive: true,
    })),
  })
})

const MANAGER: TenantContext = Object.freeze({
  userId: DOCTOR_ID,
  tenantId: TENANT_ID,
  clinicId: null,
  role: Role.Manager,
  overrides: Object.freeze({ granted: [], revoked: [] }),
})

/** A booking at `time` for `minutes`, by the manager. */
function book(time: string, minutes: number, doctorId: UserId = DOCTOR_ID) {
  return bookAppointment({
    tx: unscoped as never,
    ctx: MANAGER,
    clinicId: CLINIC_ID,
    doctorId,
    customerId: CUSTOMER_ID,
    serviceId: minutes === 60 ? LONG_SERVICE : SHORT_SERVICE,
    localDate: DAY,
    localTime: asLocalTime(time),
    durationMinutes: minutes,
    priceAtBooking: 1000000n,
    depositAmount: 0n,
    source: AppointmentSource.Reception,
  })
}

/** The doctor's free start times on the day, for a booking of `minutes`. */
async function freeTimes(
  minutes: number | null,
  doctorId: UserId = DOCTOR_ID,
  excludeAppointmentId?: string,
): Promise<readonly LocalTime[]> {
  const settings = await readBookingSettings(unscoped as never, TENANT_ID)
  const day = await loadDoctorDayAvailability({
    tx: unscoped as never,
    tenantId: TENANT_ID,
    clinicId: CLINIC_ID,
    doctorId,
    localDate: DAY,
    settings,
    excludeAppointmentId,
  })
  return freeTimesOf(day, minutes)
}

/** Sets the «مدت هر نوبت» the way the settings tab stores it. */
async function setSlotLength(minutes: number): Promise<void> {
  await unscoped.tenantSettings.update({
    where: { tenantId: TENANT_ID },
    data: {
      appointmentSettings: JSON.stringify({
        slotDurationMinutes: minutes,
        reminderLeadHours: 3,
        bookingHoldMinutes: 15,
      }),
    },
  })
}

describe('the configured slot length', () => {
  it('is thirty minutes for a clinic that never set it', async () => {
    expect(await freeTimes(null)).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
      '11:30',
      '12:00',
      '12:30',
      '13:00',
      '13:30',
    ])
  })

  it('replaces thirty everywhere the day is read once the manager sets forty-five', async () => {
    await setSlotLength(45)

    const settings = await readBookingSettings(unscoped as never, TENANT_ID)
    expect(settings.slotDurationMinutes).toBe(45)

    // The free times: ۰۹:۰۰ تا ۱۴:۰۰ in forty-five-minute steps. ۱۳:۳۰ + ۴۵ would
    // overrun the shift, so the last start that still fits is ۱۲:۴۵.
    expect(await freeTimes(null)).toEqual(['09:00', '09:45', '10:30', '11:15', '12:00', '12:45'])

    // The grid's own windows carry the same step …
    const windows = await doctorWindowsOnDay({
      tx: unscoped as never,
      tenantId: TENANT_ID,
      clinicId: CLINIC_ID,
      weekday: DAY_WEEKDAY,
    })
    expect(windows.find((window) => window.id === DOCTOR_ID)?.ranges).toEqual([
      { startMinute: 540, endMinute: 840, slotMinutes: 45 },
    ])

    // … and so do the two per-doctor step readers the popup is given.
    await expect(
      slotMinutesForDoctor({
        tx: unscoped as never,
        tenantId: TENANT_ID,
        doctorId: DOCTOR_ID,
        weekday: DAY_WEEKDAY,
      }),
    ).resolves.toBe(45)
    await expect(
      slotMinutesByDoctor({
        tx: unscoped as never,
        tenantId: TENANT_ID,
        doctorIds: [DOCTOR_ID],
        weekday: DAY_WEEKDAY,
      }),
    ).resolves.toEqual({ [DOCTOR_ID]: 45 })
  })

  it('leaves a doctor on their own range step, whatever the clinic length is', async () => {
    await setSlotLength(45)
    await unscoped.doctorShiftRange.create({
      data: {
        tenantId: TENANT_ID,
        doctorId: RANGE_DOCTOR_ID,
        weekday: DAY_WEEKDAY,
        startTime: '10:00',
        endTime: '12:00',
        slotMinutes: 60,
      },
    })

    expect(await freeTimes(null, RANGE_DOCTOR_ID)).toEqual(['10:00', '11:00'])
  })

  it('falls back to thirty for a stored value that is not a positive whole number', async () => {
    await unscoped.tenantSettings.update({
      where: { tenantId: TENANT_ID },
      data: { appointmentSettings: JSON.stringify({ slotDurationMinutes: 0 }) },
    })
    expect((await readBookingSettings(unscoped as never, TENANT_ID)).slotDurationMinutes).toBe(30)

    await unscoped.tenantSettings.update({
      where: { tenantId: TENANT_ID },
      data: { appointmentSettings: 'not json' },
    })
    expect((await readBookingSettings(unscoped as never, TENANT_ID)).slotDurationMinutes).toBe(30)
  })

  it('offers only the starts a longer service still fits before the range ends', async () => {
    // A ۶۰-minute service on thirty-minute steps: ۱۳:۳۰ would run to ۱۴:۳۰, past the
    // shift, and the guard would refuse it — so it is not offered.
    const times = await freeTimes(60)
    expect(times[times.length - 1]).toBe('13:00')
    await expect(book('13:30', 60)).rejects.toMatchObject({ messageKey: 'appointment.closed' })
  })
})

describe('a booking holds its whole length', () => {
  it('refuses a second booking that starts inside a longer one', async () => {
    await book('10:00', 60)

    await expect(book('10:30', 30)).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })
    expect(await unscoped.appointment.count()).toBe(1)
  })

  it('refuses a booking whose own length reaches into a later one', async () => {
    await book('10:30', 30)

    await expect(book('10:00', 60)).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })
  })

  it('accepts the booking that starts exactly where the first one ends', async () => {
    await book('10:00', 60)

    const next = await book('11:00', 30)
    expect(next.localTime).toBe('11:00')
  })

  it('does not offer a time a live booking overlaps, for the service being booked', async () => {
    await book('10:00', 60)

    // One step long: ۱۰:۰۰ and ۱۰:۳۰ are both inside the hour that is held.
    expect(await freeTimes(null)).toEqual([
      '09:00',
      '09:30',
      '11:00',
      '11:30',
      '12:00',
      '12:30',
      '13:00',
      '13:30',
    ])
    // An hour long: ۰۹:۳۰ would run into it too, and ۱۳:۳۰ would overrun the shift.
    expect(await freeTimes(60)).toEqual(['09:00', '11:00', '11:30', '12:00', '12:30', '13:00'])
  })

  it('frees the time again once the booking is cancelled', async () => {
    const held = await book('10:00', 60)
    await cancelAppointment({
      tx: unscoped as never,
      ctx: MANAGER,
      appointmentId: held.id,
      now: NOW,
    })

    const next = await book('10:30', 30)
    expect(next.status).toBe(AppointmentStatus.Booked)
  })

  it('treats a closed hour as busy for any overlap, and frees it when the block is cancelled', async () => {
    const block = await blockHours({
      tx: unscoped as never,
      ctx: MANAGER,
      clinicId: CLINIC_ID,
      doctorId: DOCTOR_ID,
      localDate: DAY,
      localTime: asLocalTime('10:00'),
      durationMinutes: 45,
    })

    // ۱۰:۳۰ shares ۱۰:۳۰ تا ۱۰:۴۵ with the block: not offered, and refused.
    expect(await freeTimes(null)).not.toContain('10:30')
    await expect(book('10:30', 30)).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })

    await cancelAppointment({
      tx: unscoped as never,
      ctx: MANAGER,
      appointmentId: block.id,
      now: NOW,
    })

    expect(await freeTimes(null)).toContain('10:30')
    await expect(book('10:30', 30)).resolves.toMatchObject({ localTime: '10:30' })
  })

  it('refuses a block over any booking of the day, not only the first one read', async () => {
    await book('09:00', 30)
    await book('12:00', 30)

    await expect(
      blockHours({
        tx: unscoped as never,
        ctx: MANAGER,
        clinicId: CLINIC_ID,
        doctorId: DOCTOR_ID,
        localDate: DAY,
        localTime: asLocalTime('11:45'),
        durationMinutes: 30,
      }),
    ).rejects.toMatchObject({ messageKey: 'appointment.blockOverlapsBooking' })
  })
})

describe('moving and editing a booking', () => {
  it('lets a reschedule overlap the row it is replacing, and nothing else', async () => {
    const original = await book('10:00', 60)

    // Half an hour later: the new hour overlaps only the session being moved.
    const moved = await rescheduleAppointment({
      tx: unscoped as never,
      ctx: MANAGER,
      appointmentId: original.id,
      newLocalDate: DAY,
      newLocalTime: asLocalTime('10:30'),
    })
    expect(moved.localTime).toBe('10:30')

    // Another customer's session is still in the way of a second move.
    await book('12:00', 30)
    await expect(
      rescheduleAppointment({
        tx: unscoped as never,
        ctx: MANAGER,
        appointmentId: moved.id,
        newLocalDate: DAY,
        newLocalTime: asLocalTime('11:30'),
      }),
    ).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })
  })

  it('refuses an edit that moves a booking onto another, and accepts one beside it', async () => {
    const first = await book('10:00', 60)
    await book('12:00', 30)

    await expect(
      updateAppointment({
        tx: unscoped as never,
        ctx: MANAGER,
        appointmentId: first.id,
        newLocalTime: asLocalTime('11:30'),
      }),
    ).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })

    // ۱۰:۳۰ تا ۱۱:۳۰ overlaps only the row's own old time.
    const moved = await updateAppointment({
      tx: unscoped as never,
      ctx: MANAGER,
      appointmentId: first.id,
      newLocalTime: asLocalTime('10:30'),
    })
    expect(moved.localTime).toBe('10:30')
  })

  it('refuses a service change that makes a booking grow into the next one', async () => {
    const first = await book('10:00', 30)
    await book('10:30', 30)

    await expect(
      updateAppointment({
        tx: unscoped as never,
        ctx: MANAGER,
        appointmentId: first.id,
        serviceId: LONG_SERVICE,
      }),
    ).rejects.toMatchObject({ messageKey: 'appointment.slotTaken' })

    const unchanged = await unscoped.appointment.findUniqueOrThrow({ where: { id: first.id } })
    expect(unchanged.durationMinutes).toBe(30)
  })

  it('keeps the edited row own time in the free list, and drops everyone else', async () => {
    const first = await book('10:00', 60)
    await book('12:00', 30)

    const times = await freeTimes(60, DOCTOR_ID, first.id)
    expect(times).toContain('10:00')
    expect(times).toContain('10:30')
    expect(times).not.toContain('11:30')
    expect(times).not.toContain('12:00')
  })
})

describe('every shift of the weekday', () => {
  beforeEach(async () => {
    await unscoped.clinicShift.create({
      data: {
        tenantId: TENANT_ID,
        clinicId: CLINIC_ID,
        weekday: DAY_WEEKDAY,
        startTime: '16:00',
        endTime: '18:00',
      },
    })
  })

  it('offers the second shift and leaves the break between the two out', async () => {
    const times = await freeTimes(null)

    expect(times).toContain('13:30')
    expect(times).not.toContain('14:00')
    expect(times).not.toContain('15:30')
    expect(times.slice(-4)).toEqual(['16:00', '16:30', '17:00', '17:30'])
  })

  it('books a time inside the second shift and refuses one in the break', async () => {
    await expect(book('16:30', 30)).resolves.toMatchObject({ localTime: '16:30' })
    await expect(book('15:00', 30)).rejects.toMatchObject({ messageKey: 'appointment.closed' })
    // A session may not straddle the break either: ۱۳:۳۰ + ۶۰ leaves the morning shift.
    await expect(book('13:30', 60)).rejects.toMatchObject({ messageKey: 'appointment.closed' })
  })

  it('draws both parts of the doctor day as the grid ranges', async () => {
    const windows = await doctorWindowsOnDay({
      tx: unscoped as never,
      tenantId: TENANT_ID,
      clinicId: CLINIC_ID,
      weekday: DAY_WEEKDAY,
    })
    const window = windows.find((candidate) => candidate.id === DOCTOR_ID)

    expect(window?.ranges).toEqual([
      { startMinute: 540, endMinute: 840, slotMinutes: 30 },
      { startMinute: 960, endMinute: 1080, slotMinutes: 30 },
    ])
    expect(window?.startMinute).toBe(540)
    expect(window?.endMinute).toBe(1080)
  })

  it('treats two shifts that touch as one stretch of working hours', async () => {
    await unscoped.clinicShift.create({
      data: {
        tenantId: TENANT_ID,
        clinicId: CLINIC_ID,
        weekday: DAY_WEEKDAY,
        startTime: '14:00',
        endTime: '16:00',
      },
    })

    await expect(book('13:30', 60)).resolves.toMatchObject({ localTime: '13:30' })
  })
})

describe('a holiday', () => {
  beforeEach(async () => {
    await unscoped.holiday.create({
      data: { tenantId: TENANT_ID, localDate: DAY, title: 'تعطیلی', isOfficial: true },
    })
  })

  it('offers no time on a holiday the clinic keeps closed, as the guard refuses one', async () => {
    expect(await freeTimes(null)).toEqual([])
    await expect(book('10:00', 30)).rejects.toMatchObject({ messageKey: 'appointment.closed' })
  })

  it('is an ordinary day once BOOKING_ON_HOLIDAYS is on', async () => {
    await unscoped.tenantSettings.update({
      where: { tenantId: TENANT_ID },
      data: { toggles: JSON.stringify({ BOOKING_ON_HOLIDAYS: true }) },
    })

    expect(await freeTimes(null)).toContain('10:00')
    await expect(book('10:00', 30)).resolves.toMatchObject({ localTime: '10:00' })
  })
})
