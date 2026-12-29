/**
 * «ثبت نتیجه» with a payment — who may write the receipt, and under which discount.
 *
 * `recordResultAction` completes the visit under `record_appointment_result` and, when
 * the form carries a paid amount, writes the receipt itself (`writeReceipt`) without
 * going through the payments module. That branch asked for no payment permission and
 * no discount rule, so a staff member whose `record_payment` a manager had unticked
 * still wrote receipts through it, with any discount.
 *
 * The cases pin the two guards the branch now asks **before any write** — so a refusal
 * leaves the visit `ARRIVED`, not completed-without-its-receipt:
 *
 * - `record_payment`, on top of `record_appointment_result`;
 * - toggle 3 and «سقف تخفیف منشی». This action's own fields are typed in **Toman**
 *   (`'500,000'`) and converted to Rial at the boundary; the ceiling is stored in
 *   Toman. Both are written out below.
 *
 * `completion.test.ts` covers the completion itself, as a manager.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppointmentStatus, CustomerLifecycle, Permission, Role } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import { MESSAGES as PAYMENTS_MESSAGES } from '@/modules/payments'
import { MESSAGES as ROLES_MESSAGES, type Toggle } from '@/modules/roles-permissions'
import type { PrismaClient } from '@prisma/client'

import { recordResultAction } from './actions'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

const TENANT_ID: TenantId = asTenantId('tenant-result-payment')
const CLINIC_ID = asClinicId('clinic-result-payment')
const DOCTOR_ID: UserId = asUserId('doctor-result-payment')
const SECRETARY_ID: UserId = asUserId('secretary-result-payment')
const MANAGER_ID: UserId = asUserId('manager-result-payment')
const CUSTOMER_ID = 'customer-result-payment'
const APPOINTMENT_ID = 'appointment-result-payment'

/** ۱٬۲۰۰٬۰۰۰ تومان, in Rial. */
const PRICE = 12_000_000n
/** «سقف تخفیف منشی» as the row stores it: ۵۰۰٬۰۰۰ تومان. */
const CAP_TOMAN = 500_000n

const NOW = new Date('2026-10-06T10:00:00.000Z')

const clientRef = vi.hoisted(() => ({ current: null as PrismaClient | null }))
const sessionRef = vi.hoisted(() => ({ current: null as TenantContext | null }))

vi.mock('@/core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/db')>()
  return { ...actual, prisma: () => clientRef.current }
})

vi.mock('@/app/_shell/session', () => ({
  resolveStaffPanel: async () => {
    const permissions = sessionRef.current
    if (permissions === null) throw new Error('no session the case seeded')
    return { permissions, tenantId: permissions.tenantId, role: permissions.role }
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

vi.mock('@/core/lib/clock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/lib/clock')>()
  return { ...actual, realClock: () => NOW }
})

let database: TestDatabase
let unscoped: PrismaClient

beforeAll(async () => {
  database = await createTestDatabase()
  unscoped = database.unscoped
  clientRef.current = unscoped
  // The action logs its progress and its refusals; neither is the subject here.
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterAll(async () => {
  clientRef.current = null
  vi.restoreAllMocks()
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  sessionRef.current = null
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
    data: [{ id: TENANT_ID, slug: 'result-payment', name: 'الف', isActive: true }],
  })
  await unscoped.clinic.createMany({
    data: [{ id: CLINIC_ID, tenantId: TENANT_ID, name: 'کلینیک الف', isActive: true }],
  })
  await unscoped.tenantSettings.createMany({
    data: [{ tenantId: TENANT_ID, utcOffsetMinutes: 210 }],
  })
  await unscoped.user.createMany({
    data: [DOCTOR_ID, SECRETARY_ID, MANAGER_ID].map((id, index) => ({
      id,
      tenantId: TENANT_ID,
      mobile: `0912000030${index}`,
      firstName: 'کاربر',
      lastName: String(index),
      passwordHash: 'x',
      isActive: true,
    })),
  })
  await unscoped.customer.createMany({
    data: [
      {
        id: CUSTOMER_ID,
        tenantId: TENANT_ID,
        mobile: '09130000300',
        firstName: 'مشتری',
        searchName: 'مشتری',
        lifecycle: CustomerLifecycle.Customer,
      },
    ],
  })
  await unscoped.appointment.create({
    data: {
      id: APPOINTMENT_ID,
      tenantId: TENANT_ID,
      clinicId: CLINIC_ID,
      customerId: CUSTOMER_ID,
      doctorId: DOCTOR_ID,
      scheduledAt: new Date('2026-10-06T06:30:00.000Z'),
      localDate: '1405-07-14',
      localTime: '10:00',
      durationMinutes: 30,
      status: AppointmentStatus.Arrived,
      source: 'RECEPTION',
      priceAtBooking: PRICE,
    },
  })
})

function actAs(
  userId: UserId,
  role: Role,
  overrides: { granted?: readonly Permission[]; revoked?: readonly Permission[] } = {},
): void {
  sessionRef.current = Object.freeze({
    userId,
    tenantId: TENANT_ID,
    clinicId: CLINIC_ID,
    role,
    overrides: Object.freeze({
      granted: [...(overrides.granted ?? [])],
      revoked: [...(overrides.revoked ?? [])],
    }),
  })
}

async function clinicAllows(args: {
  toggles?: Readonly<Partial<Record<Toggle, boolean>>>
  capToman?: bigint | null
}): Promise<void> {
  await unscoped.tenantSettings.update({
    where: { tenantId: TENANT_ID },
    data: {
      ...(args.toggles === undefined ? {} : { toggles: JSON.stringify(args.toggles) }),
      ...(args.capToman === undefined ? {} : { secretaryDiscountCap: args.capToman }),
    },
  })
}

/** Completes the visit; `paidToman`/`discountToman` are what the desk types. */
function complete(paidToman?: string, discountToman?: string) {
  return recordResultAction('reception', {
    appointmentId: APPOINTMENT_ID,
    paidAmount: paidToman,
    discountAmount: discountToman,
    discountReason: discountToman === undefined ? undefined : 'مشتری قدیمی',
    method: 'CASH',
  })
}

const visit = () => unscoped.appointment.findUniqueOrThrow({ where: { id: APPOINTMENT_ID } })
const receipts = () => unscoped.payment.findMany()

describe('record_payment on a result that carries a payment', () => {
  it('refuses a secretary whose record_payment was unticked, and leaves the visit ARRIVED', async () => {
    actAs(SECRETARY_ID, Role.Secretary, { revoked: [Permission.RecordPayment] })

    expect(await complete('1,000,000')).toEqual({
      ok: false,
      message: ROLES_MESSAGES['permission.denied'],
    })
    expect((await visit()).status).toBe(AppointmentStatus.Arrived)
    expect(await receipts()).toEqual([])
  })

  it('still lets that secretary record a result with no payment', async () => {
    actAs(SECRETARY_ID, Role.Secretary, { revoked: [Permission.RecordPayment] })

    expect(await complete()).toEqual({ ok: true, appointmentId: APPOINTMENT_ID })
    expect((await visit()).status).toBe(AppointmentStatus.Completed)
    expect(await receipts()).toEqual([])
  })

  it('refuses a doctor ticked for results but not for payments', async () => {
    actAs(DOCTOR_ID, Role.Doctor, { granted: [Permission.RecordAppointmentResult] })

    expect(await complete('1,000,000')).toEqual({
      ok: false,
      message: ROLES_MESSAGES['permission.denied'],
    })
    expect((await visit()).status).toBe(AppointmentStatus.Arrived)
    expect(await receipts()).toEqual([])
  })

  it('lets a default secretary complete and collect', async () => {
    actAs(SECRETARY_ID, Role.Secretary)

    expect(await complete('1,000,000')).toEqual({ ok: true, appointmentId: APPOINTMENT_ID })
    const rows = await receipts()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.amount).toBe(10_000_000n)
    expect(rows[0]?.recordedByUserId).toBe(SECRETARY_ID)
  })
})

describe('toggle 3 and the ceiling on a result that carries a discount', () => {
  it('on, ceiling ۵۰۰٬۰۰۰ تومان: a typed ۵۰۰٬۰۰۰ تومان discount is recorded as ۵٬۰۰۰٬۰۰۰ ریال', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    actAs(SECRETARY_ID, Role.Secretary)

    expect(await complete('700,000', '500,000')).toEqual({
      ok: true,
      appointmentId: APPOINTMENT_ID,
    })
    const rows = await receipts()
    expect(rows[0]?.discountAmount).toBe(5_000_000n)
    expect(rows[0]?.discountByUserId).toBe(SECRETARY_ID)
  })

  it('on, same ceiling: a typed ۵۰۰٬۰۰۱ تومان discount is refused and the visit stays ARRIVED', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    actAs(SECRETARY_ID, Role.Secretary)

    expect(await complete('600,000', '500,001')).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountAboveCap'],
    })
    expect((await visit()).status).toBe(AppointmentStatus.Arrived)
    expect(await receipts()).toEqual([])
  })

  it('off: any discount is refused; a payment without one is not', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: CAP_TOMAN })
    actAs(SECRETARY_ID, Role.Secretary)

    expect(await complete('700,000', '100,000')).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountRefused'],
    })
    expect((await visit()).status).toBe(AppointmentStatus.Arrived)

    expect(await complete('700,000')).toEqual({ ok: true, appointmentId: APPOINTMENT_ID })
    expect(await receipts()).toHaveLength(1)
  })

  it('off, no ceiling: the manager discounts all the same', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: null })
    actAs(MANAGER_ID, Role.Manager)

    expect(await complete('400,000', '800,000')).toEqual({
      ok: true,
      appointmentId: APPOINTMENT_ID,
    })
    expect((await receipts())[0]?.discountAmount).toBe(8_000_000n)
  })
})
