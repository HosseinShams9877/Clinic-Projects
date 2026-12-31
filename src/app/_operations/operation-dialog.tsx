'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { Button } from '@/core/components/button'
import { Combobox } from '@/core/components/combobox'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { Field, FormError, TextArea, TextInput } from '@/core/components/form'
import { Icon } from '@/core/components/icons'
import { PopoverContainer } from '@/core/components/popover'
import { copy, design, fields, forms, labels, type Options, type Row } from './catalog'

type Edit = { kind: string; action: string; row?: Row }
type OperationField = ReturnType<typeof fields>[number]

function OperationInput({
  field,
  choices,
  initial,
}: {
  field: OperationField
  choices: Options[string] | undefined
  initial: string
}) {
  const [value, setValue] = useState(initial)
  const label = labels[field.name]!
  const attrs = { name: field.name, required: field.required }
  return (
    <Field
      label={label}
      required={field.required}
      className={field.type === 'textarea' ? 'panel:col-span-2' : undefined}
    >
      {field.type === 'day' ? (
        <JalaliDatePicker name={field.name} value={value} onChange={setValue} />
      ) : choices ? (
        <Combobox
          name={field.name}
          value={value}
          onChange={setValue}
          options={[
            ...(!field.required && value ? [{ value: '', label: design.clearSelection }] : []),
            ...choices.map((option) => ({ value: option.id, label: option.label })),
          ]}
          placeholder={copy.select}
          emptyMessage={copy.noOptions}
        />
      ) : field.type === 'textarea' ? (
        <TextArea {...attrs} defaultValue={initial} rows={4} maxLength={6000} />
      ) : (
        <TextInput
          {...attrs}
          defaultValue={initial}
          type={field.type === 'time' ? 'time' : 'text'}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          maxLength={250}
          placeholder={field.name === 'month' ? copy.monthHint : undefined}
        />
      )}
    </Field>
  )
}

export function OperationDialog({
  edit,defaults,
  title,
  today,
  options,
  pending,
  notice,
  onClose,
  onSave,
  children,
}: {
  edit: Edit
  defaults?:Record<string,string>
  title: string
  today: string
  options: Options
  pending: boolean
  notice: string
  onClose: () => void
  onSave: (form: FormData) => void
  children?: ReactNode
}) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null)
  const titleId = useId()
  const [lines, setLines] = useState(1)
  const fieldKind = ['new', 'edit'].includes(edit.action) ? edit.kind : edit.action
  const newReceipt = edit.kind === 'receipt' && edit.action === 'new'
  useEffect(() => {
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [dialog])
  return (
    <dialog
      ref={setDialog}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100%-2rem)] max-w-[640px] overflow-visible rounded-xl border border-line bg-surface p-0 text-ink shadow-3 backdrop:bg-ink/40 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !pending) onClose()
      }}
    >
      <PopoverContainer.Provider value={dialog}>
        <form
          className="flex max-h-[90dvh] flex-col overflow-hidden rounded-xl border-t-4 border-brand"
          onSubmit={(event) => {
            event.preventDefault()
            if (!pending) onSave(new FormData(event.currentTarget))
          }}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-brand-50 px-5 py-3.5">
            <h2 id={titleId} className="flex items-center gap-2 text-base font-bold text-ink">
              <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-brand-100 text-brand-700">
                <Icon name={edit.action === 'new' ? 'add' : 'edit'} size="compact" />
              </span>
              {title}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              icon="close"
              aria-label={copy.decline}
              disabled={pending}
              onClick={onClose}
            />
          </header>
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
            {children}
            {forms[fieldKind] ? (
              <fieldset className="grid min-w-0 gap-4 panel:grid-cols-2" disabled={pending}>
                {Array.from({ length: lines }, (_, line) =>
                  fields(fieldKind)
                    .slice(line ? 4 : 0)
                    .map((field) => {
                      const choices = field.source
                        ? (options[field.source] ?? [])
                        : field.options?.map((value) => ({ id: value, label: value }))
                    const initial =
                      edit.action === 'moveDue' && field.name === 'amount'
                        ? String(Number(edit.row?.data.amount ?? 0) - Number(edit.row?.data.paid ?? 0))
                        : ['edit', 'moveDue'].includes(edit.action)
                          ? (edit.row?.data[field.name] ?? '')
                          : field.type === 'day' &&
                              field.required &&
                              !['expiry', 'until'].includes(field.name)
                            ? today
                            : defaults?.[field.name]??''
                      return (
                        <OperationInput
                          key={line + ':' + field.name}
                          field={field}
                          choices={choices}
                          initial={initial}
                        />
                      )
                    }),
                )}
              </fieldset>
            ) : (
              <p className="text-sm text-ink-2">{copy.confirm}</p>
            )}
            {newReceipt && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="soft"
                  size="small"
                  leadingIcon="add"
                  disabled={pending || lines >= 20}
                  onClick={() => setLines(lines + 1)}
                >
                  {design.lines}
                </Button>
                {lines > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="small"
                    leadingIcon="remove"
                    disabled={pending}
                    onClick={() => setLines(lines - 1)}
                  >
                    {design.remove}
                  </Button>
                )}
              </div>
            )}
            <FormError error={notice || undefined} />
          </div>
          <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-surface-2 px-5 py-4">
            <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
              {copy.decline}
            </Button>
            <Button type="submit" variant="primary" loading={pending}>
              {pending ? copy.busy : edit.action === 'send' ? copy.confirmSend : copy.submit}
            </Button>
          </footer>
        </form>
      </PopoverContainer.Provider>
    </dialog>
  )
}
