'use client'

/**
 * The public site's chat box: a button in the corner of the home page, and behind
 * it a short conversation with the clinic's stored answers.
 *
 * It asks the server nothing until a visitor opens it, so the home page renders
 * the same with or without it. Every reply is plain text the clinic's own staff
 * wrote and a manager published; a sentence nobody wrote an answer for gets the
 * support phone as a link a phone can dial.
 *
 * The labels on the brand-coloured buttons sit in a `<span>` that carries the
 * colour: `globals.css` resets every `<button>`'s colour to inherit outside a
 * layer, which a utility on the button itself does not win against.
 */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'

import { Icon } from '@/core/components/icons'
import { renderMessage, toPersianDigits } from '@/core/localization'

import { ask, starters as loadStarters, type Reply } from './ask'
import { copy } from './catalog'
import { QUESTION_MAX } from './rules'

const c = copy.box

interface Line {
  readonly me: boolean
  readonly text: string
  /** Questions the visitor may pick, and the sentence they were offered for. */
  readonly options?: readonly string[]
  readonly asked?: string
  /** `string` is a number to dial, `null` is the contact page. */
  readonly phone?: string | null
}

const chip =
  'rounded-xl border border-line bg-surface px-3 py-2 text-start text-sm disabled:opacity-50'

function lineOf(reply: Reply, asked: string): Line {
  if (reply.kind === 'answer') return { me: false, text: reply.answer }
  if (reply.kind === 'suggest') return { me: false, text: c.suggest, options: reply.options, asked }
  if (reply.kind === 'empty') return { me: false, text: c.again }
  return {
    me: false,
    text: reply.phone ? renderMessage(c.none, { phone: toPersianDigits(reply.phone) }) : c.nonePage,
    phone: reply.phone,
  }
}

export function ChatBox() {
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<readonly Line[]>([])
  const [starters, setStarters] = useState<readonly string[] | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    if (starters === null) {
      void loadStarters()
        .then(setStarters)
        .catch(() => setStarters([]))
    }
  }, [open, starters])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [lines, busy])

  async function send(text: string, declined = false) {
    const question = text.trim()
    if (question === '' || busy) return
    setInput('')
    setBusy(true)
    if (!declined) setLines((all) => [...all, { me: true, text: question }])
    let reply: Reply
    try {
      reply = await ask(question, declined)
    } catch {
      reply = { kind: 'none', phone: null }
    }
    setLines((all) => [...all, lineOf(reply, question)])
    setBusy(false)
    inputRef.current?.focus()
  }

  const last = lines.length - 1

  return (
    <div className="fixed bottom-4 start-4 z-50 flex flex-col items-start gap-3">
      {open && (
        <section
          role="dialog"
          aria-label={c.heading}
          className="flex max-h-[min(34rem,calc(100dvh-7rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-3"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false)
          }}
        >
          <header className="flex items-center justify-between gap-2 bg-brand px-4 py-3 text-ink-inverse">
            <p className="font-bold">{c.heading}</p>
            <button type="button" aria-label={c.close} onClick={() => setOpen(false)}>
              <span className="block text-ink-inverse">
                <Icon name="close" />
              </span>
            </button>
          </header>

          <div
            className="flex flex-1 flex-col gap-2 overflow-y-auto p-3"
            role="log"
            aria-live="polite"
          >
            <p className="max-w-[90%] self-end rounded-xl border border-line px-3 py-2 text-sm text-ink-2">
              {c.hello}
            </p>
            {lines.length === 0 && starters !== null && starters.length > 0 && (
              <div className="flex flex-col items-stretch gap-2">
                <p className="text-xs text-ink-2">{c.starters}</p>
                {starters.map((title) => (
                  <button
                    key={title}
                    type="button"
                    className={chip}
                    disabled={busy}
                    onClick={() => void send(title)}
                  >
                    {toPersianDigits(title)}
                  </button>
                ))}
              </div>
            )}
            {lines.map((line, i) => (
              <div
                key={i}
                className={
                  'flex max-w-[90%] flex-col gap-2 ' + (line.me ? 'self-start' : 'self-end')
                }
              >
                <p
                  className={
                    'whitespace-pre-line break-words rounded-xl px-3 py-2 text-sm ' +
                    (line.me ? 'bg-brand-50' : 'border border-line text-ink-2')
                  }
                >
                  <span className="sr-only">{line.me ? c.me : c.bot}: </span>
                  {toPersianDigits(line.text)}
                </p>
                {line.options?.map((title) => (
                  <button
                    key={title}
                    type="button"
                    className={chip}
                    disabled={busy || i !== last}
                    onClick={() => void send(title)}
                  >
                    {toPersianDigits(title)}
                  </button>
                ))}
                {line.options && line.asked && (
                  <button
                    type="button"
                    className={chip}
                    disabled={busy || i !== last}
                    onClick={() => void send(line.asked ?? '', true)}
                  >
                    {c.neither}
                  </button>
                )}
                {typeof line.phone === 'string' && (
                  <a
                    href={'tel:' + line.phone}
                    className="flex items-center gap-2 self-start rounded-xl bg-brand px-4 py-2 text-sm font-bold text-ink-inverse"
                  >
                    <Icon name="phone" />
                    {c.call}
                  </a>
                )}
                {line.phone === null && (
                  <Link
                    href="/contact"
                    className="self-start rounded-xl bg-brand px-4 py-2 text-sm font-bold text-ink-inverse"
                  >
                    {c.contact}
                  </Link>
                )}
              </div>
            ))}
            {busy && <p className="self-end text-xs text-ink-2">{c.busy}</p>}
            <div ref={endRef} />
          </div>

          <form
            className="flex gap-2 border-t border-line p-3"
            onSubmit={(event) => {
              event.preventDefault()
              void send(input)
            }}
          >
            <input
              ref={inputRef}
              aria-label={c.placeholder}
              placeholder={c.placeholder}
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
              value={input}
              maxLength={QUESTION_MAX}
              onChange={(event) => setInput(event.target.value)}
            />
            <button
              className="rounded-xl bg-brand px-4 py-2 text-sm font-bold text-ink-inverse disabled:opacity-50"
              disabled={busy || input.trim() === ''}
            >
              <span className="text-ink-inverse">{c.send}</span>
            </button>
          </form>
          <p className="px-3 pb-3 text-xs text-ink-2">{c.privacy}</p>
        </section>
      )}

      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-pill bg-brand px-5 py-3 font-bold text-ink-inverse shadow-3"
        onClick={() => setOpen(!open)}
      >
        <span className="flex items-center gap-2 text-ink-inverse">
          <Icon name={open ? 'close' : 'message'} />
          {open ? c.close : c.open}
        </span>
      </button>
    </div>
  )
}
