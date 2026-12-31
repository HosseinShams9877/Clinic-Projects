'use client'
import { Fragment, useState } from 'react'
import { formatNumber, formatMoney, toPersianDigits } from '@/core/localization'
import { Field } from '@/core/components/form'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { ui } from '../_panel-view/catalog'

type VisitLine = {
  id: string
  date: string
  time: string
  service: string
  doctor: string
  status: string
  duration: number
  price: bigint
  session: number
}
export function VisitList({
  visits,
  active,
  done,
}: {
  visits: VisitLine[]
  active: number
  done: number
}) {
  const [query, search] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState('')
  const [expanded, toggle] = useState<string | null>(visits[0]?.id ?? null)
  const [filters, set] = useState({ service: '', doctor: '', status: '' })
  const options = { service: ui.allServices, doctor: ui.allProviders, status: ui.allStates }
  const keys = ['service', 'doctor', 'status'] as const
  const visible = visits.filter(
    (r) =>
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      keys.every((k) => !filters[k] || r[k] === filters[k]) &&
      [r.service, r.doctor].join(' ').includes(query.trim()),
  )
  return (
    <section className="v26-box grid min-w-0 gap-4">
      <h2>{ui.treatment}</h2>
      <div className="flex flex-wrap justify-around gap-3 rounded-xl bg-brand-50 p-4 text-brand-700">
        <b>
          {ui.sessionsCompleted} {formatNumber(done)}
        </b>
        <b>
          {ui.activeCourses} {formatNumber(active)}
        </b>
        <b>
          {ui.result} {formatNumber(visible.length)}
        </b>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-2">
        {keys.map((k) => (
          <select
            key={k}
            aria-label={options[k]}
            className={CONTROL_CLASSES}
            value={filters[k]}
            onChange={(e) => set({ ...filters, [k]: e.target.value })}
          >
            <option value="">{options[k]}</option>
            {Array.from(new Set(visits.map((v) => v[k])), (v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
        <Field label={ui.startFilter}>
          <JalaliDatePicker value={from} onChange={start} />
        </Field>
        <Field label={ui.endFilter}>
          <JalaliDatePicker value={to} onChange={end} />
        </Field>
        <input
          type="search"
          aria-label={ui.searchVisit}
          className={CONTROL_CLASSES}
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder={ui.searchVisit}
        />
      </div>
      <div className="overflow-auto">
        <table className="v26-table">
          <thead>
            <tr>
              {[ui.visitTime, ui.service, ui.sessionCourse, ui.doctor, ui.status, ui.details].map(
                (label) => (
                  <th key={label}>{label}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <Fragment key={r.id}>
                <tr className={expanded === r.id ? 'bg-brand-50' : ''}>
                  <td>
                    {toPersianDigits(r.date)}
                    <small>{toPersianDigits(r.time)}</small>
                  </td>
                  <td>{r.service}</td>
                  <td>
                    {r.session ? ui.sessionLabel + ' ' + formatNumber(r.session) : ui.independent}
                  </td>
                  <td>{r.doctor}</td>
                  <td>{r.status}</td>
                  <td>
                    <button
                      className="v26-link"
                      aria-expanded={expanded === r.id}
                      onClick={() => toggle(expanded === r.id ? null : r.id)}
                    >
                      {ui.visitDetails} {expanded === r.id ? '⌃' : '⌄'}
                    </button>
                  </td>
                </tr>
                {expanded === r.id && (
                  <tr>
                    <td colSpan={6}>
                      <div className="flex flex-wrap items-center justify-between gap-4 p-3 text-start">
                        <b>{r.service}</b>
                        <span>
                          {ui.visitLength} {formatNumber(r.duration)} {ui.visitMinutes}
                        </span>
                        <span>
                          {ui.bookedPrice} {formatMoney(r.price)}
                        </span>
                        <span>
                          {ui.doctor} {r.doctor}
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={6}>{ui.emptyLog}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
