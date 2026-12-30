'use client'
import { copy, design, laser } from '@/app/_operations/catalog'
import { Field, TextInput } from '@/core/components/form'
import { Block } from './block'
import { Button } from '@/core/components/button'
import { Combobox } from '@/core/components/combobox'
import { Icon } from '@/core/components/icons'
import { cx } from '@/core/lib'
import { OperationDialog } from './operation-dialog'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toLatinDigits, fromUtcInstant, formatNumber } from '@/core/localization'
import {
  forms,
  ledgerText,
  titles,
  kinds,
  labels,
  type Options,
  type Data,
  type Row,
  type Area,
} from './catalog'
type Entry = Row & { actions: string[] }
const names: Data = {
  moveDue: forms.moveDue![0],
  replan: forms.replan![0],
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
const PAGE_SIZE = 20
const num = (n: string) => (/^\d+(\.\d+)?$/.test(n) && n.length < 13 ? formatNumber(Number(n)) : n)
export function Workspace({
  supplierLink,
  document: documentRef,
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
  document?: string
  scope: string
  rows: Entry[]
  stats: Data
  options: Options
  area: Area
  create: string[]
  today: string
  submit: (f: FormData) => Promise<{ ok: boolean; message: string }>
}) {
  const [tab, setTab] = useState(documentRef && area === 'receivables' ? 'part' : tabs[area][0]!)
  const doctor = area === 'inventory' && !create.includes('item')
  const [q, search] = useState('')
  const [filter, setFilter] = useState('')
  const [source, setSource] = useState(documentRef ?? '')
  const [pageIndex, setPageIndex] = useState(0)
  const [edit, setEdit] = useState<{ kind: string; action: string; row?: Entry }>()
  const [notice, setNotice] = useState('')
  const [pending, run] = useTransition()
  const router = useRouter()
  function clearFilters() {
    search('')
    setFilter('')
    setSource('')
    setPageIndex(0)
  }
  function open(kind: string, action: string, row?: Entry) {
    setNotice('')
    setEdit({ kind, action, row })
  }
  function close() {
    setEdit(undefined)
    setNotice('')
  }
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
          clearFilters()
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
        rows.find((r) => r.ref === v && ['call', 'incident', 'receipt','claim','bill','expense'].includes(r.kind))?.data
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
      (key === 'customer' ? options.financeCustomer : options[key])?.find((o) => o.id === v)?.label ||
      rows.find((r) => r.kind === key && r.ref === v)?.data.name ||
      (['code', 'mobile', 'invoice', 'lot', 'provider'].includes(key) ? v : num(v))
    )
  }
  const all = rows.filter((r) => r.kind === tab)
  const filtered = all.filter(
    (r) =>
      (!source || !['recipient','part','settlement'].includes(tab) || r.data.source === source) &&
      (!filter || r.data.status === filter || r.data.statusRecord === filter) &&
      toLatinDigits(
        Object.entries(r.data)
          .map(([k, v]) => format(k, v))
          .join(' '),
      )
        .toLowerCase()
        .includes(toLatinDigits(q.trim()).toLowerCase()),
  )
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const page = Math.min(pageIndex, pageCount - 1)
  const visibleRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const activeFilters = Boolean(q.trim() || filter || source)
  const statuses = [
    ...new Set(all.flatMap((row) => [row.data.status, row.data.statusRecord]).filter((value): value is string => Boolean(value))),
  ]
  const withActions =
    all.some((row) => row.actions.length > 0) || ['call', 'incident'].includes(tab)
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
      {Object.keys(stats).length > 0 && (
        <div className="grid grid-cols-2 gap-3 panel:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
          {Object.entries(stats).map(([label, value]) => (
            <div
              key={label}
              className="flex items-start gap-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
                <Icon name="reports" size="card" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink-3">{label}</div>
                <strong className="mt-1 block break-words text-xl tabular-nums text-ink">
                  {num(value)}
                </strong>
              </div>
            </div>
          ))}
        </div>
      )}
      {(create.length > 0 || supplierLink) && (
        <div className="flex flex-wrap items-center gap-2">
          {create.map((kind, index) => (
            <Button
              key={kind}
              type="button"
              leadingIcon="add"
              variant={index === 0 ? 'primary' : 'neutral'}
              onClick={() => open(kind, 'new')}
            >
              {forms[kind]![0]}
            </Button>
          ))}
          {supplierLink && !doctor && (
            <a
              className="rounded-sm px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
              href={'./suppliers?branch=' + encodeURIComponent(scope)}
            >
              {copy.supplierShortcut}
            </a>
          )}
        </div>
      )}
      {!edit && notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-ok/20 bg-ok-bg px-4 py-3 text-sm text-ok"
        >
          <Icon name="success" size="compact" />
          {notice}
        </p>
      )}
      <section className="flex min-w-0 flex-col gap-4" aria-label={titles[area]}>
        <div className="flex gap-3 overflow-x-auto border-b border-line-2">
          {tabs[area]
            .filter((kind) => !doctor || !['receipt', 'move', 'costReport'].includes(kind))
            .map((kind) => (
              <button
                type="button"
                key={kind}
                aria-pressed={tab === kind}
                className={cx(
                  'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2 py-3 text-sm font-semibold',
                  tab === kind
                    ? 'border-brand text-brand-700'
                    : 'border-transparent text-ink-2 hover:text-brand-700',
                )}
                onClick={() => {
                  clearFilters()
                  setTab(kind)
                }}
              >
                {names[kind]}
                <span
                  className={cx(
                    'rounded-pill px-2 py-0.5 text-xs tabular-nums',
                    tab === kind ? 'bg-brand-50' : 'bg-surface-2',
                  )}
                >
                  {num(String(rows.filter((row) => row.kind === kind).length))}
                </span>
              </button>
            ))}
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm panel:flex-row panel:flex-wrap panel:items-end">
          <Field label={copy.search} className="min-w-0 panel:w-64">
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-ink-3">
                <Icon name="search" size="compact" />
              </span>
              <TextInput
                type="search"
                value={q}
                className="ps-9"
                onChange={(event) => {
                  search(event.target.value)
                  setPageIndex(0)
                }}
              />
            </div>
          </Field>
          {statuses.length > 0 && (
            <Field label={copy.status} className="min-w-0 panel:w-52">
              <Combobox
                value={filter}
                onChange={(value) => {
                  setFilter(value)
                  setPageIndex(0)
                }}
                options={[
                  { value: '', label: copy.allStatuses },
                  ...statuses.map((value) => ({ value, label: format('status', value!) })),
                ]}
                placeholder={copy.allStatuses}
                emptyMessage={copy.noOptions}
              />
            </Field>
          )}
          {source && (
            <span className="self-start rounded-pill bg-brand-50 px-3 py-2 text-sm text-brand-700">
              {format('source', source)}
            </span>
          )}
          <div className="flex flex-wrap gap-2 panel:ms-auto">
            {activeFilters && (
              <Button type="button" variant="ghost" leadingIcon="close" onClick={clearFilters}>
                {design.resetFilters}
              </Button>
            )}
            <Button
              type="button"
              variant="neutral"
              leadingIcon="download"
              onClick={csv}
              disabled={!filtered.length}
            >
              {copy.exportCsv}
            </Button>
          </div>
        </div>
        {!filtered.length ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-line-2 bg-surface px-4 py-10 text-center text-sm text-ink-3 shadow-sm">
            <span className="grid size-10 place-items-center rounded-pill bg-brand-50 text-brand-700">
              <Icon name={activeFilters ? 'search' : 'reports'} size="card" />
            </span>
            <p role="status">{activeFilters ? design.noResults : copy.emptyList}</p>
          </div>
        ) : (
          <div className="min-w-0 overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={names[tab]}>
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">{names[tab]}</caption>
                <thead className="border-b border-line-2 bg-surface-2 text-ink-3">
                  <tr>
                    {keys.map((key) => (
                      <th
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 text-start font-semibold"
                        key={key}
                      >
                        {names[key]}
                      </th>
                    ))}
                    {withActions && (
                      <th
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 text-end font-semibold"
                      >
                        {copy.actions}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleRows.map((row) => (
                    <tr key={row.ref} className="transition-colors hover:bg-surface-2/80">
                      {keys.map((key, index) => {
                        const value = format(key, row.data[key]!)
                        return (
                          <td
                            key={key}
                            className={cx(
                              'px-4 py-3 align-middle',
                              index === 0 ? 'font-semibold text-ink' : 'text-ink-2',
                            )}
                          >
                            {value && ['status', 'statusRecord'].includes(key) ? (
                              <span
                                className={cx(
                                  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 py-1 text-xs font-semibold',
                                  statusTone(row.data[key]!),
                                )}
                              >
                                <span
                                  aria-hidden="true"
                                  className="size-1.5 rounded-full bg-current"
                                />
                                {value}
                              </span>
                            ) : (
                              <span
                                className="block max-w-64 min-w-max whitespace-nowrap data-[wrap=true]:min-w-44 data-[wrap=true]:whitespace-normal data-[wrap=true]:break-words"
                                data-wrap={value.length > 36}
                              >
                                {value || '—'}
                              </span>
                            )}
                          </td>
                        )
                      })}
                      {withActions && (
                        <td className="px-4 py-2.5 align-middle">
                          <div className="flex min-w-max flex-wrap justify-end gap-1">
                            {row.actions.map((action) => (
                              <Button
                                key={action}
                                type="button"
                                size="small"
                                variant={
                                  ['cancel', 'void', 'reversal'].includes(action)
                                    ? 'danger'
                                    : 'ghost'
                                }
                                onClick={() => open(tab, action, row)}
                              >
                                {names[action] || forms[action]?.[0]}
                              </Button>
                            ))}
                            {['call', 'incident'].includes(tab) && (
                              <Button
                                type="button"
                                size="small"
                                variant="ghost"
                                leadingIcon="customers"
                                onClick={() => {
                                  clearFilters()
                                  setSource(row.ref)
                                  setTab('recipient')
                                }}
                              >
                                {copy.recipients}
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line-2 bg-surface-2 px-4 py-2.5 text-sm text-ink-3">
              <span role="status">
                {design.resultCount} {num(String(filtered.length))}
              </span>
              {pageCount > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    icon="chevronStart"
                    aria-label={design.previousPage}
                    disabled={page === 0}
                    onClick={() => setPageIndex(page - 1)}
                  />
                  <span>
                    {num(String(page + 1))} {design.pageOf} {num(String(pageCount))}
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    icon="chevronEnd"
                    aria-label={design.nextPage}
                    disabled={page >= pageCount - 1}
                    onClick={() => setPageIndex(page + 1)}
                  />
                </div>
              )}
            </footer>
          </div>
        )}
      </section>
      {edit && (
        <OperationDialog
          edit={edit}
          title={title ?? copy.actions}
          options={options}
          today={today}
          pending={pending}
          notice={notice}
          onClose={close}
          onSave={save}
        >
          {edit.kind === 'apply' && <p className="text-sm text-ink-2">{copy.applyHint}</p>}
          {edit.kind === 'call' && <p className="text-sm text-ink-2">{laser.hint}</p>}
          {edit.kind === 'layout' && <p className="text-sm text-ink-2">{design.helper}</p>}
          {['call', 'incident'].includes(edit.kind) && (
            <p className="rounded-lg bg-brand-50 p-3 text-sm text-ink-2">
              {copy.smsHint}
              {copy.variables}
              {copy.suffix}
            </p>
          )}
          {edit.row &&
            (['content', 'history'].includes(edit.kind) ? (
              <Block d={edit.row.data} />
            ) : (
              <p className="text-sm text-ink-2">
                {edit.row.data.title || edit.row.data.name || edit.row.data.invoice}{' '}
                {edit.row.data.recipient} {edit.row.data.day} {edit.row.data.body}
              </p>
            ))}
        </OperationDialog>
      )}
    </>
  )
}

function statusTone(value: string) {
  if (
    [
      copy.approved,
      copy.active,
      copy.delivered,
      copy.available,
      ledgerText.done,
      'DELIVERED',
    ].includes(value)
  )
    return 'bg-ok-bg text-ok'
  if ([copy.failure, copy.expired, ledgerText.cancelled, 'FAILED'].includes(value))
    return 'bg-danger-bg text-danger'
  if (
    [copy.low, copy.near, copy.queued, ledgerText.due, ledgerText.partial, 'UNKNOWN'].includes(
      value,
    )
  )
    return 'bg-warn-bg text-warn'
  return 'bg-neutral-bg text-ink-2'
}
