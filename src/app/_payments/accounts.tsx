'use client'
import { Field } from '@/core/components/form'
import { useState, type ReactNode } from 'react'
import { Icon } from '@/core/components/icons'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import {
  addLocalDays,
  asLocalDate,
  formatNumber,
  toLatinDigits,
  toPersianDigits,
} from '@/core/localization'
import {
  board,
  ledgerStates,
  matchesLedgerState,
  insideRange,
  type Entry,
} from '../_operation-views/catalog'
import { ledgerText as t, design, type Data } from '../_operations/catalog'
import { BoardCards, BoardExport, BoardPagination } from '../_operations/board-components'
import { amountValue, dateValue } from '../_operations/presentation-format'
import { ui } from '../_panel-view/catalog'
import { ADMIN_INSTALLMENTS, navFinance } from '../catalog'
import { PlanActions, type InstallmentRow } from './installments-table'
import type { PlanView } from './plan-view'

type Item = Entry & { plan?: InstallmentRow }
type State = (typeof ledgerStates)[number]['id']
function project(plan: InstallmentRow): Item {
  const { customer, doctor, service } = plan.appointment
  const remaining = (plan.totalPlanAmount ?? plan.amount) - plan.paidAmount
  return {
    kind: 'part',
    ref: plan.id,
    plan,
    actions: [],
    data: {
      party: [customer?.firstName, customer?.lastName].filter(Boolean).join(' '),
      document: customer?.id ?? '',
      mobile: customer?.mobile ?? '',
      doctorId: plan.doctorId,
      doctor: [doctor?.firstName, doctor?.lastName].filter(Boolean).join(' '),
      title:
        service?.name || (plan.type === 'CHEQUE' ? t.cheque : ADMIN_INSTALLMENTS.filterInstallment),
      method: plan.method,
      due: plan.day,
      amount: String(Number(plan.stages[0]?.amount ?? plan.amount) / 10),
      remainingAmount: String(Number(remaining) / 10),
      status: remaining <= 0n ? t.done : t.pending,
    },
  }
}
function balance(rows: Item[]) {
  return String(
    rows.reduce((sum, row) => sum + Math.round(Number(row.data.remainingAmount || 0) * 10), 0) / 10,
  )
}
function Picker({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Map<string, string>
  onChange: (v: string) => void
}) {
  return (
    <select
      className={CONTROL_CLASSES}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{label}</option>
      {Array.from(options, ([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  )
}
export function Accounts({
  area,
  rows,
  stats,
  today,
  plans,
  params = {},
  headerControls,
  onAction,
  onDetail,
  onView,
  views = [],
  canAdd = false,
}: {
  area: 'receivables' | 'payables'
  rows: Entry[]
  stats: Data
  today: string
  plans?: PlanView
  params?: Record<string, string | undefined>
  headerControls?: ReactNode
  onAction?: (kind: string, action: string, row?: Entry) => void
  onDetail?: (row: Entry) => void
  onView?: (id: string) => void
  views?: { id: string; title: string }[]
  canAdd?: boolean
}) {
  const receive = area === 'receivables'
  const title = receive ? navFinance.receivable : navFinance.payables
  const action = receive ? ui.receive : ui.pay
  const [source, setSource] = useState(params.document || '')
  const [state, setState] = useState<State>(
    source ? 'all' : (ledgerStates.find((x) => x.id === params.state)?.id ?? 'pending'),
  )
  const [query, setQuery] = useState(params.q ?? '')
  const [party, setParty] = useState(params.doctor ?? '')
  const [method, setMethod] = useState('')
  const [kind, setKind] = useState(params.type === 'ALL' ? '' : (params.type ?? ''))
  const [range, setRange] = useState(
    params.date
      ? 'custom'
      : (({ this_week: 'week', this_month: 'month' } as Data)[params.bucket ?? ''] ??
          params.bucket ??
          ''),
  )
  const [date, setDate] = useState(params.date ?? '')
  const [page, setPage] = useState(0)
  const [choosing, setChoosing] = useState(false)
  const [chosen, setChosen] = useState('')
  const [more, setMore] = useState(Boolean(kind))
  const items: Item[] = [
    ...rows.filter((row) => row.kind === 'part'),
    ...(plans?.plans.map(project) ?? []),
  ]
  const parties = new Map<string, string>(),
    methods = new Map<string, string>(),
    kinds = new Map<string, string>()
  for (const item of items) {
    const d = item.data
    const key = receive ? d.doctorId : d.partyType || d.party
    if (key) parties.set(key, receive ? d.doctor || key : key)
    if (d.method) methods.set(d.method, d.method)
    if (d.financeClass) kinds.set(d.financeClass, d.financeClass)
  }
  if (receive) {
    kinds.set('CHEQUE', t.cheque)
    kinds.set('INSTALLMENT', ADMIN_INSTALLMENTS.filterInstallment)
  }
  const group = (key: State) => items.filter((item) => matchesLedgerState(item, key, today))
  const pending = group('pending'),
    late = group('late')
  const settled =
    Number(stats[board.currentMonthPayments] || 0) + Number(plans?.receipts ?? 0n) / 10
  const filterDay =
    range === 'custom' ? date : range === 'tomorrow' ? addLocalDays(asLocalDate(today), 1) : range
  const filtered = group(state)
    .filter((row) => {
      const d = row.data
      return (
        (!source || d.source === source) &&
        (!party || party === (receive ? d.doctorId : d.partyType || d.party)) &&
        (!method || method === d.method) &&
        (!kind || kind === (row.plan?.type ?? d.financeClass)) &&
        insideRange(d.due, filterDay, today) &&
        toLatinDigits([d.party, d.mobile, d.document, d.title, d.doctor].join(' '))
          .toLowerCase()
          .includes(toLatinDigits(query.trim()).toLowerCase())
      )
    })
    .sort((a, b) => (a.data.due || '').localeCompare(b.data.due || ''))
  const count = Math.max(1, Math.ceil(filtered.length / 8))
  const index = Math.min(count - 1, page)
  const labels = [
    receive ? ui.patientFile : ui.party,
    ui.purpose,
    ui.dueAmount,
    ui.account,
    ui.due,
    ui.paymentMethod,
    ui.status,
  ]
  const reset = () => {
    setPage(0)
    setQuery('')
    setParty('')
    setKind('')
    setMethod('')
    setRange('')
    setDate('')
    setSource('')
  }
  const status = (d: Data) =>
    d.status === t.done
      ? ui.payStatus
      : d.status !== t.pending
        ? d.status!
        : d.due === today
          ? ui.dueToday
          : d.due! < today
            ? ui.late
            : ui.pending
  const payable = items.filter((row) =>
    row.plan ? !!plans?.allowPayment && row.plan.stages.length > 0 : row.actions.includes('settle'),
  )
  const choose = () => {
    reset()
    setState('all')
    setChoosing(true)
    setChosen('')
  }
  const headings = [
    {
      title: receive ? ui.totalClaim : ui.totalBill,
      value: balance(items),
      money: true,
      icon: 'invoice' as const,
    },
    { title: board.upcoming, value: balance(pending), money: true, tone: 'warn' as const },
    { title: ui.late, value: balance(late), money: true, tone: 'danger' as const },
    {
      title: receive ? ui.received : ui.paid,
      value: String(settled),
      money: true,
      tone: 'ok' as const,
    },
  ]
  return (
    <>
      <header className="v26-heading">
        <div>
          <h1>
            <Icon name="invoice" size="card" />
            {title}
          </h1>
          <p>{receive ? ui.claimSubtitle : ui.billSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BoardExport
            filename={area}
            values={[
              labels,
              ...filtered.map(({ data: d }) => [
                [d.party, d.document].join(' '),
                d.title || '',
                d.amount || '0',
                d.remainingAmount || '0',
                d.due || '',
                d.method || '',
                status(d),
              ]),
            ]}
          />
          {(canAdd || payable.length > 0) && (
            <button
              className="v26-primary"
              onClick={() =>
                payable.length ? choose() : onAction?.(receive ? 'claim' : 'bill', 'new')
              }
            >
              + {action}
            </button>
          )}
        </div>
      </header>
      {headerControls}
      <BoardCards cards={headings} />
      <nav className="v26-tabs" aria-label={title}>
        {ledgerStates.map((x) => (
          <button
            key={x.id}
            aria-pressed={x.id === state}
            onClick={() => {
              setState(x.id)
              setPage(0)
              setChoosing(false)
            }}
          >
            {x.label}
            {x.id === 'pending' || x.id === 'late'
              ? ' (' + formatNumber(group(x.id).length) + ')'
              : ''}
          </button>
        ))}
      </nav>
      <div className="v26-filters">
        <input
          className={CONTROL_CLASSES}
          type="search"
          value={query}
          aria-label={board.search}
          placeholder={receive ? ui.claimSearch : ui.billSearch}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(0)
          }}
        />
        <Picker
          label={receive ? ui.providers : ui.partyType}
          options={parties}
          value={party}
          onChange={(v) => {
            setParty(v)
            setPage(0)
          }}
        />
        <Picker
          label={ui.methods}
          options={methods}
          value={method}
          onChange={(v) => {
            setMethod(v)
            setPage(0)
          }}
        />
        <Picker
          label={ui.schedule}
          options={
            new Map([
              ['today', board.today],
              ['tomorrow', ADMIN_INSTALLMENTS.filterTomorrow],
              ['week', board.week],
              ['month', board.month],
              ['custom', board.selectDay],
            ])
          }
          value={range}
          onChange={(v) => {
            setRange(v)
            setPage(0)
          }}
        />
      </div>
      {(more || range === 'custom' || source || party || method || query || range || kind) && (
        <div className="flex flex-wrap gap-2 items-center">
          {more && (
            <div className="w-56">
              <Picker
                label={board.paymentKind}
                value={kind}
                options={kinds}
                onChange={(v) => {
                  setKind(v)
                  setPage(0)
                }}
              />
            </div>
          )}
          {range === 'custom' && (
            <Field label={ui.due}>
              <JalaliDatePicker
                value={date}
                onChange={(v) => {
                  setDate(v)
                  setPage(0)
                }}
              />
            </Field>
          )}
          <button className="v26-link" onClick={reset}>
            {design.resetFilters}
          </button>
        </div>
      )}
      {choosing && (
        <div className="v26-box flex flex-wrap items-center gap-3">
          <div className="min-w-0 grow">
            <Picker
              label={ui.choose}
              value={chosen}
              onChange={setChosen}
              options={
                new Map(
                  payable.map(({ ref, data: d }) => [
                    ref,
                    [d.party, d.title, dateValue(d.due || ''), amountValue(d.amount || '0')].join(
                      ' · ',
                    ),
                  ]),
                )
              }
            />
          </div>
          {payable
            .filter((row) => row.ref === chosen)
            .map((row) =>
              row.plan && plans ? (
                <PlanActions key={row.ref} row={row.plan} {...plans} />
              ) : (
                <button
                  key={row.ref}
                  className="v26-primary"
                  onClick={() => onAction?.('part', 'settle', row)}
                >
                  {action}
                </button>
              ),
            )}
          {canAdd && (
            <button
              className="v26-link"
              onClick={() => onAction?.(receive ? 'claim' : 'bill', 'new')}
            >
              {receive ? ui.newClaim : ui.newBill}
            </button>
          )}
          <button className="v26-link" onClick={() => setChoosing(false)}>
            {ui.close}
          </button>
        </div>
      )}
      <section className="v26-box">
        <div className="overflow-x-auto">
          <table className="v26-table">
            <thead>
              <tr>
                {[...labels, ui.action].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(index * 8, index * 8 + 8).map((row) => {
                const d = row.data
                return (
                  <tr key={row.ref}>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-brand-50 p-1 text-brand-700">
                          <Icon name="customer" size="compact" />
                        </span>
                        <div>
                          <b>{d.party}</b>
                          <small>{d.document || d.mobile}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {d.title}
                      {row.plan && (
                        <small>
                          {d.doctor} ·{' '}
                          {row.plan.type === 'CHEQUE'
                            ? t.cheque
                            : ADMIN_INSTALLMENTS.filterInstallment}{' '}
                          {toPersianDigits((row.plan.stages[0]?.index ?? 0) + 1)}
                        </small>
                      )}
                    </td>
                    <td>
                      <b>{amountValue(d.amount || '0')}</b>
                    </td>
                    <td>
                      <b>{amountValue(d.remainingAmount || '0')}</b>
                    </td>
                    <td>{dateValue(d.due || '')}</td>
                    <td>{d.method || '—'}</td>
                    <td>
                      <span
                        className={
                          'v26-badge ' +
                          (d.status === t.done
                            ? 'bg-ok-bg text-ok'
                            : d.due! <= today
                              ? 'bg-danger-bg text-danger'
                              : 'bg-warn-bg text-warn')
                        }
                      >
                        {status(d)}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        {row.plan && plans ? (
                          <PlanActions row={row.plan} {...plans} />
                        ) : (
                          <>
                            {row.actions.includes('settle') && (
                              <button
                                className="v26-primary"
                                onClick={() => onAction?.('part', 'settle', row)}
                              >
                                {action}
                              </button>
                            )}
                            <button className="v26-link" onClick={() => onDetail?.(row)}>
                              {ui.details}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={8} className="text-center">
                    {ui.noRows}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <BoardPagination
          page={index}
          count={count}
          total={filtered.length}
          balance={balance(filtered)}
          onPage={setPage}
        />
      </section>
      <details className="v26-extra">
        <summary>{ui.options}</summary>
        <div className="flex flex-wrap gap-3">
          <button className="v26-link" onClick={() => setMore(!more)}>
            {ui.advanced}
          </button>
          {canAdd && (
            <button
              className="v26-link"
              onClick={() => onAction?.(receive ? 'claim' : 'bill', 'new')}
            >
              {receive ? ui.newClaim : ui.newBill}
            </button>
          )}
          {views
            .filter((v) => v.id !== 'part')
            .map((v) => (
              <button key={v.id} className="v26-link" onClick={() => onView?.(v.id)}>
                {v.title}
              </button>
            ))}
        </div>
      </details>
    </>
  )
}
