import { cache } from 'react'
import { notFound } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { prisma, runInTenantReadScope, runInTenantScope } from '@/core/db'
import { requireStaffPanel, type PanelSession } from '@/app/_shell/session'
import { can } from '@/modules/roles-permissions'
import { type Area, titles, rights } from './catalog'

const policy = { scope: 'staff', area: 'permissions', kind: 'restriction' }
export const controlled = (role: string): Area[] =>
  role === 'DOCTOR'
    ? ['inventory']
    : role === 'SECRETARY'
      ? ['attendance', 'disruptions', 'calls', 'cms']
      : []
export const restricted = cache(async function restricted(session: PanelSession) {
  if (!controlled(session.role).length) return []
  return runInTenantReadScope(session.permissions, prisma(), async (tx) => {
    const row = await tx.operationRecord.findFirst({
      where: { ...policy, tenantId: session.tenantId, ref: session.permissions.userId },
      select: { payload: true },
    })
    return row ? (JSON.parse(row.payload) as Area[]) : []
  })
})
async function saveRestriction(userId: string, version: number, form: FormData) {
  'use server'
  const session = await requireStaffPanel('admin')
  if (!can(session.permissions, 'manage_users')) notFound()
  const { tenantId, permissions: ctx } = session
  await runInTenantScope(ctx, prisma(), async (tx) => {
    const user = await tx.membership.findFirstOrThrow({
      where: {
        tenantId,
        userId,
        isActive: true,
        ...(ctx.clinicId ? { clinicId: ctx.clinicId } : {}),
      },
      select: { role: true },
    })
    const keys = controlled(user.role)
    if (!keys.length) notFound()
    const data = {
      ...policy,
      tenantId,
      ref: userId,
      actor: ctx.userId,
      payload: JSON.stringify(keys.filter((k) => !form.has(k))),
    }
    if (!version) await tx.operationRecord.create({ data })
    else {
      const where = { ...policy, tenantId, ref: userId, revision: version }
      const old = await tx.operationRecord.findFirstOrThrow({ where })
      const result = await tx.operationRecord.updateMany({
        where,
        data: { payload: data.payload, actor: ctx.userId, revision: { increment: 1 } },
      })
      if (!result.count) throw new Error('STALE_RESTRICTION')
      await tx.operationRecord.create({
        data: {
          ...data,
          ref: randomUUID(),
          kind: 'audit',
          payload: JSON.stringify({ userId, previous: old.payload }),
        },
      })
    }
  })
  revalidatePath('/admin/staff')
}
export async function OperationPermissions({ session }: { session: PanelSession }) {
  if (!can(session.permissions, 'manage_users')) return null
  const { tenantId, permissions: ctx } = session
  const { staff, rows } = await runInTenantReadScope(ctx, prisma(), async (tx) => ({
    staff: await tx.membership.findMany({
      where: {
        tenantId,
        isActive: true,
        role: { in: ['SECRETARY', 'DOCTOR'] },
        ...(ctx.clinicId ? { clinicId: ctx.clinicId } : {}),
      },
      select: { role: true, userId: true, user: { select: { firstName: true, lastName: true } } },
    }),
    rows: await tx.operationRecord.findMany({ where: { ...policy, tenantId } }),
  }))
  return (
    <details className="my-3 rounded-xl border border-line bg-surface p-3">
      <summary className="cursor-pointer font-bold">{rights.title}</summary>
      <p className="my-3 text-sm">{rights.hint}</p>
      {staff.map((m) => {
        const row = rows.find((r) => r.ref === m.userId)
        const denied: Area[] = row ? (JSON.parse(row.payload) as Area[]) : []
        return (
          <form
            key={m.userId + '-' + row?.revision}
            className="flex flex-wrap items-center gap-4 border-t border-line py-3"
            action={saveRestriction.bind(null, m.userId, row?.revision || 0)}
          >
            <strong>
              {m.user.firstName} {m.user.lastName}
            </strong>
            {controlled(m.role).map((k) => (
              <label key={k}>
                <input type="checkbox" name={k} defaultChecked={!denied.includes(k)} /> {titles[k]}
              </label>
            ))}
            <button className="rounded-lg bg-brand-btn px-3 py-2 text-white">{rights.save}</button>
          </form>
        )
      })}
    </details>
  )
}
