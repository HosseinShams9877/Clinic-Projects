import { ROLE_PANEL } from '../_shell/navigation'
import { can } from '@/modules/roles-permissions'
import { plans } from '@/modules/cycles/lib/session-plan'
import { formatMoney } from '@/core/localization'
import { prisma, runInTenantReadScope } from '@/core/db'
import { fromUtcInstant } from '@/core/localization'
import { CYCLE_STATUS_LABELS, type CycleRow } from '@/modules/cycles'
import type { PanelSession } from '../_shell/session'
import { CycleList } from './cycle-list'

export async function CycleBoard({
  session,
  rows,
  offset,
}: {
  session: PanelSession
  rows: readonly CycleRow[]
  offset: number
}) {
  const ctx = session.permissions
  if (ctx.role === 'DOCTOR') rows = rows.filter((r) => r.doctorId === ctx.userId)
  const panel = ROLE_PANEL[session.role]
  const mayBook = can(ctx, 'manage_appointments')
  const mayEdit = can(ctx, 'act_on_cycles')
  const mayPrice = mayEdit && can(ctx, 'manage_services')
  const mayReverse =
    panel === 'admin' &&
    mayEdit &&
    can(ctx, 'record_payment') &&
    can(ctx, 'record_appointment_result')
  const financial = mayPrice || can(ctx, 'view_debts') || can(ctx, 'record_payment')
  const [details, visits] = rows.length
    ? await runInTenantReadScope(ctx, prisma(), (tx) =>
        Promise.all([
          tx.treatmentCycle.findMany({
            where: {
              tenantId: ctx.tenantId,
              id: { in: rows.map((r) => r.id) },
              doctorId: ctx.role === 'DOCTOR' ? ctx.userId : undefined,
            },
            select: {
              id: true,
              sessionPlan: true,
              laserArea: true,
              advanceRial: true,
              advanceRemaining: true,
              service: { select: { price: true } },
            },
          }),
          tx.appointment.findMany({
            where: {
              tenantId: session.tenantId,
              clinicId: ctx.clinicId ?? undefined,
              doctorId: session.role === 'DOCTOR' ? ctx.userId : undefined,
              cycleId: { in: rows.map((r) => r.id) },
            },
            select: {
              id: true,
              cycleId: true,
              priceAtBooking: true,
              localTime: true,
              localDate: true,
              serviceOutcome: true,
              _count: mayReverse && { select: { payments: true, installments: true } },
              status: true,
              doctor: { select: { firstName: true, lastName: true } },
            },
            orderBy: { scheduledAt: 'asc' },
          }),
        ]),
      )
    : [[], []]
  const reversible = new Map<string, string>()
  if (mayReverse) {
    const blocked = new Set(rows.filter((r) => r.status === 'ABANDONED').map((r) => r.id))
    for (const visit of visits) {
      const id = visit.cycleId
      if (!id || blocked.has(id)) continue
      if (['ARRIVED', 'BOOKED', 'AWAITING_ARRIVAL', 'RESULT_NOT_RECORDED'].includes(visit.status)) {
        blocked.add(id)
        reversible.delete(id)
      } else if (visit.status === 'COMPLETED') {
        if (visit._count && !visit._count.payments && !visit._count.installments)
          reversible.set(id, visit.id)
        else reversible.delete(id)
      }
    }
  }
  const byId = new Map(details.map((d) => [d.id, d]))
  return (
    <CycleList
      panel={panel}
      mayBook={mayBook}
      mayReverse={mayReverse}
      mayEdit={mayEdit}
      mayPrice={mayPrice}
      rows={rows.map((r) => ({
        id: r.id,
        customerId: r.customerId,
        doctorId: r.doctorId,
        serviceId: r.serviceId,
        interval: r.intervalDays,
        profile:
          can(ctx, 'view_all_customers') || can(ctx, 'view_own_customer_records')
            ? '/' + panel + (panel === 'admin' ? '/customer/' : '/customers/') + r.customerId
            : '',
        statusLabel:
          Object.entries(CYCLE_STATUS_LABELS).find(([key]) => key === r.status)?.[1] ?? '—',
        open: ['ACTIVE', 'AT_RISK', 'DUE'].includes(r.status),
        plan: Object.fromEntries(
          Object.entries(plans(byId.get(r.id)?.sessionPlan)).map(([n, p]) => [
            n,
            { ...p, price: financial ? p.price : '' },
          ]),
        ),
        area: byId.get(r.id)?.laserArea ?? '',
        credit:
          financial && byId.get(r.id)?.advanceRial
            ? formatMoney(byId.get(r.id)!.advanceRemaining)
            : '',
        base: financial ? formatMoney(byId.get(r.id)?.service.price ?? 0n) : '',
        name: r.customerName,
        service: r.serviceName,
        doctor: r.doctorName,
        done: r.completedSessions,
        total: r.totalSessions,
        due: r.nextDueDate ? fromUtcInstant(r.nextDueDate, offset).localDate : '—',
        follow: r.inContactList,
      }))}
      visits={visits.map(({ doctor, priceAtBooking, _count, ...v }) => ({
        ...v,
        reversible: !!_count && !!v.cycleId && reversible.get(v.cycleId) === v.id,
        amount: financial ? formatMoney(priceAtBooking) : '',
        doctor: [doctor.firstName, doctor.lastName].join(' '),
      }))}
    />
  )
}
