/**
 * The debts and installments actions, as the permission matrix and the Options tab bind them.
 *
 * These Server Actions write receipts, payment plans and follow-ups directly — most of
 * them never go through the payments module, so the module's own guards never ran. A
 * tick in «دسترسی‌ها» or «اختیارات» therefore changed nothing here: any signed-in staff
 * member could post to them. Each case below names who is calling, what their role and
 * the clinic's toggles allow, and asserts both the answer the form reads and the rows
 * that were — or were not — written.
 *
 * Three rules, in the order the actions ask them:
 *
 * 1. **`record_payment`** on every action that writes a receipt or a plan;
 *    **`follow_up_debt`** on every action that writes a follow-up or moves a debt's
 *    due date. A refusal is the usual `{ ok: false, message }`, never a thrown error.
 * 2. **Toggle 3 and «سقف تخفیف منشی»** on every action that takes a discount. The
 *    ceiling is stored in Toman and a discount is posted in Rial — the cases write both
 *    numbers out.
 * 3. **Toggle 4** on every action that moves an installment's due date.
 *
 * The harness is the repo's standard action one: `prisma()` points at a file-local
 * database, `resolveStaffPanel` answers the session the case chose, and the clock is
 * pinned.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AppointmentStatus,
  CustomerLifecycle,
  PaymentKind,
  PaymentMethod,
  Permission,
  Role,
} from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import { MESSAGES as DEBTS_MESSAGES } from '@/modules/debts'
import { MESSAGES as PAYMENTS_MESSAGES } from '@/modules/payments'
import { MESSAGES as ROLES_MESSAGES, type Toggle } from '@/modules/roles-permissions'
import type { PrismaClient } from '@prisma/client'

import {
  deleteInstallmentAction,
  recordFollowUpAction,
  recordFollowUpWithDetailsAction,
  recordInstallmentPaymentAction,
  recordPaymentAction,
  recordPaymentWithInstallmentsAction,
  rescheduleDueDateAction,
  updateFutureInstallmentsAction,
  updateInstallmentAction,
} from './actions'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

const TENANT_ID: TenantId = asTenantId('tenant-debt-perms')
const CLINIC_ID = asClinicId('clinic-debt-perms')
const DOCTOR_ID: UserId = asUserId('doctor-debt-perms')
const SECRETARY_ID: UserId = asUserId('secretary-debt-perms')
const MANAGER_ID: UserId = asUserId('manager-debt-perms')
const CUSTOMER_ID = 'customer-debt-perms'
const APPOINTMENT_ID = 'appointment-debt-perms'

/** The visit's price — ۱٬۰۰۰٬۰۰۰ تومان, in Rial. */
const PRICE = 10_000_000n
/** One stage of the seeded plan — ۲۰۰٬۰۰۰ تومان, in Rial. */
const PER_STAGE = 2_000_000n

/** «سقف تخفیف منشی» as the manager types it and the row stores it: ۵۰۰٬۰۰۰ تومان. */
const CAP_TOMAN = 500_000n
/** The same ceiling as a posted discount, in Rial. */
const CAP_RIAL_TEXT = '5000000'
/** One Toman over it, in Rial. */
const OVER_CAP_RIAL_TEXT = '5000010'

/** ۱۰:۰۰Z on ۱۴۰۵/۰۷/۱۴. */
const NOW = new Date('2026-10-06T10:00:00.000Z')
/** The seeded plan's first due date: midnight local on ۱۴۰۵/۰۸/۳۰. */
const PLAN_DUE_AT = new Date('2026-11-20T20:30:00.000Z')
const PLAN_DUE_LOCAL = '1405-08-30'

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
  // The actions log every refusal they turn into a result; the refusals are the subject.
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
    unscoped.debtFollowUp.deleteMany(),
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
    data: [{ id: TENANT_ID, slug: 'debt-perms', name: 'الف', isActive: true }],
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
      mobile: `0912000020${index}`,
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
        mobile: '09130000200',
        firstName: 'مشتری',
        searchName: 'مشتری',
        lifecycle: CustomerLifecycle.Customer,
      },
    ],
  })
  await unscoped.appointment.createMany({
    data: [
      {
        id: APPOINTMENT_ID,
        tenantId: TENANT_ID,
        clinicId: CLINIC_ID,
        customerId: CUSTOMER_ID,
        doctorId: DOCTOR_ID,
        scheduledAt: new Date('2026-10-05T00:00:00.000Z'),
        localDate: '1405-07-13',
        localTime: '10:00',
        durationMinutes: 30,
        status: AppointmentStatus.Completed,
        source: 'RECEPTION',
        priceAtBooking: PRICE,
      },
    ],
  })
})

/* ── who is calling ───────────────────────────────────────────────────────── */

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

/** A doctor's default column: three permissions, none of them the desk's. */
const asDoctor = () => actAs(DOCTOR_ID, Role.Doctor)
/** A secretary's default column, which holds `record_payment` and `follow_up_debt`. */
const asSecretary = () => actAs(SECRETARY_ID, Role.Secretary)
const asManager = () => actAs(MANAGER_ID, Role.Manager)

/* ── what the clinic allows ───────────────────────────────────────────────── */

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

/* ── rows ─────────────────────────────────────────────────────────────────── */

/** An open five-stage plan on the visit, monthly, first due ۱۴۰۵/۰۸/۳۰. */
async function seedPlan(): Promise<string> {
  const plan = await unscoped.installment.create({
    data: {
      tenantId: TENANT_ID,
      appointmentId: APPOINTMENT_ID,
      sequence: 1,
      amount: PER_STAGE,
      paidAmount: 0n,
      type: 'INSTALLMENT',
      dueAt: PLAN_DUE_AT,
      totalPlanAmount: PRICE,
      totalPlanCount: 5,
      intervalMonths: 1,
      note: null,
    },
  })
  return plan.id
}

const payments = () => unscoped.payment.findMany({ orderBy: { createdAt: 'asc' } })
const installment = (id: string) => unscoped.installment.findUniqueOrThrow({ where: { id } })
const appointment = () => unscoped.appointment.findUniqueOrThrow({ where: { id: APPOINTMENT_ID } })

/* ── posts ────────────────────────────────────────────────────────────────── */

function payCash(discountRial = '0') {
  return recordPaymentAction('reception', APPOINTMENT_ID, {
    amount: '1000000',
    method: PaymentMethod.Cash,
    kind: PaymentKind.Partial,
    discountAmount: discountRial,
    discountReason: discountRial === '0' ? null : 'مشتری قدیمی',
    note: null,
  })
}

function payThroughInstallmentDialog(discountRial = '0') {
  return recordPaymentWithInstallmentsAction('reception', APPOINTMENT_ID, CUSTOMER_ID, {
    amount: '1000000',
    method: PaymentMethod.Cash,
    installmentCount: 0,
    firstDueDate: '1405-08-16',
    discountAmount: discountRial,
    discountReason: discountRial === '0' ? null : 'مشتری قدیمی',
    note: null,
  })
}

function splitIntoInstallments(discountRial = '0') {
  return recordPaymentWithInstallmentsAction('reception', APPOINTMENT_ID, CUSTOMER_ID, {
    amount: '0',
    method: 'INSTALLMENT',
    installmentCount: 4,
    firstDueDate: '1405-08-16',
    installmentInterval: '1_MONTH',
    discountAmount: discountRial,
    discountReason: discountRial === '0' ? null : 'مشتری قدیمی',
    forceInstallment: true,
    note: null,
  })
}

function followUpWithDetails() {
  return recordFollowUpWithDetailsAction('reception', APPOINTMENT_ID, {
    contactMethod: 'PHONE',
    result: 'NO_ANSWER',
    note: '',
    nextFollowUpDate: '1405-07-20',
    nextFollowUpTime: '10:00',
    createReminder: false,
  })
}

const DENIED = { ok: false, message: ROLES_MESSAGES['permission.denied'] }

describe('record_payment — every action that writes a receipt or a plan', () => {
  it('refuses a doctor, whose default column does not hold it, and writes nothing', async () => {
    const planId = await seedPlan()
    const planBefore = await installment(planId)
    asDoctor()

    expect(await payCash()).toEqual(DENIED)
    expect(await payThroughInstallmentDialog()).toEqual(DENIED)
    expect(await splitIntoInstallments()).toEqual(DENIED)
    expect(
      await recordInstallmentPaymentAction('doctor', planId, {
        amount: '2000000',
        method: PaymentMethod.Cash,
        receiveDate: '1405-07-14',
        receiveTime: '10:00',
      }),
    ).toEqual(DENIED)
    expect(
      await updateInstallmentAction('doctor', planId, {
        newDueDate: '1405-09-15',
        newAmount: '2,500,000',
      }),
    ).toEqual(DENIED)
    expect(
      await updateFutureInstallmentsAction('doctor', APPOINTMENT_ID, 0, {
        newAmount: '1,000,000',
        newIntervalMonths: 2,
      }),
    ).toEqual(DENIED)
    expect(await deleteInstallmentAction('doctor', planId)).toEqual(DENIED)

    expect(await payments()).toEqual([])
    expect(await unscoped.installment.count()).toBe(1)
    expect(await installment(planId)).toEqual(planBefore)
  })

  it('refuses a secretary whose record_payment a manager unticked', async () => {
    const planId = await seedPlan()
    actAs(SECRETARY_ID, Role.Secretary, { revoked: [Permission.RecordPayment] })

    expect(await payCash()).toEqual(DENIED)
    expect(await payThroughInstallmentDialog()).toEqual(DENIED)
    expect(await deleteInstallmentAction('reception', planId)).toEqual(DENIED)

    expect(await payments()).toEqual([])
    expect(await unscoped.installment.count()).toBe(1)
  })

  it('lets a doctor a manager ticked record_payment for record one', async () => {
    actAs(DOCTOR_ID, Role.Doctor, { granted: [Permission.RecordPayment] })

    expect(await payCash()).toEqual({ ok: true })
    const rows = await payments()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.amount).toBe(1_000_000n)
    expect(rows[0]?.recordedByUserId).toBe(DOCTOR_ID)
  })

  it('lets a default secretary through each of them', async () => {
    const planId = await seedPlan()
    asSecretary()

    expect(await payCash()).toEqual({ ok: true })
    expect(
      await recordInstallmentPaymentAction('reception', planId, {
        amount: '2000000',
        method: PaymentMethod.Cash,
        receiveDate: '1405-07-14',
        receiveTime: '10:00',
      }),
    ).toEqual({ ok: true })
    expect(await payments()).toHaveLength(2)

    expect(await deleteInstallmentAction('reception', planId)).toEqual({ ok: true })
    expect(await unscoped.installment.count()).toBe(0)
  })
})

describe('follow_up_debt — every action that writes a follow-up or moves a debt', () => {
  it('refuses a doctor and leaves the visit as it was', async () => {
    asDoctor()

    expect(await followUpWithDetails()).toEqual(DENIED)
    expect(
      await recordFollowUpAction('doctor', APPOINTMENT_ID, { nextContactAt: '1405-07-20' }),
    ).toEqual(DENIED)
    expect(
      await rescheduleDueDateAction('doctor', APPOINTMENT_ID, { dueDate: '1405-07-20' }),
    ).toEqual(DENIED)

    const visit = await appointment()
    expect(visit.debtFollowUpAt).toBeNull()
    expect(visit.debtNextContactAt).toBeNull()
    expect(visit.debtDueDateOverride).toBeNull()
  })

  it('refuses a secretary whose follow_up_debt a manager unticked, who still records payments', async () => {
    actAs(SECRETARY_ID, Role.Secretary, { revoked: [Permission.FollowUpDebt] })

    expect(await followUpWithDetails()).toEqual(DENIED)
    expect((await appointment()).debtFollowUpAt).toBeNull()
    expect(await payCash()).toEqual({ ok: true })
  })

  it('lets a default secretary record the follow-up', async () => {
    asSecretary()

    expect(await followUpWithDetails()).toEqual({ ok: true })
    expect((await appointment()).debtFollowUpAt).toEqual(NOW)
  })
})

describe('toggle 3 and the ceiling — a secretary’s discount on a desk payment', () => {
  it('on, ceiling ۵۰۰٬۰۰۰ تومان: a ۵۰۰٬۰۰۰ تومان discount (۵٬۰۰۰٬۰۰۰ ریال) is recorded', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    asSecretary()

    expect(await payCash(CAP_RIAL_TEXT)).toEqual({ ok: true })
    const rows = await payments()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.discountAmount).toBe(5_000_000n)
  })

  it('on, same ceiling: one Toman more (۵٬۰۰۰٬۰۱۰ ریال) is refused and no receipt is written', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    asSecretary()

    expect(await payCash(OVER_CAP_RIAL_TEXT)).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountAboveCap'],
    })
    expect(await payments()).toEqual([])
  })

  it('on, no ceiling set — a clinic that never opened settings: any discount is refused', async () => {
    asSecretary()

    expect(await payCash('10')).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountAboveCap'],
    })
    expect(await payments()).toEqual([])
  })

  it('off: a discount inside the ceiling is refused', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: CAP_TOMAN })
    asSecretary()

    expect(await payCash('1000000')).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountRefused'],
    })
    expect(await payments()).toEqual([])
  })

  it('off: a payment with no discount still goes through', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: null })
    asSecretary()

    expect(await payCash()).toEqual({ ok: true })
    expect(await payments()).toHaveLength(1)
  })

  it('off, no ceiling: the manager discounts all the same', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: null })
    asManager()

    expect(await payCash('8000000')).toEqual({ ok: true })
    expect((await payments())[0]?.discountAmount).toBe(8_000_000n)
  })
})

describe('toggle 3 and the ceiling — the installment dialog’s two branches', () => {
  it('desk-payment branch: at the ceiling recorded, above it refused, toggle off refused', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    asSecretary()

    expect(await payThroughInstallmentDialog(OVER_CAP_RIAL_TEXT)).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountAboveCap'],
    })
    expect(await payments()).toEqual([])

    expect(await payThroughInstallmentDialog(CAP_RIAL_TEXT)).toEqual({ ok: true })
    expect((await payments())[0]?.discountAmount).toBe(5_000_000n)

    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false } })
    expect(await payThroughInstallmentDialog('1000000')).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountRefused'],
    })
    expect(await payments()).toHaveLength(1)
  })

  it('installment branch: a discount above the ceiling writes neither the plan nor the receipt', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: true }, capToman: CAP_TOMAN })
    asSecretary()

    expect(await splitIntoInstallments(OVER_CAP_RIAL_TEXT)).toEqual({
      ok: false,
      message: PAYMENTS_MESSAGES['payment.discountAboveCap'],
    })
    expect(await unscoped.installment.count()).toBe(0)
    expect(await payments()).toEqual([])

    expect(await splitIntoInstallments(CAP_RIAL_TEXT)).toEqual({ ok: true })
    expect(await unscoped.installment.count()).toBe(1)
    expect((await payments())[0]?.discountAmount).toBe(5_000_000n)
  })

  it('installment branch: the manager is not bound by the secretary ceiling', async () => {
    await clinicAllows({ toggles: { SECRETARY_DISCOUNT: false }, capToman: CAP_TOMAN })
    asManager()

    expect(await splitIntoInstallments('8000000')).toEqual({ ok: true })
    expect((await payments())[0]?.discountAmount).toBe(8_000_000n)
  })
})

describe('toggle 4 — moving one installment’s due date', () => {
  const MOVED = { newDueDate: '1405-09-15', newAmount: '2,000,000' }
  const AMOUNT_ONLY = { newDueDate: PLAN_DUE_LOCAL, newAmount: '2,500,000' }
  const REFUSED = { ok: false, message: DEBTS_MESSAGES['debt.cannotMoveDueDate'] }

  it('off: a secretary is refused the move, and the stage keeps its date', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asSecretary()

    expect(await updateInstallmentAction('reception', planId, MOVED)).toEqual(REFUSED)
    expect((await installment(planId)).note).toBeNull()
  })

  it('off: a secretary still edits the amount, re-sending the date the stage already has', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asSecretary()

    expect(await updateInstallmentAction('reception', planId, AMOUNT_ONLY)).toEqual({ ok: true })
    expect((await installment(planId)).note).toContain('OVERRIDE_AMOUNT:2500000')
  })

  it('off: a date an earlier edit stored may be re-sent, a different one may not', async () => {
    const planId = await seedPlan()
    asManager()
    expect(await updateInstallmentAction('admin', planId, MOVED)).toEqual({ ok: true })

    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asSecretary()
    expect(
      await updateInstallmentAction('reception', planId, {
        newDueDate: MOVED.newDueDate,
        newAmount: '2,200,000',
      }),
    ).toEqual({ ok: true })
    expect(
      await updateInstallmentAction('reception', planId, {
        newDueDate: '1405-09-16',
        newAmount: '2,200,000',
      }),
    ).toEqual(REFUSED)
    expect((await installment(planId)).note).toContain('OVERRIDE:1405-09-15')
  })

  it('off: the manager moves the date', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asManager()

    expect(await updateInstallmentAction('admin', planId, MOVED)).toEqual({ ok: true })
    expect((await installment(planId)).note).toContain('OVERRIDE:1405-09-15')
  })

  it('on, and on a clinic that never stored it: a secretary moves the date', async () => {
    const planId = await seedPlan()
    asSecretary()
    expect(await updateInstallmentAction('reception', planId, MOVED)).toEqual({ ok: true })

    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: true } })
    expect(
      await updateInstallmentAction('reception', planId, {
        newDueDate: '1405-09-20',
        newAmount: '2,000,000',
      }),
    ).toEqual({ ok: true })
    expect((await installment(planId)).note).toContain('OVERRIDE:1405-09-20')
  })
})

describe('toggle 4 — re-spacing the stages still to come', () => {
  const REFUSED = { ok: false, message: DEBTS_MESSAGES['debt.cannotMoveDueDate'] }

  it('off: a secretary is refused a new interval, and no stage is rewritten', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asSecretary()

    expect(
      await updateFutureInstallmentsAction('reception', APPOINTMENT_ID, 0, {
        newAmount: '1,000,000',
        newIntervalMonths: 2,
      }),
    ).toEqual(REFUSED)

    const plan = await installment(planId)
    expect(plan.dueAt).toEqual(PLAN_DUE_AT)
    expect(plan.amount).toBe(PER_STAGE)
    expect(plan.intervalMonths).toBe(1)
  })

  it('off: the manager re-spaces them', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asManager()

    expect(
      await updateFutureInstallmentsAction('admin', APPOINTMENT_ID, 0, {
        newAmount: '1,000,000',
        newIntervalMonths: 2,
      }),
    ).toEqual({ ok: true })

    const plan = await installment(planId)
    expect(plan.dueAt.getTime()).toBeGreaterThan(PLAN_DUE_AT.getTime())
    expect(plan.amount).toBe(1_000_000n)
  })

  it('on: a secretary re-spaces them', async () => {
    const planId = await seedPlan()
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: true } })
    asSecretary()

    expect(
      await updateFutureInstallmentsAction('reception', APPOINTMENT_ID, 0, {
        newAmount: '1,000,000',
        newIntervalMonths: 2,
      }),
    ).toEqual({ ok: true })
    expect((await installment(planId)).dueAt.getTime()).toBeGreaterThan(PLAN_DUE_AT.getTime())
  })
})

describe('toggle 4 — the debt’s own due date, through its action', () => {
  it('off: a secretary is refused; on: the override column takes the day', async () => {
    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: false } })
    asSecretary()

    expect(
      await rescheduleDueDateAction('reception', APPOINTMENT_ID, { dueDate: '1405-07-20' }),
    ).toEqual({ ok: false, message: DEBTS_MESSAGES['debt.cannotMoveDueDate'] })
    expect((await appointment()).debtDueDateOverride).toBeNull()

    await clinicAllows({ toggles: { SECRETARY_MOVE_DUE_DATE: true } })
    expect(
      await rescheduleDueDateAction('reception', APPOINTMENT_ID, { dueDate: '1405-07-20' }),
    ).toEqual({ ok: true })
    // Midnight local on ۱۴۰۵/۰۷/۲۰ is ۲۰:۳۰Z the Gregorian day before.
    expect((await appointment()).debtDueDateOverride).toEqual(new Date('2026-10-11T20:30:00.000Z'))
  })
})
