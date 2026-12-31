'use client'
import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { useState } from 'react'
import { APPOINTMENT_STATUS_LABELS } from '@/modules/appointments'
import { toPersianDigits as fa } from '@/core/localization'
import { ui } from './catalog'

type Course = {
  id: string
  name: string
  service: string
  doctor: string
  done: number
  total: number
  due: string
  follow: boolean
}
type Visit = {
  id: string
  cycleId: string | null
  doctor: string
  localDate: string
  localTime: string
  status: string
}
export function CycleList({ rows, visits }: { rows: Course[]; visits: Visit[] }) {
  const [search, setSearch] = useState(''),
    [due, setDue] = useState(false),
    [selected, pick] = useState('')
  const filtered = rows.filter(
    (r) => (!due || r.follow) && [r.name, r.service, r.doctor].join(' ').includes(search.trim()),
  )
  const row = filtered.find((r) => r.id === selected) ?? filtered[0]
  const history = visits.filter((v) => v.cycleId === row?.id)
  return (
    <div className="grid min-w-0 gap-4 v26-course-grid">
      <section className="v26-box grid content-start gap-3">
        <h2>{ui.cycles}</h2>
        <input
          type="search"
          className="v26-control w-full"
          placeholder={panelCopy.cycleQuery}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <nav className="v26-tabs">
          <button aria-pressed={!due} onClick={() => setDue(false)}>
            {panelCopy.allWithCount}
            {fa(rows.length)})
          </button>
          <button aria-pressed={due} onClick={() => setDue(true)}>
            {panelCopy.contactNeeded}
            {fa(rows.filter((r) => r.follow).length)})
          </button>
        </nav>
        <div className="max-h-[480px] overflow-auto">
          {filtered.map((r) => (
            <button
              key={r.id}
              onClick={() => pick(r.id)}
              aria-pressed={row === r}
              className="block w-full rounded-lg border-b border-line p-3 text-start hover:bg-surface-sunken aria-pressed:bg-brand-50 aria-pressed:text-brand"
            >
              <b>{r.name}</b>
              <span className="float-end">
                {fa(r.done)} / {fa(r.total)}
              </span>
              <p>{r.service}</p>
              <small>
                {r.doctor} · {fa(r.due)}
              </small>
            </button>
          ))}
        </div>
      </section>
      <section className="v26-box min-w-0">
        {!row ? (
          panelCopy.emptyCourse
        ) : (
          <>
            <h2>
              {row.name} · {row.service}
            </h2>
            <p className="my-3">
              {row.doctor} · {ui.nextDue} {fa(row.due)}
            </p>
            <div className="flex justify-between">
              <b>{ui.progress}</b>
              <span>
                {fa(row.done)} {panelCopy.of} {fa(row.total)} {panelCopy.sessionLabel}
              </span>
            </div>
            <progress className="mb-5 w-full accent-brand" max={row.total || 1} value={row.done} />
            <div className="overflow-auto">
              <table className="v26-table">
                <thead>
                  <tr>
                    {[
                      panelCopy.sessionLabel,
                      panelCopy.dates,
                      panelCopy.time,
                      panelCopy.doctor,
                      panelCopy.attendance,
                      panelCopy.stage,
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.map((v, i) => (
                    <tr key={v.id}>
                      <td>{fa(i + 1)}</td>
                      <td>{fa(v.localDate)}</td>
                      <td>{fa(v.localTime)}</td>
                      <td>{v.doctor}</td>
                      <td>
                        {['COMPLETED', 'ARRIVED'].includes(v.status)
                          ? panelCopy.presentLabel
                          : v.status === 'NO_SHOW'
                            ? panelCopy.absentLabel
                            : '—'}
                      </td>
                      <td>
                        {APPOINTMENT_STATUS_LABELS[
                          v.status as keyof typeof APPOINTMENT_STATUS_LABELS
                        ] ?? v.status}
                      </td>
                    </tr>
                  ))}
                  {!history.length && (
                    <tr>
                      <td colSpan={6}>{panelCopy.noVisit}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
