import { copy } from '@/app/_operations/catalog'
import { asLocalDate, diffLocalDays, localDateRange } from '@/core/localization'
import { randomUUID } from 'node:crypto'
import { type Data, creation } from './catalog'
import { type Store } from './store'
import {
  check,
  minute,
  overlaps,
  attendance,
  movement,
  parse,
  purchase,
  round,
  visible,
} from './rules'
import { contacts } from './contacts'
import { accountingWrites, writeEntry } from './ledger'
import { resourceActions, writeResource } from './resources'
import { financeAreas } from './catalog'

export function allowed(s: Store, kind: string, d: Data) {
  const admin = s.panel === 'admin'
  if (kind === 'history' && admin) return ['restore']
  if (s.area === 'resources') return resourceActions(kind, d)
  if (s.panel === 'doctor' && s.area === 'inventory') return []
  if (kind === 'receipt' && d.status === copy.draft)
    return ['edit', 'confirm', 'confirmAll', 'cancel']
  if (kind === 'layout' && admin) return ['edit']
  if (kind === 'attendance') {
    if (s.find('lock', d.day!.slice(0, 7))) return []
    if (d.statusRecord === copy.approved) return admin ? ['reopen'] : []
    return admin && (!d.entry || d.exit) ? ['edit', 'confirm'] : ['edit']
  }
  if (kind === 'content') {
    const publisher =
      admin || (s.panel === 'reception' && s.find('policy', 'policy')?.data.enabled === copy.active)
    return [
      'edit',
      ...(d.status === copy.draft ? ['review'] : []),
      ...(admin && d.status === copy.reviewing ? ['approve'] : []),
      ...(publisher ? ['publish', 'archive'] : []),
    ]
  }
  if (kind === 'call' || kind === 'incident')
    return d.status === copy.draft
      ? ['edit', 'confirm', 'cancel']
      : d.status === copy.active
        ? ['close']
        : []
  if (
    kind === 'recipient' &&
    s.find(s.area === 'calls' ? 'call' : 'incident', d.source!)?.data.status === copy.active
  ) {
    return [
      'follow',
      ...(s.area === 'calls' && !d.appointment ? ['book'] : []),
      ...([copy.queued, 'FAILED'].includes(d.status!) && !d.appointment && d.result !== copy.decline
        ? ['send']
        : []),
      ...(['UNKNOWN', 'SUBMITTED', 'SENT', 'SENDING'].includes(d.status!) ? ['refresh'] : []),
    ]
  }
  return ['supplier', 'item', 'template', 'shift', 'enrollment'].includes(kind) ? ['edit'] : []
}
export function createKinds(s: Store) {
  if (financeAreas.includes(s.area) && !accountingWrites(s)) return []
  return s.panel === 'doctor' && s.area === 'inventory'
    ? ['consume', 'apply']
    : creation[s.area].filter(
        (k) => s.panel === 'admin' || !['lock', 'policy', 'shift', 'layout'].includes(k),
      )
}
export async function change(s: Store, form: FormData, expected?: ReadonlyMap<string, string>) {
  const { panel, area, today, time, save, list, get, find } = s
  const action = String(form.get('action'))
  const kind = String(form.get('kind'))
  const ref =
    action === 'new'
      ? ['layout', 'policy'].includes(kind)
        ? kind
        : randomUUID()
      : String(form.get('ref'))
  if (financeAreas.includes(area)) return writeEntry(s, form, kind, action, ref)
  if (area === 'resources') return writeResource(s, form, kind, action, ref)
  const old = action === 'new' ? null : get(kind, ref)
  if (kind === 'history' && action === 'restore' && area === 'cms' && panel === 'admin' && old) {
    const current = get('content', old.source!)
    if (
      current.status === copy.scheduled &&
      visible([{ kind: 'content', ref: old.source!, data: current }], today, time).length
    )
      await save('live', old.source!, { ...current, status: copy.published })
    check(
      !old.slug ||
        ![...list('content'), ...list('live')].some(
          (r) => r.ref !== old.source && r.data.slug === old.slug,
        ),
      copy.duplicateSlug,
    )
    return save('content', old.source!, { ...old, source: '', status: copy.draft })
  }
  const permitted =
    area === 'inventory'
      ? ['receipt', 'item', 'template']
      : area === 'suppliers'
        ? ['supplier']
        : area === 'attendance'
          ? ['attendance', 'shift']
          : area === 'cms'
            ? ['content', 'layout']
            : area === 'calls'
              ? ['call', 'recipient', 'enrollment']
              : ['incident', 'recipient']
  check(
    old
      ? permitted.includes(kind) && allowed(s, kind, old).includes(action)
      : createKinds(s).includes(kind),
  )
  const d: Data = action === 'new' || action === 'edit' ? parse(kind, form, s.options) : { ...old }
  if (action === 'confirmAll') {
    const invoice = list('receipt').filter(
      (r) =>
        r.data.invoice === d.invoice &&
        r.data.supplier === d.supplier &&
        r.data.status === copy.draft,
    )
    for (const r of invoice) {
      const line = new FormData()
      line.set('kind', 'receipt')
      line.set('ref', r.ref)
      line.set('action', 'confirm')
      await change(s, line)
    }
    return
  }
  if (kind === 'receipt' && action === 'new' && form.getAll('item').length > 1) {
    const count = form.getAll('item').length
    check(count <= 20)
    for (let i = 0; i < count; i++) {
      const line = new FormData()
      for (const key of new Set(form.keys())) line.set(key, form.getAll(key)[i] ?? form.get(key)!)
      await change(s, line)
    }
    return
  }
  if (action === 'cancel' || action === 'close')
    return save(kind, ref, { ...d, status: action === 'cancel' ? copy.cancel : copy.end })
  if (area === 'disruptions' || area === 'calls') return contacts(s, form, kind, ref, action, d)
  if (kind === 'item') {
    check(
      !list(kind).some((r) => r.ref !== ref && r.data.code === d.code) && Number(d.factor) > 0,
      copy.invalidCode,
    )
    check(
      !old || d.unit === old.unit || !list('receipt').some((r) => r.data.item === ref),
      copy.fixedUnit,
    )
  }
  if (kind === 'payment') {
    const due =
      list('receipt')
        .filter((r) => r.data.supplier === d.supplier && r.data.status === copy.approved)
        .reduce((n, r) => n + Number(r.data.total), 0) -
      list(kind)
        .filter((r) => r.data.supplier === d.supplier)
        .reduce((n, r) => n + Number(r.data.amount), 0)
    check(Number(d.amount) > 0 && Number(d.amount) <= due, copy.invalidPayment)
  }
  if (kind === 'receipt') {
    const item = get('item', d.item!)
    check(item.enabled === copy.active && get('supplier', d.supplier!).enabled === copy.active)
    check(item.tracking !== copy.required || d.expiry, copy.expiryRequired)
    check(!d.expiry || d.expiry >= d.day!, copy.invalidExpiry)
    check(
      !list(kind).some(
        (r) =>
          r.ref !== ref &&
          r.data.status !== copy.cancel &&
          r.data.supplier === d.supplier &&
          r.data.invoice === d.invoice &&
          r.data.lot === d.lot &&
          r.data.item === d.item,
      ),
      copy.duplicateInvoice,
    )
    if (action === 'confirm') {
      check(d.day! <= today, copy.futureReceipt)
      d.status = copy.approved
      await save('batch', ref, {
        item: d.item!,
        warehouse: d.warehouse!,
        quantity: d.quantity!,
        cost: d.cost!,
        expiry: d.expiry!,
        lot: d.lot!,
        source: ref,
      })
      await save('move', randomUUID(), {
        item: d.item!,
        batch: ref,
        movement: copy.incoming,
        before: '0',
        after: d.quantity!,
        quantity: d.quantity!,
        total: d.total!,
        source: ref,
      })
    } else {
      d.factor = item.factor!
      Object.assign(d, purchase(d))
      d.status = copy.draft
    }
  }
  if (kind === 'template')
    check(
      Number(d.quantity) > 0 &&
        !list(kind).some(
          (r) => r.ref !== ref && r.data.item === d.item && r.data.service === d.service,
        ),
      copy.invalidTemplate,
    )
  if (kind === 'apply' || kind === 'consume') {
    const appointment = await s.tx.appointment.findFirstOrThrow({
      where: {
        tenantId: s.tenantId,
        id: d.appointment!,
        clinicId: s.scope,
        ...(panel === 'doctor' ? { doctorId: s.actor } : {}),
      },
      select: {
        serviceId: true,
        doctorId: true,
        doctor: { select: { firstName: true, lastName: true } },
        localDate: true,
        status: true,
      },
    })
    check(['ARRIVED', 'COMPLETED'].includes(appointment.status))
    d.service = appointment.serviceId || ''
    d.doctor = appointment.doctor.firstName + ' ' + appointment.doctor.lastName
    d.day = appointment.localDate
    const templates = list('template').filter((r) => r.data.service === d.service)
    if (kind === 'apply') {
      check(templates.length, copy.noTemplate)
      check(
        !list('consume').some((r) => r.data.appointment === d.appointment),
        copy.alreadyConsumed,
      )
      for (const t of templates) {
        const item = get('item', t.data.item!)
        check(item.enabled === copy.active)
        let need = Number(t.data.quantity)
        if (need === 0) continue
        const batches = list('batch')
          .filter(
            (r) =>
              r.data.item === t.data.item &&
              get('receipt', r.data.source!).day! <= d.day! &&
              Number(r.data.quantity) > 0 &&
              (!r.data.expiry || r.data.expiry >= today),
          )
          .sort((a, b) => (a.data.expiry || '9').localeCompare(b.data.expiry || '9'))
        check(
          round(batches.reduce((v, b) => v + Number(b.data.quantity), 0)) >= need,
          copy.shortage + item.name,
        )
        for (const b of batches) {
          const n = Math.min(need, Number(b.data.quantity))
          const after = movement(Number(b.data.quantity), n)
          const record = {
            ...d,
            item: t.data.item!,
            movement: copy.consumption,
            batch: b.ref,
            before: b.data.quantity!,
            after,
            quantity: String(n),
            total: String(round(n * Number(b.data.cost))),
            expected: expected?.get(t.data.item!) ?? t.data.quantity!,
          }
          await save('batch', b.ref, { ...b.data, quantity: after })
          await save('consume', randomUUID(), record)
          need = round(need - n)
          if (!need) break
        }
      }
      return
    }
    d.expected =
      templates.find((t) => t.data.item === get('batch', d.batch!).item)?.data.quantity || '0'
  }
  if (kind === 'move' || kind === 'consume') {
    const b = get('batch', d.batch!)
    d.item = b.item!
    if (kind === 'consume') {
      check(!d.day || d.day >= get('receipt', b.source!).day!, copy.invalidData)
      check(!b.expiry || b.expiry >= today, copy.expiredBatch)
      check(get('item', b.item!).enabled === copy.active)
      check(
        !list(kind).some((r) => r.data.appointment === d.appointment && r.data.batch === d.batch),
        copy.duplicateUsage,
      )
      d.movement = copy.consumption
    }
    d.before = b.quantity!
    d.after = movement(Number(d.before), Number(d.quantity), d.movement === copy.increase)
    d.total = String(round(Number(b.cost) * Number(d.quantity)))
    await save('batch', d.batch!, { ...b, quantity: d.after })
    if (d.movement === copy.transfer) {
      check(d.destination && d.destination !== b.warehouse, copy.noDestination)
      await save('batch', ref, { ...b, warehouse: d.destination, quantity: d.quantity! })
      await save('move', randomUUID(), {
        ...d,
        source: ref,
        movement: copy.receivedTransfer,
        batch: ref,
        before: '0',
        after: d.quantity!,
      })
    }
  }
  if (kind === 'shift') {
    if (d.until) {
      const start = asLocalDate(d.day!),
        end = asLocalDate(d.until)
      check(
        diffLocalDays(end, start) >= 0 && diffLocalDays(end, start) < 31 && !old,
        copy.invalidRepeat,
      )
      const days = localDateRange(start, end)
      const entries = days.map((day) => ({ ...d, day, until: '' }))
      for (const entry of entries)
        check(
          !find('lock', entry.day.slice(0, 7)) &&
            !list(kind).some(
              (r) =>
                r.data.person === d.person &&
                r.data.day === entry.day &&
                overlaps(
                  minute(d.start!),
                  minute(d.end!),
                  minute(r.data.start!),
                  minute(r.data.end!),
                ),
            ),
          copy.lockedOrBusy,
        )
      await s.tx.operationRecord.createMany({
        data: entries.map((entry) => ({
          ...s.where,
          kind,
          actor: s.actor,
          ref: randomUUID(),
          payload: JSON.stringify({ ...entry, actor: s.actor, stamp: today + ' ' + time }),
        })),
      })
      return
    }
    check(!find('lock', d.day!.slice(0, 7)) && (!old || !find('lock', old.day!.slice(0, 7))))
    check(!list('attendance').some((r) => r.data.shift === ref), copy.assignedShift)
    check(
      !list(kind).some(
        (r) =>
          r.ref !== ref &&
          r.data.person === d.person &&
          r.data.day === d.day &&
          overlaps(minute(d.start!), minute(d.end!), minute(r.data.start!), minute(r.data.end!)),
      ),
      copy.shiftOverlap,
    )
  }
  if (kind === 'attendance') {
    const sh = get('shift', d.shift!)
    d.person = sh.person!
    d.day = sh.day!
    check(!find('lock', d.day.slice(0, 7)), copy.locked)
    check(!old || old.shift === d.shift, copy.fixedShift)
    check(
      d.status === copy.leave ||
        d.day < today ||
        (d.day === today && (!d.entry || d.entry <= time) && (!d.exit || d.exit <= time)),
      copy.futurePunch,
    )
    const others = list(kind).filter(
      (r) => r.ref !== ref && r.data.person === d.person && r.data.day === d.day,
    )
    check(
      !d.entry ||
        !others.some(
          (r) =>
            r.data.shift !== d.shift &&
            r.data.entry &&
            overlaps(
              minute(d.entry!),
              d.exit ? minute(d.exit) : 1440,
              minute(r.data.entry),
              r.data.exit ? minute(r.data.exit) : 1440,
            ),
        ),
      copy.punchOverlap,
    )
    Object.assign(
      d,
      attendance(
        d,
        sh,
        others.filter((r) => r.data.shift === d.shift),
      ),
    )
    d.statusRecord = action === 'confirm' ? copy.approved : copy.reviewing
  }
  if (kind === 'lock') {
    const shifts = list('shift').filter((r) => r.data.day!.startsWith(d.month! + '-'))
    check(
      d.month! < today.slice(0, 7) &&
        shifts.length &&
        shifts.every((sh) => {
          const rows = list('attendance').filter((r) => r.data.shift === sh.ref)
          return rows.length && rows.every((r) => r.data.statusRecord === copy.approved)
        }),
      copy.invalidClosure,
    )
    return save(kind, d.month!, d)
  }
  if (kind === 'content') {
    check(!d.image || d.alt, copy.altRequired)
    check(
      !d.slug ||
        ![...list(kind), ...list('live')].some((r) => r.ref !== ref && r.data.slug === d.slug),
      copy.duplicateSlug,
    )
    if (old?.status === copy.scheduled && visible([{ kind, ref, data: old }], today, time).length)
      await save('live', ref, { ...old, status: copy.published })
    d.status =
      action === 'review'
        ? copy.reviewing
        : action === 'approve'
          ? copy.approved
          : action === 'archive'
            ? copy.archived
            : copy.draft
    if (action === 'publish') {
      check(Boolean(d.date) === Boolean(d.time), copy.dateTime)
      d.status =
        d.date && d.date + ' ' + d.time > today + ' ' + time ? copy.scheduled : copy.published
    }
    if (d.status === copy.published || d.status === copy.archived) await save('live', ref, d)
  }
  await save(kind, ref, d)
}
