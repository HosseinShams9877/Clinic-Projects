import { copy, laser } from '@/app/_operations/catalog'
import { randomBytes } from 'node:crypto'
import type { TransactionClient } from '@/core/db'
import { fromUtcInstant } from '@/core/localization'
import type { CampaignSmsGateway } from '@/modules/messages'

type Data = Record<string, string>
type Scope = <T>(work: (tx: TransactionClient) => Promise<T>) => Promise<T>
export async function eligible(
  tx: TransactionClient,
  tenantId: string,
  scope: string,
  d: Data,
  event: Data,
  now: Date,
) {
  const { localDate, localTime } = fromUtcInstant(now)
  if (event.status !== copy.active || d.appointment || d.result === copy.decline) return false
  if (d.cycle) {
    if (event.type === laser.title) {
      if (!d.plan) return false
      const plan = await tx.operationRecord.findFirst({
        where: { tenantId, scope, area: 'calls', kind: 'enrollment', ref: d.plan },
      })
      if (!plan) return false
      const details = JSON.parse(plan.payload) as Data
      if (
        details.program !== d.cycle ||
        details.area !== event.area ||
        details.settlement !== laser.paid ||
        details.enabled !== copy.active
      )
        return false
    }
    if (
      Number(d.sendAt) > now.getTime() ||
      event.until! + ' ' + event.end <= localDate + ' ' + localTime
    )
      return false
    const cycle = await tx.treatmentCycle.findFirst({
      where: {
        tenantId,
        id: d.cycle,
        customerId: d.target!,
        doctorId: event.doctor!,
        serviceId: event.service!,
        status: { in: ['ACTIVE', 'DUE', 'AT_RISK'] },
      },
      select: { totalSessions: true, completedSessions: true },
    })
    if (!cycle || cycle.completedSessions >= cycle.totalSessions) return false
    return !(await tx.appointment.findFirst({
      where: {
        tenantId,
        cycleId: d.cycle,
        status: { in: ['ARRIVED', 'BOOKED', 'AWAITING_ARRIVAL'] },
      },
      select: { id: true },
    }))
  }
  if (event.day! + ' ' + event.end <= localDate + ' ' + localTime || !d.appointmentId) return false
  return Boolean(
    await tx.appointment.findFirst({
      where: {
        tenantId,
        id: d.appointmentId,
        clinicId: scope,
        customerId: d.target!,
        localDate: event.day!,
        localTime: d.time!,
        status: { in: ['ARRIVED', 'BOOKED', 'AWAITING_ARRIVAL'] },
      },
      select: { id: true },
    }),
  )
}
export function smsText(event: Data, d: Data) {
  const text = event
    .message!.replaceAll(copy.nameVar, () => d.recipient!)
    .replaceAll(copy.dateVar, () => event.day!)
    .replaceAll(copy.timeVar, () => d.time || event.start!)
  const base = process.env.CLINIC_PUBLIC_ORIGIN?.trim()
  if (d.cycle && base && /^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(base))
    return text + '\n' + new URL('/account/calls', base).href
  return text
}
// Claim one due recipient per tick. Never resubmit an ambiguous response.
export async function deliverOperations(
  tenantId: string,
  now: Date,
  gateway: CampaignSmsGateway,
  scope: Scope,
) {
  const task = await scope(async (tx) => {
    const events = await tx.operationRecord.findMany({
      where: {
        tenantId,
        kind: { in: ['call', 'incident'] },
        payload: { contains: copy.autoQuery },
      },
      select: { ref: true, payload: true, scope: true, area: true },
    })
    const active = events.filter((e) => (JSON.parse(e.payload) as Data).status === copy.active)
    if (!active.length) return
    const rows = await tx.operationRecord.findMany({
      where: { tenantId, kind: 'recipient', payload: { contains: copy.queueQuery } },
      orderBy: { createdAt: 'asc' },
    })
    const sorted = rows
      .map((row) => ({ row, d: JSON.parse(row.payload) as Data }))
      .sort((a, b) => Number(a.d.priority) - Number(b.d.priority))
    for (const { row, d } of sorted) {
      const e = active.find(
        (x) => x.ref === d.source && x.scope === row.scope && x.area === row.area,
      )
      if (!e || Number(d.sendAt) > now.getTime() || d.appointment || d.result === copy.decline)
        continue
      const where = { tenantId, scope: row.scope, area: row.area }
      const event = JSON.parse(e.payload) as Data
      if (d.cycle) {
        const invitees = await tx.operationRecord.findMany({
          where: { ...where, kind: 'recipient', payload: { contains: '"source":"' + e.ref + '"' } },
          select: { payload: true },
        })
        if (
          invitees.filter((r) => (JSON.parse(r.payload) as Data).appointment).length >=
          Number(event.capacity)
        )
          continue
      }
      const lock = await tx.operationRecord.updateMany({
        where: { ...where, kind: 'version' },
        data: { revision: { increment: 1 } },
      })
      if (!lock.count) return
      const fresh = await tx.operationRecord.findFirst({
        where: { ...where, ref: e.ref, kind: { in: ['call', 'incident'] }, payload: e.payload },
      })
      if (!fresh) return
      const customer = await tx.customer.findFirst({
        where: { id: d.target!, tenantId, consentSms: true, isActive: true },
        select: { mobile: true },
      })
      const ok = customer && (await eligible(tx, tenantId, row.scope, d, event, now))
      const attempt = (randomBytes(8).readBigUInt64BE() >> 1n || 1n).toString()
      const text = smsText(event, d)
      const next = {
        ...d,
        text,
        attempt,
        status: ok ? 'SENDING' : 'SUPPRESSED',
        error: ok ? '' : customer ? 'INELIGIBLE' : 'NO_CONSENT',
      }
      const claim = await tx.operationRecord.updateMany({
        where: { ...where, id: row.id, revision: row.revision },
        data: { revision: { increment: 1 }, actor: 'worker', payload: JSON.stringify(next) },
      })
      if (!claim.count || !ok || !customer) return
      return { where, id: row.id, next, message: { attempt, text, mobile: customer.mobile } }
    }
    return undefined
  })
  if (!task) return
  const result = await gateway.send(task.message)
  await scope(async (tx) => {
    await tx.operationRecord.updateMany({
      where: { ...task.where, kind: 'version' },
      data: { revision: { increment: 1 } },
    })
    const row = await tx.operationRecord.findFirstOrThrow({ where: { ...task.where, id: task.id } })
    const d = JSON.parse(row.payload) as Data
    if (d.attempt !== task.next.attempt || d.status !== 'SENDING') return
    await tx.operationRecord.updateMany({
      where: { ...task.where, id: task.id, revision: row.revision },
      data: {
        revision: { increment: 1 },
        payload: JSON.stringify({
          ...d,
          status: result.status,
          error: result.error || '',
          provider: result.providerMessageId || '',
        }),
      },
    })
  })
}
