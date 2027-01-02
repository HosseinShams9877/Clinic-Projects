import { prisma, runInTenantReadScope } from '@/core/db'
import { can } from '@/modules/roles-permissions'
import type { CycleRow } from '@/modules/cycles'
import { mayOpen } from '../_shell/features'
import type { PanelSession } from '../_shell/session'
import { CycleBoard } from './cycle-board'
import { NewCourse } from './new-course'

export async function ProfileCourses({
  session,
  customerId,
  rows,
  offset,
}: {
  session: PanelSession
  customerId: string
  rows: readonly CycleRow[]
  offset: number
}) {
  const ctx = session.permissions
  if (!mayOpen(ctx, 'cycles')) return null
  const visible = rows.filter((r) => ctx.role !== 'DOCTOR' || r.doctorId === ctx.userId)
  const providers = can(ctx, 'act_on_cycles')
    ? await runInTenantReadScope(ctx, prisma(), (tx) =>
        tx.serviceDoctor.findMany({
          where: {
            tenantId: ctx.tenantId,
            doctorId: ctx.role === 'DOCTOR' ? ctx.userId : undefined,
            service: {
              isActive: true,
              OR: [{ clinicId: null }, { clinicId: ctx.clinicId ?? undefined }],
            },
            doctor: {
              isActive: true,
              memberships: {
                some: {
                  tenantId: ctx.tenantId,
                  isActive: true,
                  role: 'DOCTOR',
                  OR: [{ clinicId: null }, { clinicId: ctx.clinicId ?? undefined }],
                },
              },
            },
          },
          select: {
            serviceId: true,
            doctorId: true,
            doctor: { select: { firstName: true, lastName: true } },
            service: { select: { name: true, defaultSessions: true, defaultIntervalDays: true } },
          },
          orderBy: { service: { name: 'asc' } },
        }),
      )
    : []
  return (
    <section className="grid min-w-0 gap-3">
      {providers.length > 0 && (
        <NewCourse
          collect={can(ctx, 'record_payment')}
          customerId={customerId}
          options={providers.map((p) => ({
            serviceId: p.serviceId,
            doctorId: p.doctorId,
            label: [p.service.name, p.doctor.firstName, p.doctor.lastName].join(' · '),
            total: p.service.defaultSessions,
            days: p.service.defaultIntervalDays,
          }))}
        />
      )}
      {visible.length > 0 && <CycleBoard session={session} rows={visible} offset={offset} />}
    </section>
  )
}
