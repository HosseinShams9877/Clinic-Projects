import { SubmitButton } from '@/core/components/form'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { prisma, runInTenantReadScope, runInTenantScope } from '@/core/db'
import { requireStaffPanel, type PanelSession } from '@/app/_shell/session'
import { can } from '@/modules/roles-permissions'
import { PERMISSION_LABELS } from '@/core/localization'
import { operationGate, type Area, titles, rights, allAreas, initialRestrictions } from './catalog'

const policy = { scope: 'staff', area: 'permissions', kind: 'restriction' }
export const controlled = (role: string): Area[] =>
  ['DOCTOR', 'SECRETARY'].includes(role) ? allAreas : []
export function restrictionsFor(role: string, payload?: string): Area[] {
  if (!controlled(role).length) return []
  const defaults = initialRestrictions(role === 'DOCTOR' ? 'doctor' : 'reception')
  if (!payload) return defaults
  const value = JSON.parse(payload) as Area[] | { role: string; enabled: Area[] }
  if (Array.isArray(value)) return [...new Set([...defaults, ...value])]
  return value.role === role ? allAreas.filter((k) => !value.enabled.includes(k)) : defaults
}
export const restricted = cache(async function restricted(session: PanelSession) {
  if (!controlled(session.role).length) return []
  return runInTenantReadScope(session.permissions, prisma(), async (tx) => {
    const row = await tx.operationRecord.findFirst({
      where: { ...policy, tenantId: session.tenantId, ref: session.permissions.userId },
      select: { payload: true },
    })
    return restrictionsFor(session.role, row?.payload)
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
      payload: JSON.stringify({ role: user.role, enabled: keys.filter((k) => form.has(k)) }),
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
    <details className="my-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
      <summary className="cursor-pointer rounded-sm font-bold text-ink">{rights.title}</summary>
      <p className="my-3 text-sm text-ink-2">{rights.hint}</p>
      {staff.map((m) => {
        const row = rows.find((r) => r.ref === m.userId)
        const denied = restrictionsFor(m.role, row?.payload)
        return (
          <form
            key={m.userId + '-' + row?.revision}
            className="mt-3 grid gap-3 rounded-lg border border-line-2 bg-surface-2 p-4"
            action={saveRestriction.bind(null, m.userId, row?.revision || 0)}
          >
            <strong>
              {m.user.firstName} {m.user.lastName}
            </strong>
            <fieldset className="grid gap-2 sm:grid-cols-2 panel:grid-cols-3">
              <legend className="sr-only">{rights.title}</legend>
              {controlled(m.role).map((k) => {
                const gate = operationGate(m.role === 'DOCTOR' ? 'doctor' : 'reception', k)
                return (
                  <label
                    key={k}
                    className="flex items-start gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                      name={k}
                      defaultChecked={!denied.includes(k)}
                    />
                    <span>
                      {titles[k]}
                      {gate && (
                        <small className="block text-ink-3">
                          {rights.prerequisite} {PERMISSION_LABELS[gate]}
                        </small>
                      )}
                    </span>
                  </label>
                )
              })}
            </fieldset>
            <div className="flex justify-end">
              <SubmitButton>{rights.save}</SubmitButton>
            </div>
          </form>
        )
      })}
    </details>
  )
}
