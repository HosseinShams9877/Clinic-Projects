import { randomUUID } from 'node:crypto'
import { asLocalDate, addLocalMonths } from '@/core/localization'
import { can } from '@/modules/roles-permissions'
import { copy, ledgerText as t, creation, type Data, type Row } from './catalog'
import { check, parse } from './rules'
import { board } from '@/app/_operation-views/catalog'
import type { Store } from './store'

export function plan(amount: number, d: Data) {
  const count = Number(d.parts),
    interval = Number(d.interval || 1)
  check(
    Number.isSafeInteger(amount) &&
      amount >= count &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= 60 &&
      Number.isInteger(interval) &&
      interval >= 1 &&
      interval <= 12,
    t.schedule,
  )
  return Array.from({ length: count }, (_, i) => ({
    amount: String(Math.floor(amount / count) + (i < amount % count ? 1 : 0)),
    due: addLocalMonths(asLocalDate(d.due!), i * interval),
    sequence: String(i + 1),
  }))
}
export function accountingWrites(s: Store) {
  return can(s.ctx, 'record_payment')
}
const unsettled = (d: Data) => Number(d.amount) - Number(d.paid || 0)
function permitted(s: Store, kind: string, d: Data) {
  if (s.area === 'expenses') return kind === 'salary' || kind === 'expense'
  if (s.area !== 'receivables' && s.area !== 'payables') return false
  const root = ['part', 'settlement'].includes(kind) ? d.root : kind
  return s.area === 'receivables' ? root === 'claim' : root === 'bill' || root === 'expense'
}
export function entryActions(s: Store, kind: string, d: Data) {
  if (
    !accountingWrites(s) ||
    !permitted(s, kind, d) ||
    d.status === t.cancelled ||
    d.status === t.rescheduled
  )
    return []
  if (kind === 'part') return unsettled(d) > 0 ? ['settle', 'moveDue', 'split'] : []
  if (kind === 'settlement')
    return s.find('part', d.part!)?.data.status === t.rescheduled ? [] : ['reversal']
  if (kind === 'salary') return ['edit', 'void']
  if (['expense', 'claim', 'bill'].includes(kind)) {
    const open = s
      .list('part')
      .some(
        (r) => r.data.source === d.id && r.data.status !== t.rescheduled && unsettled(r.data) > 0,
      )
    const settled = s
      .list('settlement')
      .some((r) => r.data.source === d.id && r.data.status !== t.cancelled)
    return [...(open && s.area !== 'expenses' ? ['replan'] : []), ...(!settled ? ['void'] : [])]
  }
  return []
}
async function schedule(s: Store, root: string, source: string, d: Data, amount: number) {
  const lines = plan(amount, d)
  const data = lines.map((line) => ({
    ...s.where,
    kind: 'part',
    ref: randomUUID(),
    actor: s.actor,
    payload: JSON.stringify({
      ...line,
      root,
      source,
      party: d.party,
      document: d.document,
      financeClass: d.financeClass,
      customer: d.customer,
      title: d.title,
      method: d.method,
      bank: d.bank,
      cheque: d.cheque,
      paid: '0',
      note: d.note,
      actor: s.actor,
      stamp: s.today + ' ' + s.time,
      status: t.pending,
    }),
  }))
  await s.tx.operationRecord.createMany({ data })
}
function validateCheque(d: Data) {
  if (d.method === t.cheque) check(d.cheque && d.bank)
}
export async function writeEntry(
  s: Store,
  form: FormData,
  kind: string,
  action: string,
  ref: string,
) {
  check(accountingWrites(s), t.denied)
  const old = action === 'new' ? undefined : s.get(kind, ref)
  check(old ? entryActions(s, kind, old).includes(action) : creation[s.area].includes(kind))
  const d = parse(['new', 'edit'].includes(action) ? kind : action, form, s.options)
  validateCheque(d)
  if (d.day) check(d.day <= s.today, t.past)
  if (action === 'void' && old) {
    const parts = s
      .list('part')
      .filter((r) => r.data.source === ref && r.data.status !== t.rescheduled)
    check(parts.every((r) => !Number(r.data.paid)))
    // Retain original schedule rows. A voided parent disables settlement on all of them.
    return s.save(kind, ref, { ...old, ...d, status: t.cancelled })
  }
  if (kind === 'salary') {
    check(
      Number(d.percent) <= 100 &&
        !s
          .list(kind)
          .some(
            (r) =>
              r.ref !== ref &&
              r.data.status !== t.cancelled &&
              r.data.month === d.month &&
              r.data.person === d.person,
          ),
      t.duplicate,
    )
    return s.save(kind, ref, { ...d, personName: s.label('person', d.person!), status: t.issued })
  }
  if (!old) {
    check(
      !s.list(kind).some((r) => r.data.document === d.document && r.data.status !== t.cancelled),
      t.duplicate,
    )
    check(d.due! >= d.day!, t.date)
    if (d.customer) d.party = s.label('financeCustomer', d.customer)
    await schedule(s, kind, ref, d, Number(d.amount))
    return s.save(kind, ref, { ...d, id: ref, status: t.issued })
  }
  if (action === 'replan') {
    const lines = s
      .list('part')
      .filter(
        (r) => r.data.source === ref && r.data.status !== t.rescheduled && unsettled(r.data) > 0,
      )
    check(d.due! >= old.day!, t.date)
    await schedule(
      s,
      kind,
      ref,
      { ...old, ...d },
      lines.reduce((total, row) => total + unsettled(row.data), 0),
    )
    for (const line of lines)
      await s.save('part', line.ref, { ...line.data, status: t.rescheduled })
    return
  }
  const source = s.get(old.root!, old.source!)
  check(source.status !== t.cancelled)
  if (action === 'moveDue') {
    check(d.due! >= source.day!, t.date)
    const siblings = s
      .list('part')
      .filter(
        (row) =>
          row.ref !== ref &&
          row.data.source === old.source &&
          row.data.status !== t.rescheduled &&
          row.data.due! >= old.due! &&
          unsettled(row.data) > 0,
      )
      .sort((a, b) => a.data.due!.localeCompare(b.data.due!))
    const previous = unsettled(old)
    const next = Number(d.amount)
    check(next > 0, t.over)
    if (next < previous) {
      // Keep all existing deadlines and put the difference in a new row.
      const lastDue = siblings.at(-1)?.data.due ?? d.due!
      const due = addLocalMonths(
        asLocalDate(lastDue > d.due! ? lastDue : d.due!),
        Number(source.interval || 1),
      )
      await schedule(
        s,
        old.root!,
        old.source!,
        { ...source, ...old, due, parts: '1' },
        previous - next,
      )
    } else if (next > previous) {
      let increase = next - previous
      check(increase <= siblings.reduce((total, row) => total + unsettled(row.data), 0), t.over)
      // Retain the nearer deadlines and absorb the difference from the last open rows.
      for (const sibling of siblings.reverse()) {
        if (!increase) break
        const reduction = Math.min(unsettled(sibling.data), increase)
        const amount = Number(sibling.data.amount) - reduction
        const paid = Number(sibling.data.paid)
        await s.save('part', sibling.ref, {
          ...sibling.data,
          amount: String(amount),
          status: amount === 0 ? t.rescheduled : amount === paid ? t.done : sibling.data.status!,
        })
        increase -= reduction
      }
    }
    return s.save(kind, ref, { ...old, due: d.due!, amount: String(Number(old.paid) + next) })
  }
  if (action === 'split') {
    check(d.due! >= source.day!, t.date)
    await schedule(s, old.root!, old.source!, { ...old, ...d }, unsettled(old))
    return s.save(kind, ref, { ...old, status: t.rescheduled })
  }
  if (action === 'settle') {
    check(Number(d.amount) > 0 && Number(d.amount) <= unsettled(old), t.over)
    check(d.day! >= source.day!, t.date)
    await s.save('settlement', randomUUID(), {
      ...d,
      root: old.root!,
      source: old.source!,
      part: ref,
      document: old.document!,
      party: old.party!,
      status: t.issued,
    })
    const paid = Number(old.paid) + Number(d.amount)
    return s.save('part', ref, {
      ...old,
      paid: String(paid),
      status: paid === Number(old.amount) ? t.done : t.partial,
    })
  }
  check(action === 'reversal')
  const line = s.get('part', old.part!)
  const paid = Number(line.paid) - Number(old.amount)
  check(paid >= 0)
  await s.save('part', old.part!, {
    ...line,
    paid: String(paid),
    status: paid ? t.partial : t.pending,
  })
  return s.save(kind, ref, { ...old, ...d, status: t.cancelled })
}

export async function ledgerView(s: Store, month: string) {
  const { tx, scope, tenantId, area, list } = s
  const rows: Row[] = [],
    stats: Data = {}
  const push = (kind: string, ref: string, data: Data) => rows.push({ kind, ref, data })
  const report = area === 'costs' || area === 'expenses'
  const inventory =
    area === 'receivables'
      ? []
      : await tx.operationRecord.findMany({
          where: {
            tenantId,
            scope,
            area: 'inventory',
            kind: { in: report ? ['consume'] : ['supplier', 'receipt', 'payment'] },
          },
          select: { kind: true, ref: true, payload: true },
        })
  const stock = inventory.map((r) => ({ ...r, data: JSON.parse(r.payload) as Data }))
  const appointments =
    area === 'payables'
      ? []
      : await tx.appointment.findMany({
          where: {
            tenantId,
            clinicId: scope,
            isSlotBlock: false,
            ...(report
              ? {
                  localDate: { startsWith: month + '-' },
                  status: { in: ['COMPLETED', 'BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED'] },
                }
              : { status: 'COMPLETED' }),
          },
          select: {
            id: true,
            localDate: true,
            doctorId: true,
            doctor: { select: { firstName: true, lastName: true } },
            customer:
              area === 'receivables' ? { select: { firstName: true, lastName: true } } : false,
            priceAtBooking: true,
            status: true,
            payments: { select: { amount: true, discountAmount: true } },
          },
        })
  const metrics = new Map<
    string,
    {
      income: number
      estimate: number
      materials: number
      share: number
      fixed: number
      name: string
    }
  >()
  function metric(id: string, name: string) {
    let r = metrics.get(id)
    if (!r) {
      r = { income: 0, estimate: 0, materials: 0, share: 0, fixed: 0, name }
      metrics.set(id, r)
    }
    return r
  }
  let overdue = 0
  for (const a of appointments) {
    const income =
      Number(a.priceAtBooking - a.payments.reduce((n, p) => n + p.discountAmount, 0n)) / 10
    const paid = Number(a.payments.reduce((n, p) => n + p.amount, 0n)) / 10
    const m = metric(a.doctorId, a.doctor.firstName + ' ' + a.doctor.lastName)
    if (a.status === 'COMPLETED') m.income += income
    else m.estimate += income
    if (area === 'receivables' && income > paid) {
      push('appointmentDebt', a.id, {
        party: a.customer?.firstName + ' ' + (a.customer?.lastName || ''),
        day: a.localDate,
        doctor: m.name,
        amount: String(income),
        paid: String(paid),
        remainingAmount: String(income - paid),
        note: t.source,
      })
    }
  }
  if (area === 'payables') {
    for (const supplier of stock.filter((x) => x.kind === 'supplier')) {
      const total = stock
        .filter(
          (r) =>
            r.kind === 'receipt' &&
            r.data.supplier === supplier.ref &&
            r.data.status === copy.approved,
        )
        .reduce((v, r) => v + Number(r.data.total), 0)
      const paid = stock
        .filter((r) => r.kind === 'payment' && r.data.supplier === supplier.ref)
        .reduce((v, r) => v + Number(r.data.amount), 0)
      if (total > paid) {
        push('purchaseDebt', supplier.ref, {
          party: supplier.data.name!,
          amount: String(total),
          paid: String(paid),
          remainingAmount: String(total - paid),
          note: t.supplier,
        })
      }
    }
  }
  if (!report) {
    for (const k of ['claim', 'bill', 'expense', 'part', 'settlement'])
      for (const r of list(k)) {
        const d = r.data
        if (!permitted(s, k, d)) continue
        if (k === 'part') {
          if (s.find(d.root!, d.source!)?.data.status === t.cancelled) continue
          const balance = d.status === t.cancelled || d.status === t.rescheduled ? 0 : unsettled(d)
          if (d.due! < s.today) overdue += balance
          push(k, r.ref, {
            ...d,
            documentAmount: s.find(d.root!, d.source!)?.data.amount ?? '',
            remainingAmount: String(balance),
            status: balance && d.due! < s.today ? t.due : d.status!,
          })
        } else if (k === 'settlement') push(k, r.ref, d)
        else {
          const paid = list('settlement')
            .filter((x) => x.data.source === r.ref && x.data.status !== t.cancelled)
            .reduce((n, x) => n + Number(x.data.amount), 0)
          push(k === 'expense' ? 'bill' : k, r.ref, {
            ...d,
            paid: String(paid),
            remainingAmount: String(d.status === t.cancelled ? 0 : Number(d.amount) - paid),
            status:
              d.status === t.cancelled
                ? t.cancelled
                : paid === Number(d.amount)
                  ? t.done
                  : paid
                    ? t.partial
                    : t.pending,
          })
        }
      }
    const activeParts = rows.filter((row) => row.kind === 'part')
    stats[board.openingBalance] = String(
      activeParts.reduce((sum, row) => sum + Number(row.data.remainingAmount), 0),
    )
    stats[board.upcoming] = String(
      activeParts.reduce(
        (sum, row) => sum + (row.data.due! >= s.today ? Number(row.data.remainingAmount) : 0),
        0,
      ),
    )
    stats[board.late] = String(overdue)
    stats[board.currentMonthPayments] = String(
      rows
        .filter(
          (row) =>
            row.kind === 'settlement' &&
            row.data.status !== t.cancelled &&
            row.data.day?.startsWith(s.today.slice(0, 7)),
        )
        .reduce((sum, row) => sum + Number(row.data.amount), 0),
    )
  } else {
    const byAppointment = new Map(appointments.map((a) => [a.id, a]))
    for (const r of stock) {
      if (!r.data.day?.startsWith(month + '-')) continue
      const a = byAppointment.get(r.data.appointment!)
      metric(a?.doctorId || 'unknown', r.data.doctor || '—').materials += Number(r.data.total)
      push('materials', r.ref, {
        day: r.data.day,
        doctor: r.data.doctor!,
        service: r.data.service ?? '',
        item: r.data.item ?? '',
        quantity: r.data.quantity!,
        total: r.data.total!,
        appointment: r.data.appointment!,
      })
    }
    for (const r of list('salary').filter((x) => x.data.month === month)) {
      const d = r.data,
        m = metric(d.person!, d.personName!)
      if (d.status !== t.cancelled) {
        m.fixed = Number(d.fixed)
        m.share = Math.round((m.income * Number(d.percent)) / 100)
      }
      if (area === 'expenses')
        push('salary', r.ref, { ...d, share: String(m.share), total: String(m.share + m.fixed) })
    }
    let other = 0
    for (const r of list('expense').filter((x) => x.data.day?.startsWith(month + '-'))) {
      if (r.data.status !== t.cancelled) other += Number(r.data.amount)
      if (area === 'expenses') push('expense', r.ref, r.data)
    }
    let revenue = 0,
      estimated = 0,
      salaries = 0,
      materials = 0
    for (const [id, m] of metrics) {
      revenue += m.income
      estimated += m.estimate
      salaries += m.fixed + m.share
      materials += m.materials
      if (area === 'costs')
        push('doctorProfit', id, {
          doctor: m.name,
          income: String(m.income),
          materialCost: String(m.materials),
          salaryCost: String(m.fixed + m.share),
          profit: String(m.income - m.materials - m.fixed - m.share),
          estimate: String(m.estimate),
        })
    }
    const profit = revenue - salaries - materials - other
    if (area === 'costs') {
      push('profit', month, {
        month,
        income: String(revenue),
        materialCost: String(materials),
        salaryCost: String(salaries),
        otherCost: String(other),
        profit: String(profit),
        estimate: String(estimated),
      })
      stats[t.revenue] = String(revenue)
      stats[t.net] = String(profit)
      stats[t.estimate] = String(estimated)
    }
    stats[t.costs] = String(salaries + materials + other)
    stats[t.materials] = String(materials)
    stats[t.salary] = String(salaries)
    stats[t.other] = String(other)
  }
  return {
    stats,
    rows: rows.map((r) => ({
      ...r,
      actions: r.kind === 'bill' && r.data.category ? [] : entryActions(s, r.kind, r.data),
    })),
  }
}
