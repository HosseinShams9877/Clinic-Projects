/**
 * The «بستن یک ساعت» popup — closing an empty slot from a day cell.
 *
 * A slot block is the calendar holding a time so the engine does not offer it
 * (`blockHours` in the module). This is the desk's and manager's affordance for it:
 * opened from an empty cell the «+» would otherwise book, it asks an optional
 * reason and writes the block through `blockHoursAction`. The day, the doctor and
 * the duration come from the cell, so none is typed.
 *
 * ## Why the time is not shown and the duration is not asked
 *
 * The desk already chose the slot by clicking the cell, so the time is a fact the
 * popup has nothing to ask. The duration is the cell's own — the slot's step in
 * the doctor's own range (`DoctorDayWindow.ranges[i].slotMinutes`), which is the
 * fact the grid's axis was drawn against. A block is one slot of that axis, so the
 * duration is the slot's length, not a number the desk should be inventing. Asking
 * for it would let the desk write a block the grid cannot show.
 *
 * ## The visual language
 *
 * The dialog opens under the same one-pixel brand bar the booking popup uses, with
 * the title's icon in a `bg-brand-50` disc beside it, and the one field is the
 * shell's own. The trigger is a small dashed block — the shape a free cell draws
 * the action in — and the footer's confirm is the danger variant, because closing
 * an hour is a change to the day's availability and the desk should read that
 * before pressing it.
 */

'use client'

import { useId, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'

import { Button } from '@/core/components/button'
import { Field, TextInput } from '@/core/components/form'
import { Icon } from '@/core/components/icons'
import type { LocalDate } from '@/core/localization'

import { BLOCK_POPUP } from './catalog'
import { blockHoursAction, type ActionResult, type BlockInput } from './actions'

export interface BlockDialogProps {
  readonly label?:string
  readonly panel: 'reception' | 'doctor' | 'admin'
  readonly doctorId: string
  readonly localDate: LocalDate
  /** The slot the cell sits on, as a stored `HH:mm`. */
  readonly time: string
  /** The slot's own length, in minutes — the step the grid drew the cell against. */
  readonly durationMinutes: number
}

import {useRight} from '@/app/_shell/staff-rights'
export function BlockDialog(props: BlockDialogProps) {
  return useRight('manage_appointments')?<BlockControl {...props}/>:null
}
function BlockControl(props:BlockDialogProps) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, setPending] = useState(false)
  const titleId = useId()

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setReason('')
          setResult(null)
          setOpen(true)
        }}
        className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-sm border border-dashed border-line-2 bg-surface px-2 py-1 text-[11px] text-ink-3 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
      >
        <Icon name="blocked" size="compact" />
        {props.label??BLOCK_POPUP.trigger}
      </button>
    )
  }

  async function submit() {
    setPending(true)
    const input: BlockInput = {
      doctorId: props.doctorId,
      localDate: props.localDate,
      localTime: props.time,
      durationMinutes: props.durationMinutes,
      reason: reason === '' ? undefined : reason,
    }
    const outcome = await blockHoursAction(props.panel, input)
    setPending(false)
    if (outcome.ok) {
      setOpen(false)
      return
    }
    setResult(outcome)
  }

  return (
    <Overlay onClose={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="inline-size-full max-h-[90dvh] overflow-y-auto rounded-xl bg-surface shadow-3 panel:max-w-[460px]"
      >
        <div className="h-1 rounded-t-xl bg-brand" aria-hidden="true" />

        <header className="flex items-center justify-between gap-4 px-5 py-4">
          <h2 id={titleId} className="flex items-center gap-2 text-lg font-bold text-ink">
            <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-brand-50 text-brand-700">
              <Icon name="blocked" size="card" />
            </span>
            {props.label??BLOCK_POPUP.title}
          </h2>
          <Button
            size="icon"
            variant="ghost"
            icon="close"
            aria-label={BLOCK_POPUP.close}
            onClick={() => setOpen(false)}
          />
        </header>

        <div className="flex flex-col gap-4 p-5">
          <Field label={BLOCK_POPUP.reason}>
            <TextInput
              type="text"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {result !== null && !result.ok ? (
            <p
              className="flex items-center gap-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger"
              role="alert"
            >
              <Icon name="error" size="compact" />
              {result.message}
            </p>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            {BLOCK_POPUP.cancel}
          </Button>
          <Button
            variant="danger"
            leadingIcon="blocked"
            loading={pending}
            onClick={() => void submit()}
          >
            {BLOCK_POPUP.save}
          </Button>
        </footer>
      </div>
    </Overlay>
  )
}

/** The dimmed backdrop a click outside and an Escape both close. */
function Overlay({ children, onClose }: { readonly children: ReactNode; readonly onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 panel:items-center panel:p-6"
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
      role="presentation"
    >
      <div className="inline-size-full" onClick={stopPropagation} role="presentation">
        {children}
      </div>
    </div>
  )
}

/** Swallows a click so the backdrop does not close on a click inside the panel. */
function stopPropagation(event: MouseEvent): void {
  event.stopPropagation()
}
