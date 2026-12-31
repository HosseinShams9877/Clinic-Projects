'use client'
import { useState } from 'react'
import { formatNumber, toPersianDigits, toLatinDigits } from '@/core/localization'
import { ui } from './catalog'

type Contact = {
  id: string
  name: string
  mobile: string
  service: string
  doctor: string
  number: number
  due: string
}
export function DeskFollow({
  contacts,
  laser,
}: {
  contacts: Contact[]
  laser: { title: string; booked: number; total: number } | null
}) {
  const [calls, toggle] = useState(false),
    [query, setQuery] = useState('')
  const people = contacts.filter((c) =>
    toLatinDigits([c.name, c.mobile, c.service, c.doctor].join(' ')).includes(
      toLatinDigits(query.trim()),
    ),
  )
  return (
    <section className="v26-box grid gap-4">
      <nav className="v26-tabs">
        <button aria-pressed={!calls} onClick={() => toggle(false)}>
          {ui.recurringTitle} ({formatNumber(contacts.length)})
        </button>
        {laser && (
          <button aria-pressed={calls} onClick={() => toggle(true)}>
            {ui.laser} ({formatNumber(laser.total - laser.booked)})
          </button>
        )}
      </nav>
      {calls && laser ? (
        <div className="grid gap-3">
          <h2>{laser.title || ui.callsLaser}</h2>
          <p>
            {formatNumber(laser.booked)} {ui.of} {formatNumber(laser.total)} {ui.booked}
          </p>
          <progress className="w-full accent-brand" max={laser.total || 1} value={laser.booked} />
          <a className="v26-primary justify-self-start" href="/reception/operations/calls">
            {ui.receptionFollow}
          </a>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <input
              className="v26-control"
              type="search"
              placeholder={ui.patientSearch}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <a className="v26-link" href="/reception/cycles?tab=list">
              {ui.sessionFollow}
            </a>
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="v26-table">
              <thead>
                <tr>
                  {[ui.customer, ui.mobile, ui.service, ui.doctor, ui.sessionLabel, ui.nextDue].map(
                    (t) => (
                      <th key={t}>{t}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {people.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td dir="ltr">
                      <a href={'tel:' + r.mobile}>{toPersianDigits(r.mobile)}</a>
                    </td>
                    <td>{r.service}</td>
                    <td>{r.doctor}</td>
                    <td>{formatNumber(r.number)}</td>
                    <td>{toPersianDigits(r.due)}</td>
                  </tr>
                ))}
                {!people.length && (
                  <tr>
                    <td colSpan={6}>{ui.noFollow}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
