'use server'

import { revalidatePath } from 'next/cache'
import { AppointmentSource, Permission, Role } from '@/core/constants'
import { prisma, runInTenantReadScope, runInTenantScope } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { realClock } from '@/core/lib/clock'
import {
  addLocalDays,
  asLocalDate,
  asLocalTime,
  fromUtcInstant,
  jalaliWeekday,
  minutesToTime,
  normalizeDigits,
  normalizeForSearch,
  timeToMinutes,
  toUtcInstant,
} from '@/core/localization'
import {
  bookAppointment,
  doctorWindowsOnDay,
  readBookingSettings,
  updateAppointment,
} from '@/modules/appointments'
import { attributeAppointmentToCampaign } from '@/modules/campaigns'
import { bookableServices, loadBookableService } from '@/modules/services'
import { requirePermission } from '@/modules/roles-permissions'
import { requireAi } from '../_shell/ai'
import { resolveStaffPanel } from '../_shell/session'
import { appointmentsFailureMessage } from '../_appointments/support'
import { copy } from './catalog'

export type Desk = 'admin' | 'reception'
/**
 * One slot question. For a move, `previous` and `version` name the appointment
 * being moved, and `doctor` and `service` are the ones it should end up with:
 * the appointment's own unless the desk named others.
 */
export type RequestSlot = {
  doctor: string
  date: string
  service: string
  person: string
  previous: string
  version: string
}

async function authorize(panel: Desk) {
  requireAi()
  if (panel !== 'admin' && panel !== 'reception') throw Error('Wrong panel')
  const { permissions: ctx } = await resolveStaffPanel(panel)
  requirePermission(ctx, Permission.ManageAppointments)
  requirePermission(ctx, Permission.ViewAllSchedules)
  requirePermission(ctx, Permission.ViewAllCustomers)
  return ctx
}

function doctors(ctx: TenantContext) {
  return {
    tenantId: ctx.tenantId,
    isActive: true,
    role: Role.Doctor,
    user: { tenantId: ctx.tenantId, isActive: true },
    ...(ctx.clinicId ? { OR: [{ clinicId: ctx.clinicId }, { clinicId: null }] } : {}),
  }
}

export async function deskOptions(panel: Desk) {
  const ctx = await authorize(panel)
  return runInTenantReadScope(ctx, prisma(), async (tx) => {
    const [settings, staff, services, links] = await Promise.all([
      readBookingSettings(tx, ctx.tenantId),
      tx.membership.findMany({
        where: doctors(ctx),
        select: { userId: true, user: { select: { firstName: true, lastName: true } } },
      }),
      bookableServices({ tx, ctx }),
      tx.serviceDoctor.findMany({
        where: { tenantId: ctx.tenantId },
        select: { doctorId: true, serviceId: true },
      }),
    ])
    return {
      today: fromUtcInstant(realClock(), settings.utcOffsetMinutes).localDate,
      staff: staff.map(({ userId, user }) => ({
        id: userId,
        name: user.firstName + ' ' + user.lastName,
      })),
      services: services.map(({ id, name, durationMinutes }) => ({
        id,
        name,
        durationMinutes,
        providers: links.filter((row) => row.serviceId === id).map((row) => row.doctorId),
      })),
    }
  })
}

function customers(ctx: TenantContext) {
  return {
    tenantId: ctx.tenantId,
    isActive: true,
    ...(ctx.clinicId ? { OR: [{ primaryClinicId: ctx.clinicId }, { primaryClinicId: null }] } : {}),
  }
}

export async function findPeople(panel: Desk, input: string) {
  const ctx = await authorize(panel)
  const q = normalizeForSearch(normalizeDigits(input.slice(0, 80)))
  if (q.length < 2 || (/^\d+$/.test(q) && q.length < 4)) return []
  return runInTenantReadScope(ctx, prisma(), async (tx) => {
    const rows = await tx.customer.findMany({
      where: {
        ...customers(ctx),
        AND: [{ OR: [{ searchName: { contains: q } }, { mobile: { contains: q } }] }],
      },
      select: { id: true, firstName: true, lastName: true, mobile: true },
      orderBy: { lastVisitAt: 'desc' },
      take: 10,
    })
    return rows.map((row) => ({
      id: row.id,
      name: [row.firstName, row.lastName].filter(Boolean).join(' ') + ' · ' + row.mobile.slice(-4),
    }))
  })
}

function upcoming(ctx: TenantContext, customerId: string) {
  if (!customerId || typeof customerId !== 'string') throw Error('Missing customer')
  return {
    tenantId: ctx.tenantId,
    ...(ctx.clinicId ? { clinicId: ctx.clinicId } : {}),
    customerId,
    customer: { is: customers(ctx) },
    status: { in: ['BOOKED', 'AWAITING_ARRIVAL'] },
    scheduledAt: { gt: realClock() },
    isSlotBlock: false,
    serviceId: { not: null },
  }
}

/**
 * The customer's upcoming appointments, soonest first. A day or an hour the
 * desk named narrows the search, so one far ahead is found past the page.
 */
export async function findBookings(panel: Desk, person: string, date = '', time = '') {
  const ctx = await authorize(panel)
  return runInTenantReadScope(ctx, prisma(), async (tx) => {
    const rows = await tx.appointment.findMany({
      where: {
        ...upcoming(ctx, person),
        ...(date ? { localDate: asLocalDate(date) } : {}),
        ...(time ? { localTime: asLocalTime(time) } : {}),
      },
      select: {
        id: true,
        localDate: true,
        localTime: true,
        doctorId: true,
        serviceId: true,
        updatedAt: true,
        durationMinutes: true,
      },
      orderBy: { scheduledAt: 'asc' },
      take: 25,
    })
    return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }))
  })
}

async function available(tx: TransactionClient, ctx: TenantContext, input: RequestSlot) {
  const { doctor, service, date, person, previous, version } = input
  if (
    ![doctor, service, date, person, previous, version].every(
      (v) => typeof v === 'string' && v.length < 150,
    ) ||
    !doctor ||
    !date ||
    (previous && (!person || !service))
  )
    throw Error('Invalid slot')
  const tenantId = ctx.tenantId
  if (
    person &&
    !(await tx.customer.findFirst({
      where: { ...customers(ctx), id: person },
      select: { id: true },
    }))
  )
    throw Error('Inactive')
  const day = asLocalDate(date)
  const settings = await readBookingSettings(tx, tenantId)
  const now = realClock()
  const { localDate, localTime } = fromUtcInstant(now, settings.utcOffsetMinutes)
  if (day < localDate) return []
  const [staff, windows, busy, holiday, leave, selected, links, old] = await Promise.all([
    tx.membership.findFirst({
      where: { ...doctors(ctx), userId: doctor },
      select: { userId: true },
    }),
    doctorWindowsOnDay({ tx, tenantId, clinicId: ctx.clinicId, weekday: jalaliWeekday(day) }),
    tx.appointment.findMany({
      where: {
        tenantId,
        localDate: date,
        ...(previous ? { id: { not: previous } } : {}),
        OR: [{ doctorId: doctor }, ...(person ? [{ customerId: person }] : [])],
        status: { notIn: ['CANCELLED', 'RESCHEDULED', 'NO_SHOW'] },
      },
      select: { localTime: true, durationMinutes: true },
    }),
    tx.holiday.findFirst({ where: { tenantId, localDate: date }, select: { id: true } }),
    tx.leaveRequest.findMany({
      where: {
        tenantId,
        doctorId: doctor,
        status: 'APPROVED',
        startDate: { lte: toUtcInstant(day, asLocalTime('23:59'), settings.utcOffsetMinutes) },
        endDate: { gte: toUtcInstant(day, asLocalTime('00:00'), settings.utcOffsetMinutes) },
      },
      select: { startDate: true, endDate: true },
    }),
    service ? loadBookableService({ tx, ctx, serviceId: service }) : null,
    service
      ? tx.serviceDoctor.findMany({
          where: { tenantId, serviceId: service },
          select: { doctorId: true },
        })
      : [],
    previous
      ? tx.appointment.findFirst({
          where: { ...upcoming(ctx, person), id: previous },
          select: {
            updatedAt: true,
            localTime: true,
            localDate: true,
            durationMinutes: true,
            doctorId: true,
            serviceId: true,
          },
        })
      : null,
  ])
  if (previous && (!old || old.updatedAt.toISOString() !== version)) throw Error('Stale booking')
  // A move keeps the appointment's own length unless its service is being changed.
  const kept = old && old.serviceId === service ? old.durationMinutes : undefined
  const unchanged = old && old.doctorId === doctor && old.serviceId === service
  if (
    !staff ||
    (holiday && !settings.bookingOnHolidays) ||
    (links.length && !links.some((l) => l.doctorId === doctor))
  )
    return []
  const times = new Set<string>()
  for (const range of windows.find((w) => w.id === doctor)?.ranges ?? []) {
    const step = range.slotMinutes
    if (step < 1) continue
    const duration = kept ?? selected?.durationMinutes ?? step
    for (let start = range.startMinute; start + duration <= range.endMinute; start += step) {
      const time = minutesToTime(start)
      if (
        (day === localDate && time <= localTime) ||
        (unchanged && old.localDate === date && old.localTime === time)
      )
        continue
      if (
        busy.some((row) => {
          const at = timeToMinutes(asLocalTime(row.localTime))
          return at < start + duration && at + row.durationMinutes > start
        })
      )
        continue
      const at = toUtcInstant(day, time, settings.utcOffsetMinutes).getTime()
      if (
        leave.some(
          (l) => l.startDate.getTime() < at + duration * 60000 && l.endDate.getTime() >= at,
        )
      )
        continue
      times.add(time)
    }
  }
  return [...times].sort()
}

/**
 * The free times of the first day that has any, from `input.date` on.
 *
 * `span` is how many days to look at and `period` keeps the morning or the
 * afternoon. With nothing free in the span, the answer is the asked day and no
 * times.
 */
export async function freeTimes(panel: Desk, input: RequestSlot, span = 1, period = '') {
  const ctx = await authorize(panel)
  const days = Math.min(Math.max(Math.trunc(Number(span)) || 1, 1), 14)
  return runInTenantReadScope(ctx, prisma(), async (tx) => {
    for (let i = 0; i < days; i++) {
      const date = addLocalDays(asLocalDate(input.date), i)
      const times = (await available(tx, ctx, { ...input, date })).filter(
        (time) => !period || (period === 'pm' ? time >= '12:00' : time < '12:00'),
      )
      if (times.length) return { date, times }
    }
    return { date: input.date, times: [] as string[] }
  })
}

export async function confirmSlot(panel: Desk, input: RequestSlot, time: string) {
  const ctx = await authorize(panel)
  const { tenantId } = ctx
  try {
    await runInTenantScope(
      ctx,
      prisma(),
      async (tx) => {
        const { doctor: doctorId, service: serviceId, person: customerId, previous } = input
        if (!customerId || !serviceId) throw Error('Incomplete')
        if (!(await available(tx, ctx, input)).includes(time)) throw Error('Unavailable')
        const localDate = asLocalDate(input.date)
        const localTime = asLocalTime(time)
        if (previous) {
          const lock = await tx.appointment.updateMany({
            where: {
              ...upcoming(ctx, customerId),
              id: previous,
              updatedAt: new Date(input.version),
            },
            data: { updatedAt: realClock() },
          })
          if (lock.count !== 1) throw Error('Stale booking')
          const old = await tx.appointment.findFirst({
            where: { tenantId, id: previous },
            select: { doctorId: true, serviceId: true },
          })
          // The doctor and the service change only when the desk named new ones.
          await updateAppointment({
            tx,
            ctx,
            appointmentId: previous,
            newLocalDate: localDate,
            newLocalTime: localTime,
            ...(old?.doctorId === doctorId ? {} : { doctorId }),
            ...(old?.serviceId === serviceId ? {} : { serviceId }),
          })
        } else {
          const service = await loadBookableService({ tx, ctx, serviceId })
          const created = await bookAppointment({
            tx,
            ctx,
            clinicId: ctx.clinicId ?? '',
            doctorId,
            customerId,
            serviceId,
            localDate,
            localTime,
            durationMinutes: service.durationMinutes,
            priceAtBooking: service.price,
            depositAmount: service.depositAmount,
            source: AppointmentSource.Reception,
          })
          await attributeAppointmentToCampaign({
            tx,
            tenantId,
            appointmentId: created.id,
            customerId,
            source: AppointmentSource.Reception,
          })
        }
      },
      { timeout: 12000 },
    )
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error &&
        ['Stale booking', 'Unavailable', 'Inactive'].includes(error.message)
          ? copy.stale
          : appointmentsFailureMessage(error),
    }
  }
  // The pages the desk's own edit dialog refreshes: a moved appointment shows on
  // every calendar, and a changed service changes what the customer owes.
  for (const path of [
    '/reception/appointments',
    '/admin/appointments',
    '/account/appointments',
    '/doctor',
    '/reception/debts',
    '/admin/debts',
    '/reception/cycles',
    '/admin/cycles',
    '/doctor/cycles',
  ])
    revalidatePath(path)
  return { ok: true, message: input.previous ? copy.moved : copy.saved }
}
