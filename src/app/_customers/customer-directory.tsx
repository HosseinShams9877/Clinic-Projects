'use client'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import {
  formatMoney,
  formatNumber,
  formatPhone,
  formatDate,
  dateToLocalDate,
  toLatinDigits,
  toPersianDigits,
} from '@/core/localization'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { BoardCards, BoardPagination, BoardExport } from '../_operations/board-components'
import { QuickDetails } from './quick-details'
import { ui } from '../_panel-view/catalog'

export type DirectoryRow = {
  id: string
  name: string
  mobile: string
  doctor: string
  doctorId: string
  service: string
  source: string
  status: string
  appointments: number
  visits: number
  last: Date | null
  balance: bigint
  paid: bigint
  birth: string | null
  active: boolean
  consent: string
  groups: string[]
}
export function CustomerDirectory({
  rows,
  actions,
  base,
  query,
  group,
  groups,
  appointment,
  initialPage,
}: {
  rows: DirectoryRow[]
  actions: ReactNode
  base: string
  query: string
  group: string
  groups: { key: string; label: string }[]
  appointment?: string
  initialPage: number
}) {
  const [search, setSearch] = useState(query)
  const [chip, setChip] = useState(group)
  const [doctor, setDoctor] = useState('')
  const [page, setPage] = useState(Math.max(0, initialPage - 1))
  const [selection, setSelection] = useState<string[]>([])
  const doctors = new Map(rows.filter((r) => r.doctorId).map((r) => [r.doctorId, r.doctor]))
  const visible = rows.filter(
    (row) =>
      (!doctor || row.doctorId === doctor) &&
      toLatinDigits(search)
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((term) =>
          toLatinDigits([row.name, row.mobile, row.service].join(' ')).toLowerCase().includes(term),
        ),
  )
  const grouped = visible.filter((r) => !chip || r.groups.includes(chip))
  const count = Math.max(1, Math.ceil(grouped.length / 10))
  const index = Math.min(page, count - 1)
  const slice = grouped.slice(index * 10, index * 10 + 10)
  const selected = rows.filter((r) => selection.includes(r.id))
  const all = slice.length > 0 && slice.every((r) => selection.includes(r.id))
  function toggle(ids: string[], checked: boolean) {
    setSelection((old) =>
      checked ? [...new Set([...old, ...ids])] : old.filter((id) => !ids.includes(id)),
    )
  }
  const headers = [
    ui.customer,
    ui.lastService,
    ui.lastVisit,
    ui.visits,
    ui.balance,
    ui.status,
    ui.action,
  ]
  const cards = [
    { title: ui.totalPatients, value: String(rows.length), icon: 'customers' as const },
    {
      title: ui.active,
      value: String(rows.filter((r) => r.active).length),
      icon: 'treatment' as const,
      tone: 'ok' as const,
    },
    {
      title: ui.debtor,
      value: String(rows.filter((r) => r.balance > 0n).length),
      tone: 'danger' as const,
    },
  ]
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="v26-heading">
        <div>
          <h1>{ui.patientsLabel}</h1>
          <p>
            {formatNumber(rows.length)} {ui.patientCount}
          </p>
        </div>
        <div>{actions}</div>
      </header>
      <BoardCards cards={cards} />
      <section className="v26-box">
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <div className="grow basis-64">
            <input
              className={CONTROL_CLASSES}
              type="search"
              aria-label={ui.patientSearch}
              placeholder={ui.patientSearch}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
          </div>
          {base.startsWith('/reception') && (
            <div className="basis-56">
              <select
                className={CONTROL_CLASSES}
                aria-label={ui.doctor}
                value={doctor}
                onChange={(e) => {
                  setDoctor(e.target.value)
                  setPage(0)
                }}
              >
                <option value="">{ui.allProviders}</option>
                {Array.from(doctors, ([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="text-sm text-ink-3">
            {formatNumber(grouped.length)} {ui.result}
          </span>
        </div>
        <nav className="v26-tabs mb-4">
          {groups.map(({ key, label }) => (
            <button
              key={key}
              aria-pressed={key === chip}
              onClick={() => {
                setChip(key)
                setPage(0)
              }}
            >
              {label} · {formatNumber(visible.filter((r) => !key || r.groups.includes(key)).length)}
            </button>
          ))}
        </nav>
        {selection.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2 items-center bg-brand-50 rounded-lg p-2">
            {formatNumber(selection.length)} {ui.selected}
            <BoardExport
              filename="customers"
              values={[
                [ui.customer, ui.contact, ui.lastService],
                ...selected.map((r) => [r.name, r.mobile, r.service]),
              ]}
            />
            <button className="v26-link" onClick={() => setSelection([])}>
              {ui.deselect}
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="v26-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={all}
                    aria-label={ui.all}
                    onChange={(e) =>
                      toggle(
                        slice.map((r) => r.id),
                        e.target.checked,
                      )
                    }
                  />
                </th>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((row) => {
                const href = base + '/' + row.id
                const date = row.last ? formatDate(dateToLocalDate(row.last), 'short') : '—'
                const values = [
                  [ui.source, row.source],
                  [ui.birth, toPersianDigits(row.birth || '—')],
                  [ui.messageConsent, row.consent],
                  [ui.calendar, formatNumber(row.appointments)],
                  [ui.doctor, row.doctor],
                  [ui.lastService, row.service],
                  [ui.lastVisit, date],
                  [ui.visits, formatNumber(row.visits)],

                  [ui.status, row.status],
                  [ui.sales, formatMoney(row.paid)],
                  [ui.balance, formatMoney(row.balance)],
                ]
                return (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={row.name}
                        checked={selection.includes(row.id)}
                        onChange={(e) => toggle([row.id], e.target.checked)}
                      />
                    </td>
                    <td>
                      <Link className="flex items-center gap-2" href={href}>
                        <span className="grid size-9 place-items-center rounded-full bg-brand-50 text-brand-700">
                          {row.name[0]}
                        </span>
                        <span>
                          <b>{row.name}</b>
                          <small dir="ltr">{formatPhone(row.mobile)}</small>
                        </span>
                      </Link>
                    </td>
                    <td>
                      {row.service}
                      <small>{row.source}</small>
                    </td>
                    <td>{date}</td>
                    <td>{formatNumber(row.visits)}</td>
                    <td className="font-bold">
                      {row.balance > 0n ? formatMoney(row.balance, { unit: false }) : '—'}
                    </td>
                    <td>
                      <span className="v26-badge bg-brand-50 text-brand-700">{row.status}</span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <Link className="v26-secondary" href={href}>
                          {ui.file}
                        </Link>
                        <QuickDetails title={ui.customerDetails}>
                          <div className="mb-3 flex items-center justify-between rounded-xl bg-brand-50 p-4">
                            <b>{row.name}</b>
                            <span dir="ltr">{formatPhone(row.mobile)}</span>
                          </div>
                          <dl className="grid grid-cols-2 gap-3">
                            {values.slice(0, 4).map(([label, value]) => (
                              <div className="rounded-lg bg-surface-2 p-3" key={label}>
                                <dt className="text-xs text-ink-3">{label}</dt>
                                <dd className="mt-1 font-semibold">{value}</dd>
                              </div>
                            ))}
                          </dl>
                          <details className="v26-extra">
                            <summary>{ui.profileInfo}</summary>
                            <dl className="grid grid-cols-2 gap-3">
                              {values.slice(4).map(([label, value]) => (
                                <div className="rounded-lg bg-surface-2 p-3" key={label}>
                                  <dt className="text-xs text-ink-3">{label}</dt>
                                  <dd className="font-bold">{value}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                          <div className="flex flex-wrap gap-2 mt-3">
                            <Link href={href} className="v26-secondary">
                              {ui.openRecord}
                            </Link>
                            {appointment && (
                              <Link
                                href={appointment + '?customer=' + encodeURIComponent(row.id)}
                                className="v26-primary"
                              >
                                {ui.book}
                              </Link>
                            )}
                          </div>
                        </QuickDetails>
                        {appointment && base.startsWith('/reception') && (
                          <Link
                            className="v26-link"
                            href={appointment + '?customer=' + encodeURIComponent(row.id)}
                          >
                            {ui.book}
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!slice.length && (
                <tr>
                  <td colSpan={8}>{ui.noRows}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <BoardPagination page={index} total={grouped.length} count={count} onPage={setPage} />
      </section>
    </div>
  )
}
