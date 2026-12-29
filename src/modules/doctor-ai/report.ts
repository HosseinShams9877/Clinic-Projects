import { Permission, Role } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { addLocalDays, asLocalTime, fromUtcInstant, jalaliWeekday, timeToMinutes, toUtcInstant } from '@/core/localization'
import { requirePermission } from '@/modules/roles-permissions'
import { readReportOffset } from '@/modules/reports'
import model from './model.json'

type Window = { startTime: string; endTime: string }

export function shiftMinutes(windows: Window[]) {
  let total = 0
  let until = 0
  for (const window of [...windows].sort((a, b) => a.startTime.localeCompare(b.startTime))) {
    const start = timeToMinutes(asLocalTime(window.startTime))
    const end = timeToMinutes(asLocalTime(window.endTime))
    total += Math.max(0, end - Math.max(start, until))
    until = Math.max(until, end)
  }
  return total
}

function bucket() {
  return { count: 0, completed: 0, absent: 0, patients: new Set<string>(), minutes: 0, paid: 0n }
}

function summarize(period: ReturnType<typeof bucket>) {
  const hours = period.minutes / 60
  const net = Number(period.paid) / 10
  return {
    count: period.count, completed: period.completed, absent: period.absent,
    patients: period.patients.size, hours, net,
    hourly: hours ? net / hours : null,
  }
}

export function predict(weeks: ReturnType<typeof summarize>[]) {
  if (weeks.length !== 4 || weeks.some(w => !w.count || !w.hours || w.hourly === null || w.net <= 0)) return null
  const features = weeks.flatMap(w => [
    w.count / w.hours, w.patients / w.hours, w.completed / w.count, w.net / w.hours,
  ])
  const estimate = model.weights.reduce((sum, weight, i) => sum + weight * features[i]!, model.bias)
  return Math.max(0, Math.round(estimate))
}

export async function doctorPerformance(tx: TransactionClient, ctx: TenantContext, now: Date) {
  if (ctx.role !== Role.Manager) throw new Error('Manager access required')
  requirePermission(ctx, Permission.ViewDebts)
  requirePermission(ctx, Permission.ViewAllSchedules)
  const { tenantId, clinicId } = ctx
  const offset = await readReportOffset(tx, tenantId)
  const today = fromUtcInstant(now, offset).localDate
  const from = addLocalDays(today, -28)
  const to = addLocalDays(today, -1)
  const dates = Array.from({ length: 28 }, (_, i) => addLocalDays(from, i))
  const start = toUtcInstant(from, asLocalTime('00:00'), offset)
  const end = toUtcInstant(today, asLocalTime('00:00'), offset)
  const localDate = { gte: from, lte: to }
  const where = { tenantId, ...(clinicId ? { clinicId } : {}), isSlotBlock: false, status: { not: 'RESCHEDULED' } }
  const schedule = { doctorId: true, weekday: true, startTime: true, endTime: true }
  const [staff, visits, payments, defaults, overrides, holidays, leaves] = await Promise.all([
    tx.membership.findMany({
      where: { tenantId, role: Role.Doctor, isActive: true, user: { tenantId, isActive: true },
        ...(clinicId ? { OR: [{ clinicId }, { clinicId: null }] } : {}) },
      select: { userId: true, user: { select: { firstName: true, lastName: true } } },
    }),
    tx.appointment.findMany({ where: { ...where, localDate },
      select: { doctorId: true, localDate: true, status: true, customerId: true } }),
    tx.payment.findMany({
      where: { tenantId, paidAt: { gte: start, lt: end }, appointment: { tenantId, ...(clinicId ? { clinicId } : {}), isSlotBlock: false } },
      select: { amount: true, paidAt: true, appointment: { select: { doctorId: true } } },
    }),
    tx.doctorWorkingHours.findMany({ where: { tenantId }, select: schedule }),
    tx.doctorShiftRange.findMany({ where: { tenantId }, select: schedule }),
    tx.holiday.findMany({ where: { tenantId, localDate }, select: { localDate: true } }),
    tx.leaveRequest.findMany({
      where: { tenantId, status: 'APPROVED', startDate: { lt: end }, endDate: { gte: start } },
      select: { doctorId: true, startDate: true, endDate: true },
    }),
  ])
  const vacation = leaves.map(leave => ({
    doctorId: leave.doctorId, from: fromUtcInstant(leave.startDate, offset).localDate,
    to: fromUtcInstant(leave.endDate, offset).localDate,
  }))
  const doctors = staff.map(({ userId, user }) => {
    const total = bucket()
    const weeks = Array.from({ length: 4 }, bucket)
    const periods = (date: string) => {
      const index = dates.findIndex(day => day === date)
      if (index < 0) throw new Error('Unexpected date outside report')
      return [total, weeks[Math.floor(index / 7)]!]
    }
    for (const date of dates) {
      if (holidays.some(h => h.localDate === date) ||
          vacation.some(l => l.doctorId === userId && l.from <= date && date <= l.to)) continue
      const weekday = jalaliWeekday(date)
      const matches = (w: typeof defaults[number]) => w.doctorId === userId && w.weekday === weekday
      const ranges = overrides.filter(matches)
      const minutes = shiftMinutes(ranges.length ? ranges : defaults.filter(matches))
      for (const period of periods(date)) period.minutes += minutes
    }
    for (const visit of visits) {
      if (visit.doctorId !== userId) continue
      for (const period of periods(visit.localDate)) {
        period.count++
        if (visit.status === 'NO_SHOW') period.absent++
        if (visit.status === 'COMPLETED') {
          period.completed++
          if (visit.customerId) period.patients.add(visit.customerId)
        }
      }
    }
    for (const payment of payments) {
      if (payment.appointment.doctorId !== userId) continue
      for (const period of periods(fromUtcInstant(payment.paidAt, offset).localDate)) period.paid += payment.amount
    }
    const weekly = weeks.map(summarize)
    return { id: userId, name: user.firstName + ' ' + user.lastName, ...summarize(total),
      weekly, forecast: predict(weekly) }
  })
  doctors.sort((a, b) => b.completed - a.completed || a.name.localeCompare(b.name, 'fa'))
  return { from, to, doctors, weekStarts: dates.filter((_, i) => i % 7 === 0) }
}

export type PerformanceReport = Awaited<ReturnType<typeof doctorPerformance>>
