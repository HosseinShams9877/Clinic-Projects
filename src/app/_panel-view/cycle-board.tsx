import { prisma, runInTenantReadScope } from '@/core/db'
import { fromUtcInstant } from '@/core/localization'
import type { CycleRow } from '@/modules/cycles'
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
  const visits = rows.length
    ? await runInTenantReadScope(ctx, prisma(), (tx) =>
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
            localTime: true,
            localDate: true,
            status: true,
            doctor: { select: { firstName: true, lastName: true } },
          },
          orderBy: { scheduledAt: 'asc' },
        }),
      )
    : []
  return (
    <CycleList
      rows={rows.map((r) => ({
        id: r.id,
        name: r.customerName,
        service: r.serviceName,
        doctor: r.doctorName,
        done: r.completedSessions,
        total: r.totalSessions,
        due: r.nextDueDate ? fromUtcInstant(r.nextDueDate, offset).localDate : '—',
        follow: r.inContactList,
      }))}
      visits={visits.map(({ doctor, ...v }) => ({
        ...v,
        doctor: [doctor.firstName, doctor.lastName].join(' '),
      }))}
    />
  )
}
