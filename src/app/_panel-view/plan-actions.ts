'use server'
import { revalidatePath } from 'next/cache'
import { prisma, runInTenantScope } from '@/core/db'
import {
  asLocalDate,
  isValidLocalDate,
  isValidLocalTime,
  toLatinDigits,
  fromUtcInstant,
} from '@/core/localization'
import { requireFeature } from '../_shell/feature-session'
import { can } from '@/modules/roles-permissions'
import { plans, dueForPlan, type SessionPlan } from '@/modules/cycles/lib/session-plan'
import { readUtcOffsetMinutes } from '@/modules/cycles/lib/settings'

export async function savePlan(id: string, index: number, input: SessionPlan) {
  const { permissions: ctx } = await requireFeature('cycles')
  if (!can(ctx, 'act_on_cycles')) return 'دسترسی ویرایش دوره ندارید.'
  const price = toLatinDigits(input.price.trim()).replace(/[,٬]/g, '')
  if (
    !Number.isSafeInteger(index) ||
    index < 1 ||
    (input.deadline !== undefined &&
      input.deadline !== '' &&
      (!isValidLocalDate(input.deadline) ||
        asLocalDate(input.deadline) < asLocalDate(input.date))) ||
    (input.reminderDays !== undefined &&
      (!Number.isInteger(input.reminderDays) ||
        input.reminderDays < 0 ||
        input.reminderDays > 90)) ||
    !isValidLocalDate(input.date) ||
    !isValidLocalTime(input.time) ||
    (price && !/^[1-9]\d{0,14}$/.test(price))
  )
    return 'تاریخ، ساعت یا مبلغ معتبر نیست.'
  const result = await runInTenantScope(ctx, prisma(), async (tx) => {
    const row = await tx.treatmentCycle.findFirst({
      where: {
        tenantId: ctx.tenantId,
        id,
        doctorId: ctx.role === 'DOCTOR' ? ctx.userId : undefined,
        status: { in: ['ACTIVE', 'AT_RISK', 'DUE'] },
        service: { OR: [{ clinicId: null }, { clinicId: ctx.clinicId ?? undefined }] },
      },
      select: {
        sessionPlan: true,
        completedSessions: true,
        totalSessions: true,
        updatedAt: true,
        lastSessionAt: true,
        service: { select: { depositAmount: true } },
        appointments: {
          where: {
            status: { in: ['BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED', 'RESULT_NOT_RECORDED'] },
          },
          select: { id: true },
          take: 1,
        },
      },
    })
    if (
      !row ||
      index <= row.completedSessions ||
      index > row.totalSessions ||
      (index === row.completedSessions + 1 && row.appointments.length)
    )
      return 'این جلسه رزرو یا نهایی شده است. صفحه را تازه کنید.'
    const previous = plans(row.sessionPlan)
    if (!can(ctx, 'manage_services') && price && price !== (previous[index]?.price ?? ''))
      return 'دسترسی تغییر تعرفه ندارید.'
    if (price && BigInt(price) * 10n < row.service.depositAmount)
      return 'مبلغ جلسه کمتر از بیعانه است.'
    const offset = await readUtcOffsetMinutes(tx, ctx.tenantId)
    const date = asLocalDate(input.date)
    if (
      (row.lastSessionAt && date < fromUtcInstant(row.lastSessionAt, offset).localDate) ||
      Object.entries(previous).some(
        ([n, p]) =>
          Number(n) > row.completedSessions &&
          (Number(n) < index ? p.date >= date : Number(n) > index && p.date <= date),
      )
    )
      return 'ترتیب تاریخ جلسات را بررسی کنید.'
    const sessionPlan = JSON.stringify({
      ...previous,
      [index]: {
        date,
        time: input.time,
        reminderDays: input.reminderDays ?? 3,
        deadline: input.deadline ? asLocalDate(input.deadline) : '',
        price: can(ctx, 'manage_services') ? price : (previous[index]?.price ?? ''),
      },
    })
    const saved = await tx.treatmentCycle.updateMany({
      where: { id, tenantId: ctx.tenantId, updatedAt: row.updatedAt },
      data: {
        sessionPlan,
        ...(index === row.completedSessions + 1
          ? { nextDueDate: dueForPlan(sessionPlan, index, offset) }
          : {}),
      },
    })
    return saved.count ? '' : 'برنامه هم‌زمان تغییر کرد. صفحه را تازه کنید.'
  })
  if (!result)
    for (const panel of ['admin', 'doctor', 'reception']) revalidatePath('/' + panel + '/cycles')
  return result
}

export async function newCourse(
  customerId: string,
  serviceId: string,
  doctorId: string,
  total: number,
  days: number,
  date: string,
  time: string,
  advanceText = '',
  laserArea = '',
) {
  const { permissions: ctx } = await requireFeature('cycles')
  const tenantId = ctx.tenantId
  const normalized = toLatinDigits(advanceText.trim()).replace(/[٬,]/g, '') || '0'
  if (!/^\d{1,14}$/.test(normalized) || laserArea.length > 120) return 'مبلغ یا ناحیه معتبر نیست.'
  const advanceRial = BigInt(normalized) * 10n
  if (advanceRial > 0n && !can(ctx, 'record_payment')) return 'مجوز دریافت وجه ندارید.'
  if (
    !can(ctx, 'act_on_cycles') ||
    (!can(ctx, 'view_all_customers') && !can(ctx, 'view_own_customer_records')) ||
    (ctx.role === 'DOCTOR' && doctorId !== ctx.userId)
  )
    return 'دسترسی ثبت دوره ندارید.'
  if (
    ![days, total].every((n) => Number.isInteger(n) && n > 0 && n <= 365) ||
    !isValidLocalDate(date) ||
    !isValidLocalTime(time)
  )
    return 'برنامه دوره معتبر نیست.'
  const result = await runInTenantScope(ctx, prisma(), async (tx) => {
    const customer = await tx.customer.findFirst({
      where: {
        id: customerId,
        tenantId,
        isActive: true,
        primaryDoctorId: can(ctx, 'view_all_customers') ? undefined : ctx.userId,
        OR: [{ primaryClinicId: null }, { primaryClinicId: ctx.clinicId ?? undefined }],
      },
      select: { id: true },
    })
    const provider = await tx.serviceDoctor.findFirst({
      where: {
        serviceId,
        doctorId,
        tenantId,
        service: {
          tenantId,
          isActive: true,
          OR: [{ clinicId: null }, { clinicId: ctx.clinicId ?? undefined }],
        },
        doctor: {
          tenantId,
          isActive: true,
          memberships: {
            some: {
              tenantId,
              isActive: true,
              role: 'DOCTOR',
              OR: [{ clinicId: null }, { clinicId: ctx.clinicId ?? undefined }],
            },
          },
        },
      },
      select: { doctorId: true },
    })
    if (!customer || !provider) return 'مراجع، پزشک یا خدمت در دسترس نیست.'
    await tx.customer.update({
      where: { id: customerId, tenantId },
      data: { updatedAt: new Date() },
      select: { id: true },
    })
    const open = await tx.treatmentCycle.findFirst({
      where: {
        tenantId,
        serviceId,
        doctorId,
        customerId,
        status: { in: ['ACTIVE', 'DUE', 'AT_RISK'] },
      },
      select: { id: true },
    })
    if (open) return 'برای این خدمت و پزشک یک دوره باز وجود دارد.'
    const sessionPlan = JSON.stringify({ 1: { date: asLocalDate(date), time, price: '' } })
    const startedAt = dueForPlan(sessionPlan, 1, await readUtcOffsetMinutes(tx, tenantId))!
    if (
      await tx.treatmentCycle.findFirst({
        where: { tenantId, serviceId, customerId, startedAt },
        select: { id: true },
      })
    )
      return 'در این ساعت دوره‌ای برای این خدمت ثبت شده است.'
    await tx.treatmentCycle.create({
      data: {
        tenantId,
        serviceId,
        doctorId,
        customerId,
        advanceRial,
        advanceRemaining: advanceRial,
        advanceReceivedBy: advanceRial ? ctx.userId : null,
        advanceReceivedAt: advanceRial ? new Date() : null,
        laserArea: laserArea.trim() || null,
        intervalDays: days,
        totalSessions: total,
        startedAt,
        status: 'ACTIVE',
        sessionPlan,
        nextDueDate: startedAt,
      },
    })
    return ''
  })
  if (!result)
    for (const panel of ['admin', 'doctor', 'reception']) {
      revalidatePath('/' + panel + '/cycles')
      revalidatePath('/' + panel + (panel === 'admin' ? '/customer/' : '/customers/') + customerId)
    }
  return result
}
