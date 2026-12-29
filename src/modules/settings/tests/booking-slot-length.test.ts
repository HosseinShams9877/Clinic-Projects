/**
 * «مدت هر نوبت» — a new clinic-wide slot length replaces the old one.
 *
 * The complaint this suite answers: the manager sets forty-five minutes and the grid
 * still shows thirty. Two things had to be true for that to stop:
 *
 * 1. The appointments module reads the value the «نوبتدهی» tab wrote — asserted here
 *    by saving through `saveBooking` and reading through `readBookingSettings`, the
 *    reader every slot surface uses.
 * 2. A doctor's own shift range that only ever held the *old* clinic-wide length
 *    follows the new one. `DoctorShiftRange.slotMinutes` is required, so every range
 *    carries a number, and one that carries the previous clinic value is the clinic's
 *    length written down — not a decision to differ. A range a manager gave another
 *    length keeps its own.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { BookingMode, Role } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { asTenantId, asUserId, type TenantId } from '@/core/types'
import { readBookingSettings } from '@/modules/appointments'
import type { PrismaClient } from '@prisma/client'

import { saveBooking } from '../lib/write'
import type { BookingSettings } from '../types'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

const TENANT_ID: TenantId = asTenantId('tenant-slot-length')
const OTHER_TENANT_ID: TenantId = asTenantId('tenant-slot-length-other')
const DOCTOR_ID = 'doctor-slot-length'
const OTHER_DOCTOR_ID = 'doctor-slot-length-other'

const MANAGER: TenantContext = Object.freeze({
  userId: asUserId('manager-slot-length'),
  tenantId: TENANT_ID,
  clinicId: null,
  role: Role.Manager,
  overrides: Object.freeze({ granted: [], revoked: [] }),
})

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
    unscoped.doctorShiftRange.deleteMany(),
    unscoped.user.deleteMany(),
    unscoped.tenantSettings.deleteMany(),
    unscoped.tenant.deleteMany(),
  ])

  await unscoped.tenant.createMany({
    data: [
      { id: TENANT_ID, slug: 'slot-length', name: 'الف', isActive: true },
      { id: OTHER_TENANT_ID, slug: 'slot-length-other', name: 'ب', isActive: true },
    ],
  })
  await unscoped.user.createMany({
    data: [
      { id: DOCTOR_ID, tenantId: TENANT_ID, mobile: '09120000201' },
      { id: OTHER_DOCTOR_ID, tenantId: OTHER_TENANT_ID, mobile: '09120000202' },
    ].map((user) => ({ ...user, firstName: 'پزشک', lastName: 'الف', passwordHash: 'x' })),
  })
})

/** The «نوبتدهی» tab's values, with the slot length a case names. */
function booking(slotDurationMinutes: number): BookingSettings {
  return {
    mode: BookingMode.FixedSlot,
    timings: { slotDurationMinutes, reminderLeadHours: 3, bookingHoldMinutes: 15 },
    secretaryDiscountCap: null,
    depositRefundPolicy: null,
    debtGraceDays: null,
  }
}

/** One shift range for a doctor, at the step a case names. */
async function range(patch: {
  readonly tenantId?: string
  readonly doctorId?: string
  readonly startTime: string
  readonly slotMinutes: number
}): Promise<string> {
  const row = await unscoped.doctorShiftRange.create({
    data: {
      tenantId: patch.tenantId ?? TENANT_ID,
      doctorId: patch.doctorId ?? DOCTOR_ID,
      weekday: 0,
      startTime: patch.startTime,
      endTime: '20:00',
      slotMinutes: patch.slotMinutes,
    },
    select: { id: true },
  })
  return row.id
}

async function stepOf(id: string): Promise<number> {
  const row = await unscoped.doctorShiftRange.findUniqueOrThrow({ where: { id } })
  return row.slotMinutes
}

describe('saveBooking — the clinic-wide slot length', () => {
  it('is the value the booking path reads back', async () => {
    await saveBooking(unscoped as never, MANAGER, booking(45))

    const settings = await readBookingSettings(unscoped as never, TENANT_ID)
    expect(settings.slotDurationMinutes).toBe(45)
  })

  it('moves every range that held the old clinic length to the new one', async () => {
    // No settings row yet: the previous clinic length is the shipped default, thirty.
    const followed = await range({ startTime: '09:00', slotMinutes: 30 })
    const alsoFollowed = await range({ startTime: '14:00', slotMinutes: 30 })

    await saveBooking(unscoped as never, MANAGER, booking(45))

    expect(await stepOf(followed)).toBe(45)
    expect(await stepOf(alsoFollowed)).toBe(45)
  })

  it('leaves a range a manager deliberately gave another length', async () => {
    const custom = await range({ startTime: '09:00', slotMinutes: 60 })
    const fine = await range({ startTime: '14:00', slotMinutes: 15 })

    await saveBooking(unscoped as never, MANAGER, booking(45))

    expect(await stepOf(custom)).toBe(60)
    expect(await stepOf(fine)).toBe(15)
  })

  it('compares against the stored previous length, not the default, on a second change', async () => {
    const followed = await range({ startTime: '09:00', slotMinutes: 30 })
    const sixtyByChoice = await range({ startTime: '14:00', slotMinutes: 60 })

    await saveBooking(unscoped as never, MANAGER, booking(45))
    // A range added afterwards at thirty is now a deliberate difference from ۴۵.
    const addedLater = await range({ startTime: '16:00', slotMinutes: 30 })

    await saveBooking(unscoped as never, MANAGER, booking(20))

    expect(await stepOf(followed)).toBe(20)
    expect(await stepOf(addedLater)).toBe(30)
    expect(await stepOf(sixtyByChoice)).toBe(60)
  })

  it('touches no range when the length did not change', async () => {
    await saveBooking(unscoped as never, MANAGER, booking(45))
    const atClinicLength = await range({ startTime: '09:00', slotMinutes: 45 })
    const other = await range({ startTime: '14:00', slotMinutes: 30 })

    await saveBooking(unscoped as never, MANAGER, { ...booking(45), debtGraceDays: 7 })

    expect(await stepOf(atClinicLength)).toBe(45)
    expect(await stepOf(other)).toBe(30)
  })

  it('never reaches another tenant ranges', async () => {
    const foreign = await range({
      tenantId: OTHER_TENANT_ID,
      doctorId: OTHER_DOCTOR_ID,
      startTime: '09:00',
      slotMinutes: 30,
    })

    await saveBooking(unscoped as never, MANAGER, booking(45))

    expect(await stepOf(foreign)).toBe(30)
  })

  it('is refused for a role that does not manage the clinic settings', async () => {
    const mine = await range({ startTime: '09:00', slotMinutes: 30 })

    await expect(
      saveBooking(unscoped as never, { ...MANAGER, role: Role.Secretary }, booking(45)),
    ).rejects.toMatchObject({ messageKey: 'permission.denied' })

    expect(await stepOf(mine)).toBe(30)
  })
})
