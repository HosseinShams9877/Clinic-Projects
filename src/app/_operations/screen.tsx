import { copy, design } from '@/app/_operations/catalog'
import { Button } from '@/core/components/button'
import { Field, TextInput } from '@/core/components/form'
import { cx } from '@/core/lib'
import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import { type Area, type Staff, type Row, type Data, titles } from './catalog'
import { authorize, load, type Store } from './store'
import { allowed, createKinds } from './transactions'
import { nearExpiry, round, summary } from './rules'
import { restricted } from './permissions'
import { can } from '@/modules/roles-permissions'
import { operationGate } from './catalog'
import { Workspace } from './workspace'
import { FinanceTabs } from '@/app/_payments/finance-tabs'
import { submit } from './actions'
import { financeAreas, ledgerText as t } from './catalog'
import { ledgerView } from './ledger'
import { isValidLocalDate, toLatinDigits } from '@/core/localization'

export interface ScreenProps {
  params: Promise<{ area: string }>
  searchParams: Promise<{ branch?: string; month?: string; document?: string }>
}
function present(s: Store) {
  const { area, panel, list, find, today, actor } = s
  const rows: Row[] = []
  const stats: Data = {}
  const show = (r: Row, extra: Data = {}) => rows.push({ ...r, data: { ...r.data, ...extra } })
  if (area === 'inventory') {
    const limit = nearExpiry(today)
    let value = 0,
      low = 0,
      expiring = 0
    for (const r of list('item')) {
      const batches = list('batch').filter(
        (b) => b.data.item === r.ref && Number(b.data.quantity) > 0,
      )
      const valid = batches.filter((b) => !b.data.expiry || b.data.expiry >= today)
      const quantity = round(valid.reduce((v, b) => v + Number(b.data.quantity), 0))
      const expiry = valid
        .map((b) => b.data.expiry)
        .filter(Boolean)
        .sort()[0]
      value += valid.reduce((v, b) => v + Number(b.data.quantity) * Number(b.data.cost), 0)
      if (quantity <= Number(r.data.minimum)) low++
      if (expiry && expiry <= limit) expiring++
      show(r, {
        quantity: String(quantity),
        expiry: expiry || '',
        status:
          quantity <= Number(r.data.minimum)
            ? copy.low
            : expiry && expiry <= limit
              ? copy.near
              : r.data.enabled!,
      })
    }
    for (const r of list('batch'))
      show(r, {
        status:
          r.data.expiry && r.data.expiry < today
            ? copy.expired
            : Number(r.data.quantity) === 0
              ? copy.empty
              : r.data.expiry && r.data.expiry <= limit
                ? copy.near
                : copy.available,
      })
    for (const k of ['template', 'consume', 'receipt', 'move'])
      for (const r of list(k))
        if (panel !== 'doctor' || k === 'template' || (k === 'consume' && r.data.actor === actor))
          show(r)
    stats[copy.items] = String(list('item').length)
    stats[copy.reorder] = String(low)
    stats[copy.near] = String(expiring)
    if (panel === 'admin') stats[copy.value] = String(Math.round(value))
    if (panel === 'admin') {
      const costs = new Map<string, Data>()
      for (const { data: d } of list('consume')) {
        const key = d.appointment + '_' + d.item
        const item = costs.get(key) || {
          day: d.day!,
          service: d.service!,
          doctor: d.doctor!,
          appointment: d.appointment!,
          item: d.item!,
          expected: d.expected || '0',
        }
        item.actual = String(round(Number(item.actual || 0) + Number(d.quantity)))
        item.total = String(round(Number(item.total || 0) + Number(d.total)))
        item.variance = String(round(Number(item.actual) - Number(item.expected)))
        costs.set(key, item)
      }
      for (const [ref, data] of costs) show({ ref, kind: 'costReport', data })
    }
  } else if (area === 'suppliers') {
    for (const r of list('supplier')) {
      const total = list('receipt')
        .filter((x) => x.data.status === copy.approved && x.data.supplier === r.ref)
        .reduce((v, x) => v + Number(x.data.total), 0)
      const paid = list('payment')
        .filter((x) => x.data.supplier === r.ref)
        .reduce((v, x) => v + Number(x.data.amount), 0)
      show(r, { total: String(total), paid: String(paid), balance: String(total - paid) })
    }
    list('payment').forEach((r) => show(r))
    stats[copy.suppliers] = String(list('supplier').length)
    stats[copy.outstanding] = String(rows.reduce((v, r) => v + Number(r.data.balance || 0), 0))
  } else if (area === 'attendance') {
    const months = new Map<string, Data>()
    for (const r of list('shift')) {
      const d = r.data
      const m = summary(
        d,
        list('attendance')
          .filter((a) => a.data.shift === r.ref)
          .map((a) => a.data),
      )
      const month = d.day!.slice(0, 7),
        key = d.person! + month
      const sum = months.get(key) || { person: d.person!, month }
      for (const k of ['work', 'late', 'early', 'extra'] as const)
        sum[k] = String(Number(sum[k] || 0) + m[k])
      sum.days = String(Number(sum.days || 0) + Number(m.status === copy.present))
      sum.absent = String(Number(sum.absent || 0) + Number(m.status === copy.absent))
      months.set(key, sum)
      show(r, { ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, String(v)])) })
    }
    for (const [ref, data] of months) show({ ref, data, kind: 'monthly' })
    for (const key of [copy.present, copy.leave, copy.absent, copy.incomplete, copy.missing])
      stats[key + copy.today] = String(
        rows.filter((r) => r.data.day === today && r.data.status === key).length,
      )
    for (const k of ['attendance', 'lock']) list(k).forEach((r) => show(r))
  } else if (area === 'resources') {
    for (const k of ['resource', 'allocation']) list(k).forEach((r) => show(r))
    stats[t.available] = String(
      list('resource').filter((r) => r.data.enabled === copy.active).length,
    )
    stats[t.blocked] = String(
      list('allocation').filter((r) => r.data.day === today && r.data.status !== t.cancelled)
        .length,
    )
  } else if (area === 'cms') {
    for (const k of ['content', 'live', 'policy', 'layout', 'history'])
      list(k).forEach((r) => show(r))
    for (const key of [copy.draft, copy.reviewing, copy.scheduled, copy.published])
      stats[key] = String(list('content').filter((r) => r.data.status === key).length)
  } else {
    if (area === 'calls') list('enrollment').forEach((r) => show(r))
    for (const r of list(area === 'calls' ? 'call' : 'incident'))
      show(r, {
        reserved: String(
          list('recipient').filter((a) => a.data.source === r.ref && a.data.appointment).length,
        ),
      })
    for (const r of list('recipient').sort(
      (a, b) => Number(a.data.priority) - Number(b.data.priority),
    ))
      show(r)
    stats[copy.recipients] = String(list('recipient').length)
    for (const key of [copy.queued, 'FAILED', 'DELIVERED'])
      stats[key === copy.queued ? key : key === 'FAILED' ? copy.failure : copy.delivered] = String(
        list('recipient').filter((r) => r.data.status === key).length,
      )
  }
  return {
    stats,
    rows: rows.map((r) => {
      const data = { ...r.data }
      if (r.kind === 'batch') data.title = find('item', data.item!)?.data.name || ''
      if (panel === 'doctor' && area === 'inventory')
        for (const k of ['cost', 'total', 'price', 'actor', 'source']) delete data[k]
      for (const k of ['target', 'cycle', 'attempt', 'appointmentId']) delete data[k]
      return { ...r, data, actions: allowed(s, r.kind, r.data) }
    }),
  }
}
export async function Screen({ panel, params, searchParams }: ScreenProps & { panel: Staff }) {
  const area = (await params).area as Area
  const session = await authorize(panel, area)
  const gate = operationGate(panel, 'suppliers')
  const supplierLink =
    area === 'inventory' &&
    !(await restricted(session)).includes('suppliers') &&
    (!gate || can(session.permissions, gate))
  const { branch, month: input, document } = await searchParams
  const result = await runInTenantReadScope(session.permissions, prisma(), async (tx) => {
    const s = await load(tx, session, panel, area, branch || '')
    if (panel === 'doctor' && area === 'inventory') delete s.options.supplier
    const chosen = toLatinDigits(typeof input === 'string' ? input : '')
    const month = isValidLocalDate(chosen + '-01') ? chosen : s.today.slice(0, 7)
    return {
      month,
      ...(financeAreas.includes(area) ? await ledgerView(s, month) : present(s)),
      options: s.options,
      create: createKinds(s),
      scope: s.scope,
      clinics: s.clinics,
      version: s.version,
      today: s.today,
    }
  })
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {(area === 'receivables' || area === 'payables' || area === 'expenses' || area === 'costs') && <FinanceTabs session={session} panel={panel} active={area} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{titles[area]}</h1>
        {result.clinics.length > 1 && (
          <nav
            aria-label={design.branch}
            className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface-2 p-1"
          >
            {result.clinics.map((c) => (
              <Link
                aria-current={c.id === result.scope ? 'page' : undefined}
                className={cx(
                  'rounded-md px-3 py-1.5 text-sm font-semibold',
                  c.id === result.scope
                    ? 'bg-surface text-brand-700 shadow-sm'
                    : 'text-ink-2 hover:bg-surface/80',
                )}
                key={c.id}
                href={
                  '?' +
                  new URLSearchParams({
                    branch: c.id,
                    ...(['costs', 'expenses'].includes(area) ? { month: result.month } : {}),
                  })
                }
              >
                {c.name}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {['costs', 'expenses'].includes(area) && (
        <form className="flex flex-wrap items-end gap-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
          <input type="hidden" name="branch" value={result.scope} />
          <Field label={t.month} className="min-w-40">
            <TextInput
              name="month"
              key={result.month}
              defaultValue={result.month}
              placeholder={copy.monthHint}
              dir="ltr"
            />
          </Field>
          <Button type="submit" variant="neutral" leadingIcon="filter">
            {t.report}
          </Button>
          <p className="w-full text-xs text-ink-3">{t.help}</p>
        </form>
      )}
      <Workspace
        supplierLink={supplierLink}
        document={document}
        key={area + ':' + result.scope + ':' + (document ?? '')}
        {...result}
        area={area}
        submit={submit.bind(null, panel, area, result.scope, result.version)}
      />
    </div>
  )
}
