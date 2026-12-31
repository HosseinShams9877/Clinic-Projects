'use client'
import { useState } from 'react'
import { formatNumber, toLatinDigits } from '@/core/localization'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import type { Entry } from '../_operation-views/catalog'
import { ui } from '../_panel-view/catalog'
import { copy, kinds } from './catalog'
import { BoardPagination, BoardCards, StatusTag } from './board-components'
import { dateValue, numberValue } from './presentation-format'

export function CallBoard({
  rows,
  mode,
  create,
  open,
  detail,
  changeView,
  display,
}: {
  rows: Entry[]
  mode?: string
  create: string[]
  open: (kind: string, action: string, row?: Entry) => void
  detail: (row: Entry) => void
  changeView: (view: string) => void
  display: (key: string, value?: string) => string
}) {
  const laser = mode !== 'ordinary'
  const events = rows.filter(
    (r) => r.kind === 'call' && r.data.type === (laser ? ui.laserType : ui.normalType),
  )
  const [id, setId] = useState('')
  const [tab, setTab] = useState('capacity')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const event =
    events.find((x) => x.ref === id) ??
    events.find((x) => x.data.status === copy.active) ??
    events[0]
  const audience = rows.filter(
    (row) => row.kind === 'recipient' && row.data.source === event?.ref && !!event,
  )
  const booked = audience.filter((row) => row.data.appointment)
  const invited = audience.filter(
    (row) => !row.data.appointment && ['DELIVERED', 'SENT', 'SUBMITTED'].includes(row.data.status!),
  )
  const waiting = audience.filter(
    (row) =>
      !row.data.appointment &&
      [copy.queued, 'QUEUED', 'FAILED', 'UNKNOWN', 'SENDING'].includes(row.data.status!),
  )
  const follow = audience.filter((row) => !row.data.appointment)
  const people = (tab === 'queue' ? waiting : tab === 'follow' ? follow : audience).filter((row) =>
    toLatinDigits(
      [
        row.data.recipient,
        row.data.mobile,
        display('status', row.data.status),
        row.data.result,
      ].join(' '),
    ).includes(toLatinDigits(query.trim())),
  )
  const count = Math.max(1, Math.ceil(people.length / 8))
  const current = Math.min(page, count - 1)
  const d = event?.data
  const capacity = Number(d?.capacity || 0)
  const rate = capacity ? Math.min(100, Math.round((booked.length * 100) / capacity)) : 0
  const tabs = [
    ['capacity', ui.capacity],
    ['recipient', ui.members + ' (' + formatNumber(audience.length) + ')'],
    ['queue', ui.queue + ' (' + formatNumber(waiting.length) + ')'],
    ['follow', ui.receptionFollow + ' (' + formatNumber(follow.length) + ')'],
  ] as const
  const actions: Record<string, string> = {
    book: ui.book,
    follow: ui.follow,
    send: copy.send,
    refresh: copy.refresh,
  }
  return (
    <>
      <header className="v26-heading">
        <div>
          <h1>{laser ? ui.callsLaser : ui.ordinary}</h1>
          {event && <StatusTag value={event.data.status!} title={event.data.status!} />}
        </div>
        <div>
          <div className="max-w-full">
            <select
              className={CONTROL_CLASSES}
              aria-label={ui.calls}
              value={event?.ref ?? ''}
              onChange={(e) => {
                setId(e.target.value)
                setPage(0)
                setQuery('')
              }}
            >
              {!event && <option value="">{ui.noRows}</option>}
              {events.map((r) => (
                <option key={r.ref} value={r.ref}>
                  {r.data.title}
                </option>
              ))}
            </select>
          </div>
          {create.includes('call') && (
            <button className="v26-primary" onClick={() => open('call', 'new')}>
              + {ui.newCall}
            </button>
          )}
          {event && (
            <button className="v26-secondary" onClick={() => detail(event)}>
              {ui.callSettings}
            </button>
          )}
          <button className="v26-secondary" onClick={() => changeView('call')}>
            {ui.past}
          </button>
          {laser && (
            <button className="v26-link" onClick={() => changeView('enrollment')}>
              {kinds.enrollment}
            </button>
          )}
        </div>
      </header>
      <BoardCards
        cards={[
          { title: ui.eligible, value: String(audience.length), icon: 'customers' },
          { title: ui.booked, value: String(booked.length), tone: 'ok', icon: 'calendar' },
          { title: ui.invited, value: String(invited.length), tone: 'warn', icon: 'message' },
          { title: ui.queued, value: String(waiting.length), icon: 'clock' },
        ]}
      />
      <div className="v26-box flex items-center gap-4">
        <progress className="min-w-0 grow accent-brand" max={100} value={rate} />
        <span>
          {formatNumber(rate)}% {ui.ratio}
        </span>
      </div>
      <nav className="v26-tabs">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={key === tab}
            onClick={() => {
              setTab(key)
              setPage(0)
              setQuery('')
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'capacity' && (
        <section className="v26-box">
          <h2 className="mb-3">
            {ui.days} {display('service', d?.service)}
          </h2>
          <div className="overflow-x-auto">
            <table className="v26-table">
              <thead>
                <tr>
                  {[ui.shiftDay, ui.time, ui.device, ui.count, ui.busy, ui.empty, ui.ratio].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {d ? (
                  <tr>
                    <td>
                      {dateValue(d.day!)} – {dateValue(d.until!)}
                    </td>
                    <td>
                      {numberValue(d.start!)} – {numberValue(d.end!)}
                    </td>
                    <td>{display('doctor', d.doctor)}</td>
                    <td>{formatNumber(capacity)}</td>
                    <td>{formatNumber(booked.length)}</td>
                    <td>{formatNumber(Math.max(0, capacity - booked.length))}</td>
                    <td>{formatNumber(rate)}%</td>
                  </tr>
                ) : (
                  <tr>
                    <td colSpan={7}>{ui.noRows}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className={tab === 'capacity' ? 'v26-two' : ''}>
        <section className="v26-box">
          <div className="mb-3 flex flex-wrap items-center gap-3 justify-between">
            <h2>{tab === 'capacity' ? ui.latestMembers : tabs.find((t) => t[0] === tab)?.[1]}</h2>
            <div className="max-w-full">
              <input
                className={CONTROL_CLASSES}
                type="search"
                aria-label={ui.members}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(0)
                }}
                placeholder={ui.patientSearch}
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="v26-table">
              <thead>
                <tr>
                  {[
                    ui.name,
                    ui.mobile,
                    tab === 'queue' ? ui.send : ui.remaining,
                    ui.status,
                    ui.action,
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.slice(current * 8, current * 8 + 8).map((r) => (
                  <tr key={r.ref}>
                    <td>{r.data.recipient}</td>
                    <td dir="ltr">{r.data.mobile || '—'}</td>
                    <td>
                      {tab === 'queue'
                        ? display('sendAt', r.data.sendAt)
                        : numberValue(r.data.remaining || '—')}
                    </td>
                    <td>
                      <StatusTag value={r.data.status!} title={display('status', r.data.status)} />
                      <small>{r.data.result || r.data.error}</small>
                    </td>
                    <td>
                      {r.actions.map((k) => (
                        <button className="v26-link" key={k} onClick={() => open(r.kind, k, r)}>
                          {actions[k] || copy.actions}
                        </button>
                      ))}
                      <button className="v26-link" onClick={() => detail(r)}>
                        {ui.details}
                      </button>
                    </td>
                  </tr>
                ))}
                {!people.length && (
                  <tr>
                    <td colSpan={5}>{ui.noRows}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <BoardPagination page={current} count={count} total={people.length} onPage={setPage} />
        </section>
        {tab === 'capacity' && (
          <aside className="v26-box">
            <h2>{ui.send}</h2>
            {d ? (
              <>
                <p className="my-3">
                  {dateValue(d.date || '')} · {numberValue(d.time || '')}
                </p>
                <p className="rounded-lg bg-surface-2 p-3 text-sm whitespace-pre-wrap">
                  {d.message}
                </p>
                <p className="pt-3">{d.delivery}</p>
              </>
            ) : (
              ui.noRows
            )}
          </aside>
        )}
      </div>
    </>
  )
}
