import type { Metadata } from 'next'
import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import { requireFeature } from '@/app/_shell/feature-session'
import { can } from '@/modules/roles-permissions'
import { listInstallments, installmentSchedule } from '@/modules/payments'
import { readDebtSettings } from '@/modules/debts'
import { ADMIN_INSTALLMENTS, navFinance } from '@/app/catalog'
import { InstallmentsTable } from '@/app/_payments/installments-table'
import { BoardCards } from '@/app/_operations/board-components'
import { board, insideRange } from '@/app/_operation-views/catalog'
import { Button } from '@/core/components/button'
import { Field, TextInput } from '@/core/components/form'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { addLocalDays, fromUtcInstant, isValidLocalDate, toLatinDigits } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import { FinanceTabs } from '@/app/_payments/finance-tabs'

export const metadata: Metadata = { title: ADMIN_INSTALLMENTS.title }
export const dynamic = 'force-dynamic'

export default async function InstallmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireFeature('installments')
  const params = await searchParams
  const asText = (value: string | string[] | undefined) =>
    typeof value === 'string' ? toLatinDigits(value.trim()) : ''
  const q = asText(params.q)
  const doctorId = session.panel === 'doctor' ? '' : asText(params.doctor)
  const bucket = asText(params.bucket)
  const date = asText(params.date)
  const type = asText(params.type) || 'ALL'
  const state = asText(params.state)
  const now = realClock()
  const { allRows, today } = await runInTenantReadScope(
    session.permissions,
    prisma(),
    async (tx) => {
      const settings = await readDebtSettings(tx, session.tenantId)
      const rows = await listInstallments(
        tx,
        session.tenantId,
        session.panel === 'doctor' ? session.permissions.userId : undefined,
        session.permissions.clinicId,
      )
      return {
        allRows: rows.map(({ note, payments: _payments, ...row }) => ({
          ...row,
          stages: installmentSchedule({ ...row, note }, settings.utcOffsetMinutes),
        })),
        today: fromUtcInstant(now, settings.utcOffsetMinutes).localDate,
      }
    },
  )
  const rows = allRows.filter((row) => {
    const terms = [
      row.appointment.customer?.firstName,
      row.appointment.customer?.lastName,
      row.appointment.customer?.mobile,
      row.appointment.service?.name,
    ]
      .filter(Boolean)
      .join(' ')
    if (q && !toLatinDigits(terms).toLowerCase().includes(q.toLowerCase())) return false
    if (doctorId && doctorId !== row.appointment.doctorId) return false
    if (
      (type === 'CHEQUE' && row.type !== 'CHEQUE') ||
      (type === 'INSTALLMENT' && row.type === 'CHEQUE')
    )
      return false
    const due = row.stages[0]?.day
    if (
      (state === 'late' && (!due || due >= today)) ||
      (state === 'upcoming' && due && due < today)
    )
      return false
    if (isValidLocalDate(date) && due !== date) return false
    if (bucket === 'tomorrow') return due === addLocalDays(today, 1)
    const range = bucket === 'this_week' ? 'week' : bucket === 'this_month' ? 'month' : bucket
    return insideRange(due, range, today)
  })
  const doctors = new Map(
    allRows.flatMap((row) =>
      row.appointment.doctor
        ? [
            [
              row.appointment.doctorId,
              [row.appointment.doctor.firstName, row.appointment.doctor.lastName]
                .filter(Boolean)
                .join(' '),
            ] as const,
          ]
        : [],
    ),
  )
  const total = (items: typeof allRows) =>
    String(
      Number(
        items.reduce((sum, row) => sum + (row.totalPlanAmount ?? row.amount) - row.paidAmount, 0n),
      ) / 10,
    )
  const late = allRows.filter((row) => row.stages[0]?.day && row.stages[0].day < today)
  const upcoming = allRows.filter((row) => row.stages[0]?.day && row.stages[0].day >= today)
  const href = (state: string) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries({ q, doctor: doctorId, type, bucket, date, state }))
      if (value) search.set(key, value)
    return session.basePath + (search.size ? '?' + search : '')
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FinanceTabs session={session} active="installments" />
      <BoardCards
        cards={[
          { title: board.openingBalance, value: total(allRows), money: true },
          { title: board.upcoming, value: total(upcoming), money: true, tone: 'warn' },
          { title: board.late, value: total(late), money: true, tone: 'danger' },
          {
            title: ADMIN_INSTALLMENTS.kpi.dueToday,
            value: String(allRows.filter((row) => row.stages[0]?.day === today).length),
            icon: 'calendar',
          },
        ]}
      />
      <div
        className="flex gap-2 overflow-x-auto border-b border-line-2 py-1"
        aria-label={navFinance.receivable}
      >
        {(
          [
            ['upcoming', board.upcoming],
            ['late', board.late],
            ['', board.all],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={href(key)}
            aria-current={key === state ? 'page' : undefined}
            className={
              'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ' +
              (key === state ? 'bg-brand-50 text-brand-700' : 'text-ink-2 hover:bg-surface-2')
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
        <input type="hidden" name="state" value={state} />
        <Field label={board.search} className="grow basis-48">
          <TextInput
            name="q"
            type="search"
            defaultValue={q}
            placeholder={ADMIN_INSTALLMENTS.searchPlaceholder}
          />
        </Field>
        {session.panel !== 'doctor' && (
          <label className="grid grow basis-36 gap-1 text-sm font-semibold">
            {board.provider}
            <select className={CONTROL_CLASSES} name="doctor" defaultValue={doctorId}>
              <option value="">{ADMIN_INSTALLMENTS.allDoctors}</option>
              {[...doctors].map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid grow basis-32 gap-1 text-sm font-semibold">
          {board.paymentKind}
          <select className={CONTROL_CLASSES} name="type" defaultValue={type}>
            <option value="ALL">{board.all}</option>
            <option value="INSTALLMENT">{ADMIN_INSTALLMENTS.filterInstallment}</option>
            <option value="CHEQUE">{ADMIN_INSTALLMENTS.filterCheque}</option>
          </select>
        </label>
        <label className="grid grow basis-32 gap-1 text-sm font-semibold">
          {board.dueDate}
          <select name="bucket" defaultValue={bucket} className={CONTROL_CLASSES}>
            <option value="">{board.allDates}</option>
            <option value="today">{board.today}</option>
            <option value="tomorrow">{ADMIN_INSTALLMENTS.filterTomorrow}</option>
            <option value="this_week">{board.week}</option>
            <option value="this_month">{board.monthRange}</option>
          </select>
        </label>
        <Field label={board.selectDay} className="grow basis-32">
          <TextInput name="date" defaultValue={date} dir="ltr" placeholder={board.dayExample} />
        </Field>
        <Link className="px-3 py-2 text-sm font-semibold text-brand-700" href={session.basePath}>
          {ADMIN_INSTALLMENTS.clearFilters}
        </Link>
        <Button type="submit" variant="primary" leadingIcon="filter">
          {board.filterApply}
        </Button>
      </form>
      <InstallmentsTable
        panel={session.panel}
        rows={rows}
        allowPayment={can(session.permissions, 'record_payment')}
        allowFollow={can(session.permissions, 'follow_up_debt')}
      />
    </div>
  )
}
