'use client'
import { copy, design, laser } from '@/app/_operations/catalog'
import { Field } from '@/core/components/form'
import { Block } from './block'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { useState, useTransition, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toLatinDigits, fromUtcInstant, formatNumber } from '@/core/localization'
import {
  forms,
  fields,
  kinds,
  labels,
  type Options,
  type Data,
  type Row,
  type Area,
} from './catalog'
type Entry = Row & { actions: string[] }
function DayInput({
  name,
  initial,
  required,
}: {
  name: string
  initial?: string
  required: boolean
}) {
  const [day, setDay] = useState(initial || '')
  return (
    <Field label={labels[name]!} required={required}>
      <JalaliDatePicker name={name} value={day} onChange={setDay} />
    </Field>
  )
}
const names: Data = {
  ...labels,
  ...kinds,
  monthly: copy.monthly,
  days: copy.days,
  absent: copy.absence,
  statusRecord: copy.validation,
  remaining: copy.remaining,
  audience: copy.recipients,
  reserved: copy.reservations,
  sendAt: copy.due,
  edit: copy.edit,
  confirm: copy.approved,
  cancel: copy.cancel,
  reopen: copy.reopen,
  close: copy.end,
  follow: copy.follow,
  send: copy.send,
  refresh: copy.refresh,
  book: copy.reserved,
  publish: copy.publish,
  review: copy.review,
  approve: copy.approve,
  archive: copy.archived,
}
const tabs: Record<Area, string[]> = {
  receivables: ['claim', 'part', 'settlement', 'appointmentDebt'],
  payables: ['bill', 'part', 'settlement', 'purchaseDebt'],
  expenses: ['expense', 'salary', 'materials'],
  costs: ['profit', 'doctorProfit', 'materials'],
  resources: ['resource', 'allocation'],
  inventory: ['item', 'batch', 'receipt', 'move', 'template', 'consume', 'costReport'],
  suppliers: ['supplier', 'payment'],
  attendance: ['shift', 'attendance', 'monthly', 'lock'],
  disruptions: ['incident', 'recipient'],
  calls: ['call', 'recipient', 'enrollment'],
  cms: ['content', 'live', 'policy', 'layout', 'history'],
}
const button =
  'rounded-lg border border-line bg-surface px-3 py-2 text-sm text-brand-700 hover:bg-brand-50 disabled:opacity-50'
const primary =
  'rounded-lg bg-brand-btn px-4 py-2 text-sm font-bold text-ink-inverse hover:bg-brand disabled:opacity-50'
const input = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink'
const num = (n: string) => (/^\d+(\.\d+)?$/.test(n) && n.length < 13 ? formatNumber(Number(n)) : n)
export function Workspace({
  supplierLink,
  rows,
  stats,
  options,
  area,
  create,
  today,
  submit,
  scope,
}: {
  supplierLink?: boolean
  scope: string
  rows: Entry[]
  stats: Data
  options: Options
  area: Area
  create: string[]
  today: string
  submit: (f: FormData) => Promise<{ ok: boolean; message: string }>
}) {
  const [tab, setTab] = useState(tabs[area][0]!)
  const doctor = area === 'inventory' && !create.includes('item')
  const [q, search] = useState('')
  const [filter, setFilter] = useState('')
  const [source, setSource] = useState('')
  const [edit, setEdit] = useState<{ kind: string; action: string; row?: Entry }>()
  const [notice, setNotice] = useState('')
  const [pending, run] = useTransition()
  const modal = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const [lines, setLines] = useState(1)
  const open = (kind: string, action: string, row?: Entry) => {
    setLines(1)
    setNotice('')
    setEdit({ kind, action, row })
    modal.current?.showModal()
  }
  const fieldKind = edit && (['new', 'edit'].includes(edit.action) ? edit.kind : edit.action)
  const title =
    edit &&
    (edit.action === 'new' ? forms[edit.kind]![0] : names[edit.action] + ' • ' + names[edit.kind])
  function save(f: FormData) {
    if (!edit) return
    f.set('kind', edit.kind)
    f.set('ref', edit.row?.ref || '')
    f.set('action', edit.action)
    run(async () => {
      try {
        const result = await submit(f)
        setNotice(result.message)
        if (result.ok) {
          setTab(
            edit.kind === 'apply' ? 'consume' : edit.kind === 'history' ? 'content' : edit.kind,
          )
          modal.current?.close()
          setEdit(undefined)
          router.refresh()
        }
      } catch {
        setNotice(copy.offline)
      }
    })
  }
  function format(key: string, v: string) {
    if (!v) return ''
    if (key === 'sendAt') {
      const x = fromUtcInstant(new Date(Number(v)))
      return x.localDate + ' ' + x.localTime
    }
    if (key === 'source')
      return (
        rows.find((r) => r.ref === v && ['call', 'incident', 'receipt'].includes(r.kind))?.data
          .title || v.slice(0, 8)
      )
    if (key === 'actor') return options.person?.find((o) => o.id === v)?.label || v.slice(0, 8)
    if (key === 'status')
      return (
        (
          {
            SENDING: copy.sending,
            SENT: copy.sent,
            SUPPRESSED: labels.suppressed!,
            FAILED: copy.failure,
            UNKNOWN: copy.unknown,
            DELIVERED: copy.delivered,
            SUBMITTED: copy.submitted,
          } as Data
        )[v] || v
      )
    return (
      options[key]?.find((o) => o.id === v)?.label ||
      rows.find((r) => r.kind === key && r.ref === v)?.data.name ||
      (['code', 'mobile', 'invoice', 'lot', 'provider'].includes(key) ? v : num(v))
    )
  }
  const all = rows.filter((r) => r.kind === tab)
  const filtered = all.filter(
    (r) =>
      (tab !== 'recipient' || !source || r.data.source === source) &&
      (!filter || r.data.status === filter || r.data.statusRecord === filter) &&
      toLatinDigits(
        Object.entries(r.data)
          .map(([k, v]) => format(k, v))
          .join(' '),
      ).includes(toLatinDigits(q.trim())),
  )
  const keys = [...new Set(filtered.flatMap((r) => Object.keys(r.data)))]
    .filter((k) => names[k] && filtered.some((r) => r.data[k]))
    .sort((a, b) => rank(a) - rank(b))
  function rank(k: string) {
    const i = [
      'title',
      'name',
      'recipient',
      'person',
      'day',
      'month',
      'item',
      'status',
      'statusRecord',
      'quantity',
      'balance',
      'work',
      'expiry',
      'lot',
      'warehouse',
    ].indexOf(k)
    return i < 0 ? 99 : i
  }
  function csv() {
    const lines = [
      keys.map((k) => names[k]!),
      ...filtered.map((r) => keys.map((k) => format(k, r.data[k]!))),
    ]
    const url = URL.createObjectURL(
      new Blob(
        [
          '\ufeff' +
            lines
              .map((line) =>
                line
                  .map(
                    (v) => '"' + (/^[=+@\-\s]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"',
                  )
                  .join(','),
              )
              .join('\r\n'),
        ],
        { type: 'text/csv;charset=utf-8' },
      ),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = tab + '-' + today + '.csv'
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 panel:grid-cols-4">
        {Object.entries(stats).map(([key, v]) => (
          <div key={key} className="rounded-xl border border-line bg-surface p-4">
            <div className="text-sm text-ink-2">{key}</div>
            <strong className="mt-2 block break-words text-xl text-brand-700">{num(v)}</strong>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {create.map((k, i) => (
          <button key={k} className={i ? button : primary} onClick={() => open(k, 'new')}>
            {forms[k]![0]}
          </button>
        ))}
      </div>
      {!edit && notice && <p role="status">{notice}</p>}
      {area === 'inventory' && !doctor && supplierLink && (
        <a
          className="text-brand"
          href={'./suppliers?branch=' + encodeURIComponent(scope)}
        >
          {copy.supplierShortcut}
        </a>
      )}
      <section className="min-w-0 rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap gap-2">
          {tabs[area]
            .filter((k) => !doctor || !['receipt', 'move', 'costReport'].includes(k))
            .map((k) => (
              <button
                key={k}
                aria-pressed={tab === k}
                className={tab === k ? primary : button}
                onClick={() => {
                  setFilter('')
                  setSource('')
                  search('')
                  setTab(k)
                }}
              >
                {names[k]} · {num(String(rows.filter((r) => r.kind === k).length))}
              </button>
            ))}
        </div>
        <div className="my-4 flex flex-wrap items-center gap-2">
          <input
            className={input + ' max-w-xs'}
            placeholder={copy.search}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label={copy.status}
            className={input + ' max-w-44'}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">{copy.allStatuses}</option>
            {[
              ...new Set(all.flatMap((r) => [r.data.status, r.data.statusRecord]).filter(Boolean)),
            ].map((v) => (
              <option key={v} value={v}>
                {format('status', v!)}
              </option>
            ))}
          </select>
          <button onClick={csv} disabled={!filtered.length} className={button}>
            {copy.exportCsv}
          </button>
        </div>
        {!filtered.length ? (
          <p className="py-10 text-center text-ink-2">{copy.emptyList}</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-right text-sm">
              <thead className="sticky top-0 z-10 bg-brand-50">
                <tr>
                  <th className="p-3">{copy.actions}</th>
                  {keys.map((k) => (
                    <th className="whitespace-nowrap p-3" key={k}>
                      {names[k]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.ref} className="border-b border-line hover:bg-brand-50">
                    <td className="sticky right-0 bg-surface p-2">
                      <div className="flex min-w-24 flex-wrap gap-1">
                        {r.actions.map((a) => (
                          <button
                            key={a}
                            className={button + ' whitespace-nowrap'}
                            onClick={() => open(tab, a, r)}
                          >
                            {names[a]}
                          </button>
                        ))}
                        {['call', 'incident'].includes(tab) && (
                          <button
                            className={button}
                            onClick={() => {
                              setFilter('')
                              search('')
                              setSource(r.ref)
                              setTab('recipient')
                            }}
                          >
                            {copy.recipients}
                          </button>
                        )}
                      </div>
                    </td>
                    {keys.map((k) => (
                      <td className="max-w-xs px-3 py-3" key={k}>
                        <span className="block w-max max-w-xs break-words">
                          {format(k, r.data[k]!) || '—'}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <dialog
        ref={modal}
        className="m-auto max-h-[90dvh] w-[min(94vw,740px)] rounded-2xl bg-surface p-6 text-ink shadow-xl backdrop:bg-black/40"
        onCancel={(e) => {
          if (pending) e.preventDefault()
          else setEdit(undefined)
        }}
      >
        {edit && (
          <form
            key={edit.action + edit.kind + edit.row?.ref}
            onSubmit={(e) => {
              e.preventDefault()
              save(new FormData(e.currentTarget))
            }}
          >
            <h2 className="mb-4 text-xl font-bold">{title}</h2>
            {edit.kind === 'apply' && <p>{copy.applyHint}</p>}
            {edit.kind === 'call' && <p>{laser.hint}</p>}
            {edit.kind === 'layout' && <p>{design.helper}</p>}
            {['call', 'incident'].includes(edit.kind) && (
              <p className="mb-3 text-sm">
                {copy.smsHint}
                {copy.variables}
                {copy.suffix}
              </p>
            )}
            {edit.row && ['content', 'history'].includes(edit.kind) && <Block d={edit.row.data} />}
            {edit.row && !['content', 'history'].includes(edit.kind) && (
              <p className="mb-3 text-ink-2">
                {edit.row.data.title || edit.row.data.name || edit.row.data.invoice}{' '}
                {edit.row.data.recipient} {edit.row.data.day} {edit.row.data.body}
              </p>
            )}
            {fieldKind && forms[fieldKind] ? (
              <div className="grid gap-4 panel:grid-cols-2">
                {Array.from({ length: lines }, (_, i) =>
                  fields(fieldKind)
                    .slice(i ? 4 : 0)
                    .map((f) => {
                      const choices = f.source
                        ? options[f.source] || []
                        : f.options?.map((v) => ({ id: v, label: v }))
                      const value =
                        edit.action === 'edit'
                          ? edit.row?.data[f.name]
                          : f.type === 'day' && !['expiry', 'until'].includes(f.name) && f.required
                            ? today
                            : ''
                      const attrs = {
                        name: f.name,
                        required: f.required,
                        className: input,
                        defaultValue: value,
                      }
                      if (f.type === 'day')
                        return (
                          <DayInput
                            key={f.name}
                            name={f.name}
                            initial={value}
                            required={f.required}
                          />
                        )
                      return (
                        <label key={f.name} className="flex flex-col gap-1 text-sm">
                          {labels[f.name]}
                          {f.required ? ' *' : ''}
                          {choices ? (
                            <select {...attrs}>
                              <option value="">
                                {choices.length ? copy.select : copy.noOptions}
                              </option>
                              {choices.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : f.type === 'textarea' ? (
                            <textarea {...attrs} rows={5} />
                          ) : (
                            <input
                              {...attrs}
                              type={f.type === 'day' ? 'text' : f.type}
                              step={f.type === 'number' ? '0.001' : undefined}
                              placeholder={
                                f.type === 'day'
                                  ? copy.dayHint
                                  : f.name === 'month'
                                    ? copy.monthHint
                                    : undefined
                              }
                            />
                          )}
                        </label>
                      )
                    }),
                )}
              </div>
            ) : (
              <p>{copy.confirm}</p>
            )}
            {edit.kind === 'receipt' && edit.action === 'new' && (
              <div className="my-3 flex gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={lines >= 20}
                  onClick={() => setLines(lines + 1)}
                >
                  {design.lines}
                </button>
                {lines > 1 && (
                  <button className={button} type="button" onClick={() => setLines(lines - 1)}>
                    {design.remove}
                  </button>
                )}
              </div>
            )}
            {notice && (
              <p className="my-3 text-sm" role="alert">
                {notice}
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button disabled={pending} className={primary}>
                {pending ? copy.busy : edit.action === 'send' ? copy.confirmSend : copy.submit}
              </button>
              <button
                type="button"
                disabled={pending}
                className={button}
                onClick={() => {
                  modal.current?.close()
                  setEdit(undefined)
                  setNotice('')
                }}
              >
                {copy.decline}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  )
}
