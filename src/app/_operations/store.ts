import { copy } from '@/app/_operations/catalog'
import { randomUUID } from 'node:crypto'
import { restricted } from './permissions'
import { reconcileAllocations } from './resources'
import { titles, operationGate } from './catalog'
import { notFound } from 'next/navigation'
import { requireStaffPanel, type PanelSession } from '@/app/_shell/session'
import { can } from '@/modules/roles-permissions'
import { type TransactionClient } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { fromUtcInstant } from '@/core/localization'
import { access, type Staff, type Area, type Row, type Options, type Data } from './catalog'
import { check } from './rules'

export async function authorize(panel: Staff, area: Area) {
  if (!Object.hasOwn(access, panel) || !Object.hasOwn(titles, area)) notFound()
  const session = await requireStaffPanel(panel)
  const gate = operationGate(panel, area)
  if (gate && !can(session.permissions, gate)) notFound()
  if ((await restricted(session)).includes(area)) notFound()
  return session
}
export async function load(
  tx: TransactionClient,
  session: PanelSession,
  panel: Staff,
  area: Area,
  branch: string,
) {
  const { tenantId, permissions: ctx } = session
  const actor = ctx.userId
  const stock = area === 'inventory' || area === 'suppliers'
  const contact = area === 'calls' || area === 'disruptions'
  const clinics =
    area === 'cms'
      ? []
      : await tx.clinic.findMany({
          where: { tenantId, isActive: true, ...(ctx.clinicId ? { id: ctx.clinicId } : {}) },
          select: { id: true, name: true },
          orderBy: { id: 'asc' },
        })
  const scope = area === 'cms' ? 'site' : branch || clinics[0]?.id || ''
  check((scope === 'site' && area === 'cms') || clinics.some((c) => c.id === scope), copy.noBranch)
  const where = {
    tenantId,
    scope,
    area: stock
      ? 'inventory'
      : ['receivables', 'payables', 'expenses', 'costs'].includes(area)
        ? 'ledger'
        : area,
  }
  const now = realClock()
  const { localDate: today, localTime: time } = fromUtcInstant(now)
  const records = await tx.operationRecord.findMany({
    where: { ...where, kind: { not: 'audit' } },
    orderBy: { updatedAt: 'desc' },
  })
  const version = records.find((r) => r.kind === 'version')?.revision ?? 0
  const rows: Row[] = records
    .filter((r) => r.kind !== 'version')
    .map((r) => ({ ref: r.ref, kind: r.kind, data: JSON.parse(r.payload) as Data }))
  if (area === 'resources') {
    await reconcileAllocations(
      tx,
      tenantId,
      scope,
      rows.filter((r) => r.kind === 'allocation').map((r) => r.data),
    )
  }
  const options: Options = {}
  if (area === 'receivables' && can(ctx, 'record_payment')) {
    const customers = await tx.customer.findMany({
      where: {
        tenantId, isActive: true,
        OR: [{primaryClinicId:null}, {primaryClinicId:scope}],
        ...(panel === 'doctor' ? {appointments:{some:{doctorId:actor,clinicId:scope}}} : {}),
      },
      select: {id:true, firstName:true, lastName:true, mobile:true},
      orderBy: [{firstName:'asc'}, {id:'asc'}],
    })
    options.financeCustomer = customers.map(customer => ({
      id:customer.id,
      label:[customer.firstName, customer.lastName, customer.mobile].filter(Boolean).join(' '),
    }))
  }
  if (area === 'cms' && panel === 'admin') {
    const revisions = await tx.operationRecord.findMany({
      where: { ...where, kind: 'audit' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { payload: true, ref: true },
    })
    for (const r of revisions) {
      const a = JSON.parse(r.payload) as { kind: string; ref: string; previous: Data }
      if (a.kind === 'content')
        rows.push({ kind: 'history', ref: r.ref, data: { ...a.previous, source: a.ref } })
    }
  }
  const person = (u: { firstName: string; lastName: string | null }) =>
    u.firstName + ' ' + (u.lastName || '')
  if (area === 'calls') {
    const programs = await tx.treatmentCycle.findMany({
      where: {
        tenantId,
        status: { in: ['ACTIVE', 'DUE', 'AT_RISK'] },
        customer: { isActive: true, OR: [{ primaryClinicId: null }, { primaryClinicId: scope }] },
        doctor: {
          memberships: {
            some: { tenantId, isActive: true, OR: [{ clinicId: null }, { clinicId: scope }] },
          },
        },
      },
      select: {
        id: true,
        customer: { select: { firstName: true, lastName: true } },
        doctor: { select: { firstName: true, lastName: true } },
        service: { select: { name: true } },
        totalSessions: true,
        completedSessions: true,
      },
    })
    options.program = programs.map((p) => ({
      id: p.id,
      label: [
        person(p.customer),
        p.service.name,
        person(p.doctor),
        p.completedSessions + '/' + p.totalSessions,
      ].join(' • '),
    }))
  }
  if (
    area === 'attendance' ||
    area === 'expenses' ||
    area === 'costs' ||
    area === 'resources' ||
    contact
  ) {
    const staff = await tx.membership.findMany({
      where: {
        tenantId,
        isActive: true,
        OR: [{ clinicId: null }, { clinicId: scope }],
        user: { isActive: true },
      },
      select: { userId: true, role: true, user: { select: { firstName: true, lastName: true } } },
    })
    options.person = staff.map((s) => ({ id: s.userId, label: person(s.user) }))
    options.doctor = staff
      .filter((s) => s.role === 'DOCTOR')
      .map((s) => ({ id: s.userId, label: person(s.user) }))
  }
  if (area === 'inventory' || contact) {
    options.service = (
      await tx.service.findMany({
        where: { tenantId, isActive: true, OR: [{ clinicId: null }, { clinicId: scope }] },
        select: { id: true, name: true },
      })
    ).map((s) => ({ id: s.id, label: s.name }))
  }
  if (area === 'inventory') {
    options.appointment = (
      await tx.appointment.findMany({
        where: {
          tenantId,
          clinicId: scope,
          isSlotBlock: false,
          customerId: { not: null },
          status: { in: ['ARRIVED', 'COMPLETED'] },
          ...(panel === 'doctor' ? { doctorId: actor } : {}),
        },
        select: {
          id: true,
          customer: { select: { firstName: true, lastName: true } },
          service: { select: { name: true } },
          localDate: true,
          localTime: true,
        },
        orderBy: { scheduledAt: 'desc' },
        take: 400,
      })
    ).map((a) => ({
      id: a.id,
      label: [a.localDate, a.localTime, a.customer && person(a.customer), a.service?.name].join(
        ' • ',
      ),
    }))
  }
  const list = (kind: string) => rows.filter((r) => r.kind === kind)
  const find = (kind: string, ref: string) => list(kind).find((r) => r.ref === ref)
  const get = (kind: string, ref: string) => {
    const r = find(kind, ref)
    check(r)
    return r.data
  }
  const label = (key: string, id: string) => options[key]?.find((o) => o.id === id)?.label || id
  for (const k of ['supplier', 'item'])
    options[k] = list(k)
      .filter((r) => r.data.enabled === copy.active)
      .map((r) => ({ id: r.ref, label: r.data.name! }))
  options.batch = list('batch')
    .filter((r) => Number(r.data.quantity) > 0)
    .sort((a, b) => (a.data.expiry || '9').localeCompare(b.data.expiry || '9'))
    .map(({ ref, data: d }) => ({
      id: ref,
      label: [find('item', d.item!)?.data.name, d.lot, d.warehouse, d.expiry, d.quantity].join(
        ' • ',
      ),
    }))
  options.shift = list('shift').map(({ ref, data: d }) => ({
    id: ref,
    label: [label('person', d.person!), d.day, d.start, d.end].join(' • '),
  }))
  const resources =
    area === 'calls'
      ? (
          await tx.operationRecord.findMany({
            where: { tenantId, scope, area: 'resources', kind: 'resource' },
            select: { ref: true, payload: true },
          })
        ).map((r) => ({ ref: r.ref, data: JSON.parse(r.payload) as Data }))
      : list('resource')
  options.resource = resources
    .filter((r) => r.data.enabled === copy.active)
    .map((r) => ({ id: r.ref, label: r.data.name! }))
  async function lock(expected: number) {
    check(expected === version, copy.stale)
    if (!version)
      await tx.operationRecord.create({
        data: { ...where, actor, kind: 'version', ref: 'version', payload: '{}' },
      })
    else
      check(
        (
          await tx.operationRecord.updateMany({
            where: { ...where, kind: 'version', revision: version },
            data: { revision: { increment: 1 }, actor },
          })
        ).count === 1,
        copy.conflict,
      )
  }
  async function save(kind: string, ref: string, values: Data) {
    const old = find(kind, ref)
    const payload = JSON.stringify({ ...values, actor, stamp: today + ' ' + time })
    if (old) {
      await tx.operationRecord.create({
        data: {
          ...where,
          actor,
          kind: 'audit',
          ref: randomUUID(),
          payload: JSON.stringify({ kind, ref, previous: old.data }),
        },
      })
      await tx.operationRecord.update({
        where: { tenantId_scope_area_kind_ref: { ...where, kind, ref } },
        data: { payload, actor, revision: { increment: 1 } },
      })
      old.data = JSON.parse(payload) as Data
    } else {
      await tx.operationRecord.create({ data: { ...where, actor, kind, ref, payload } })
      rows.push({ kind, ref, data: JSON.parse(payload) as Data })
    }
  }
  return {
    tx,
    ctx,
    tenantId,
    scope,
    where,
    actor,
    panel,
    area,
    clinics,
    options,
    rows,
    version,
    today,
    time,
    now,
    list,
    get,
    find,
    lock,
    save,
    label,
  }
}
export type Store = Awaited<ReturnType<typeof load>>
