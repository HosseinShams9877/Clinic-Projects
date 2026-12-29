'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  addLocalDays,
  asLocalDate,
  formatDate,
  jalaliWeekday,
  normalizeForSearch,
  PERSIAN_LIST_SEPARATOR,
  renderMessage,
  toPersianDigits as fa,
  weekdayName,
} from '@/core/localization'
import { deskOptions, findPeople, findBookings, freeTimes, confirmSlot, type Desk } from './actions'
import { identify, keys, matches, parse, tools, type Tool } from './agent'
import { copy as c } from './catalog'
import { Voice } from './Voice'

type Options = Awaited<ReturnType<typeof deskOptions>>
type Person = Awaited<ReturnType<typeof findPeople>>[number]
type Booking = Awaited<ReturnType<typeof findBookings>>[number]
type Said = ReturnType<typeof parse>
/** What singles out the appointment being moved. Empty and -1 mean «not said». */
type Source = { date: string; time: string; weekday: number; doctor: string; service: string }
type Draft = {
  mode: Tool
  person: string
  name: string
  /** In a move these stay empty unless the desk names a new doctor or service. */
  doctor: string
  service: string
  date: string
  time: string
  period: string
  /** The first day to offer or scan, when the desk says «هفته بعد». */
  start: string
  first: boolean
  /** The appointment being moved, and what the desk said to single it out. */
  old: Booking | null
  from: Source | null
  /** The doctors or services the desk's words fit, when they fit none or several. */
  doctors: string[] | null
  services: string[] | null
}
const initial: Draft = {
  mode: 'search',
  person: '',
  name: '',
  doctor: '',
  service: '',
  date: '',
  time: '',
  period: '',
  start: '',
  first: false,
  old: null,
  from: null,
  doctors: null,
  services: null,
}
type Choice = { label: string; patch: Partial<Draft> }
type Line = { me: boolean; text: string }
type Step = { d: Draft; text: string; list: Choice[]; preview: boolean; notes: string[] }
const button =
  'rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold hover:bg-brand-50 disabled:opacity-50'

/** The day as the desk reads it: the weekday, then the long Jalali date. */
function day(date: string) {
  const local = asLocalDate(date)
  return weekdayName(jalaliWeekday(local)) + ' ' + formatDate(local, 'long')
}

/**
 * A move with no day named stays on the appointment's own day, and one that
 * only names a new doctor or service stays on its own hour as well.
 */
function settle(d: Draft): Draft {
  const old = d.old
  if (!old) return d
  const changed =
    (d.doctor !== '' && d.doctor !== old.doctorId) ||
    (d.service !== '' && d.service !== old.serviceId)
  const date = d.date || (!d.first && !d.start && (d.time || changed) ? old.localDate : '')
  const time = d.time || (changed && !d.period && date === old.localDate ? old.localTime : '')
  return { ...d, date, time }
}

function fits(row: Booking, from: Source) {
  if (from.time && row.localTime !== from.time) return false
  if (from.doctor && row.doctorId !== from.doctor) return false
  if (from.service && row.serviceId !== from.service) return false
  if (from.weekday >= 0) return jalaliWeekday(asLocalDate(row.localDate)) === from.weekday
  return !from.date || row.localDate === from.date
}

export function DeskChat({ panel, options }: { panel: Desk; options: Options }) {
  const [draft, setDraft] = useState(initial)
  const [prompt, setPrompt] = useState('')
  const [choices, setChoices] = useState<Choice[]>([])
  const [history, setHistory] = useState<Line[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const [menu, setMenu] = useState(true)
  const [error, setError] = useState('')
  const { today, staff, services } = options
  const doctorOf = (d: Draft) => d.doctor || d.old?.doctorId || ''
  const serviceOf = (d: Draft) => d.service || d.old?.serviceId || ''
  const slot = (date: string, time: string, doctor: string, service: string) =>
    [
      date && day(date),
      time,
      staff.find((s) => s.id === doctor)?.name,
      services.find((s) => s.id === service)?.name,
    ]
      .filter(Boolean)
      .join(' · ')
  const summary = (d: Draft) =>
    [d.name, slot(d.date, d.time, doctorOf(d), serviceOf(d))].filter(Boolean).join(' · ')
  const bookingLabel = (b: Booking) => slot(b.localDate, b.localTime, b.doctorId, b.serviceId ?? '')

  /** What a move changes, in the desk's words, and what it leaves alone. */
  function changes(d: Draft) {
    const old = d.old
    if (!old) return ''
    const sameDoctor = doctorOf(d) === old.doctorId
    const sameService = serviceOf(d) === old.serviceId
    const changed = [
      d.date !== old.localDate && c.day,
      d.time !== old.localTime && c.time,
      !sameDoctor && c.doctor,
      !sameService && c.service,
    ].filter(Boolean)
    const kept =
      sameDoctor && sameService
        ? c.kept
        : sameDoctor
          ? c.keptDoctor
          : sameService
            ? c.keptService
            : ''
    return [c.changes + ': ' + changed.join(PERSIAN_LIST_SEPARATOR), kept]
      .filter(Boolean)
      .join(' · ')
  }

  function reset() {
    setDraft(initial)
    setMenu(true)
    setPreview(false)
    setPrompt('')
    setHistory([])
    setChoices([])
    setError('')
    setInput('')
  }

  function dates(start: string): Choice[] {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addLocalDays(asLocalDate(start), i)
      const near = start === today ? [c.today, c.tomorrow, c.after][i] : undefined
      return { label: near ? near + ' · ' + day(date) : day(date), patch: { date, time: '' } }
    })
  }

  /** Works out the next question, or the preview, from what is known so far. */
  async function plan(d: Draft, query: string): Promise<Step> {
    const notes: string[] = []
    const stop = (text: string, list: Choice[] = [], shown = false): Step => ({
      d,
      text,
      list,
      preview: shown,
      notes,
    })
    const tool = tools[d.mode]
    if (tool.needsCustomer && !d.person) {
      if (!query) return stop(c.askName)
      const people = await findPeople(panel, query)
      const only = people.length === 1 ? people[0] : undefined
      if (!only)
        return stop(
          people.length ? c.choose : c.missing,
          people.map((p: Person) => ({ label: p.name, patch: { person: p.id, name: p.name } })),
        )
      d = { ...d, person: only.id, name: only.name }
      notes.push(renderMessage(c.picked, { name: only.name }))
    }
    if (d.mode === 'search')
      return stop(d.name, [
        { label: c.book, patch: { mode: 'book' } },
        { label: c.move, patch: { mode: 'move' } },
      ])
    if (tool.needsSource && !d.old) {
      const from = d.from
      const hinted =
        from !== null &&
        Boolean(from.date || from.time || from.weekday >= 0 || from.doctor || from.service)
      const hits = hinted
        ? (await findBookings(panel, d.person, from.date, from.time)).filter((row) =>
            fits(row, from),
          )
        : []
      const missed = hinted && !hits.length
      const rows = hits.length ? hits : await findBookings(panel, d.person)
      if (!rows.length) return stop(c.noOld, [{ label: c.book, patch: { mode: 'book' } }])
      const only = rows.length === 1 && !missed ? rows[0] : undefined
      if (!only) {
        const base = d
        return stop(
          missed ? c.noMatch : c.pickOld,
          rows.map((old) => {
            const next = settle({ ...base, old })
            return { label: bookingLabel(old), patch: { old, date: next.date, time: next.time } }
          }),
        )
      }
      d = settle({ ...d, old: only })
      notes.push(renderMessage(c.source, { booking: bookingLabel(only) }))
    }
    const old = d.old
    const doctor = staff.find((s) => s.id === doctorOf(d))
    const service = services.find((s) => s.id === serviceOf(d))
    const able = staff.filter((s) => !service?.providers.length || service.providers.includes(s.id))
    const pickDoctor = (s: (typeof staff)[number]): Choice => ({
      label: s.name,
      patch: { doctor: s.id, doctors: null },
    })
    const pickService = (s: (typeof services)[number]): Choice => ({
      label: s.name + ' · ' + s.durationMinutes + ' ' + c.minutes,
      patch: { service: s.id, services: null },
    })
    if (d.doctors) {
      const named = staff.filter((s) => d.doctors?.includes(s.id))
      return stop(
        named.length ? c.whichDoctor : c.noDoctor,
        (named.length ? named : able).map(pickDoctor),
      )
    }
    if (d.services)
      return stop(
        c.whichService,
        services.filter((s) => d.services?.includes(s.id)).map(pickService),
      )
    if (!doctor)
      return stop(
        old ? c.inactiveDoctor : able.length ? c.pickDoctor : c.empty,
        able.map(pickDoctor),
      )
    const offered = services.filter((s) => !s.providers.length || s.providers.includes(doctor.id))
    if (old && !service) return stop(c.inactiveService, offered.map(pickService))
    if (service?.providers.length && !service.providers.includes(doctor.id))
      return stop(
        renderMessage(c.mismatch, { doctor: doctor.name, service: service.name }),
        able.map(pickDoctor),
      )
    if (!service && tool.write)
      return stop(offered.length ? c.pickService : c.empty, offered.map(pickService))
    if (
      old &&
      d.date === old.localDate &&
      d.time === old.localTime &&
      doctor.id === old.doctorId &&
      service?.id === old.serviceId
    ) {
      d = { ...d, date: '', time: '' }
      return stop(c.same, dates(today))
    }
    if (!d.date && !d.first) return stop(c.pickDay, dates(d.start || today))
    const ask = {
      doctor: doctor.id,
      service: service?.id ?? '',
      person: d.person,
      previous: old?.id ?? '',
      version: old?.updatedAt ?? '',
      date: d.date || d.start || today,
    }
    const wanted = d.time
    const first = d.first
    const found = await freeTimes(panel, ask, first ? 7 : 1, d.period)
    const at = (date: string) => (time: string) => ({ label: time, patch: { date, time } })
    d = {
      ...d,
      date: found.date,
      first: false,
      time: first && !wanted ? (found.times[0] ?? '') : wanted,
    }
    if (!found.times.length) {
      const after = addLocalDays(asLocalDate(found.date), first ? 7 : 1)
      const next = await freeTimes(panel, { ...ask, date: after }, 7, d.period)
      const values = { doctor: doctor.name, date: day(found.date), next: day(next.date) }
      d = { ...d, time: '' }
      return next.times.length
        ? stop(renderMessage(c.noDay, values), next.times.map(at(next.date)))
        : stop(renderMessage(c.noWeek, values), dates(addLocalDays(asLocalDate(after), 7)))
    }
    if (!found.times.includes(d.time)) {
      const values = { doctor: doctor.name, date: day(d.date), time: wanted }
      d = { ...d, time: '' }
      return stop(wanted ? renderMessage(c.taken, values) : c.pickTime, found.times.map(at(d.date)))
    }
    if (!tool.write)
      return stop(c.free, [
        { label: c.book, patch: { mode: 'book' } },
        { label: c.other, patch: { time: '', period: '' } },
      ])
    return stop(
      old ? c.previewMove : c.preview,
      [
        { label: c.other, patch: { time: '', period: '' } },
        { label: c.changeDay, patch: { time: '', date: '', period: '' } },
      ],
      true,
    )
  }

  /** Folds one typed or spoken sentence into the draft. */
  function hear(was: Draft, p: Said): { d: Draft; query: string } | null {
    const active = prompt !== ''
    const lone = !p.tool && !active
    if (lone && (p.date || p.time || p.text.split(' ').length > 3)) return null
    const same =
      p.named && normalizeForSearch(was.name).includes(normalizeForSearch(p.person) || '-')
    const mode = p.tool ?? (lone ? 'search' : was.mode)
    let d: Draft
    if (p.named && was.person && !same) d = { ...initial, mode }
    else if (!active) d = { ...initial, mode }
    else if (p.named && p.tool && p.tool !== 'search')
      // A command that names the customer again starts over, with that customer.
      d = { ...initial, mode, person: was.person, name: was.name }
    else if (p.tool === 'move' && was.mode !== 'move')
      d = { ...initial, mode: 'move', person: was.person, name: was.name }
    else if (p.tool === 'book' && (was.mode === 'search' || was.mode === 'slots'))
      d = { ...was, mode: 'book' }
    else if (p.named && was.mode === 'slots')
      // A customer named while free times are open: book one of them for that customer.
      d = { ...was, mode: 'book' }
    else if (p.tool === 'slots' && was.mode === 'search') d = { ...was, mode: 'slots' }
    else if (p.tool === 'slots') d = { ...was, time: '' }
    else d = { ...was }
    const origin: Source = {
      date: p.from.date,
      time: p.from.time,
      weekday: p.from.weekday,
      doctor: identify(p.from.text, staff)?.id ?? '',
      service: identify(p.from.text, services)?.id ?? '',
    }
    const hinted = Boolean(
      origin.date || origin.time || origin.weekday >= 0 || origin.doctor || origin.service,
    )
    const choosing =
      d.mode === 'move' && !d.old && d.person !== '' && choices.some((o) => o.patch.old)
    if (d.mode === 'move' && !d.old && hinted) d.from = origin
    if (choosing && !hinted && (p.date || p.time)) {
      // The list of appointments is open: a day or an hour picks one of them.
      const known = d.from ?? origin
      d.from = {
        ...known,
        date: p.date || known.date,
        time: p.time || known.time,
        weekday: p.date ? -1 : known.weekday,
      }
    } else {
      if (p.first) d.first = true
      if (p.week) d = { ...d, start: p.week, date: '', time: '' }
      if (p.date) d = { ...d, date: p.date, time: '', period: '' }
      // With an hour named, «صبح» or «عصر» only reads that hour: the other free
      // times of the day stay on offer when it is taken.
      if (p.time) d = { ...d, time: p.time, period: '' }
      else if (p.period) d.period = p.period
    }
    const waiting = tools[d.mode].needsCustomer && !d.person && !p.named
    const said = p.doctor
      ? matches(p.doctor, staff)
      : p.saidDoctor || waiting
        ? []
        : matches(p.rest, staff)
    const doctor = said.length === 1 ? said[0] : undefined
    if (doctor) d = { ...d, doctor: doctor.id, doctors: null }
    else if (p.doctor) d.doctors = said.map((s) => s.id)
    const kinds = matches(p.rest, services)
    const service = kinds.length === 1 ? kinds[0] : undefined
    if (service) d = { ...d, service: service.id, services: null }
    else if (kinds.length) d.services = kinds.map((s) => s.id)
    let query = ''
    if (!d.person && tools[d.mode].needsCustomer) {
      const known = matches(p.person, services).length + matches(p.person, staff).length
      query = p.named || !known ? p.person : ''
      const plain = !p.tool && !p.date && !p.time && !p.saidDoctor && !said.length && !kinds.length
      if (!query && (plain || lone)) query = p.text
    }
    return { d: settle(d), query }
  }

  async function advance(label: string, patch?: Partial<Draft>, fresh = false): Promise<void> {
    if (busy || !label.trim()) return
    let d: Draft = { ...(fresh ? initial : draft), ...patch }
    let query = ''
    setError('')
    if (!patch) {
      let said: Said
      try {
        said = parse(label, today)
      } catch (e) {
        const known = e instanceof Error && (e.message === c.noChange || e.message === c.wrongDay)
        return setError(known ? e.message : c.invalid)
      }
      const option = choices[said.choice - 1]
      const hours = choices.length > 0 && choices.every((o) => o.patch.time)
      if (option && !preview && !(said.bare && hours)) return advance(label, option.patch)
      if (said.date && said.date < today) return setError(c.past)
      const heard = hear(d, said)
      if (!heard) return setError(c.unsupported)
      d = heard.d
      query = heard.query
    }
    const asked = prompt
    setBusy(true)
    setPreview(false)
    setMenu(false)
    setInput('')
    setHistory((h) => [
      ...h,
      ...(asked ? [{ me: false, text: asked }] : []),
      { me: true, text: label },
    ])
    setDraft(d)
    setPrompt('')
    setChoices([])
    try {
      const step = await plan(d, query)
      setDraft(step.d)
      setPrompt(step.text)
      setChoices(step.list)
      setPreview(step.preview)
      setHistory((h) => [...h, ...step.notes.map((text) => ({ me: false, text }))].slice(-12))
    } catch {
      setError(c.failed)
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (busy || !preview || input.trim()) return
    setBusy(true)
    setPreview(false)
    setChoices([])
    try {
      const result = await confirmSlot(
        panel,
        {
          doctor: doctorOf(draft),
          service: serviceOf(draft),
          person: draft.person,
          previous: draft.old?.id ?? '',
          version: draft.old?.updatedAt ?? '',
          date: draft.date,
        },
        draft.time,
      )
      reset()
      if (result.ok)
        setHistory([
          { me: false, text: summary(draft) },
          { me: false, text: result.message },
        ])
      else setError(result.message)
    } catch {
      reset()
      setError(c.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{c.title}</h1>
        <Link href={'/' + panel + '/appointments'} className="text-sm font-semibold text-brand-700">
          {c.calendar}
        </Link>
      </div>
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-6">
        <p className="text-sm leading-7 text-ink-2">{c.intro}</p>
        <div role="log" className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {history.map((line, i) => (
            <p
              key={i}
              className={
                'max-w-[90%] break-words rounded-xl px-4 py-2 text-sm ' +
                (line.me ? 'self-start bg-brand-50' : 'self-end border border-line text-ink-2')
              }
            >
              <span className="sr-only">{line.me ? c.me : c.bot}: </span>
              {fa(line.text)}
            </p>
          ))}
        </div>
        {prompt && (
          <div className="space-y-2 rounded-xl border border-line p-4" aria-live="polite">
            <strong>{fa(prompt)}</strong>
            {draft.old && (
              <p className="text-sm text-ink-2">
                {c.previous} · {fa(bookingLabel(draft.old))}
              </p>
            )}
            {summary(draft) !== prompt && summary(draft) && (
              <p className="font-semibold text-brand-700">
                {draft.old ? c.next + ' · ' : ''}
                {fa(summary(draft))}
              </p>
            )}
            {preview && draft.old && <p className="text-sm text-ink-2">{changes(draft)}</p>}
            {preview && (
              <button
                type="button"
                disabled={busy || !!input.trim()}
                onClick={() => void confirm()}
                className="rounded-xl bg-brand px-6 py-3 font-bold text-white disabled:opacity-50"
              >
                {c.confirm}
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">
          {choices.map(({ label, patch }, i) => (
            <button
              type="button"
              key={i}
              className={button}
              disabled={busy}
              onClick={() => void advance(label, patch)}
            >
              {fa(label)}
            </button>
          ))}
        </div>
        {menu && (
          <div className="flex flex-wrap gap-2">
            {keys.map((mode) => (
              <button
                type="button"
                key={mode}
                className={button}
                disabled={busy}
                onClick={() => void advance(tools[mode].label, { mode }, true)}
              >
                {tools[mode].label}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex flex-wrap items-center gap-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            void advance(input)
          }}
        >
          <input
            aria-label={c.placeholder}
            placeholder={c.placeholder}
            className="basis-full rounded-xl border border-line px-4 py-3 text-sm"
            value={input}
            disabled={busy}
            maxLength={300}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            disabled={busy || !input.trim()}
            className="rounded-xl bg-brand px-5 py-3 font-bold text-white disabled:opacity-50"
          >
            {busy ? c.busy : c.send}
          </button>
          <Voice
            disabled={busy}
            onText={(text) => setInput((v) => (v + ' ' + text).trim().slice(0, 300))}
          />
          <button className={button} type="button" disabled={busy} onClick={() => setMenu(!menu)}>
            {c.skills}
          </button>
          <button className={button} type="button" disabled={busy} onClick={reset}>
            {c.reset}
          </button>
        </form>
        <p className="text-xs text-ink-2">{c.hint}</p>
      </section>
    </main>
  )
}
