import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { formatNumber, fromUtcInstant, isValidLocalDate, toLatinDigits } from '@/core/localization'
import { clinicDebts, doctorDebts, readDebtSettings, type DebtRow } from '@/modules/debts'
import { can } from '@/modules/roles-permissions'
import { requireFeature } from '@/app/_shell/feature-session'
import { Button } from '@/core/components/button'
import { Field, TextInput } from '@/core/components/form'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { BoardCards } from '@/app/_operations/board-components'
import { board } from '@/app/_operation-views/catalog'
import { Pagination, paginate, pageFromParam } from '@/app/_components/Pagination'
import { ADMIN_INSTALLMENTS, navFinance } from '@/app/catalog'
import { CollectionWorkspace, type CollectionHistory } from './collection-workspace'
import { FinanceTabs } from './finance-tabs'

export const metadata = { title: navFinance.follow }

const text = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value.trim() : ''
const searchText = (value: string) => toLatinDigits(value).toLowerCase()
function rial(value: string) {
  const digits = toLatinDigits(value).replace(/[,٬\s]/g, '')
  return /^\d{1,12}$/.test(digits) ? BigInt(digits) * 10n : null
}

export default async function CollectionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireFeature('debts')
  const params = await searchParams
  const now = realClock()
  const query = text(params.q)
  const doctorId = session.panel === 'doctor' ? '' : text(params.doctor)
  const tab = text(params.tab)
  const bucket = text(params.bucket)
  const type = text(params.type)
  const due = text(params.due)
  const min = text(params.min)
  const max = text(params.max)
  const smallest = rial(min)
  const largest = rial(max)
  const { rows, history, offset } = await runInTenantReadScope(
    session.permissions,
    prisma(),
    async (tx) => {
      const choose = session.panel === 'doctor' ? doctorDebts : clinicDebts
      const buckets = await choose({ tx, ctx: session.permissions, now })
      const rows: DebtRow[] = Object.values(buckets).flat()
      const settings = await readDebtSettings(tx, session.tenantId)
      const appointmentIds = rows.map((row) => row.appointmentId)
      const installmentIds = rows.flatMap((row) => (row.installmentId ? [row.installmentId] : []))
      const [installments, records] = await Promise.all([
        tx.installment.findMany({
          where: { tenantId: session.tenantId, id: { in: installmentIds } },
          select: { id: true, type: true },
        }),
        tx.debtFollowUp.findMany({
          where: { tenantId: session.tenantId, appointmentId: { in: appointmentIds } },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            appointmentId: true,
            note: true,
            createdAt: true,
            createdBy: { select: { firstName: true, lastName: true } },
          },
        }),
      ])
      const types = new Map(installments.map((item) => [item.id, item.type]))
      const history: Record<string, CollectionHistory[]> = {}
      for (const row of records)
        (history[row.appointmentId] ??= []).push({
          key: row.id,
          at: row.createdAt,
          note: row.note,
          author: [row.createdBy?.firstName, row.createdBy?.lastName].filter(Boolean).join(' '),
        })
      return {
        rows: rows.map((row) => ({ ...row, type: types.get(row.installmentId ?? '') ?? 'NORMAL' })),
        history,
        offset: settings.utcOffsetMinutes,
      }
    },
  )
  const today = fromUtcInstant(now, offset).localDate
  const todayFollow = (date: Date | null) =>
    date && fromUtcInstant(date, offset).localDate === today
  const visible = rows.filter((row) => {
    if (
      query &&
      !searchText(
        [row.customerFirstName, row.customerLastName, row.customerMobile, row.serviceName]
          .filter(Boolean)
          .join(' '),
      ).includes(searchText(query))
    )
      return false
    if (
      (doctorId && doctorId !== row.doctorId) ||
      (type && type !== row.type) ||
      (bucket && bucket !== row.bucket)
    )
      return false
    if (
      (smallest !== null && row.balance < smallest) ||
      (largest !== null && row.balance > largest)
    )
      return false
    if (
      isValidLocalDate(due) &&
      (!row.nextContactAt || fromUtcInstant(row.nextContactAt, offset).localDate !== due)
    )
      return false
    if (tab === 'overdue') return row.daysOverdue > 0
    if (tab === 'today') return todayFollow(row.nextContactAt)
    if (tab === 'waiting' || tab === 'not-due') return row.daysOverdue <= 0
    if (tab === 'no-follow') return !row.lastFollowUp
    return true
  })
  const page = pageFromParam(params.page)
  const { slice, totalPages } = paginate(visible, page)
  const doctors = new Map(rows.map((row) => [row.doctorId, row.doctorName]))
  const href = (changes: Record<string, string>) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries({
      q: query,
      doctor: doctorId,
      type,
      tab,
      bucket,
      due,
      min,
      max,
      ...changes,
    }))
      if (value) search.set(key, value)
    return session.basePath + (search.size ? '?' + search : '')
  }
  const cards = [
    {
      title: board.openingBalance,
      value: String(Number(rows.reduce((sum, row) => sum + row.balance, 0n)) / 10),
      money: true,
    },
    { title: board.pastDue, value: String(rows.filter((row) => row.daysOverdue > 0).length) },
    {
      title: board.todayFollow,
      value: String(rows.filter((row) => todayFollow(row.nextContactAt)).length),
    },
    { title: board.noFollow, value: String(rows.filter((row) => !row.lastFollowUp).length) },
  ]
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FinanceTabs session={session} active="debts" />
      <BoardCards cards={cards} />
      <div
        className="flex gap-2 overflow-x-auto border-b border-line-2 py-1"
        aria-label={navFinance.follow}
      >
        {(
          [
            ['', board.all],
            ['overdue', board.pastDue],
            ['today', board.todayFollow],
            ['no-follow', board.noFollow],
            ['waiting', board.collectionWaiting],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            aria-current={key === tab ? 'page' : undefined}
            href={href({ tab: key })}
            className={
              'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ' +
              (key === tab ? 'bg-brand-50 text-brand-700' : 'text-ink-2 hover:bg-surface-2')
            }
          >
            {label}
          </Link>
        ))}
      </div>
      <form
        action={session.basePath}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm"
      >
        <input type="hidden" name="tab" value={tab} />
        <Field label={board.search} className="grow basis-52">
          <TextInput name="q" type="search" defaultValue={query} />
        </Field>
        {session.panel !== 'doctor' && (
          <label className="grid grow basis-40 gap-1 text-sm font-semibold">
            {board.provider}
            <select name="doctor" defaultValue={doctorId} className={CONTROL_CLASSES}>
              <option value="">{board.all}</option>
              {[...doctors].map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid grow basis-36 gap-1 text-sm font-semibold">
          {board.paymentKind}
          <select name="type" defaultValue={type} className={CONTROL_CLASSES}>
            <option value="">{board.all}</option>
            <option value="INSTALLMENT">{ADMIN_INSTALLMENTS.filterInstallment}</option>
            <option value="CHEQUE">{ADMIN_INSTALLMENTS.filterCheque}</option>
          </select>
        </label>
        <label className="grid grow basis-40 gap-1 text-sm font-semibold">
          {board.collectionWindow}
          <select name="bucket" defaultValue={bucket} className={CONTROL_CLASSES}>
            <option value="">{board.all}</option>
            {Array.from(new Set(rows.map((row) => row.bucket))).map((value) => (
              <option key={value} value={value}>
                {board.buckets[value]}
              </option>
            ))}
          </select>
        </label>
        <Field label={board.collectionDate} className="grow basis-36">
          <TextInput name="due" defaultValue={due} placeholder={board.dayExample} dir="ltr" />
        </Field>
        <Field label={board.minAmount} className="grow basis-32">
          <TextInput name="min" defaultValue={min} inputMode="numeric" />
        </Field>
        <Field label={board.maxAmount} className="grow basis-32">
          <TextInput name="max" defaultValue={max} inputMode="numeric" />
        </Field>
        <Button type="submit" variant="primary" leadingIcon="filter">
          {board.filterApply}
        </Button>
      </form>
      <CollectionWorkspace
        rows={slice}
        history={Object.fromEntries(
          slice.map((row) => [row.appointmentId, history[row.appointmentId] ?? []]),
        )}
        panel={session.panel}
        allowPayment={can(session.permissions, 'record_payment')}
        allowFollow={can(session.permissions, 'follow_up_debt')}
        offset={offset}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-2 bg-surface px-4 py-2.5 text-sm text-ink-3">
        <span>
          {board.records} {formatNumber(visible.length)}
        </span>
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={(page) => href({ page: String(page) })}
        />
      </div>
    </div>
  )
}
