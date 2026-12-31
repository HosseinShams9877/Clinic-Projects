'use client'

import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/core/components/button'
import { Combobox } from '@/core/components/combobox'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { Field, TextInput } from '@/core/components/form'
import { Icon } from '@/core/components/icons'
import {
  PopoverClose,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from '@/core/components/popover'
import {
  addLocalDays,
  asLocalDate,
  fromUtcInstant,
  formatNumber,
  toLatinDigits,
} from '@/core/localization'
import { cx } from '@/core/lib'
import { copy, design, forms, laser, titles, type Area, type Data, type Options } from './catalog'
import {
  board,
  columnLabels,
  insideRange,
  inView,
  presentation,
  type Entry,
} from '@/app/_operation-views/catalog'
import { BoardCards, BoardPagination, StatusTag } from './board-components'
import { amountValue, dateValue, numberValue } from './presentation-format'
import { CallBoard } from './call-board'
import { Accounts } from '../_payments/accounts'
import type { PlanView } from '../_payments/plan-view'
import { ui, siteViews } from '../_panel-view/catalog'
import { Block } from './block'
import { OperationDialog } from './operation-dialog'

import {
  BoardDetails,
  inventoryCards,
  expenseCards,
  actionNames,
  messageStates,
  moneyFields,
  dateFields,
  statusFields,
} from './board-details'
type Edit = { kind: string; action: string; row?: Entry }

export function Workspace({
  area,
  mode,
  plans,
  initial,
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
  mode?: string
  plans?: PlanView
  initial?: Record<string, string | undefined>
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
  const category =
    area === 'cms' && mode && Object.hasOwn(ui.types, mode)
      ? ui.types[mode as keyof typeof ui.types]
      : undefined
  const siteTab =
    mode === 'articles'
      ? 'article'
      : mode === 'settings'
        ? 'layout'
        : mode === 'pages' || category
          ? 'content'
          : 'overview'
  const [tab, setTab] = useState(
    documentRef
      ? 'part'
      : area === 'cms'
        ? siteTab
        : area === 'costs' && mode && views.some((v) => v.id === mode)
          ? mode
          : views[0]!.id,
  )
  const [callHome, setCallHome] = useState(area === 'calls')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Data>({})
  const [range, setRange] = useState(area === 'attendance' ? today : '')
  const [source, setSource] = useState(documentRef ?? '')
  const [detail, setDetail] = useState<Entry>()
  const [pageIndex, setPageIndex] = useState(0)
  const [edit, setEdit] = useState<Edit | undefined>(
    mode === 'new' && area === 'disruptions' && create.includes('incident')
      ? { kind: 'incident', action: 'new' }
      : undefined,
  )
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
    setCallHome(false)
    setTab(value)
    clearFilters()
    if (value === 'shift') setRange(today)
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
    (row) =>
      inView(row, current.id, current.kind) &&
      (!source || row.data.source === source) &&
      (!category || current.id !== 'content' || category.some((type) => type === row.data.type)),
  )
  const matching = entries.filter((row) => {
    if (
      area === 'calls' &&
      row.kind === 'call' &&
      row.data.type !== (mode === 'ordinary' ? ui.normalType : ui.laserType)
    )
      return false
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
  const filtered = Boolean(query.trim() || range || source || Object.values(filters).some(Boolean))
  const columns = current.columns.filter(
    (column) => !inventoryLimited || !moneyFields.has(column.key),
  )
  const dailyRows =
    area === 'attendance' && current.id === 'shift'
      ? rows.filter((r) => r.kind === 'shift' && r.data.day === (range || today))
      : undefined
  const selectedStats = dailyRows
    ? {
        ...stats,
        [copy.present]: String(dailyRows.filter((r) => r.data.status === copy.present).length),
        [board.delay]: String(dailyRows.filter((r) => Number(r.data.late) > 0).length),
        [board.absentLeave]: [copy.absent, copy.leave]
          .map((status) => dailyRows.filter((r) => r.data.status === status).length)
          .join(' / '),
      }
    : stats
  const cards = Object.entries(selectedStats).map(([title, value]) => ({
    title,
    value,
    money: accounts || area === 'costs' || area === 'expenses' || title === copy.value,
  }))
  const visibleCards =
    area === 'expenses'
      ? expenseCards(entries, current.id)
      : area === 'inventory'
        ? inventoryCards(cards)
        : cards
  const stock = area === 'inventory' && current.id === 'item'
  const daily = area === 'attendance' && current.id === 'shift'
  const incidents = area === 'disruptions' && current.id === 'incident'
  const site = area === 'cms' && current.id === 'overview'
  const hiddenNav = stock || incidents || site
  const simple = daily || stock || site || incidents || current.id === 'supplier'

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
      {callHome ? (
        <>
          <CallBoard
            rows={rows}
            mode={mode}
            create={create}
            open={open}
            detail={setDetail}
            changeView={changeView}
            display={display}
          />
          {headerControls}
        </>
      ) : dueTable ? (
        <Accounts
          area={area}
          rows={rows}
          plans={plans}
          stats={stats}
          today={today}
          params={source ? { ...initial, document: source } : initial}
          views={views}
          onView={changeView}
          canAdd={!!showPrimary}
          headerControls={headerControls}
          onDetail={setDetail}
          onAction={open}
        />
      ) : (
        <>
          <header className="v26-heading">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <Icon name={layout.icon} size="card" />
              </span>
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-ink sm:text-2xl">
                  {area === 'cms'
                    ? (siteViews[mode as keyof typeof siteViews] ?? ui.siteHome)
                    : (layout.heading ?? titles[area])}
                </h1>
                <p className="mt-1 text-sm text-ink-3">{layout.description}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {area === 'calls' && (
                <button className="v26-secondary" onClick={() => setCallHome(true)}>
                  {ui.calls}
                </button>
              )}
              {area === 'inventory' && supplierLink && !inventoryLimited && (
                <Link
                  className="rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-brand-50"
                  href={'./suppliers?branch=' + encodeURIComponent(scope)}
                >
                  {ui.suppliers}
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
              {area === 'attendance' && create.includes('shift') && current.id === 'shift' && (
                <button
                  type="button"
                  className="v26-secondary"
                  onClick={() => open('shift', 'new')}
                >
                  {ui.setSchedule}
                </button>
              )}
              {showPrimary && (
                <Button
                  type="button"
                  variant="primary"
                  leadingIcon="add"
                  onClick={() => open(primary, 'new')}
                >
                  {(
                    {
                      receipt: ui.receipt,
                      attendance: ui.newEntry,
                      incident: ui.incidentNew,
                      call: ui.newCall,
                      content: ui.addContent,
                    } as Data
                  )[primary] || forms[primary]![0]}
                </Button>
              )}
              {!hiddenNav && secondary.length > 0 && (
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
          {!hiddenNav && (
            <nav className="v26-tabs" aria-label={board.records}>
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
          )}
          {['expenses', 'costs'].includes(area) && <BoardCards cards={visibleCards} />}
          {area === 'cms' && current.id === 'overview' && (
            <div className="grid gap-3 panel:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="min-w-0 rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
                <h2 className="mb-3 font-bold">{board.pages}</h2>
                <div className="overflow-auto">
                  <table className="v26-table">
                    <thead>
                      <tr>
                        <th>{panelCopy.webPage}</th>
                        <th>{panelCopy.status}</th>
                        <th>{panelCopy.updatedAt}</th>
                        <th>{panelCopy.action}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(
                        new Set(
                          rows
                            .filter((row) => row.kind === 'content')
                            .map((row) => row.data.page)
                            .filter((v): v is string => !!v),
                        ),
                      ).map((page) => {
                        const last = rows
                          .filter((row) => row.kind === 'content' && row.data.page === page)
                          .sort((a, b) =>
                            (b.data.stamp || '').localeCompare(a.data.stamp || ''),
                          )[0]!
                        return (
                          <tr key={page}>
                            <td>{page}</td>
                            <td>{last.data.status || '—'}</td>
                            <td>{display('stamp', last.data.stamp || '')}</td>
                            <td>
                              <button
                                className="v26-link"
                                onClick={() => {
                                  changeView(page === board.article ? 'article' : 'content')
                                  if (page !== board.article) setFilters({ page })
                                }}
                              >
                                {panelCopy.pageManage}
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                      {!rows.some((r) => r.kind === 'content' && r.data.page) && (
                        <tr>
                          <td colSpan={4}>{panelCopy.emptySite}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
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

          {stock && (
            <div className="v26-box v26-stock-bar">
              <input
                className={CONTROL_CLASSES}
                aria-label={board.search}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPageIndex(0)
                }}
                placeholder={ui.stockSearch}
              />
              <select
                className={CONTROL_CLASSES}
                aria-label={ui.stockFilter}
                value={filters.category ? 'c:' + filters.category : filters.status || ''}
                onChange={(e) => {
                  const val = e.target.value
                  setFilters(val.startsWith('c:') ? { category: val.slice(2) } : { status: val })
                  setPageIndex(0)
                }}
              >
                <option value="">{ui.stockFilter}</option>
                <option value={copy.low}>{ui.shortage}</option>
                <option value={copy.near}>{copy.near}</option>
                {[...new Set(entries.map((r) => r.data.category).filter(Boolean))].map((v) => (
                  <option key={v} value={'c:' + v}>
                    {v}
                  </option>
                ))}
              </select>
              {['template', 'move']
                .map((id) => views.find((v) => v.id === id))
                .filter(Boolean)
                .map((v) => (
                  <button className="v26-secondary" key={v!.id} onClick={() => changeView(v!.id)}>
                    {v!.title}
                  </button>
                ))}
            </div>
          )}
          {daily && (
            <div className="flex flex-wrap gap-2 items-center">
              <button
                className="v26-secondary"
                onClick={() => {
                  setRange(addLocalDays(asLocalDate(range || today), -1))
                  setPageIndex(0)
                }}
              >
                {ui.previous}
              </button>
              <Field label={panelCopy.dates} className="max-w-60">
                <JalaliDatePicker
                  value={range}
                  onChange={(v) => {
                    setRange(v || today)
                    setPageIndex(0)
                  }}
                />
              </Field>
              <button
                className="v26-secondary"
                onClick={() => {
                  setRange(addLocalDays(asLocalDate(range || today), 1))
                  setPageIndex(0)
                }}
              >
                {ui.next}
              </button>
              <button className="v26-secondary ms-auto" onClick={() => window.print()}>
                {ui.print}
              </button>
            </div>
          )}
          {current.id === 'supplier' && (
            <input
              className={CONTROL_CLASSES}
              type="search"
              placeholder={board.search}
              aria-label={board.search}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPageIndex(0)
              }}
            />
          )}
          <div className="v26-box">
            {incidents && <h2 className="mb-3">{ui.historyIncident}</h2>}
            {site && <h2 className="mb-3">{ui.recent}</h2>}
            {!simple && (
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
            )}
            {
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
                <table className="v26-table">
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
                    {!pageRows.length && (
                      <tr>
                        <td colSpan={columns.length + 1}>
                          {filtered ? design.noResults : ui.noRows}
                        </td>
                      </tr>
                    )}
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
            }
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
          {hiddenNav && (
            <details className="v26-extra">
              <summary>{ui.options}</summary>
              <div className="flex flex-wrap gap-2">
                {views
                  .filter((v) => v.id !== current.id)
                  .map((v) => (
                    <button
                      type="button"
                      key={v.id}
                      className="v26-link"
                      onClick={() => changeView(v.id)}
                    >
                      {v.title}
                    </button>
                  ))}
                {secondary.map((kind) => (
                  <button className="v26-secondary" key={kind} onClick={() => open(kind, 'new')}>
                    {forms[kind]?.[0] ?? kind}
                  </button>
                ))}
                {exportButton}
              </div>
            </details>
          )}
        </>
      )}
      {activeDetail && (
        <BoardDetails
          {...{
            caption,
            area,
            rows,
            activeDetail,
            details,
            setDetail,
            display,
            open,
            changeView,
            setSource,
          }}
        />
      )}
      {edit && (
        <OperationDialog
          defaults={
            edit.kind === 'call'
              ? { type: mode === 'ordinary' ? ui.normalType : ui.laserType }
              : edit.kind === 'content'
                ? {
                    type: mode === 'articles' ? board.articleType : category?.[0] || '',
                    page: mode === 'articles' ? board.article : '',
                  }
                : undefined
          }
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
