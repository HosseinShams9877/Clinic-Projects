'use client'
import { useState } from 'react'
import Link from 'next/link'
import { toPersianDigits, formatNumber } from '@/core/localization'
import { APPOINTMENT_STATUS_LABELS, type AppointmentRow } from '@/modules/appointments'
import { RowActions } from '../_appointments/row-actions'
import { ui } from './catalog'
export function DoctorDay({ rows, cycles }: { rows: readonly AppointmentRow[]; cycles: number }) {
  const [filter, setFilter] = useState('all')
  const waiting = rows.filter((r) =>
    ['ARRIVED', 'AWAITING_ARRIVAL', 'RESULT_NOT_RECORDED'].includes(r.status),
  )
  const visible =
    filter === 'waiting'
      ? waiting
      : filter === 'done'
        ? rows.filter((r) => r.status === 'COMPLETED')
        : rows
  return (
    <div className="v26-two">
      <section className="v26-box">
        <header className="mb-3 flex flex-wrap items-center gap-3 justify-between">
          <h2>{ui.deskCalendar}</h2>
          <nav className="v26-tabs">
            {(
              [
                ['all', ui.all],
                ['waiting', ui.review],
                ['done', ui.completed],
              ] as const
            ).map(([key, label]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </nav>
        </header>
        <div className="overflow-x-auto">
          <table className="v26-table">
            <thead>
              <tr>
                {[ui.time, ui.patient, ui.service, ui.attendance, ui.stage, ui.action].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td>{toPersianDigits(r.localTime)}</td>
                  <td>{r.customerName}</td>
                  <td>{r.serviceName}</td>
                  <td>
                    {APPOINTMENT_STATUS_LABELS[
                      r.status as keyof typeof APPOINTMENT_STATUS_LABELS
                    ] || r.status}
                  </td>
                  <td>
                    {r.status === 'COMPLETED'
                      ? ui.completed
                      : waiting.includes(r)
                        ? ui.review
                        : '—'}
                  </td>
                  <td>
                    <RowActions
                      appointmentId={r.id}
                      customerId={r.customerId ?? undefined}
                      customerName={r.customerName ?? undefined}
                      panel="doctor"
                      status={r.status}
                      charged={r.priceAtBooking}
                      alreadyPaid={r.paidTotal}
                      isDoctorApproved={r.isDoctorApproved}
                    />
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={6}>{ui.noRows}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <aside className="v26-box">
        <h2>{ui.needs}</h2>
        {waiting.map((r) => (
          <a
            key={r.id}
            className="flex justify-between py-3 border-b border-line text-sm"
            href="#calendar"
          >
            <span>
              {r.customerName} · {r.serviceName}
            </span>
            {toPersianDigits(r.localTime)}
          </a>
        ))}
        {cycles > 0 && (
          <Link href="/doctor/cycles" className="v26-link">
            {ui.active} · {formatNumber(cycles)}
          </Link>
        )}
        {!waiting.length && !cycles && <p className="py-5 text-sm text-ink-3">{ui.noRows}</p>}
      </aside>
    </div>
  )
}
