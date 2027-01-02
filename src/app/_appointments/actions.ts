/**
 * The appointments Server Actions — the write half of the three pages.
 */

'use server'

import { check, Invalid } from '../_operations/rules'
import {
  stockAccess,
  stockForSession,
  applySessionStock,
  returnSessionStock,
} from './session-stock'
import { can, requirePermission } from '@/modules/roles-permissions'
import { toUtcInstant, fromUtcInstant } from '@/core/localization'
import { readUtcOffsetMinutes } from '@/modules/cycles/lib/settings'
import { revalidatePath } from 'next/cache'

import { prisma, runInTenantScope } from '@/core/db'
import { AppointmentSource, PaymentKind, PaymentMethod, isMember } from '@/core/constants'
import { asLocalDate, asLocalTime, jalaliWeekday, normalizeDigits } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import type { TenantContext } from '@/core/tenant'
import { ValidationError } from '@/core/types'
import {
  blockHours,
  bookAppointment,
  bookOwnAppointment,
  cancelAppointment,
  clinicDay,
  doctorWindowsOnDay,
  recordArrival,
  recordNoShow,
  recordResult,
  slotMinutesForDoctor,
  unrecordedOnDay,
  updateAppointment,
} from '@/modules/appointments'
import { buildFreeSlots } from './page-data'
import { RESULT_POPUP, SLOT_PICKER } from './catalog'
import { attributeAppointmentToCampaign } from '@/modules/campaigns'
import { loadBookableService } from '@/modules/services'
import { noteCycleBooking, recordCompletedSession } from '@/modules/cycles'
import type { Panel } from '@/app/_shell/navigation'
import { resolveStaffPanel } from '@/app/_shell/session'

import { appointmentsFailureMessage, resolveCustomerId } from './support'

export type ActionResult =
  | { readonly ok: true; readonly appointmentId: string }
  | { readonly ok: false; readonly message: string }

export interface BookingInput {
  readonly exceptionReason?: string
  readonly doctorId: string
  readonly serviceId: string
  readonly localDate: string
  readonly localTime: string
  readonly customerId?: string
  readonly mobile?: string
  readonly firstName?: string
  readonly lastName?: string
  readonly cycleId?: string
}

export interface BlockInput {
  readonly doctorId: string
  readonly localDate: string
  readonly localTime: string
  readonly durationMinutes: number
  readonly reason?: string
}

export interface EditInput {
  readonly appointmentId: string
  readonly doctorId?: string
  readonly serviceId?: string
  readonly localDate?: string
  readonly localTime?: string
  readonly durationMinutes?: number
}

export interface ResultInput {
  readonly stock?: { quantities: Record<string, string>; version: number; reason: string }
  readonly outcome?: 'DONE' | 'NOT_DONE'
  readonly plan?: { count: number; months: number; date: string; kind: 'CHEQUE' | 'INSTALLMENT' }
  readonly tracking?: string
  readonly receiveDate?: string
  readonly receiveTime?: string
  readonly appointmentId: string
  readonly note?: string
  readonly paidAmount?: string
  readonly discountAmount?: string
  readonly discountReason?: string
  readonly method?: string
}

interface ScopeArgs {
  readonly session: Awaited<ReturnType<typeof resolveStaffPanel>>
  readonly tx: Parameters<Parameters<typeof runInTenantScope<unknown>>[2]>[0]
  readonly ctx: TenantContext
  readonly tenantId: string
  readonly userId: string
}

async function inTenantScope<T>(
  panel: Panel,
  block: (args: ScopeArgs) => Promise<T>,
): Promise<T | { readonly ok: false; readonly message: string }> {
  const session = await resolveStaffPanel(panel)
  return runInTenantScope(
    session.permissions,
    prisma(),
    (tx) =>
      block({
        session,
        tx,
        ctx: session.permissions,
        tenantId: session.tenantId,
        userId: session.permissions.userId,
      }),
    { timeout: 20000, maxWait: 5000 },
  ).catch((error: unknown) => {
    if (error instanceof Invalid) return { ok: false as const, message: error.message }
    console.error('[inTenantScope] caught raw error:', error)
    return { ok: false as const, message: appointmentsFailureMessage(error) }
  })
}

function revalidateAppointments(): void {
  revalidatePath('/reception/appointments')
  revalidatePath('/admin/appointments')
  revalidatePath('/doctor')
  revalidatePath('/doctor/appointments')
  revalidatePath('/account/appointments')
}

function revalidateCycles(): void {
  revalidatePath('/reception/cycles')
  revalidatePath('/admin/cycles')
  revalidatePath('/doctor/cycles')
}

function revalidateCampaigns(): void {
  for (const panel of ['admin', 'doctor', 'reception']) revalidatePath('/' + panel + '/campaigns')
}

function revalidateDebts(): void {
  revalidatePath('/reception/debts')
  revalidatePath('/admin/debts')
}

async function writeReceipt(args: {
  readonly tx: ScopeArgs['tx']
  readonly tenantId: string
  readonly userId: string
  readonly appointmentId: string
  readonly amount: bigint
  readonly method: PaymentMethod
  readonly kind: PaymentKind
  readonly discountAmount: bigint
  readonly discountReason: string | null
  readonly note: string | null
  readonly now: Date
}): Promise<void> {
  const appointment = await args.tx.appointment.findUnique({
    where: { tenantId: args.tenantId, id: args.appointmentId },
    select: { customerId: true },
  })
  if (appointment === null || appointment.customerId === null) return
  await args.tx.payment.create({
    data: {
      tenantId: args.tenantId,
      appointmentId: args.appointmentId,
      customerId: appointment.customerId,
      recordedByUserId: args.userId,
      discountByUserId: args.discountAmount > 0n ? args.userId : null,
      amount: args.amount,
      discountAmount: args.discountAmount,
      discountReason: args.discountReason,
      method: args.method,
      kind: args.kind,
      note: args.note,
      paidAt: args.now,
    },
  })
}

async function resolveBookingCustomer(args: {
  readonly tx: ScopeArgs['tx']
  readonly ctx: TenantContext
  readonly input: BookingInput
}): Promise<string> {
  if (args.input.customerId !== undefined) return args.input.customerId
  if (args.input.mobile === undefined || args.input.firstName === undefined) {
    throw new ValidationError(
      'A booking needs either a customer id or a mobile and a first name.',
      {
        messageKey: 'error.unhandledCase',
        detail: {},
      },
    )
  }

  return resolveCustomerId({
    tx: args.tx,
    ctx: args.ctx,
    mobile: args.input.mobile,
    firstName: args.input.firstName,
    lastName: args.input.lastName,
  })
}

export async function createBookingAction(
  panel: Panel,
  input: BookingInput,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    const service = await loadBookableService({ tx, ctx, serviceId: input.serviceId })
    const customerId = await resolveBookingCustomer({ tx, ctx, input })

    const created = await bookAppointment({
      tx,
      ctx,
      clinicId: ctx.clinicId ?? '',
      doctorId: input.doctorId,
      customerId,
      serviceId: input.serviceId,
      localDate: asLocalDate(input.localDate),
      localTime: asLocalTime(input.localTime),
      durationMinutes: service.durationMinutes,
      priceAtBooking: service.price,
      depositAmount: service.depositAmount,
      source: AppointmentSource.Reception,
      exceptionReason: input.exceptionReason,
      cycleId: input.cycleId,
    })

    await attributeAppointmentToCampaign({
      tx,
      tenantId: ctx.tenantId,
      appointmentId: created.id,
      customerId,
      source: AppointmentSource.Reception,
    })

    if (input.cycleId !== undefined) {
      await noteCycleBooking({ tx, tenantId: ctx.tenantId, cycleId: input.cycleId })
    }
    return created
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  revalidateCycles()
  revalidateCampaigns()
  revalidateDebts()
  return { ok: true, appointmentId: result.id }
}

export async function quickBookAction(panel: Panel, input: BookingInput): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx, userId }) => {
    const service = await loadBookableService({ tx, ctx, serviceId: input.serviceId })
    const customerId = await resolveBookingCustomer({ tx, ctx, input })

    const created = await bookOwnAppointment({
      tx,
      ctx,
      clinicId: ctx.clinicId ?? '',
      doctorId: userId,
      customerId,
      serviceId: input.serviceId,
      localDate: asLocalDate(input.localDate),
      localTime: asLocalTime(input.localTime),
      durationMinutes: service.durationMinutes,
      priceAtBooking: service.price,
      depositAmount: service.depositAmount,
      source: AppointmentSource.Reception,
      exceptionReason: input.exceptionReason,
      cycleId: input.cycleId,
    })

    // 👈 لاگ اصلاح‌شده
    console.log('🚨 QUICK BOOKING CREATED:', {
      id: created.id,
      status: created.status,
      customerId: customerId,
      servicePrice: service.price.toString(),
    })

    await attributeAppointmentToCampaign({
      tx,
      tenantId: ctx.tenantId,
      appointmentId: created.id,
      customerId,
      source: AppointmentSource.Reception,
    })

    if (input.cycleId !== undefined) {
      await noteCycleBooking({ tx, tenantId: ctx.tenantId, cycleId: input.cycleId })
    }
    return created
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  revalidateCycles()
  revalidateCampaigns()
  revalidateDebts()
  return { ok: true, appointmentId: result.id }
}

export async function blockHoursAction(panel: Panel, input: BlockInput): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    const created = await blockHours({
      tx,
      ctx,
      clinicId: ctx.clinicId ?? '',
      doctorId: input.doctorId,
      localDate: asLocalDate(input.localDate),
      localTime: asLocalTime(input.localTime),
      durationMinutes: input.durationMinutes,
      reason: input.reason,
    })
    return created
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  return { ok: true, appointmentId: result.id }
}

export async function markArrivedAction(
  panel: Panel,
  appointmentId: string,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    return recordArrival({ tx, ctx, appointmentId, now: realClock() })
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  return { ok: true, appointmentId: result.id }
}

export async function resultOptions(panel: Panel, id: string) {
  const session = await resolveStaffPanel(panel)
  const ctx = session.permissions
  requirePermission(ctx, 'record_appointment_result')
  check(panel !== 'account')
  const inventory = await stockAccess(session, panel)
  return runInTenantScope(
    ctx,
    prisma(),
    async (tx) => {
      const a = await tx.appointment.findFirstOrThrow({
        where: {
          id,
          tenantId: ctx.tenantId,
          clinicId: ctx.clinicId ?? undefined,
          doctorId: panel === 'doctor' ? ctx.userId : undefined,
        },
        select: { isSlotBlock: true, cycle: { select: { advanceRemaining: true } } },
      })
      const payment = can(ctx, 'record_payment') && !a.isSlotBlock
      const base = {
        payment,
        credit: payment ? (a.cycle?.advanceRemaining ?? 0n) : 0n,
        version: 0,
        used: false,
        items: [] as { id: string; name: string; quantity: string }[],
      }
      if (!inventory || a.isSlotBlock) return base
      const { s, used, templates } = await stockForSession(tx, session, panel, id)
      return {
        ...base,
        version: s.version,
        used: !!used.length,
        items: templates.map((t) => {
          const item = s.get('item', t.data.item!)
          return { id: t.ref, name: item.name + ' · ' + item.unit, quantity: t.data.quantity! }
        }),
      }
    },
    { timeout: 20000 },
  )
}
export async function recordResultAction(panel: Panel, input: ResultInput): Promise<ActionResult> {
  const parsed = parseResultInput(input)
  if (!parsed.ok) return parsed

  const result = await inTenantScope(panel, async ({ tx, ctx, tenantId, userId, session }) => {
    check(panel !== 'account')
    if (input.outcome === 'NOT_DONE') {
      requirePermission(ctx, 'record_appointment_result')
      check(input.note?.trim(), 'علت انجام نشدن خدمت را ثبت کنید.')
      const a = await tx.appointment.update({
        where: {
          tenantId,
          id: input.appointmentId,
          isSlotBlock: false,
          status: { in: ['ARRIVED', 'RESULT_NOT_RECORDED'] },
          clinicId: ctx.clinicId ?? undefined,
          doctorId: panel === 'doctor' ? ctx.userId : undefined,
        },
        data: {
          status: 'CANCELLED',
          serviceOutcome: 'NOT_DONE',
          cancelledAt: realClock(),
          cancelReason: input.note,
          resultNote: input.note,
          resultRecordedAt: realClock(),
          slotKey: null,
        },
        select: {
          id: true,
          payments: { select: { id: true }, take: 1 },
          installments: { select: { id: true }, take: 1 },
        },
      })
      check(
        !a.payments.length && !a.installments.length,
        'ابتدا اسناد مالی این نوبت را تعیین تکلیف کنید.',
      )
      await returnSessionStock(tx, session, panel, a.id, input.note!)
      return { id: a.id }
    }
    const completed = await recordResult({
      tx,
      ctx,
      appointmentId: input.appointmentId,
      note: input.note,
      now: realClock(),
    })

    if (completed.serviceId && !input.stock && !completed.isSlotBlock) {
      const records = await tx.operationRecord.findMany({
        where: {
          tenantId,
          scope: completed.clinicId,
          area: 'inventory',
          kind: { in: ['template', 'consume'] },
          OR: [
            { payload: { contains: completed.id } },
            { payload: { contains: completed.serviceId } },
          ],
        },
        select: { kind: true, payload: true },
      })
      const required = records.some(
        (r) => r.kind === 'template' && JSON.parse(r.payload).service === completed.serviceId,
      )
      const used = records.some(
        (r) => r.kind === 'consume' && JSON.parse(r.payload).appointment === completed.id,
      )
      check(!required || used, 'الگوی مصرف فعال است. ثبت مصرف توسط کاربر مجاز لازم است.')
    }
    if (input.stock)
      await applySessionStock(
        tx,
        session,
        panel,
        completed.id,
        input.stock.quantities,
        input.stock.reason,
        input.stock.version,
      )
    if (!completed.isSlotBlock && completed.customerId) {
      const payment = parsed.value.payment
      if (payment || input.plan) requirePermission(ctx, 'record_payment')
      const row = await tx.appointment.findUniqueOrThrow({
        where: { tenantId, id: completed.id },
        select: {
          priceAtBooking: true,
          payments: { select: { amount: true, discountAmount: true } },
          installments: { select: { id: true }, take: 1 },
          cycle: { select: { id: true, advanceRemaining: true, advanceReceivedAt: true } },
        },
      })
      let balance =
        row.priceAtBooking - row.payments.reduce((n, p) => n + p.amount + p.discountAmount, 0n)
      const cycle = row.cycle
      if (cycle && cycle.advanceRemaining > 0n && balance > 0n) {
        const amount = balance < cycle.advanceRemaining ? balance : cycle.advanceRemaining
        await tx.treatmentCycle.update({
          where: { tenantId, id: cycle.id, advanceRemaining: cycle.advanceRemaining },
          data: { advanceRemaining: { decrement: amount } },
        })
        await writeReceipt({
          tx,
          tenantId,
          userId,
          appointmentId: completed.id,
          amount,
          method: PaymentMethod.Cash,
          kind: PaymentKind.Deposit,
          discountAmount: 0n,
          discountReason: null,
          note: 'تخصیص پیش‌پرداخت دوره',
          now: cycle.advanceReceivedAt ?? realClock(),
        })
        balance -= amount
      }
      const offset = await readUtcOffsetMinutes(tx, tenantId)
      if (payment) {
        check(
          payment.amount + payment.discountAmount <= balance,
          'مبلغ و تخفیف بیشتر از مانده جلسه است.',
        )
        check(!row.installments.length, 'پرداخت را از برنامه اقساط ثبت کنید.')
        const now = realClock(),
          local = fromUtcInstant(now, offset)
        await writeReceipt({
          tx,
          tenantId,
          userId,
          appointmentId: completed.id,
          amount: payment.amount,
          method: payment.method,
          kind: PaymentKind.Partial,
          discountAmount: payment.discountAmount,
          discountReason: payment.discountReason,
          note: input.tracking?.trim() || null,
          now: toUtcInstant(
            asLocalDate(input.receiveDate || local.localDate),
            asLocalTime(input.receiveTime || local.localTime),
            offset,
          ),
        })
        balance -= payment.amount + payment.discountAmount
      }
      if (input.plan) {
        const { count, months, date, kind } = input.plan
        check(
          !row.installments.length &&
            Number.isInteger(count) &&
            count >= 2 &&
            count <= 60 &&
            Number.isInteger(months) &&
            months >= 1 &&
            months <= 12 &&
            balance >= BigInt(count) &&
            ['CHEQUE', 'INSTALLMENT'].includes(kind),
          'مبلغ یا برنامه اقساط معتبر نیست.',
        )
        await tx.installment.create({
          data: {
            tenantId,
            appointmentId: completed.id,
            sequence: 1,
            amount: balance / BigInt(count),
            totalPlanAmount: balance,
            totalPlanCount: count,
            intervalMonths: months,
            dueAt: toUtcInstant(asLocalDate(date), asLocalTime('00:00'), offset),
            type: kind,
          },
        })
      }
    }
    if (completed.customerId && completed.serviceId && !completed.isSlotBlock) {
      const service = completed.cycleId
        ? null
        : await tx.service.findFirst({
            where: { id: completed.serviceId, tenantId },
            select: { defaultSessions: true, defaultIntervalDays: true },
          })
      if (
        completed.cycleId ||
        (service && service.defaultSessions > 1 && service.defaultIntervalDays > 0)
      ) {
        await recordCompletedSession({
          tx,
          ctx,
          now: realClock(),
          facts: {
            appointmentId: completed.id,
            customerId: completed.customerId,
            doctorId: completed.doctorId,
            serviceId: completed.serviceId,
            scheduledAt: completed.scheduledAt,
          },
        })
      }
    }
    return completed
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  revalidateCycles()
  revalidateDebts()
  revalidatePath('/', 'layout')
  return { ok: true, appointmentId: result.id }
}
export async function markNoShowAction(
  panel: Panel,
  appointmentId: string,
  reason?: string,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    return recordNoShow({ tx, ctx, appointmentId, reason, now: realClock() })
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  return { ok: true, appointmentId: result.id }
}

export async function cancelAppointmentAction(
  panel: Panel,
  appointmentId: string,
  reason?: string,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    await cancelAppointment({
      tx,
      ctx,
      appointmentId,
      reason,
      now: realClock(),
    })
    return { id: appointmentId }
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  revalidateDebts()
  return { ok: true, appointmentId: result.id }
}

export async function updateAppointmentAction(
  panel: Panel,
  input: EditInput,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    const updated = await updateAppointment({
      tx,
      ctx,
      appointmentId: input.appointmentId,
      doctorId: panel === 'admin' ? input.doctorId : undefined,
      serviceId: input.serviceId,
      newLocalDate: input.localDate === undefined ? undefined : asLocalDate(input.localDate),
      newLocalTime: input.localTime === undefined ? undefined : asLocalTime(input.localTime),
      durationMinutes: input.durationMinutes,
    })
    return updated
  })

  if (!('id' in result)) return result
  revalidateAppointments()
  revalidateCycles()
  return { ok: true, appointmentId: result.id }
}

export async function loadFreeSlotsAction(
  panel: Panel,
  doctorId: string,
  localDate: string,
  excludeAppointmentId?: string,
): Promise<
  | { readonly ok: true; readonly slots: readonly string[] }
  | { readonly ok: false; readonly message: string }
> {
  const result = await inTenantScope(panel, async ({ tx, ctx }) => {
    const date = asLocalDate(localDate)
    const weekday = jalaliWeekday(date)

    const [windows, gridRows, unrecordedRows, slotMinutes] = await Promise.all([
      doctorWindowsOnDay({
        tx,
        tenantId: ctx.tenantId,
        clinicId: ctx.clinicId,
        weekday,
      }),
      clinicDay({ tx, ctx, clinicId: ctx.clinicId, localDate: date }),
      unrecordedOnDay({
        tx,
        ctx,
        clinicId: ctx.clinicId,
        localDate: date,
      }),
      slotMinutesForDoctor({
        tx,
        tenantId: ctx.tenantId,
        doctorId,
        weekday,
      }),
    ])

    const rows = [...gridRows, ...unrecordedRows]

    const map = buildFreeSlots({
      windows,
      rows,
      slotMinutesByDoctorId: { [doctorId]: slotMinutes },
      excludeAppointmentId,
    })

    return map[doctorId] ?? []
  })

  if (Array.isArray(result)) return { ok: true, slots: result }
  if (typeof result === 'object' && result !== null && 'message' in result) return result
  return { ok: false, message: SLOT_PICKER.error }
}

export async function loadFreeSlotsForCycleAction(
  panel: Panel,
  doctorId: string,
  localDate: string,
): Promise<
  | { readonly ok: true; readonly slots: readonly string[] }
  | { readonly ok: false; readonly message: string }
> {
  return loadFreeSlotsAction(panel, doctorId, localDate)
}

type Parsed<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }

interface ParsedPayment {
  readonly amount: bigint
  readonly discountAmount: bigint
  readonly discountReason: string | null
  readonly method: PaymentMethod
  readonly note: string | null
}

function parseResultInput(input: ResultInput): Parsed<{ readonly payment: ParsedPayment | null }> {
  const paidText = (input.paidAmount ?? '').trim()
  if (paidText === '' && !input.discountAmount) return { ok: true, value: { payment: null } }

  const amount = paidText ? parseTomanToRial(paidText) : 0n
  if (amount === null || amount < 0n || (amount === 0n && !input.discountAmount)) {
    return { ok: false, message: RESULT_POPUP.moneyInvalid }
  }

  const discountAmount = parseOptionalTomanToRial(input.discountAmount)
  if (discountAmount === null) {
    return { ok: false, message: RESULT_POPUP.moneyInvalid }
  }

  const method =
    input.method !== undefined && isMember(PaymentMethod, input.method)
      ? input.method
      : PaymentMethod.Cash

  const reason =
    input.discountReason === undefined || input.discountReason.trim() === ''
      ? null
      : input.discountReason.trim()

  return {
    ok: true,
    value: {
      payment: {
        amount,
        discountAmount,
        discountReason: reason,
        method,
        note: null,
      },
    },
  }
}

function parseTomanToRial(value: string): bigint | null {
  const trimmed = normalizeDigits(value.trim())
  if (!/^\d+$/.test(trimmed)) return null
  return BigInt(trimmed) * 10n
}

function parseOptionalTomanToRial(value: string | undefined): bigint | null {
  if (value === undefined || value.trim() === '') return 0n
  return parseTomanToRial(value)
}

export async function reverseSession(id: string, reason: string) {
  if (!reason.trim() || reason.length > 500) return 'علت بازگردانی الزامی است.'
  const result = await inTenantScope('admin', async ({ tx, ctx, session, tenantId, userId }) => {
    requirePermission(ctx, 'record_appointment_result')
    requirePermission(ctx, 'act_on_cycles')
    requirePermission(ctx, 'record_payment')
    const a = await tx.appointment.update({
      where: {
        id,
        tenantId,
        clinicId: ctx.clinicId ?? undefined,
        status: 'COMPLETED',
        isSlotBlock: false,
      },
      data: { status: 'ARRIVED', serviceOutcome: null, resultRecordedAt: null },
      select: {
        cycleId: true,
        resultNote: true,
        payments: { select: { id: true }, take: 1 },
        installments: { select: { id: true }, take: 1 },
        clinicId: true,
      },
    })
    check(!a.payments.length && !a.installments.length, 'جلسه سند مالی دارد و قابل بازگردانی نیست.')
    if (a.cycleId) {
      const c = await tx.treatmentCycle.findFirstOrThrow({ where: { id: a.cycleId, tenantId } })
      check(c.status !== 'ABANDONED', 'دوره بسته شده است.')
      const others = await tx.appointment.findMany({
        where: {
          tenantId,
          cycleId: c.id,
          status: {
            in: ['ARRIVED', 'BOOKED', 'AWAITING_ARRIVAL', 'RESULT_NOT_RECORDED', 'COMPLETED'],
          },
        },
        select: { id: true, status: true, scheduledAt: true },
        orderBy: { scheduledAt: 'desc' },
      })
      check(
        others[0]?.id === id && others.slice(1).every((o) => o.status === 'COMPLETED'),
        'فقط آخرین جلسه بدون رزرو بعدی قابل برگشت است.',
      )
      await tx.treatmentCycle.update({
        where: { id: c.id, tenantId, updatedAt: c.updatedAt },
        data: {
          completedSessions: others.length - 1,
          currentSessionNumber: others.length,
          lastSessionAt: others[1]?.scheduledAt ?? null,
          status: 'ACTIVE',
          nextDueDate: others[0].scheduledAt,
          inContactList: false,
        },
      })
    }
    await returnSessionStock(tx, session, 'admin', id, reason)
    await tx.operationRecord.create({
      data: {
        tenantId,
        scope: a.clinicId,
        area: 'inventory',
        kind: 'reversal',
        actor: userId,
        ref: crypto.randomUUID(),
        payload: JSON.stringify({ appointment: id, reason, previousNote: a.resultNote }),
      },
    })
    return { ok: true as const }
  })
  if (!result.ok) return result.message
  revalidatePath('/', 'layout')
  return 'جلسه به وضعیت حاضر برگشت.'
}
