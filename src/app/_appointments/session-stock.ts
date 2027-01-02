import type { TransactionClient } from '@/core/db'
import type { PanelSession } from '../_shell/session'
import type { Staff, Data } from '../_operations/catalog'
import { operationGate, copy } from '../_operations/catalog'
import { can } from '@/modules/roles-permissions'
import { check, round } from '../_operations/rules'
import { restricted } from '../_operations/permissions'
import { load } from '../_operations/store'
import { change } from '../_operations/transactions'
import { randomUUID } from 'node:crypto'

export async function stockAccess(session: PanelSession, panel: Staff) {
  const gate = operationGate(panel, 'inventory')
  return (
    (!gate || can(session.permissions, gate)) && !(await restricted(session)).includes('inventory')
  )
}
export async function stockForSession(
  tx: TransactionClient,
  session: PanelSession,
  panel: Staff,
  id: string,
) {
  const a = await tx.appointment.findFirstOrThrow({
    where: {
      tenantId: session.tenantId,
      id,
      clinicId: session.permissions.clinicId ?? undefined,
      doctorId: panel === 'doctor' ? session.permissions.userId : undefined,
    },
    select: { clinicId: true, serviceId: true },
  })
  const s = await load(tx, session, panel, 'inventory', a.clinicId)
  const templates = s.list('template').filter((t) => t.data.service === a.serviceId)
  const used = s.list('consume').filter((t) => t.data.appointment === id)
  return { s, templates, used }
}
export async function applySessionStock(
  tx: TransactionClient,
  session: PanelSession,
  panel: Staff,
  id: string,
  quantities: Record<string, string>,
  reason: string,
  version: number,
) {
  check(await stockAccess(session, panel))
  const { s, templates, used } = await stockForSession(tx, session, panel, id)
  await s.lock(version)
  check(!used.length && templates.length > 0, copy.stale)
  const expected = new Map<string, string>()
  for (const t of templates) {
    const amount = Number(quantities[t.ref])
    check(Number.isFinite(amount) && amount >= 0 && amount <= 1000000 && round(amount) === amount)
    if (amount !== Number(t.data.quantity)) check(reason.trim(), 'علت تغییر مصرف را بنویسید.')
    expected.set(t.data.item!, t.data.quantity!)
    t.data.quantity = String(amount)
  }
  const form = new FormData()
  form.set('action', 'new')
  form.set('kind', 'apply')
  form.set('appointment', id)
  form.set('note', reason)
  s.options.appointment = [{ id, label: id }]
  await change(s, form, expected)
  await s.save('sessionUsage', id, {
    appointment: id,
    note: reason,
    quantities: JSON.stringify(quantities),
  })
}
export async function returnSessionStock(
  tx: TransactionClient,
  session: PanelSession,
  panel: Staff,
  id: string,
  reason: string,
) {
  const { s, used } = await stockForSession(tx, session, panel, id)
  if (!used.length) return
  check(await stockAccess(session, panel))
  await s.lock(s.version)
  for (const line of used) {
    const d = line.data,
      b = s.get('batch', d.batch!)
    const after = String(round(Number(b.quantity) + Number(d.quantity)))
    await s.save('batch', d.batch!, { ...b, quantity: after })
    const move: Data = {
      ...d,
      movement: copy.increase,
      before: b.quantity!,
      after,
      note: reason,
      source: line.ref,
    }
    await s.save('move', randomUUID(), move)
    await tx.operationRecord.update({
      where: { tenantId_scope_area_kind_ref: { ...s.where, kind: 'consume', ref: line.ref } },
      data: { kind: 'reversedUsage' },
    })
  }
}
