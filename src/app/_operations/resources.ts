import { randomUUID } from 'node:crypto'
import { asLocalTime, minutesToTime, timeToMinutes } from '@/core/localization'
import type { TransactionClient } from '@/core/db'
import { ledgerText as t, copy, type Data } from './catalog'
import { check, parse, minute } from './rules'
import type { Store } from './store'

// Derive expiry on every capacity read, including bookings made outside the staff panel.
// Historical allocations remain available for audit after the appointment is cancelled.
export async function reconcileAllocations(
  tx: TransactionClient,
  tenantId: string,
  clinicId: string,
  allocations: Data[],
) {
  const linked = allocations.filter((r) => r.appointment && r.status !== t.cancelled)
  if (!linked.length) return
  const released = await tx.appointment.findMany({
    where: {
      tenantId,
      clinicId,
      id: { in: linked.map((r) => r.appointment!) },
      status: { in: ['CANCELLED', 'RESCHEDULED', 'NO_SHOW'] },
    },
    select: { id: true },
  })
  const ids = new Set(released.map((a) => a.id))
  for (const r of linked) if (ids.has(r.appointment!)) r.status = t.cancelled
}

// A sweep of half-open intervals counts simultaneous seats, not all visits that intersect the request.
export function fits(rows: Data[], request: Data, capacity: number) {
  const points = new Map<number, number>()
  for (const r of [...rows, request]) {
    if (r.resource !== request.resource || r.day !== request.day || r.status === t.cancelled)
      continue
    const a = minute(r.start!),
      b = minute(r.end!),
      n = Number(r.units)
    if (n <= 0 || !Number.isInteger(n) || a >= b) return false
    points.set(a, (points.get(a) || 0) + n)
    points.set(b, (points.get(b) || 0) - n)
  }
  let occupied = 0
  for (const [, delta] of [...points].sort(([a], [b]) => a - b)) {
    occupied += delta
    if (occupied > capacity) return false
  }
  return true
}
export function resourceActions(kind: string, d: Data) {
  return kind === 'resource'
    ? ['edit']
    : kind === 'allocation' && d.status !== t.cancelled && !d.appointment
      ? ['release']
      : []
}
export async function writeResource(
  s: Store,
  form: FormData,
  kind: string,
  action: string,
  ref: string,
) {
  check(kind === 'resource' || kind === 'allocation')
  const old = action === 'new' ? null : s.get(kind, ref)
  check(!old || resourceActions(kind, old).includes(action))
  const d = parse(action === 'release' ? 'release' : kind, form, s.options)
  if (action === 'release') return s.save(kind, ref, { ...old, ...d, status: t.cancelled })
  const rows = s.list('allocation').map((r) => r.data)
  if (kind === 'resource') {
    check(
      Number(d.capacity) > 0 && !s.list(kind).some((r) => r.ref !== ref && r.data.name === d.name),
      t.duplicate,
    )
    const active = rows.filter(
      (r) => r.resource === ref && r.day! >= s.today && r.status !== t.cancelled,
    )
    check(
      !active.length ||
        (d.enabled === copy.active &&
          active.every((r) =>
            fits(
              active.filter((x) => x !== r),
              r,
              Number(d.capacity),
            ),
          )),
      t.busy,
    )
  } else {
    check(fits(rows, d, Number(s.get('resource', d.resource!).capacity)), t.busy)
    d.status = t.blocked
  }
  await s.save(kind, ref, d)
}
export async function reserveResource(
  tx: TransactionClient,
  tenantId: string,
  scope: string,
  event: Data,
  day: string,
  time: string,
  duration: number,
  appointment: string,
  actor: string,
  replacing?: string,
) {
  if (!event.resource) return
  const where = { tenantId, scope, area: 'resources' }
  check(
    (
      await tx.operationRecord.updateMany({
        where: { ...where, kind: 'version' },
        data: { revision: { increment: 1 } },
      })
    ).count === 1,
    t.busy,
  )
  const resource = await tx.operationRecord.findFirst({
    where: { ...where, kind: 'resource', ref: event.resource },
  })
  check(resource, t.busy)
  const spec = JSON.parse(resource.payload) as Data
  const rows = await tx.operationRecord.findMany({
    where: { ...where, kind: 'allocation' },
    select: { payload: true },
  })
  const occupied = rows
    .map((r) => JSON.parse(r.payload) as Data)
    .filter((r) => !replacing || r.appointment !== replacing)
  await reconcileAllocations(tx, tenantId, scope, occupied)
  const d = {
    resource: event.resource,
    day,
    start: time,
    end: minutesToTime(timeToMinutes(asLocalTime(time)) + duration),
    units: '1',
    appointment,
    doctor: event.doctor!,
    title: event.title!,
    status: t.blocked,
  }
  check(spec.enabled === copy.active && fits(occupied, d, Number(spec.capacity)), t.busy)
  await tx.operationRecord.create({
    data: { ...where, actor, kind: 'allocation', ref: randomUUID(), payload: JSON.stringify(d) },
  })
}
