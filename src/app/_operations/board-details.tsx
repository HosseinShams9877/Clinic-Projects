import { formatNumber } from '@/core/localization'
import { ui } from '../_panel-view/catalog'
import type { RefObject } from 'react'
import { cx } from '@/core/lib'
import { Button } from '@/core/components/button'
import { copy, forms, ledgerText, type Data, type Area } from './catalog'
import { board, columnLabels, type Entry } from '../_operation-views/catalog'
import { BoardCards } from './board-components'
import { Block } from './block'
export const actionNames: Data = {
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
export const messageStates: Data = {
  SENDING: copy.sending,
  SENT: copy.sent,
  SUPPRESSED: board.suppressed,
  FAILED: copy.failure,
  UNKNOWN: copy.unknown,
  DELIVERED: copy.delivered,
  SUBMITTED: copy.submitted,
}
export const moneyFields = new Set([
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
export const dateFields = new Set(['day', 'due', 'expiry', 'date', 'until'])
export const statusFields = new Set(['status', 'enabled', 'statusRecord'])

export function BoardDetails({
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
}: {
  caption: string
  area: Area
  rows: Entry[]
  activeDetail: Entry
  details: RefObject<HTMLElement | null>
  setDetail: (row: Entry | undefined) => void
  display: (key: string, value?: string) => string
  open: (kind: string, action: string, row?: Entry) => void
  changeView: (view: string) => void
  setSource: (source: string) => void
}) {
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

  return (
    <>
      {' '}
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
                    }}
                  >
                    {['claim', 'bill'].includes(activeDetail.kind)
                      ? board.dueDate
                      : copy.recipients}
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
    </>
  )
}
export function expenseCards(entries: Entry[], tab: string) {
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

export function inventoryCards(cards: { title: string; value: string; money: boolean }[]) {
  return cards.map((card) => ({
    ...card,
    tone:
      card.title === copy.near
        ? ('danger' as const)
        : card.title === copy.reorder
          ? ('warn' as const)
          : ('brand' as const),
    value:
      card.title === copy.value
        ? card.value
        : formatNumber(Number(card.value)) + ' ' + ui.stockUnit,
    title:
      (
        {
          [copy.value]: ui.stockValue,
          [copy.near]: ui.expiry,
          [copy.reorder]: ui.shortage,
        } as Data
      )[card.title] || card.title,
    hint:
      card.title === copy.value
        ? ui.stockCost
        : card.title === copy.near
          ? board.expiryHint
          : ui.stockMin,
  }))
}
