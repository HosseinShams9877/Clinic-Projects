'use server'

import { revalidatePath } from 'next/cache'
import { prisma, runInTenantScope } from '@/core/db'
import { asLocalDate, asLocalTime, fromClockParts, toUtcInstant, fromUtcInstant, addLocalMonths, todayLocalDate } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import type { TenantContext } from '@/core/tenant'
import { PaymentMethod, PaymentKind, isMember } from '@/core/constants'
import { ValidationError } from '@/core/types'
import { recordFollowUp, rescheduleDueDate, readDebtSettings } from '@/modules/debts'
import type { Panel } from '@/app/_shell/navigation'
import {requirePermission} from '@/modules/roles-permissions'
import { resolveStaffPanel } from '@/app/_shell/session'
import { stripOverrideTokens } from '@/app/_payments/installment-overrides'
import { advanceInstallmentSchedule, editInstallmentStage, installmentSchedule, stripScheduleState, type PlanRecord } from '@/modules/payments'
import { moduleFailureMessage } from '../_shared/module-failure'

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

const NOTE_MAX_LENGTH = 500
const MIDNIGHT = fromClockParts({ hour: 0, minute: 0 })

export interface RecordPaymentInput {
  readonly amount: string
  readonly method: string
  readonly kind: string
  readonly discountAmount: string
  readonly discountReason: string | null
  readonly note: string | null
  readonly installmentId?: string | null
}

export interface FollowUpInput {
  readonly nextContactAt: string
  readonly note?: string | null
}

export interface RescheduleInput {
  readonly dueDate: string
}

interface ScopeArgs {
  readonly tx: Parameters<Parameters<typeof runInTenantScope<unknown>>[2]>[0]
  readonly ctx: TenantContext
  readonly tenantId: string
  readonly userId: string
}

async function inTenantScope<T>(
  panel: Panel,
  target: {appointmentId?:string,installmentId?:string,follow:boolean},
  block: (args: ScopeArgs) => Promise<T>,
): Promise<T | { readonly ok: false; readonly message: string }> {
  const session = await resolveStaffPanel(panel)
  return runInTenantScope(session.permissions, prisma(), async(tx) =>{
    const ctx=session.permissions
    requirePermission(ctx,target.follow?'follow_up_debt':'record_payment')
    if(!target.appointmentId&&!target.installmentId)throw new Error('INVALID_RECORD')
    const appointment = await tx.appointment.findFirstOrThrow({where:{tenantId:ctx.tenantId,...(target.appointmentId?{id:target.appointmentId}:{installments:{some:{id:target.installmentId!}}}),...(ctx.role==='DOCTOR'?{doctorId:ctx.userId}:{}),...(ctx.clinicId?{clinicId:ctx.clinicId}:{})},select:{id:true,customerId:true}})
    {
      // Serialize plan edits and receipts for this appointment before reading the balance.
      await tx.appointment.update({where:{id:appointment.id,tenantId:ctx.tenantId},data:{updatedAt:realClock()}})
    }
    const answer = await block({
      tx,
      ctx: session.permissions,
      tenantId: session.tenantId,
      userId: session.permissions.userId,
    })
    return { answer, customerId: appointment.customerId }
  }, { timeout: 15000, maxWait: 5000 }).then(({answer,customerId}) => {
    if (!(answer && typeof answer === 'object' && 'ok' in answer && answer.ok === false)) {
      revalidateDebts()
      if (customerId) revalidateCustomer(customerId)
    }
    return answer
  }).catch((error: unknown) => {
    console.error('\n\n🚨 [Error in inTenantScope] 🚨\n', error, '\n\n')
    return { ok: false, message: moduleFailureMessage(error) } as const
  })
}

const SUCCESS = { succeeded: true } as const

function revalidateDebts(): void {
  revalidatePath('/reception/debts')
  revalidatePath('/admin/debts')
  revalidatePath('/doctor/debts')
  revalidatePath('/admin/installments')
  revalidatePath('/reception/installments')
  revalidatePath('/doctor/installments')
  for (const panel of ['admin', 'reception', 'doctor']) {
    revalidatePath('/' + panel + '/financial-reports')
    revalidatePath('/' + panel + '/operations/receivables')
    revalidatePath('/' + panel + '/operations/costs')
  }
  revalidatePath('/account/payments')
}

/**
 * 👈 صفحه‌ی پروفایلِ مشتری در سه پنل. مسیرها مثل internal-notes-actions هستند:
 * ادمین `/admin/customer/:id` و منشی/پزشک `/reception|doctor/customers/:id`.
 */
function revalidateCustomer(customerId: string): void {
  revalidatePath(`/admin/customer/${customerId}`)
  revalidatePath(`/reception/customers/${customerId}`)
  revalidatePath(`/doctor/customers/${customerId}`)
}

/**
 * 👈 آپدیت paidAmount فقط روی اقساط باز. به رکوردهای تسویه‌شده دست نمی‌زنه.
 */
async function syncInstallmentPaidAmount(
  tx: ScopeArgs['tx'],
  installments: readonly (PlanRecord & {id:string; tenantId:string})[],
  totalPlanAmount: bigint,
  newPaidTotal: bigint,
) {
  let capped = newPaidTotal
  if (capped > totalPlanAmount) capped = totalPlanAmount

  for (const inst of installments) {
    const instTotal = inst.totalPlanAmount ?? inst.amount
    if (inst.paidAmount < instTotal && capped >= inst.paidAmount) {
      await tx.installment.update({
        where: { id: inst.id },
        data: { paidAmount: capped, note: advanceInstallmentSchedule(inst, capped) },
      })
    }
  }
  return capped
}

export async function recordPaymentAction(
  panel: Panel,
  appointmentId: string,
  input: RecordPaymentInput,
): Promise<ActionResult> {
  const method = input.method
  const kind = input.kind
  if (!isMember(PaymentMethod, method) || !isMember(PaymentKind, kind)) {
    return { ok: false, message: moduleFailureMessage(new Error('invalid payment input')) }
  }

  const amountBigInt = asAmount(input.amount)
  const discountBigInt = asAmount(input.discountAmount)

  const result = await inTenantScope(panel, {appointmentId,follow:false}, async ({ tx, ctx, tenantId }) => {
    const now = realClock()

    const appointment = await tx.appointment.findUnique({
      where: { id: appointmentId, tenantId },
      select: { customerId: true, priceAtBooking: true },
    })

    if (!appointment || !appointment.customerId) {
      throw new Error('Appointment or customer not found')
    }

    const openInstallment = await activePlan(tx, tenantId, appointmentId, input.installmentId)
    if (input.installmentId && !openInstallment) return {ok:false as const,message:'سررسید فعال پیدا نشد.'}
    const totalPaidBefore = await tx.payment.aggregate({
      where: { tenantId, appointmentId },
      _sum: { amount: true, discountAmount: true },
    })
    const paidSoFar = (totalPaidBefore._sum.amount ?? 0n) + (totalPaidBefore._sum.discountAmount ?? 0n)

    const totalPlan = openInstallment ? (openInstallment.totalPlanAmount ?? openInstallment.amount) : 0n
    const ceiling = openInstallment ? totalPlan - openInstallment.paidAmount : appointment.priceAtBooking - paidSoFar

    if (amountBigInt + discountBigInt > ceiling) {
      return {
        ok: false as const,
        message: 'مبلغ پرداختی نمی‌تواند بیشتر از باقی‌مانده بدهی باشد.',
      }
    }

    if (amountBigInt > 0n || discountBigInt > 0n) {
      await tx.payment.create({
        data: {
          tenantId,
          appointmentId,
          customerId: appointment.customerId,
          recordedByUserId: ctx.userId,
          amount: amountBigInt,
          method,
          kind,
          discountAmount: discountBigInt,
          discountReason: input.discountReason,
          note: input.note,
          paidAt: now,
          installmentId: openInstallment?.id ?? null,
        },
      })
    }

    if (openInstallment && amountBigInt + discountBigInt > 0n) {
      await syncInstallmentPaidAmount(
        tx,
        [openInstallment],
        totalPlan,
        openInstallment.paidAmount + amountBigInt + discountBigInt,
      )
    }

    await tx.appointment.update({
      where: { id: appointmentId, tenantId },
      data: {
        resultNote: input.note || null,
        resultRecordedAt: now,
        status: 'COMPLETED',
      },
    })

    return SUCCESS
  })

  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function recordPaymentWithInstallmentsAction(
  panel: Panel,
  appointmentId: string,
  customerId: string,
  input: {
    amount: string
    method: string
    installmentCount: number
    firstDueDate: string
    installmentInterval?: string
    discountAmount?: string 
    discountReason?: string | null 
    forceInstallment?: boolean 
    note?: string | null
    installmentId?: string | null
  }
): Promise<ActionResult> {
  let dbMethod = input.method
  if (input.method === 'POS' || input.method === 'CARD_TO_CARD') {
    dbMethod = 'CARD'
  }

  const amountBigInt = asAmount(input.amount)
  const discountBigInt = asAmount(input.discountAmount || '0')

  const result = await inTenantScope(panel, {appointmentId,follow:false}, async ({ tx, ctx, tenantId }) => {
    const now = realClock()
    const settings = await readDebtSettings(tx, tenantId)

    const appointment = await tx.appointment.findUnique({
      where: { id: appointmentId, tenantId },
      select: { customerId: true, priceAtBooking: true }
    })

    if (!appointment || !appointment.customerId) {
      throw new Error('Appointment or customer not found')
    }

    const realCustomerId = appointment.customerId

    const totalPaidBefore = await tx.payment.aggregate({
      where: { tenantId, appointmentId },
      _sum: { amount: true, discountAmount: true },
    })
    const paidSoFar = (totalPaidBefore._sum.amount ?? 0n) + (totalPaidBefore._sum.discountAmount ?? 0n)

    const currentInstallment = await activePlan(tx, tenantId, appointmentId, input.installmentId)
    if (input.installmentId && !currentInstallment) return {ok:false as const,message:'سررسید فعال پیدا نشد.'}
    const totalDebt = currentInstallment
      ? (currentInstallment.totalPlanAmount ?? currentInstallment.amount)
      : appointment.priceAtBooking

    const intervalMonths = input.installmentInterval
      ? Number(input.installmentInterval.replace('_MONTH', ''))
      : 1

    const isInstallmentMode = input.method === 'INSTALLMENT' || input.method === 'CHEQUE' || input.forceInstallment

    const currentInstallmentTotal = currentInstallment
      ? (currentInstallment.totalPlanAmount ?? currentInstallment.amount)
      : appointment.priceAtBooking

    const limitCheck = currentInstallment
      ? (currentInstallmentTotal - currentInstallment.paidAmount)
      : (appointment.priceAtBooking - paidSoFar)

    /**
     * The balance a re-installment redistributes. The dialog pre-fills `amount` with
     * the remaining figure and the desk may edit it — but when the field is cleared
     * (or only a discount is sent), the debt left to re-bill is the **outstanding
     * balance**, not the price the visit was booked at. Falling back to
     * `priceAtBooking` here re-charged what the customer had already paid — a
     * «بازتعریف» that turned ۲٬۰۰۰٬۰۰۰ of settled debt back into ۲٬۰۰۰٬۰۰۰ owed —
     * and it is the same `limitCheck` the desk-payment branch guards with, so the
     * two paths cannot disagree about what remains.
     */
    const outstandingBalance = limitCheck

    if (!isInstallmentMode && amountBigInt + discountBigInt > limitCheck) {
      return {
        ok: false as const,
        message: 'مبلغ پرداختی نمی‌تواند بیشتر از باقی‌مانده این قسط باشد.',
      }
    }

    if (isInstallmentMode && amountBigInt > 0n && amountBigInt + discountBigInt > outstandingBalance) {
      return {
        ok: false as const,
        message: 'مبلغ پرداختی نمی‌تواند بیشتر از باقی‌مانده این قسط باشد.',
      }
    }

    if (isInstallmentMode && input.installmentCount > 0) {
      if (!Number.isInteger(input.installmentCount) || input.installmentCount > 60 || intervalMonths < 1 || intervalMonths > 12 || !Number.isInteger(intervalMonths)) return {ok:false as const,message:'تعداد یا فاصله اقساط معتبر نیست.'}
      const allInstallments = await tx.installment.findMany({
        where: { appointmentId, tenantId },
        orderBy: { sequence: 'desc' },
      })

      const remainingAmount = outstandingBalance - discountBigInt

      if (remainingAmount <= 0n) {
        return { ok: false, message: 'بدهی به طور کامل پرداخت شده است.' }
      }

      // 👈 بستن همه‌ی اقساط قبلی (تسویه کامل)
      for (const inst of allInstallments) {
        await tx.installment.update({
          where: { id: inst.id },
          data: { 
            totalPlanAmount: inst.paidAmount, 
            paidAmount: inst.paidAmount,      
            totalPlanCount: inst.totalPlanCount || 1,
          }
        })
      }

      const maxSequence = allInstallments.length > 0 
        ? Math.max(...allInstallments.map(i => i.sequence))
        : 0

           let baseDate: Date
      
      // 👈 اگر کاربر تاریخ جدیدی در فرم انتخاب کرده، از همون استفاده کن
      if (input.firstDueDate && input.firstDueDate !== todayLocalDate(realClock())) {
        baseDate = toUtcInstant(
          asLocalDate(input.firstDueDate),
          MIDNIGHT,
          settings.utcOffsetMinutes,
        )
      } else if (currentInstallment && intervalMonths > 0) {
        // در غیر این صورت، از تاریخ قسط قبلی + فاصله ماه‌ها استفاده کن
        const currentLocalDate = fromUtcInstant(currentInstallment.dueAt, settings.utcOffsetMinutes).localDate
        const nextLocalDate = addLocalMonths(currentLocalDate, intervalMonths)
        baseDate = toUtcInstant(nextLocalDate, MIDNIGHT, settings.utcOffsetMinutes)
      } else {
        baseDate = toUtcInstant(
          asLocalDate(input.firstDueDate || '1405-01-01'),
          MIDNIGHT,
          settings.utcOffsetMinutes,
        )
      }
      
      const newPerInstallmentAmount = remainingAmount / BigInt(input.installmentCount)
      if (newPerInstallmentAmount === 0n) throw new Error('Invalid installment amount')

      const newInstallment = await tx.installment.create({
        data: {
          tenantId,
          appointmentId,
          sequence: maxSequence + 1,
          amount: newPerInstallmentAmount,
          paidAmount: 0n,
          dueAt: baseDate,
          totalPlanAmount: remainingAmount,
          totalPlanCount: input.installmentCount,
          intervalMonths,
          type: input.method === 'CHEQUE' ? 'CHEQUE' : 'INSTALLMENT',
          // 👈 ویرایش موقتِ مرحله‌ی قبل نباید به طرح جدید نشت کند
          note: stripScheduleState(stripOverrideTokens(input.note ?? null)),
        }
      })

      if (discountBigInt > 0n) {
        await tx.payment.create({
          data: {
            tenantId,
            appointmentId,
            customerId: realCustomerId, 
            recordedByUserId: ctx.userId,
            amount: 0n,
            discountAmount: discountBigInt,
            discountReason: input.discountReason || null,
            method: dbMethod,
            kind: PaymentKind.Final,
            note: 'تخفیف هنگام قسطی کردن',
            paidAt: now,
            installmentId: newInstallment.id,
          }
        })
      }
    } else if (amountBigInt > 0n || discountBigInt > 0n) {
      if (!isMember(PaymentMethod, dbMethod)) {
        return { ok: false, message: moduleFailureMessage(new Error('invalid method')) }
      }

      await tx.payment.create({
        data: {
          tenantId,
          appointmentId,
          customerId: realCustomerId,
          recordedByUserId: ctx.userId,
          amount: amountBigInt,
          method: dbMethod,
          kind: PaymentKind.Partial,
          discountAmount: discountBigInt,
          discountReason: input.discountReason || null,
          note: input.note || null,
          paidAt: now,
          installmentId: currentInstallment?.id ?? null,
        }
      })

      if (currentInstallment && amountBigInt + discountBigInt > 0n) {
        await syncInstallmentPaidAmount(
          tx,
          [currentInstallment],
          totalDebt,
          currentInstallment.paidAmount + amountBigInt + discountBigInt,
        )
      }
    }

    await tx.appointment.update({
      where: { id: appointmentId, tenantId },
      data: {
        resultNote: input.note || null,
        resultRecordedAt: now,
        status: 'COMPLETED',
      }
    })

    return SUCCESS
  })

  if (!('succeeded' in result)) {
    return result
  }
  
  return { ok: true }
}

export async function recordFollowUpWithDetailsAction(
  panel: Panel,
  appointmentId: string,
  input: {
    contactMethod: 'PHONE' | 'SMS'
    result: string
    note: string
    promiseDate?: string
    promiseTime?: string
    nextFollowUpDate: string
    nextFollowUpTime: string
    createReminder: boolean
  }
): Promise<ActionResult> {
  const result = await inTenantScope(panel, {appointmentId,follow:true}, async ({ tx, ctx, tenantId }) => {
    const now = realClock()

    const resultLabels: Record<string, string> = {
      PROMISE_TO_PAY: 'وعده پرداخت',
      NO_ANSWER: 'تماس شد؛ پاسخ نداد',
      SMS_SENT: 'پیامک ارسال شد',
      DISCOUNT_REQUEST: 'درخواست تخفیف',
      PROMISE_TOMORROW: 'قول پرداخت تا فردا',
      AWAITING_REVIEW: 'در انتظار بررسی',
    }
    const resultText = resultLabels[input.result] || input.result

    // 👈 اضافه کردن تاریخ وعده پرداخت به متن پیگیری
    let finalNote = input.note ? `${resultText} - ${input.note}` : resultText
    if (input.promiseDate) {
      finalNote += ` [وعده: ${input.promiseDate}]`
    }

    const nextContactDate = await asInstant(tx, tenantId, input.nextFollowUpDate)

    await recordFollowUp({
      tx,
      ctx,
      appointmentId,
      nextContactAt: nextContactDate,
      note: finalNote,
      now,
    })

    await tx.appointment.update({
      where: { id: appointmentId, tenantId },
      data: {
        debtFollowUpAt: now,
        debtFollowUpNote: finalNote,
        debtNextContactAt: nextContactDate,
      }
    })

    return SUCCESS
  })

  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function recordFollowUpAction(
  panel: Panel,
  appointmentId: string,
  input: FollowUpInput,
): Promise<ActionResult> {
  const note = normaliseNote(input.note)
  if (note !== null && note.length > NOTE_MAX_LENGTH) {
    return {
      ok: false,
      message: moduleFailureMessage(
        new ValidationError('The follow-up note is longer than the ceiling', {
          messageKey: 'debt.noteTooLong',
          detail: { length: note.length },
        }),
      ),
    }
  }

  const result = await inTenantScope(panel, {appointmentId,follow:true}, async ({ tx, ctx, tenantId }) => {
    await recordFollowUp({
      tx,
      ctx,
      appointmentId,
      nextContactAt: await asInstant(tx, tenantId, input.nextContactAt),
      note,
      now: realClock(),
    })
    return SUCCESS
  })

  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function rescheduleDueDateAction(
  panel: Panel,
  appointmentId: string,
  input: RescheduleInput,
): Promise<ActionResult> {
  const result = await inTenantScope(panel, {appointmentId,follow:true}, async ({ tx, ctx, tenantId }) => {
    const plan = await activePlan(tx, tenantId, appointmentId)
    if (plan) {
      const {utcOffsetMinutes} = await readDebtSettings(tx, tenantId)
      const stage = installmentSchedule(plan, utcOffsetMinutes)[0]
      const note = stage && editInstallmentStage(plan, stage.index, stage.amount, input.dueDate, utcOffsetMinutes)
      if (!note) return {ok:false as const,message:'تاریخ سررسید معتبر نیست.'}
      await tx.installment.update({where:{id:plan.id,tenantId},data:{note}})
      return SUCCESS
    }
    await rescheduleDueDate({
      tx,
      ctx,
      appointmentId,
      dueDate: await asInstant(tx, tenantId, input.dueDate),
      now: realClock(),
    })
    return SUCCESS
  })

  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function recordInstallmentPaymentAction(
  panel: Panel,
  installmentId: string,
  input: { amount: string; method: string; receiveDate: string; receiveTime: string; stageIndex?: number; expectedPaid?: string }
): Promise<ActionResult> {
  let dbMethod = input.method
  if (input.method === 'POS' || input.method === 'CARD_TO_CARD') dbMethod = 'CARD'
  const paymentAmount = asAmount(input.amount)

  const result = await inTenantScope(panel, {installmentId,follow:false}, async ({ tx, ctx, tenantId, userId }) => {
    const currentInstallment = await tx.installment.findUnique({
      where: { id: installmentId, tenantId },
      include: { appointment: { select: { customerId: true } } }
    })
    
    if (!currentInstallment || !currentInstallment.appointment.customerId) {
      throw new Error('Installment not found')
    }
    if (!isMember(PaymentMethod, dbMethod)) {
      return { ok: false, message: 'روش پرداخت نامعتبر است' }
    }

    const customerId = currentInstallment.appointment.customerId
    const appointmentId = currentInstallment.appointmentId

    const settings = await readDebtSettings(tx, tenantId)
    const stage = installmentSchedule(currentInstallment, settings.utcOffsetMinutes)[0]
    if (!stage || paymentAmount <= 0n || paymentAmount > stage.amount ||
        (input.stageIndex !== undefined && stage.index !== input.stageIndex) ||
        (input.expectedPaid !== undefined && String(currentInstallment.paidAmount) !== input.expectedPaid)) {
      return { ok: false, message: 'مبلغ یا وضعیت این سررسید تغییر کرده است. صفحه را تازه کنید.' }
    }

    // 👈 تاریخ و ساعت دریافت از فرم — وقتی فرم چیزی نگفته، همان لحظه ثبت می‌خوره
    const paidAt = await asReceiveInstant(tx, tenantId, input.receiveDate, input.receiveTime)

    await tx.payment.create({
      data: {
        tenantId,
        appointmentId,
        customerId,
        recordedByUserId: userId,
        amount: paymentAmount,
        method: dbMethod,
        kind: PaymentKind.Partial,
        discountAmount: 0n,
        discountReason: null,
        note: `پرداخت بابت سررسید ${stage.index + 1} · ${stage.day}`,
        paidAt,
        installmentId: currentInstallment.id,
      }
    })

    const paidAmount = currentInstallment.paidAmount + paymentAmount
    await tx.installment.update({
      where: {id: installmentId, tenantId},
      data: { paidAmount, note: advanceInstallmentSchedule(currentInstallment, paidAmount, settings.utcOffsetMinutes) },
    })
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function updateInstallmentAction(
  panel: Panel,
  installmentId: string,
  input: { newDueDate: string; newAmount: string; stageIndex?: number; expectedPaid?: string }
): Promise<ActionResult> {
  const result = await inTenantScope(panel, {installmentId,follow:false}, async ({ tx, tenantId }) => {
    const row = await tx.installment.findUniqueOrThrow({where:{id:installmentId,tenantId}})
    const settings = await readDebtSettings(tx, tenantId)
    const first = installmentSchedule(row, settings.utcOffsetMinutes)[0]
    const note = first && editInstallmentStage(row, input.stageIndex ?? first.index, asAmount(input.newAmount), input.newDueDate, settings.utcOffsetMinutes)
    if (!note || (input.expectedPaid !== undefined && input.expectedPaid !== String(row.paidAmount))) {
      return {ok:false as const, message:'تاریخ یا مبلغ سررسید معتبر نیست یا مانده تغییر کرده است.'}
    }
    await tx.installment.update({where:{id:row.id,tenantId},data:{note}})
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  return {ok:true}
}

export async function updateFutureInstallmentsAction(
  panel: Panel,
  appointmentId: string,
  currentSequence: number,
  input: { newAmount: string; newIntervalMonths: number }
): Promise<ActionResult> {
  const result = await inTenantScope(panel, {appointmentId,follow:false}, async ({ tx, tenantId }) => {
    const amountBigInt = asAmount(input.newAmount)
    const settings = await readDebtSettings(tx, tenantId)
    
    const futureInstallments = await tx.installment.findMany({
      where: { appointmentId, tenantId, sequence: { gt: currentSequence } },
      orderBy: { sequence: 'asc' }
    })

    for (let i = 0; i < futureInstallments.length; i++) {
      const inst = futureInstallments[i]
      if (!inst) continue

      const currentLocalDate = fromUtcInstant(inst.dueAt, settings.utcOffsetMinutes).localDate
      // 👈 استفاده از addLocalMonths برای دقت کامل روی روز ماه
      const nextLocalDate = addLocalMonths(currentLocalDate, input.newIntervalMonths)
      const nextDueDate = toUtcInstant(nextLocalDate, MIDNIGHT, settings.utcOffsetMinutes)
      
      await tx.installment.update({
        where: { id: inst.id },
        data: { amount: amountBigInt, dueAt: nextDueDate, intervalMonths: input.newIntervalMonths }
      })
    }
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  return { ok: true }
}

export async function deleteInstallmentAction(
  panel: Panel,
  installmentId: string
): Promise<ActionResult> {
  const result = await inTenantScope(panel, {installmentId,follow:false}, async ({ tx, tenantId }) => {
    const inst = await tx.installment.findUnique({ where: { id: installmentId, tenantId } })
    if (!inst) return SUCCESS
    
    // End the plan; preserve linked receipts and return the unpaid balance to the open debt.
    await tx.installment.update({
      where:{id:installmentId,tenantId},
      data:{totalPlanAmount: inst.paidAmount},
    })
    
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  return { ok: true }
}

async function activePlan(tx: ScopeArgs['tx'], tenantId: string, appointmentId: string, installmentId?: string | null) {
  const plans = await tx.installment.findMany({
    where:{tenantId,appointmentId,...(installmentId ? {id:installmentId} : {})},
    orderBy:{sequence:'desc'},
  })
  return plans.find(plan => plan.paidAmount < (plan.totalPlanAmount ?? plan.amount)) ?? null
}

function asAmount(text: string | null): bigint {
  const digits = (text ?? '').replace(/[^\d]/g, '')
  if (digits === '') return 0n
  return BigInt(digits)
}

async function asInstant(tx: ScopeArgs['tx'], tenantId: string, localDate: string): Promise<Date> {
  const settings = await readDebtSettings(tx, tenantId)
  return toUtcInstant(asLocalDate(localDate), MIDNIGHT, settings.utcOffsetMinutes)
}

/**
 * 👈 لحظه‌ای که فرم پرداخت قسط برای دریافت ثبت کرده.
 *
 * فرم همیشه یک تاریخ و ساعت می‌فرستد؛ وقتی مقدارها نامعتبر بودند (مثلاً قدیمی‌ترین
 * مسیرها که چیزی نمی‌فرستادند) به ساعت همین لحظه برمی‌گردد تا هیچ پرداختی بدون
 * مهر زمان ثبت نشود.
 */
async function asReceiveInstant(
  tx: ScopeArgs['tx'],
  tenantId: string,
  receiveDate: string,
  receiveTime: string,
): Promise<Date> {
  try {
    const settings = await readDebtSettings(tx, tenantId)
    return toUtcInstant(asLocalDate(receiveDate), asLocalTime(receiveTime), settings.utcOffsetMinutes)
  } catch {
    return realClock()
  }
}

function normaliseNote(note: string | null | undefined): string | null {
  if (note === null || note === undefined) return null
  const trimmed = note.trim()
  return trimmed === '' ? null : trimmed
}