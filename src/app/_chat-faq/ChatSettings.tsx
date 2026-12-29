'use client'

/**
 * «تنظیم چت‌باکس» — where the desk writes what the public chat box answers with.
 *
 * One form and four lists. The form's one button says what pressing it does for
 * the person looking: «تأیید و انتشار» for someone who may publish, «ارسال برای
 * تأیید مدیر» for everyone else. The server decides which of the two happened;
 * the label only tells the truth about it beforehand.
 */

import { useRef, useState } from 'react'

import { renderMessage, toPersianDigits } from '@/core/localization'

import {
  addSamples,
  dismissMissed,
  removeFaq,
  reviewFaq,
  saveFaq,
  savePhone,
  type BoxResult,
  type BoxState,
  type Desk,
  type FaqRow,
} from './actions'
import { copy as c, samples } from './catalog'
import { ALTERNATES_MAX, ANSWER_MAX, FaqStatus, QUESTION_MAX } from './rules'

type Tab = FaqStatus | 'MISSED'
const tabs: readonly Tab[] = [FaqStatus.Pending, FaqStatus.Published, FaqStatus.Rejected, 'MISSED']
const blank = { id: '', question: '', alternates: '', answer: '', missed: '' }

const card = 'space-y-3 rounded-xl border border-line bg-surface p-4'
const field = 'block w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm'
const primary =
  'rounded-xl bg-brand px-5 py-3 text-sm font-bold text-ink-inverse disabled:opacity-50'
const quiet = 'rounded-xl border border-line px-4 py-2 text-sm disabled:opacity-50'

export function ChatSettings({ panel, initial }: { panel: Desk; initial: BoxState }) {
  const [state, setState] = useState(initial)
  const [form, setForm] = useState(blank)
  const [phone, setPhone] = useState(initial.phone)
  const [tab, setTab] = useState<Tab>(
    initial.publisher && initial.faqs.some((row) => row.status === FaqStatus.Pending)
      ? FaqStatus.Pending
      : FaqStatus.Published,
  )
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)

  /** Runs one server function and takes the state it answers with. */
  async function run(action: () => Promise<BoxResult>): Promise<boolean> {
    setBusy(true)
    setNote('')
    setError('')
    try {
      const result = await action()
      if (!result.ok) {
        setError(result.message)
        return false
      }
      setState(result.state)
      setPhone(result.state.phone)
      setNote(result.note)
      return true
    } catch {
      setError(c.error)
      return false
    } finally {
      setBusy(false)
    }
  }

  function open(next: typeof blank) {
    setForm(next)
    setNote('')
    setError('')
    formRef.current?.scrollIntoView({ block: 'start' })
    formRef.current?.querySelector('input')?.focus()
  }

  async function submit() {
    const sent = {
      question: form.question,
      alternates: form.alternates,
      answer: form.answer,
      ...(form.id ? { id: form.id } : {}),
      ...(form.missed ? { missed: form.missed } : {}),
    }
    if (await run(() => saveFaq(panel, sent))) {
      setForm(blank)
      setTab(state.publisher ? FaqStatus.Published : FaqStatus.Pending)
    }
  }

  const count = (key: Tab) =>
    key === 'MISSED' ? state.missed.length : state.faqs.filter((row) => row.status === key).length
  const shown = state.faqs.filter((row) => row.status === tab)
  const hasSample = state.faqs.some((row) =>
    samples.some((sample) => sample.question === row.question),
  )

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
      <header className="space-y-1">
        <h1>{c.title}</h1>
        <p className="text-sm text-ink-2">{c.lead}</p>
        <p className="text-sm text-ink-2">{c.auto}</p>
        <p className="text-sm text-ink-2">{state.publisher ? c.publisher : c.proposer}</p>
      </header>

      <form
        ref={formRef}
        className={card}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <h2>{form.id ? c.formEdit : c.formNew}</h2>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{c.question}</span>
          <input
            className={field}
            value={form.question}
            maxLength={QUESTION_MAX}
            disabled={busy}
            required
            aria-describedby="faq-question-hint"
            onChange={(event) => setForm({ ...form, question: event.target.value })}
          />
          <span id="faq-question-hint" className="block text-xs text-ink-2">
            {c.questionHint}
          </span>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{c.alternates}</span>
          <textarea
            className={field}
            rows={3}
            value={form.alternates}
            maxLength={QUESTION_MAX * ALTERNATES_MAX}
            disabled={busy}
            aria-describedby="faq-alternates-hint"
            onChange={(event) => setForm({ ...form, alternates: event.target.value })}
          />
          <span id="faq-alternates-hint" className="block text-xs text-ink-2">
            {c.alternatesHint}
          </span>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{c.answer}</span>
          <textarea
            className={field}
            rows={4}
            value={form.answer}
            maxLength={ANSWER_MAX}
            disabled={busy}
            required
            onChange={(event) => setForm({ ...form, answer: event.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy}>
            {busy ? c.saving : state.publisher ? c.publish : c.propose}
          </button>
          {(form.id || form.missed || form.question || form.answer) && (
            <button type="button" className={quiet} disabled={busy} onClick={() => setForm(blank)}>
              {c.cancel}
            </button>
          )}
        </div>
      </form>

      <div aria-live="polite">
        {note && <p className="rounded-xl bg-brand-50 px-4 py-2 text-sm">{note}</p>}
        {error && (
          <p role="alert" className="rounded-xl border border-line px-4 py-2 text-sm text-danger">
            {error}
          </p>
        )}
      </div>

      <section className={card}>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={c.title}>
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={
                'rounded-xl border px-4 py-2 text-sm ' +
                (tab === key ? 'border-brand bg-brand-50 font-bold' : 'border-line')
              }
              onClick={() => setTab(key)}
            >
              {key === 'MISSED' ? c.missed : c.status[key]} ({toPersianDigits(count(key))})
            </button>
          ))}
        </div>

        {tab === 'MISSED' ? (
          <>
            <p className="text-sm text-ink-2">{c.missedLead}</p>
            {state.missed.length === 0 && <p className="text-sm text-ink-2">{c.empty}</p>}
            <ul className="space-y-2">
              {state.missed.map((row) => (
                <li key={row.id} className="space-y-2 rounded-xl border border-line p-3">
                  <p className="break-words font-semibold">{toPersianDigits(row.question)}</p>
                  <p className="text-xs text-ink-2">{toPersianDigits(row.asked)}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={quiet}
                      disabled={busy}
                      onClick={() => open({ ...blank, question: row.question, missed: row.id })}
                    >
                      {c.writeAnswer}
                    </button>
                    <button
                      type="button"
                      className={quiet}
                      disabled={busy}
                      onClick={() => void run(() => dismissMissed(panel, row.id))}
                    >
                      {c.remove}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {!hasSample && (
              <div className="space-y-2">
                <p className="text-sm text-ink-2">{c.samplesLead}</p>
                <button
                  type="button"
                  className={quiet}
                  disabled={busy}
                  onClick={() => void run(() => addSamples(panel))}
                >
                  {c.samples}
                </button>
              </div>
            )}
            {shown.length === 0 && <p className="text-sm text-ink-2">{c.empty}</p>}
            <ul className="space-y-2">
              {shown.map((row) => (
                <Faq
                  key={row.id}
                  row={row}
                  busy={busy}
                  publisher={state.publisher}
                  onEdit={() => open({ ...blank, ...row })}
                  onReview={(publish) => void run(() => reviewFaq(panel, row.id, publish))}
                  onRemove={() => void run(() => removeFaq(panel, row.id))}
                />
              ))}
            </ul>
          </>
        )}
      </section>

      <form
        className={card}
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => savePhone(panel, phone))
        }}
      >
        <h2>{c.phone}</h2>
        <p className="text-sm text-ink-2">{c.phoneLead}</p>
        <p className="text-xs text-ink-2">
          {state.clinicPhone
            ? renderMessage(c.phoneClinic, { phone: toPersianDigits(state.clinicPhone) })
            : c.phoneNone}
        </p>
        {state.publisher ? (
          <div className="flex flex-wrap gap-2">
            <input
              className={field + ' max-w-xs'}
              dir="ltr"
              inputMode="tel"
              aria-label={c.phone}
              value={phone}
              maxLength={20}
              disabled={busy}
              onChange={(event) => setPhone(event.target.value)}
            />
            <button className={quiet} disabled={busy || phone === state.phone}>
              {c.phoneSave}
            </button>
          </div>
        ) : (
          <p className="text-sm">
            <bdi dir="ltr">{state.phone ? toPersianDigits(state.phone) : c.phoneUnset}</bdi>
            <span className="text-ink-2"> · {c.phoneLocked}</span>
          </p>
        )}
      </form>
    </main>
  )
}

function Faq({
  row,
  busy,
  publisher,
  onEdit,
  onReview,
  onRemove,
}: {
  row: FaqRow
  busy: boolean
  publisher: boolean
  onEdit: () => void
  onReview: (publish: boolean) => void
  onRemove: () => void
}) {
  return (
    <li className="space-y-2 rounded-xl border border-line p-3">
      <p className="break-words font-semibold">{toPersianDigits(row.question)}</p>
      {row.alternates && (
        <p className="whitespace-pre-line break-words text-xs text-ink-2">
          {toPersianDigits(row.alternates)}
        </p>
      )}
      <p className="whitespace-pre-line break-words text-sm">{toPersianDigits(row.answer)}</p>
      <p className="text-xs text-ink-2">
        {c.status[row.status]}
        {row.author && ' · ' + renderMessage(c.by, { name: row.author })}
      </p>
      <div className="flex flex-wrap gap-2">
        {publisher && row.status !== FaqStatus.Published && (
          <button type="button" className={quiet} disabled={busy} onClick={() => onReview(true)}>
            {c.approve}
          </button>
        )}
        {publisher && row.status === FaqStatus.Pending && (
          <button type="button" className={quiet} disabled={busy} onClick={() => onReview(false)}>
            {c.reject}
          </button>
        )}
        {row.mine && (
          <>
            <button type="button" className={quiet} disabled={busy} onClick={onEdit}>
              {c.edit}
            </button>
            <button type="button" className={quiet} disabled={busy} onClick={onRemove}>
              {c.remove}
            </button>
          </>
        )}
      </div>
    </li>
  )
}
