'use client'

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/core/components/button'
import { Combobox } from '@/core/components/combobox'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { Field, TextInput } from '@/core/components/form'
import { Icon } from '@/core/components/icons'
import {
  PopoverClose,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from '@/core/components/popover'
import { fromUtcInstant, formatNumber, toLatinDigits } from '@/core/localization'
import { cx } from '@/core/lib'
import {
  copy,
  design,
  forms,
  laser,
  ledgerText,
  titles,
  type Area,
  type Data,
  type Options,
} from './catalog'
import {
  board,
  columnLabels,
  insideRange,
  inView,
  ledgerStates,
  matchesLedgerState,
  presentation,
  type Entry,
} from '@/app/_operation-views/catalog'
import { BoardCards, BoardEmpty, BoardPagination, StatusTag } from './board-components'
import { amountValue, dateValue, numberValue } from './presentation-format'
import { Block } from './block'
import { OperationDialog } from './operation-dialog'

const actionNames: Data = {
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
  ...Object.fromEntries(
    ['moveDue', 'replan', 'split', 'settle', 'void', 'reversal', 'release'].map((key) => [
      key,
      forms[key]?.[0] ?? key,
    ]),
  ),
}
const messageStates: Data = {
  SENDING: copy.sending,
  SENT: copy.sent,
  SUPPRESSED: board.suppressed,
  FAILED: copy.failure,
  UNKNOWN: copy.unknown,
  DELIVERED: copy.delivered,
  SUBMITTED: copy.submitted,
}
const moneyFields = new Set([
  'amount',
  'price',
  'cost',
  'paid',
  'balance',
  'total',
  'remainingAmount',
  'documentAmount',
  'income',
  'fixed',
  'share',
  'materialCost',
  'salaryCost',
  'otherCost',
  'estimate',
  'profit',
])
const dateFields = new Set(['day', 'due', 'expiry', 'date', 'until'])
const statusFields = new Set(['status', 'enabled', 'statusRecord'])
type Edit = { kind: string; action: string; row?: Entry }

export function Workspace({
  area,
  rows,
  stats,
  options,
  create,
  today,
  scope,
  supplierLink,
  document: documentRef,
  headerControls,
  inventoryLimited,
  submit,
}: {
  area: Area
  rows: Entry[]
  stats: Data
  options: Options
  create: string[]
  today: string
  scope: string
  supplierLink?: boolean
  document?: string
  headerControls?: ReactNode
  inventoryLimited?: boolean
  submit: (data: FormData) => Promise<{ ok: boolean; message: string }>
}) {
  const router = useRouter()
  const layout = presentation[area]
  const views = layout.views.filter(
    (view) => !inventoryLimited || !['receipt', 'move', 'costReport'].includes(view.id),
  )
  const [tab, setTab] = useState(documentRef ? 'part' : views[0]!.id)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Data>({})
  const [range, setRange] = useState('')
  const [state, setState] = useState<(typeof ledgerStates)[number]['id']>(
    documentRef ? 'all' : 'pending',
  )
  const [source, setSource] = useState(documentRef ?? '')
  const [detail, setDetail] = useState<Entry>()
  const [pageIndex, setPageIndex] = useState(0)
  const [edit, setEdit] = useState<Edit>()
  const [notice, setNotice] = useState('')
  const [pending, startTransition] = useTransition()
  const current = views.find((view) => view.id === tab) ?? views[0]!
  const accounts = area === 'receivables' || area === 'payables'
  const dueTable = accounts && current.id === 'part'
  const activeDetail =
    detail && rows.find((row) => row.ref === detail.ref && row.kind === detail.kind)
  const details = useRef<HTMLElement>(null)
  useEffect(() => {
    if (detail) {
      details.current?.focus({ preventScroll: true })
      details.current?.scrollIntoView({ block: 'start' })
    }
  }, [detail])
  const primary =
    current.create && create.includes(current.create) ? current.create : layout.primary
  const showPrimary = primary && create.includes(primary)
  const secondary = create.filter((kind) => kind !== primary)
  const caption = current.title

  function clearFilters() {
    setQuery('')
    setFilters({})
    setRange('')
    setPageIndex(0)
  }
  function changeView(value: string) {
    setTab(value)
    clearFilters()
    setSource('')
    setDetail(undefined)
  }
  function open(kind: string, action: string, row?: Entry) {
    setNotice('')
    setEdit({ kind, action, row })
  }
  function save(form: FormData) {
    if (!edit) return
    form.set('kind', edit.kind)
    form.set('action', edit.action)
    form.set('ref', edit.row?.ref ?? '')
    startTransition(async () => {
      try {
        const result = await submit(form)
        setNotice(result.message)
        if (!result.ok) return
        if (
          edit.action === 'new' &&
          !inView({ ref: '', kind: edit.kind, data: {} }, current.id, current.kind)
        ) {
          const kind = edit.kind === 'apply' ? 'consume' : edit.kind
          const target = views.find((view) => view.kind === kind && view.id !== 'overview')
          if (target) changeView(target.id)
        }
        setEdit(undefined)
        router.refresh()
      } catch {
        setNotice(copy.offline)
      }
    })
  }

  function display(key: string, value?: string) {
    if (!value) return ''
    if (statusFields.has(key)) return messageStates[value] ?? value
    if (key === 'sendAt' && Number.isFinite(Number(value))) {
      const stamp = fromUtcInstant(new Date(Number(value)))
      return dateValue(stamp.localDate) + ' ' + numberValue(stamp.localTime)
    }
    if (dateFields.has(key)) return dateValue(value)
    if (moneyFields.has(key) && /^-?\d+(\.\d+)?$/.test(value)) return amountValue(value)
    if (key === 'source')
      return rows.find((row) => row.ref === value)?.data.title || value.slice(0, 8)
    if (key === 'actor')
      return options.person?.find((option) => option.id === value)?.label ?? value.slice(0, 8)
    return (
      (key === 'customer' ? options.financeCustomer : options[key])?.find(
        (option) => option.id === value,
      )?.label ??
      rows.find((row) => row.ref === value && row.kind === key)?.data.name ??
      (['code', 'mobile', 'lot', 'provider', 'document', 'invoice'].includes(key)
        ? value
        : numberValue(value))
    )
  }

  const entries = rows.filter(
    (row) => inView(row, current.id, current.kind) && (!source || row.data.source === source),
  )
  const matching = entries.filter((row) => {
    if (dueTable && !matchesLedgerState(row, state, today)) return false
    if (current.date && !insideRange(row.data[current.date], range, today)) return false
    if (Object.entries(filters).some(([key, value]) => value && row.data[key] !== value))
      return false
    const needle = toLatinDigits(query.trim()).toLowerCase()
    return (
      !needle ||
      Object.entries(row.data).some(([key, value]) =>
        toLatinDigits(value + ' ' + display(key, value))
          .toLowerCase()
          .includes(needle),
      )
    )
  })
  const pageSize = accounts ? 8 : 12
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize))
  const page = Math.min(pageIndex, pageCount - 1)
  const pageRows = matching.slice(page * pageSize, (page + 1) * pageSize)
  const filtered = Boolean(
    query.trim() ||
    range ||
    source ||
    Object.values(filters).some(Boolean) ||
    (dueTable && state !== 'all'),
  )
  const columns = current.columns.filter(
    (column) => !inventoryLimited || !moneyFields.has(column.key),
  )
  const cards = Object.entries(stats).map(([title, value]) => ({
    title,
    value,
    money: accounts || area === 'costs' || area === 'expenses' || title === copy.value,
  }))
  const visibleCards = area === 'expenses' ? expenseCards(entries, current.id) : cards
  const related = activeDetail
    ? rows.filter(
        (row) =>
          row.ref !== activeDetail.ref &&
          (row.data.source === activeDetail.ref ||
            (activeDetail.kind === 'item' &&
              (row.data.item === activeDetail.ref ||
                rows.some(
                  (batch) =>
                    batch.kind === 'batch' &&
                    batch.ref === row.data.batch &&
                    batch.data.item === activeDetail.ref,
                )))),
      )
    : []

  function exportTable() {
    const cells = [
      columns.map((column) => column.label ?? columnLabels[column.key] ?? column.key),
      ...matching.map((row) =>
        columns.map((column) =>
          [column.key, ...(column.secondary ?? [])]
            .map((key) => display(key, row.data[key]))
            .filter(Boolean)
            .join(' / '),
        ),
      ),
    ]
    const csv = cells
      .map((line) =>
        line
          .map(
            (value) =>
              '"' + (/^[=+@\-\s]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"',
          )
          .join(','),
      )
      .join('\r\n')
    const uri = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = uri
    link.download = area + '-' + current.id + '-' + today + '.csv'
    link.click()
    URL.revokeObjectURL(uri)
  }

  const exportButton = (
    <Button
      type="button"
      variant="neutral"
      leadingIcon="download"
      onClick={exportTable}
      disabled={!matching.length}
    >
      {copy.exportCsv}
    </Button>
  )
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <Icon name={layout.icon} size="card" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink sm:text-2xl">
              {layout.heading ?? titles[area]}
            </h1>
            <p className="mt-1 text-sm text-ink-3">{layout.description}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {area === 'inventory' && supplierLink && !inventoryLimited && (
            <Link
              className="rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-brand-50"
              href={'./suppliers?branch=' + encodeURIComponent(scope)}
            >
              {copy.supplierShortcut}
            </Link>
          )}
          {area === 'cms' && (
            <Link
              href="/"
              target="_blank"
              className="rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-brand-50"
            >
              {board.publicSite}
            </Link>
          )}
          {(accounts || area === 'attendance' || area === 'costs') && exportButton}
          {showPrimary && (
            <Button
              type="button"
              variant="primary"
              leadingIcon="add"
              onClick={() => open(primary, 'new')}
            >
              {forms[primary]![0]}
            </Button>
          )}
          {secondary.length > 0 && (
            <PopoverRoot>
              <PopoverTrigger asChild>
                <Button type="button" variant="neutral" trailingIcon="chevronDown">
                  {copy.actions}
                </Button>
              </PopoverTrigger>
              <PopoverPortal>
                <PopoverContent
                  align="end"
                  sideOffset={6}
                  className="grid min-w-52 gap-1 p-2"
                  aria-label={copy.actions}
                >
                  {secondary.map((kind) => (
                    <PopoverClose key={kind} asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        className="justify-start"
                        onClick={() => open(kind, 'new')}
                      >
                        {forms[kind]![0]}
                      </Button>
                    </PopoverClose>
                  ))}
                </PopoverContent>
              </PopoverPortal>
            </PopoverRoot>
          )}
        </div>
      </header>
      {headerControls}
      {!edit && notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-ok/20 bg-ok-bg px-4 py-3 text-sm text-ok"
        >
          <Icon name="success" size="compact" />
          {notice}
        </p>
      )}
      {!['expenses', 'costs'].includes(area) && <BoardCards cards={visibleCards} />}
      <nav
        className="flex gap-1 overflow-x-auto rounded-lg border border-line-2 bg-surface p-1"
        aria-label={board.records}
      >
        {views.map((view) => (
          <Button
            key={view.id}
            type="button"
            variant={current.id === view.id ? 'soft' : 'ghost'}
            size="small"
            aria-pressed={current.id === view.id}
            className="shrink-0 whitespace-nowrap"
            onClick={() => changeView(view.id)}
          >
            {view.title}
          </Button>
        ))}
      </nav>
      {['expenses', 'costs'].includes(area) && <BoardCards cards={visibleCards} />}
      {area === 'cms' && current.id === 'overview' && (
        <div className="grid gap-3 panel:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className="min-w-0 rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
            <h2 className="mb-3 font-bold">{board.pages}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ...new Set(
                  rows
                    .filter((row) => row.kind === 'content')
                    .map((row) => row.data.page)
                    .filter(Boolean),
                ),
              ].map((page) => (
                <Button
                  key={page}
                  variant="soft"
                  type="button"
                  onClick={() => {
                    if (page === board.article) {
                      changeView('article')
                    } else if (page) {
                      changeView('content')
                      setFilters({ page })
                    }
                  }}
                >
                  {page}
                </Button>
              ))}
            </div>
          </section>
          <section className="min-w-0 rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
            <h2 className="mb-3 font-bold">{board.previewSite}</h2>
            {rows.find((row) => row.kind === 'live') ? (
              <div className="line-clamp-3 text-sm text-ink-2">
                {rows.find((row) => row.kind === 'live')?.data.title}
                <p>{rows.find((row) => row.kind === 'live')?.data.body}</p>
              </div>
            ) : (
              <p className="text-sm text-ink-3">{board.noPublication}</p>
            )}
          </section>
        </div>
      )}
      {area === 'attendance' && current.id === 'monthly' && matching.length > 0 && (
        <section className="rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
          <h2 className="mb-3 font-bold">{board.workChart}</h2>
          <div className="grid gap-2">
            {matching.slice(0, 8).map((row) => {
              const max = matching.reduce(
                (high, item) => Math.max(high, Number(item.data.work || 0)),
                1,
              )
              return (
                <div key={row.ref}>
                  <div className="mb-1 flex items-center justify-between text-xs text-ink-2">
                    <span>{display('person', row.data.person)}</span>
                    <span>
                      {formatNumber(Number(row.data.work || 0))} {board.minutes}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-pill bg-surface-2">
                    <div
                      className="h-full rounded-pill bg-brand"
                      style={{ width: (Number(row.data.work || 0) / max) * 100 + '%' }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {dueTable && (
        <div className="flex gap-4 overflow-x-auto border-b border-line-2">
          {ledgerStates.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={state === item.id}
              onClick={() => {
                setState(item.id)
                setPageIndex(0)
              }}
              className={cx(
                'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2 py-2.5 text-sm font-semibold',
                state === item.id
                  ? 'border-brand text-brand-700'
                  : 'border-transparent text-ink-2 hover:text-brand-700',
              )}
            >
              {item.label}
              <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-xs">
                {formatNumber(
                  entries.filter((row) => matchesLedgerState(row, item.id, today)).length,
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="min-w-0 overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
        <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <Field label={board.search} className="min-w-0 grow basis-52">
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-ink-3">
                <Icon name="search" size="compact" />
              </span>
              <TextInput
                type="search"
                className="ps-9"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setPageIndex(0)
                }}
                placeholder={
                  area === 'inventory'
                    ? board.stockSearch
                    : area === 'receivables'
                      ? board.patientSearch
                      : area === 'payables'
                        ? board.partySearch
                        : board.search
                }
              />
            </div>
          </Field>
          {current.filters.map((key) => {
            const values = [
              ...new Set(
                entries
                  .map((row) => row.data[key])
                  .filter((value): value is string => Boolean(value)),
              ),
            ]
            if (key === 'partyType' && !values.length) return null
            const label = columnLabels[key] ?? key
            return (
              <Field label={label} key={key} className="min-w-0 grow basis-36 panel:max-w-56">
                <Combobox
                  value={filters[key] ?? ''}
                  onChange={(value) => {
                    setFilters((old) => ({ ...old, [key]: value }))
                    setPageIndex(0)
                  }}
                  options={[
                    { value: '', label: board.all },
                    ...values.map((value) => ({ value, label: display(key, value) })),
                  ]}
                  placeholder={board.all}
                  emptyMessage={copy.noOptions}
                />
              </Field>
            )
          })}
          {current.date && (
            <Field
              label={accounts ? board.allDates : board.dateFilter}
              className="min-w-0 grow basis-36 panel:max-w-48"
            >
              <Combobox
                value={range}
                onChange={(value) => {
                  setRange(value)
                  setPageIndex(0)
                }}
                options={[
                  { value: '', label: board.all },
                  { value: 'today', label: board.today },
                  { value: 'week', label: board.week },
                  { value: 'month', label: board.month },
                ]}
                placeholder={board.all}
                emptyMessage={copy.noOptions}
              />
            </Field>
          )}
          {current.date && !accounts && (
            <Field label={board.selectDay} className="min-w-0 grow basis-44 panel:max-w-56">
              <JalaliDatePicker
                value={range.includes('-') ? range : ''}
                onChange={(value) => {
                  setRange(value)
                  setPageIndex(0)
                }}
              />
            </Field>
          )}
          {source && (
            <span className="rounded-pill bg-brand-50 px-3 py-2 text-sm text-brand-700">
              {display('source', source)}
            </span>
          )}
          {(query.trim() || range || source || Object.values(filters).some(Boolean)) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                clearFilters()
                setSource('')
              }}
            >
              {design.resetFilters}
            </Button>
          )}
          {!accounts && area !== 'attendance' && area !== 'costs' && exportButton}
        </div>
        {pageRows.length === 0 ? (
          <BoardEmpty filtered={filtered} />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">{caption}</caption>
              <thead className="border-b border-line bg-surface-2 text-ink-3">
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      className="whitespace-nowrap px-4 py-3 text-start font-semibold"
                    >
                      {column.label ?? columnLabels[column.key] ?? column.key}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3 text-end">
                    {copy.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pageRows.map((row) => (
                  <tr
                    key={row.kind + row.ref}
                    className={cx(
                      'hover:bg-surface-2/70',
                      activeDetail?.ref === row.ref && 'bg-brand-50/70',
                    )}
                  >
                    {columns.map((column, index) => {
                      const value = display(column.key, row.data[column.key])
                      return (
                        <td
                          key={column.key}
                          className={cx(
                            'px-4 py-3 align-middle',
                            index === 0 ? 'font-semibold text-ink' : 'text-ink-2',
                          )}
                        >
                          {statusFields.has(column.key) && value ? (
                            <StatusTag value={row.data[column.key]!} title={value} />
                          ) : (
                            <span className="block min-w-20 max-w-64 break-words">
                              {value || '—'}
                            </span>
                          )}
                          {(column.secondary?.length ?? 0) > 0 && (
                            <span className="mt-1 block min-w-max text-xs font-normal text-ink-3">
                              {column.secondary
                                ?.map((key) => display(key, row.data[key]))
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                      )
                    })}
                    <td className="px-4 py-2 text-end">
                      <div className="flex min-w-max justify-end gap-1">
                        {row.actions.includes('settle') && (
                          <Button
                            type="button"
                            variant="primary"
                            size="small"
                            onClick={() => open(row.kind, 'settle', row)}
                          >
                            {forms.settle![0]}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="small"
                          onClick={() => setDetail(row)}
                        >
                          {row.kind === 'item' ? board.itemDetails : board.details}
                        </Button>
                        {row.kind === 'item' && row.actions.includes('edit') && (
                          <Button
                            type="button"
                            variant="soft"
                            size="small"
                            onClick={() => open(row.kind, 'edit', row)}
                          >
                            {actionNames.edit}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <BoardPagination
          page={page}
          count={pageCount}
          total={matching.length}
          onPage={setPageIndex}
          balance={
            dueTable
              ? String(
                  matching.reduce((sum, row) => sum + Number(row.data.remainingAmount || 0), 0),
                )
              : undefined
          }
        />
      </div>
      {activeDetail && (
        <section
          ref={details}
          tabIndex={-1}
          className="scroll-mt-20 rounded-xl border border-line-2 bg-surface shadow-sm"
          aria-label={board.details}
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 p-4">
            <h2 className="text-base font-bold text-ink">
              {activeDetail.data.title ||
                activeDetail.data.name ||
                activeDetail.data.party ||
                activeDetail.data.recipient ||
                caption}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="small"
              leadingIcon="back"
              onClick={() => setDetail(undefined)}
            >
              {board.back}
            </Button>
          </header>
          <div
            className={cx(
              'grid gap-4 p-4',
              area === 'cms' && activeDetail.data.body && 'panel:grid-cols-2',
            )}
          >
            {activeDetail.kind === 'item' && (
              <BoardCards
                cards={[
                  {
                    title: board.consumingStock,
                    value: activeDetail.data.quantity ?? '0',
                    icon: 'services',
                  },
                  {
                    title: board.stockLots,
                    value: String(related.filter((row) => row.kind === 'batch').length),
                    icon: 'clinic',
                  },
                  {
                    title: board.stockBook,
                    value: String(
                      related.filter((row) => row.kind === 'move' || row.kind === 'receipt').length,
                    ),
                    icon: 'reports',
                  },
                ]}
              />
            )}
            <div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Object.entries(activeDetail.data)
                  .filter(([key, value]) => columnLabels[key] && value)
                  .map(([key, value]) => (
                    <div key={key} className="min-w-0 rounded-lg bg-surface-2 p-2.5">
                      <dt className="text-xs text-ink-3">{columnLabels[key]}</dt>
                      <dd className="mt-1 break-words whitespace-pre-wrap text-sm font-semibold">
                        {display(key, value)}
                      </dd>
                    </div>
                  ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                {activeDetail.actions.map((action) => (
                  <Button
                    key={action}
                    type="button"
                    size="small"
                    variant={['cancel', 'void', 'reversal'].includes(action) ? 'danger' : 'neutral'}
                    onClick={() => open(activeDetail.kind, action, activeDetail)}
                  >
                    {actionNames[action] ?? forms[action]?.[0] ?? copy.actions}
                  </Button>
                ))}
                {['call', 'incident', 'claim', 'bill'].includes(activeDetail.kind) && (
                  <Button
                    type="button"
                    size="small"
                    variant="soft"
                    onClick={() => {
                      const source = activeDetail.ref
                      changeView(
                        ['claim', 'bill'].includes(activeDetail.kind) ? 'part' : 'recipient',
                      )
                      setSource(source)
                      setState('all')
                    }}
                  >
                    {['claim', 'bill'].includes(activeDetail.kind) ? board.dueDate : copy.recipients}
                  </Button>
                )}
              </div>
            </div>
            {area === 'cms' && activeDetail.data.body && <Block d={activeDetail.data} />}
          </div>
          {related.length > 0 && (
            <div className="border-t border-line px-4 py-3">
              <h3 className="text-sm font-semibold">{board.related}</h3>
              <ul className="mt-2 divide-y divide-line">
                {related.map((row) => (
                  <li
                    key={row.kind + row.ref}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <span>
                      {columnLabels[row.kind] ?? board.records} ·{' '}
                      {row.data.title ||
                        display('item', row.data.item) ||
                        row.data.recipient ||
                        row.data.lot ||
                        display('due', row.data.due) ||
                        display('day', row.data.day)}
                    </span>
                    <Button
                      type="button"
                      size="small"
                      variant="ghost"
                      onClick={() => setDetail(row)}
                    >
                      {board.details}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {edit && (
        <OperationDialog
          edit={edit}
          title={
            edit.action === 'new'
              ? forms[edit.kind]![0]
              : (actionNames[edit.action] ?? forms[edit.action]?.[0] ?? copy.actions)
          }
          options={options}
          today={today}
          pending={pending}
          notice={notice}
          onClose={() => {
            setEdit(undefined)
            setNotice('')
          }}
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
                {edit.row.data.recipient} {display('day', edit.row.data.day)}
              </p>
            ))}
        </OperationDialog>
      )}
    </section>
  )
}

function expenseCards(entries: Entry[], tab: string) {
  const sum = (key: string) =>
    String(
      entries
        .filter((row) => row.data.status !== ledgerText.cancelled)
        .reduce((total, row) => total + Number(row.data[key] || 0), 0),
    )
  if (tab === 'salary')
    return [
      { title: ledgerText.fixed, value: sum('fixed'), money: true },
      { title: board.salaryShare, value: sum('share'), money: true },
      { title: board.payableTotal, value: sum('total'), money: true },
    ]
  if (tab === 'expense')
    return [
      { title: ledgerText.other, value: sum('amount'), money: true },
      { title: board.paid, value: sum('paid'), money: true },
      { title: board.openingBalance, value: sum('remainingAmount'), money: true },
    ]
  return [
    { title: ledgerText.materials, value: sum('total'), money: true },
    {
      title: board.sessionsRecorded,
      value: String(new Set(entries.map((row) => row.data.appointment).filter(Boolean)).size),
    },
  ]
}
