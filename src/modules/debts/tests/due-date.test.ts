/**
 * «جابه‌جایی سررسید» — toggle 4, and the column a moved due date is stored in.
 *
 * `10-testing-strategy.md` §5.1's row 4: a secretary moves a debt's due date while the
 * toggle is on and is refused while it is off.
 *
 * Two things are pinned here:
 *
 * - **The move lands where the readers look.** `effectiveDueInstant` takes
 *   `debtDueDateOverride` first, and the debt lists, the audience evaluators and the
 *   debt notifications all go through it. `rescheduleDueDate` had come to write
 *   `debtNextContactAt` alone, so a "moved" due date moved nothing: the row stayed in
 *   the bucket its session day put it in. The case reads the debt back through
 *   `clinicDebts` — the list the desk sees — and not only off the column.
 * - **The toggle binds the secretary and nobody else**, through the one guard every
 *   due-date move calls (`assertMayMoveDueDate`).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  AppointmentStatus,
  CustomerLifecycle,
  DebtBucket,
  Permission,
  Role,
} from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import type { PrismaClient } from '@prisma/client'

import { assertMayMoveDueDate, rescheduleDueDate } from '../lib/follow-up'
import { clinicDebts } from '../lib/queries'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

const TENANT_ID: TenantId = asTenantId('tenant-due-date')
const CLINIC_ID = asClinicId('clinic-due-date')
const DOCTOR_ID: UserId = asUserId('doctor-due-date')
const SECRETARY_ID: UserId = asUserId('secretary-due-date')
const MANAGER_ID: UserId = asUserId('manager-due-date')
const CUSTOMER_ID = 'customer-due-date'
const APPOINTMENT_ID = 'appointment-due-date'

const OFFSET = 210
/** ۱۰:۰۰Z on ۱۴۰۵/۰۷/۱۴. */
const NOW = new Date('2026-10-06T10:00:00.000Z')
/** Midnight local on that day. */
const TODAY_MIDNIGHT = new Date('2026-10-05T20:30:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000

/** The day the customer promised — five days from today, ۱۴۰۵/۰۷/۱۹. */
const PROMISED = new Date(TODAY_MIDNIGHT.getTime() + 5 * DAY_MS)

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
    unscoped.payment.deleteMany(),
    unscoped.installment.deleteMany(),
    unscoped.appointment.deleteMany(),
    unscoped.customer.deleteMany(),
    unscoped.user.deleteMany(),
    unscoped.clinic.deleteMany(),
    unscoped.tenantSettings.deleteMany(),
    unscoped.tenant.deleteMany(),
  ])

  await unscoped.tenant.createMany({
    data: [{ id: TENANT_ID, slug: 'due-date', name: 'الف', isActive: true }],
  })
  await unscoped.clinic.createMany({
    data: [{ id: CLINIC_ID, tenantId: TENANT_ID, name: 'کلینیک الف', isActive: true }],
  })
  await unscoped.tenantSettings.createMany({
    data: [{ tenantId: TENANT_ID, utcOffsetMinutes: OFFSET }],
  })
  await unscoped.user.createMany({
    data: [
      {
        id: DOCTOR_ID,
        tenantId: TENANT_ID,
        mobile: '09120000071',
        firstName: 'پزشک',
        lastName: 'الف',
        passwordHash: 'x',
        isActive: true,
      },
    ],
  })
  await unscoped.customer.createMany({
    data: [
      {
        id: CUSTOMER_ID,
        tenantId: TENANT_ID,
        mobile: '09130000071',
        firstName: 'مشتری',
        searchName: 'مشتری',
        lifecycle: CustomerLifecycle.Customer,
      },
    ],
  })
  // One completed, unpaid visit forty days old — «بیش از ۳۰ روز» on its own session day.
  await unscoped.appointment.create({
    data: {
      id: APPOINTMENT_ID,
      tenantId: TENANT_ID,
      clinicId: CLINIC_ID,
      customerId: CUSTOMER_ID,
      doctorId: DOCTOR_ID,
      scheduledAt: new Date(TODAY_MIDNIGHT.getTime() - 40 * DAY_MS),
      localDate: '1405-06-05',
      localTime: '10:00',
      durationMinutes: 30,
      status: AppointmentStatus.Completed,
      source: 'RECEPTION',
      priceAtBooking: 1_000_000n,
    },
  })
})

function context(userId: UserId, role: Role, revoked: readonly Permission[] = []): TenantContext {
  return Object.freeze({
    userId,
    tenantId: TENANT_ID,
    clinicId: CLINIC_ID,
    role,
    overrides: Object.freeze({ granted: [], revoked: [...revoked] }),
  })
}

const secretary = () => context(SECRETARY_ID, Role.Secretary)
const manager = () => context(MANAGER_ID, Role.Manager)

async function setMoveDueDate(on: boolean): Promise<void> {
  await unscoped.tenantSettings.update({
    where: { tenantId: TENANT_ID },
    data: { toggles: JSON.stringify({ SECRETARY_MOVE_DUE_DATE: on }) },
  })
}

function move(ctx: TenantContext) {
  return rescheduleDueDate({
    tx: unscoped as never,
    ctx,
    appointmentId: APPOINTMENT_ID,
    dueDate: PROMISED,
    now: NOW,
  })
}

async function debtRow() {
  const buckets = await clinicDebts({ tx: unscoped as never, ctx: manager(), now: NOW })
  const rows = [...buckets.overdue30, ...buckets.overdue7, ...buckets.overdue, ...buckets.dueSoon]
  return rows.find((row) => row.appointmentId === APPOINTMENT_ID)
}

const stored = () => unscoped.appointment.findUniqueOrThrow({ where: { id: APPOINTMENT_ID } })

describe('rescheduleDueDate moves the due date the lists read', () => {
  it('starts forty days overdue, on the session day', async () => {
    const row = await debtRow()
    expect(row?.bucket).toBe(DebtBucket.Over30Days)
    expect(row?.dueDateOverride).toBeNull()
  })

  it('writes the promised day as the override, and the debt list shows the debt due on it', async () => {
    await move(secretary())

    const appointment = await stored()
    expect(appointment.debtDueDateOverride).toEqual(PROMISED)
    expect(appointment.debtNextContactAt).toEqual(PROMISED)

    const row = await debtRow()
    expect(row?.dueLocalDate).toBe('1405-07-19')
    expect(row?.bucket).toBe(DebtBucket.DueSoon)
    expect(row?.daysOverdue).toBe(-5)
  })
})

describe('toggle 4 — SECRETARY_MOVE_DUE_DATE', () => {
  it('is on by default: a secretary moves the date on a clinic that never opened settings', async () => {
    await expect(move(secretary())).resolves.toBeUndefined()
    expect((await stored()).debtDueDateOverride).toEqual(PROMISED)
  })

  it('on: a secretary moves the date', async () => {
    await setMoveDueDate(true)
    await expect(move(secretary())).resolves.toBeUndefined()
    expect((await stored()).debtDueDateOverride).toEqual(PROMISED)
  })

  it('off: a secretary is refused and the row is not touched', async () => {
    await setMoveDueDate(false)

    await expect(move(secretary())).rejects.toMatchObject({
      messageKey: 'debt.cannotMoveDueDate',
    })
    const appointment = await stored()
    expect(appointment.debtDueDateOverride).toBeNull()
    expect(appointment.debtNextContactAt).toBeNull()
  })

  it('off: the manager still moves the date', async () => {
    await setMoveDueDate(false)
    await expect(move(manager())).resolves.toBeUndefined()
    expect((await stored()).debtDueDateOverride).toEqual(PROMISED)
  })

  it('asks for follow_up_debt before it asks the toggle', async () => {
    await expect(
      move(context(SECRETARY_ID, Role.Secretary, [Permission.FollowUpDebt])),
    ).rejects.toMatchObject({ messageKey: 'permission.denied' })
    expect((await stored()).debtDueDateOverride).toBeNull()
  })
})

describe('assertMayMoveDueDate — the guard every due-date move calls', () => {
  it.each([
    ['secretary', true, true],
    ['secretary', false, false],
    ['manager', true, true],
    ['manager', false, true],
  ] as const)('%s, toggle %s → allowed: %s', async (who, on, allowed) => {
    await setMoveDueDate(on)
    const ctx = who === 'secretary' ? secretary() : manager()
    const guard = assertMayMoveDueDate({ tx: unscoped as never, ctx })

    if (allowed) await expect(guard).resolves.toBeUndefined()
    else await expect(guard).rejects.toMatchObject({ messageKey: 'debt.cannotMoveDueDate' })
  })

  it('does not bind a doctor', async () => {
    await setMoveDueDate(false)
    await expect(
      assertMayMoveDueDate({ tx: unscoped as never, ctx: context(DOCTOR_ID, Role.Doctor) }),
    ).resolves.toBeUndefined()
  })
})
