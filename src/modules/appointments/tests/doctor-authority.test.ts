/**
 * Toggles 1 and 2, as rules the server keeps — `04-roles-permissions.md` §4 and
 * `10-testing-strategy.md` §5.1's first two rows.
 *
 * | # | Toggle | On | Off |
 * |---|---|---|---|
 * | 1 | Doctor books from own schedule | Succeeds | Refused |
 * | 2 | Doctor closes own hours | Succeeds | Refused (manager approval required) |
 *
 * Both were stored and neither was obeyed on the path a doctor actually uses: the
 * doctor's dashboard books through the ordinary dialog (`bookAppointment`), which asked
 * only for `manage_appointments` — a permission a doctor's default column does not
 * hold — and nothing read toggle 2 at all. Each case below therefore names a role, the
 * permissions it holds, whose column the write lands in, and the toggle's value, and
 * asserts the row that was or was not written.
 *
 * The toggles are written into the settings row as the Options tab writes them, so the
 * blob the guard reads is the blob the screen stores.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  AppointmentSource,
  AppointmentStatus,
  CustomerLifecycle,
  Permission,
  Role,
} from '@/core/constants'
import { asLocalDate, asLocalTime } from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import type { Toggle } from '@/modules/roles-permissions'
import type { PrismaClient } from '@prisma/client'

import { MESSAGES } from '../catalog'
import { blockHours, bookAppointment, bookOwnAppointment } from '../lib/book'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

/** A Wednesday in ۱۴۰۵, as the day every write below is on. */
const DAY = asLocalDate('1405-01-04')
const DAY_WEEKDAY = 3
const SLOT = asLocalTime('10:00')

const TENANT_ID: TenantId = asTenantId('tenant-authority')
const CLINIC_ID = asClinicId('clinic-authority')
/** The doctor every doctor case acts as. */
const DOCTOR_ID: UserId = asUserId('doctor-self')
/** A second doctor of the same clinic — the colleague whose column is desk work. */
const COLLEAGUE_ID: UserId = asUserId('doctor-colleague')
const SECRETARY_ID: UserId = asUserId('secretary-authority')
const MANAGER_ID: UserId = asUserId('manager-authority')
const CUSTOMER_ID = 'customer-authority'
const SERVICE_ID = 'service-authority'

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
    unscoped.service.deleteMany(),
    unscoped.customer.deleteMany(),
    unscoped.doctorWorkingHours.deleteMany(),
    unscoped.clinicShift.deleteMany(),
    unscoped.user.deleteMany(),
    unscoped.clinic.deleteMany(),
    unscoped.tenantSettings.deleteMany(),
    unscoped.tenant.deleteMany(),
  ])

  await unscoped.tenant.createMany({
    data: [{ id: TENANT_ID, slug: 'authority', name: 'الف', isActive: true }],
  })
  await unscoped.clinic.createMany({
    data: [{ id: CLINIC_ID, tenantId: TENANT_ID, name: 'کلینیک الف', isActive: true }],
  })
  await unscoped.tenantSettings.createMany({
    data: [{ tenantId: TENANT_ID, utcOffsetMinutes: 210 }],
  })
  await unscoped.user.createMany({
    data: [DOCTOR_ID, COLLEAGUE_ID].map((id, index) => ({
      id,
      tenantId: TENANT_ID,
      mobile: `0912000010${index}`,
      firstName: 'پزشک',
      lastName: String(index),
      passwordHash: 'x',
      isActive: true,
    })),
  })
  await unscoped.clinicShift.createMany({
    data: [
      {
        tenantId: TENANT_ID,
        clinicId: CLINIC_ID,
        weekday: DAY_WEEKDAY,
        startTime: '09:00',
        endTime: '14:00',
      },
    ],
  })
  await unscoped.doctorWorkingHours.createMany({
    data: [DOCTOR_ID, COLLEAGUE_ID].map((doctorId) => ({
      tenantId: TENANT_ID,
      doctorId,
      weekday: DAY_WEEKDAY,
      startTime: '09:00',
      endTime: '14:00',
    })),
  })
  await unscoped.customer.createMany({
    data: [
      {
        id: CUSTOMER_ID,
        tenantId: TENANT_ID,
        mobile: '09130000100',
        firstName: 'مشتری',
        searchName: 'مشتری',
        lifecycle: CustomerLifecycle.Customer,
      },
    ],
  })
  await unscoped.service.createMany({
    data: [
      {
        id: SERVICE_ID,
        tenantId: TENANT_ID,
        name: 'خدمت الف',
        searchName: 'خدمت الف',
        category: 'عمومی',
        price: 1_000_000n,
        depositAmount: 0n,
        durationMinutes: 30,
        isActive: true,
      },
    ],
  })
})

/** The server-resolved context of one person: their role, and what a manager added to it. */
function context(userId: UserId, role: Role, granted: readonly Permission[] = []): TenantContext {
  return Object.freeze({
    userId,
    tenantId: TENANT_ID,
    clinicId: CLINIC_ID,
    role,
    overrides: Object.freeze({ granted: [...granted], revoked: [] }),
  })
}

const doctor = (granted: readonly Permission[] = []) => context(DOCTOR_ID, Role.Doctor, granted)
const secretary = () => context(SECRETARY_ID, Role.Secretary)
const manager = () => context(MANAGER_ID, Role.Manager)

/** Writes the toggles blob as the Options tab stores it. */
async function setToggles(toggles: Readonly<Partial<Record<Toggle, boolean>>>): Promise<void> {
  await unscoped.tenantSettings.update({
    where: { tenantId: TENANT_ID },
    data: { toggles: JSON.stringify(toggles) },
  })
}

function booking(ctx: TenantContext, doctorId: UserId) {
  return {
    tx: unscoped as never,
    ctx,
    clinicId: CLINIC_ID,
    doctorId,
    customerId: CUSTOMER_ID,
    serviceId: SERVICE_ID,
    localDate: DAY,
    localTime: SLOT,
    durationMinutes: 30,
    priceAtBooking: 1_000_000n,
    depositAmount: 0n,
    source: AppointmentSource.Reception,
  }
}

function block(ctx: TenantContext, doctorId: UserId) {
  return {
    tx: unscoped as never,
    ctx,
    clinicId: CLINIC_ID,
    doctorId,
    localDate: DAY,
    localTime: SLOT,
    durationMinutes: 60,
  }
}

const bookings = () => unscoped.appointment.count({ where: { isSlotBlock: false } })
const blocks = () => unscoped.appointment.count({ where: { isSlotBlock: true } })

describe('toggle 1 — DOCTOR_SELF_BOOKING, on (the default)', () => {
  it('lets a doctor with the default three permissions book their own column, by the ordinary dialog', async () => {
    const created = await bookAppointment(booking(doctor(), DOCTOR_ID))

    expect(created.status).toBe(AppointmentStatus.Booked)
    const row = await unscoped.appointment.findUniqueOrThrow({ where: { id: created.id } })
    expect(row.doctorId).toBe(DOCTOR_ID)
  })

  it('lets the same doctor book their own column by the quick-book shortcut', async () => {
    const created = await bookOwnAppointment(booking(doctor(), DOCTOR_ID))
    expect(created.status).toBe(AppointmentStatus.Booked)
  })

  it('is on when the row has never stored it, and when it stores it as on', async () => {
    await setToggles({ DOCTOR_SELF_BOOKING: true })
    await expect(bookAppointment(booking(doctor(), DOCTOR_ID))).resolves.toMatchObject({
      status: AppointmentStatus.Booked,
    })
  })

  it("refuses the doctor a colleague's column without manage_appointments", async () => {
    await expect(bookAppointment(booking(doctor(), COLLEAGUE_ID))).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
    await expect(bookOwnAppointment(booking(doctor(), COLLEAGUE_ID))).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
    expect(await bookings()).toBe(0)
  })

  it("lets a doctor who holds manage_appointments book a colleague's column", async () => {
    const created = await bookAppointment(
      booking(doctor([Permission.ManageAppointments]), COLLEAGUE_ID),
    )
    const row = await unscoped.appointment.findUniqueOrThrow({ where: { id: created.id } })
    expect(row.doctorId).toBe(COLLEAGUE_ID)
  })
})

describe('toggle 1 — DOCTOR_SELF_BOOKING, off', () => {
  beforeEach(async () => {
    await setToggles({ DOCTOR_SELF_BOOKING: false })
  })

  it('refuses a doctor their own column, by the ordinary dialog and by the shortcut', async () => {
    await expect(bookAppointment(booking(doctor(), DOCTOR_ID))).rejects.toMatchObject({
      messageKey: 'appointment.quickBookDisabled',
    })
    await expect(bookOwnAppointment(booking(doctor(), DOCTOR_ID))).rejects.toMatchObject({
      messageKey: 'appointment.quickBookDisabled',
    })
    expect(await bookings()).toBe(0)
  })

  it('does not cancel manage_appointments ticked for a doctor: they book as the desk does', async () => {
    // The switch is the clinic's answer for a doctor who was not given the desk's
    // permission. A tick in the staff page that it silently undid would do nothing.
    const permitted = doctor([Permission.ManageAppointments])

    await bookAppointment(booking(permitted, DOCTOR_ID))
    await bookAppointment(booking(permitted, COLLEAGUE_ID))
    expect(await bookings()).toBe(2)
  })

  it('does not touch the desk or the manager', async () => {
    await expect(bookAppointment(booking(secretary(), DOCTOR_ID))).resolves.toMatchObject({
      status: AppointmentStatus.Booked,
    })
    await expect(bookAppointment(booking(manager(), COLLEAGUE_ID))).resolves.toMatchObject({
      status: AppointmentStatus.Booked,
    })
  })

  it('has a sentence that names the fix', () => {
    expect(MESSAGES['appointment.quickBookDisabled']).not.toBe('')
  })
})

describe('toggle 2 — DOCTOR_CLOSE_OWN_HOURS, off (the default)', () => {
  it('refuses a doctor closing their own hours, and writes no block', async () => {
    await expect(blockHours(block(doctor(), DOCTOR_ID))).rejects.toMatchObject({
      messageKey: 'appointment.closeOwnHoursDisabled',
    })
    expect(await blocks()).toBe(0)
  })

  it('refuses it when the row stores the toggle as off', async () => {
    await setToggles({ DOCTOR_CLOSE_OWN_HOURS: false })

    await expect(blockHours(block(doctor(), DOCTOR_ID))).rejects.toMatchObject({
      messageKey: 'appointment.closeOwnHoursDisabled',
    })
    expect(await blocks()).toBe(0)
  })

  it('lets a doctor who holds manage_appointments close their own hours, as the desk could for them', async () => {
    await setToggles({ DOCTOR_CLOSE_OWN_HOURS: false })

    await blockHours(block(doctor([Permission.ManageAppointments]), DOCTOR_ID))
    expect(await blocks()).toBe(1)
  })

  it("still lets a doctor who holds manage_appointments close a colleague's hours — that is desk work", async () => {
    const blocked = await blockHours(block(doctor([Permission.ManageAppointments]), COLLEAGUE_ID))

    const row = await unscoped.appointment.findUniqueOrThrow({ where: { id: blocked.id } })
    expect(row.isSlotBlock).toBe(true)
    expect(row.doctorId).toBe(COLLEAGUE_ID)
  })

  it('does not touch the desk or the manager', async () => {
    await blockHours(block(secretary(), DOCTOR_ID))
    await blockHours(block(manager(), COLLEAGUE_ID))
    expect(await blocks()).toBe(2)
  })

  it('has a sentence that names the fix', () => {
    expect(MESSAGES['appointment.closeOwnHoursDisabled']).not.toBe('')
  })
})

describe('toggle 2 — DOCTOR_CLOSE_OWN_HOURS, on', () => {
  beforeEach(async () => {
    await setToggles({ DOCTOR_CLOSE_OWN_HOURS: true })
  })

  it('lets a doctor with the default three permissions close their own hours', async () => {
    const blocked = await blockHours(block(doctor(), DOCTOR_ID))

    const row = await unscoped.appointment.findUniqueOrThrow({ where: { id: blocked.id } })
    expect(row.isSlotBlock).toBe(true)
    expect(row.doctorId).toBe(DOCTOR_ID)
    expect(row.customerId).toBeNull()
  })

  it("refuses the doctor a colleague's hours without manage_appointments", async () => {
    await expect(blockHours(block(doctor(), COLLEAGUE_ID))).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
    expect(await blocks()).toBe(0)
  })

  it('still refuses a secretary whose manage_appointments was revoked', async () => {
    const revoked: TenantContext = Object.freeze({
      ...secretary(),
      overrides: Object.freeze({ granted: [], revoked: [Permission.ManageAppointments] }),
    })
    await expect(blockHours(block(revoked, DOCTOR_ID))).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
  })
})
