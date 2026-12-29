'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { copy as desk } from '@/app/_desk-agent/catalog'
import type { PerformanceReport } from '@/modules/doctor-ai'
import { formatNumber, toPersianDigits } from '@/core/localization'
import { analyzeDoctors } from './actions'
import { doctorIntent } from './agent'
import { assistant as copy } from '../catalog'
import { exportReport, metrics } from './workbook'

const format = (value: number | null) => value === null ? '—' : formatNumber(Math.round(value * 10) / 10)
const button = 'rounded-lg border border-line px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50'

function Report({ data }: { data: PerformanceReport }) {
  const { doctors } = data
  if (!doctors.length) return <p>{copy.empty}</p>
  const max = Math.max(1, ...doctors.map(d => Math.abs(d.hourly ?? 0)))
  const most = doctors[0]!.completed
  const leaders = doctors.filter(d => d.completed === most).map(d => d.name)
  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{copy.summary}</h2>
        <span className="text-sm text-ink-2">{toPersianDigits(data.from)} {copy.range} {toPersianDigits(data.to)}</span>
      </div>
      <p className="rounded-lg bg-brand-50 p-3 font-semibold text-brand-700">
        {most ? <>{copy.top} · {leaders.join(copy.separator)} ({format(most)})</> : copy.noVisits}
      </p>
      <figure className="space-y-3">
        <figcaption className="text-sm font-bold">{copy.chart} ({copy.units})</figcaption>
        {doctors.map(d => (
          <div key={d.id} className="grid grid-cols-[minmax(6rem,1fr)_2fr_auto] items-center gap-3 text-sm">
            <span>{d.name}</span>
            <div className="h-3 overflow-hidden rounded-full bg-brand-50">
              <div className={d.hourly !== null && d.hourly < 0 ? 'h-full bg-danger' : 'h-full bg-brand'}
                style={{ width: Math.abs(d.hourly ?? 0) / max * 100 + '%' }} />
            </div>
            <b dir="ltr">{format(d.hourly)}</b>
          </div>
        ))}
      </figure>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {doctors.map(d => {
          const previous = d.weekly[2]?.hourly
          const last = d.weekly[3]?.hourly
          const change = previous == null || last == null ? null : last - previous
          const peak = Math.max(1, ...d.weekly.map(w => Math.abs(w.hourly ?? 0)))
          return (
            <article key={d.id} className="rounded-lg border border-line p-4">
              <h3 className="font-semibold">{d.name}</h3>
              <div className="my-3 space-y-2 text-xs">
                {d.weekly.map((week, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <span>{toPersianDigits(data.weekStarts[index]!)}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-brand-50">
                      <div className={week.net < 0 ? 'h-full bg-danger' : 'h-full bg-brand'}
                        style={{ width: Math.abs(week.hourly ?? 0) / peak * 100 + '%' }} />
                    </div>
                    <span dir="ltr">{format(week.hourly)}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs leading-6 text-ink-2">{copy.trend} <b dir="ltr">
                {change !== null && change > 0 ? '+' : ''}{format(change)}
              </b></p>
            </article>
          )
        })}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full whitespace-nowrap text-right text-sm">
          <thead className="bg-brand-50"><tr>{copy.labels.map(label =>
            <th key={label} className="p-3">{label}</th>)}</tr></thead>
          <tbody>{doctors.map(d => (
            <tr key={d.id} className="border-t border-line">
              <th className="p-3">{d.name}</th>
              {metrics(d).map((value, i) => <td key={copy.labels[i + 1]} className="p-3">{format(value)}</td>)}
              <td className="p-3 font-bold text-brand-700">{d.forecast === null ? copy.missing : format(d.forecast)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="space-y-1 text-xs leading-6 text-ink-2">
        <p>{copy.moneyNote}</p><p>{copy.explanation}</p><p>{copy.patientNote}</p><p>{copy.caveat}</p>
      </div>
    </section>
  )
}

type Message = { sender: 'user' | 'assistant'; text: string }

export function AssistantChat({ initial, failed }: { initial: PerformanceReport | null; failed: boolean }) {
  const [report, setReport] = useState(initial)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState(failed ? String(copy.failed) : '')
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages])

  async function send(message: string) {
    const text = message.trim()
    if (!text || busy) return
    setMenu(false)
    setInput('')
    setError('')
    const intent = doctorIntent(text, Boolean(report))
    setMessages(prev => [...prev, { sender: 'user', text }])
    const reply = (answer: string) => setMessages(prev => [...prev, { sender: 'assistant', text: answer }])
    if (intent === 'unsupported') return reply(copy.unsupported)
    setBusy(true)
    let exporting = false
    try {
      const data = intent === 'export' && report ? report : await analyzeDoctors()
      setReport(data)
      if (!data.doctors.length) return reply(copy.empty)
      if (intent !== 'export') {
        const visits = data.doctors.reduce((sum, d) => sum + d.completed, 0)
        reply(copy.summary + ' · ' + format(data.doctors.length) + ' ' + copy.labels[0] + ' · ' +
          format(visits) + ' ' + copy.labels[2])
      }
      if (intent === 'export' || intent === 'report-excel') {
        exporting = true
        await exportReport(data)
        reply(copy.downloaded)
      }
    } catch {
      setError(exporting ? copy.exportFailed : copy.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{copy.title}</h1>
        <Link prefetch={false} className={button} href="/admin/assistant/appointments">{desk.link}</Link>
      </div>
      <section className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-6">
        <p className="text-sm leading-7 text-ink-2">{copy.intro}</p>
        <div ref={log} role="log" className="flex max-h-56 flex-col gap-2 overflow-y-auto">
          {messages.map((m, i) => <p key={i} className={'max-w-[90%] break-words rounded-xl px-4 py-2 text-sm ' +
            (m.sender === 'user' ? 'self-start bg-brand text-white' : 'self-end bg-brand-50 text-ink')}>{m.text}</p>)}
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {menu && <button type="button" className={button} onClick={() => void send(copy.topic)}>{copy.topic}</button>}
        <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); void send(input) }}>
          <input value={input} maxLength={500} aria-label={copy.input} placeholder={copy.input}
            onChange={event => setInput(event.target.value)} disabled={busy}
            className="min-w-0 grow basis-full rounded-lg border border-line px-4 py-3 text-sm sm:basis-56" />
          <button className={button} type="button" disabled={busy} aria-expanded={menu}
            onClick={() => setMenu(!menu)}>{copy.question}</button>
          <button className="rounded-lg bg-brand px-6 py-2 font-semibold text-white disabled:opacity-50"
            disabled={busy || !input.trim()}>{busy ? copy.busy : copy.send}</button>
        </form>
        {(report || error) && <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy} onClick={() => void send(copy.topic)}>{copy.refresh}</button>
          {Boolean(report?.doctors.length) && <button className={button} disabled={busy}
            onClick={() => void send(copy.download)}>{copy.download}</button>}
        </div>}
      </section>
      {report && <Report data={report} />}
    </main>
  )
}
