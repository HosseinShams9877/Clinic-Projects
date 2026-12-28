/**
 * The manager's home — `02-architecture.md` §7's «داشبورد من」, the surface
 * `admin/dashboard.html` renders.
 *
 * The counts are the day's own and the month's own, and none of them is money: the
 * manager's home is where the day is sized, and a financial figure here would be the
 * one screen in the product that shows revenue to a role that has the whole matrix.
 * The debt count is a count of customers, not a sum.
 */

import type { LocalDate } from '@/core/localization'
import { addLocalDays, fromUtcInstant } from '@/core/localization'
import type { TransactionClient } from '@/core/db/scope'

import { localDateWhere, monthStartOf, readReportOffset, toInstantRange } from '@/modules/reports'
import { AppointmentStatus, CycleStatus } from '@/core/constants'

/**
 * The manager's home: the day ahead, the month's retention, and the queues that need
 * a person.
 */
export interface ManagerHome {
  readonly today: {
    readonly total: number
    readonly completed: number
    readonly noShows: number
    readonly awaitingArrival: number
  }
  readonly month: {
    readonly newCustomers: number
    readonly cyclesCompleted: number
    readonly cyclesAbandoned: number
  }
  /** The cycles whose next session is overdue, which is the queue the sweep raises. */
  readonly overdueCycles: number
  /** The customers the win-back campaign is aimed at. */
  readonly dormantCustomers: number
}

/**
 * «داشبورد من」 — the manager's own view of the clinic.
 *
 * Resolves the local day from the supplied instant and the clinic offset.
 */
export async function readManagerHome(
  tx: TransactionClient,
  tenantId: string,
  now: Date,
): Promise<ManagerHome> {
  const offset = await readReportOffset(tx, tenantId)
  const today = fromUtcInstant(now, offset).localDate
  const month = toInstantRange({ from: monthStartOf(today), to: today }, offset)

  const [appointments, newCustomers, cycles, overdueCycles, dormantCustomers] =
    await Promise.all([
      tx.appointment.groupBy({
        by: ['status'],
        where: { tenantId, localDate: localDateWhere({ from: today, to: today }) },
        _count: { _all: true },
      }),
      countNewCustomers(tx, tenantId, month),
      tx.treatmentCycle.groupBy({
        by: ['status'],
        where: {
          tenantId,
          startedAt: { gte: month.start, lt: month.endExclusive },
          status: { in: [CycleStatus.Completed, CycleStatus.Abandoned] },
        },
        _count: { _all: true },
      }),
      tx.treatmentCycle.count({
        where: {
          tenantId,
          status: { in: [CycleStatus.Active, CycleStatus.Due, CycleStatus.AtRisk] },
          nextDueDate: { lt: toInstantRange({ from: today, to: today }, offset).endExclusive },
        },
      }),
      tx.customer.count({
        where: {
          tenantId,
          isActive: true,
          completedSessions: { gt: 0 },
          lastVisitAt: { lt: dormantBefore(today, offset) },
        },
      }),
    ])

  const byAppointment = new Map(appointments.map((row) => [row.status, row._count._all]))
  const byCycle = new Map(cycles.map((row) => [row.status, row._count._all]))

  return Object.freeze({
    today: {
      total: appointments.reduce((sum, row) => sum + row._count._all, 0),
      completed: byAppointment.get(AppointmentStatus.Completed) ?? 0,
      noShows: byAppointment.get(AppointmentStatus.NoShow) ?? 0,
      awaitingArrival:
        (byAppointment.get(AppointmentStatus.AwaitingArrival) ?? 0) +
        (byAppointment.get(AppointmentStatus.Arrived) ?? 0),
    },
    month: {
      newCustomers,
      cyclesCompleted: byCycle.get(CycleStatus.Completed) ?? 0,
      cyclesAbandoned: byCycle.get(CycleStatus.Abandoned) ?? 0,
    },
    overdueCycles,
    dormantCustomers,
  })
}

/** The customer list displays only the month's new-customer count. */
export async function readNewCustomersThisMonth(
  tx: TransactionClient,
  tenantId: string,
  now: Date,
): Promise<number> {
  const offset = await readReportOffset(tx, tenantId)
  const today = fromUtcInstant(now, offset).localDate
  return countNewCustomers(tx, tenantId, toInstantRange({ from: monthStartOf(today), to: today }, offset))
}

function countNewCustomers(
  tx: TransactionClient,
  tenantId: string,
  range: ReturnType<typeof toInstantRange>,
) {
  const withinMonth = { gte: range.start, lt: range.endExclusive }
  return tx.customer.count({
    where: {
      tenantId,
      isActive: true,
      OR: [{ firstVisitAt: withinMonth }, { createdAt: withinMonth }],
    },
  })
}

/** The instant before which a customer is «خوابیده」 — ۹۰ days back, per the group. */
function dormantBefore(today: LocalDate, offset: number): Date {
  const ninetyBack = addLocalDays(today, -90)
  return toInstantRange({ from: ninetyBack, to: ninetyBack }, offset).start
}
