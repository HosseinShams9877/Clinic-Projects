'use client'

import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { Button } from '@/core/components/button'
import { Icon, type IconName } from '@/core/components/icons'
import { cx } from '@/core/lib'
import { formatNumber } from '@/core/localization'
import { amountValue, numberValue } from './presentation-format'
import { copy, design, ledgerText as t } from './catalog'
import { ui } from '../_panel-view/catalog'
import { board } from '@/app/_operation-views/catalog'

export const statIcons: readonly IconName[] = ['reports', 'clock', 'alert', 'payment']
export function BoardExport({
  filename,
  values,
}: {
  filename: string
  values: readonly (readonly string[])[]
}) {
  function download() {
    const csv = values
      .map((row) =>
        row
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
    link.download = filename + '.csv'
    link.click()
    URL.revokeObjectURL(uri)
  }
  return (
    <Button
      type="button"
      variant="neutral"
      leadingIcon="download"
      onClick={download}
      disabled={values.length <= 1}
    >
      {ui.export}
    </Button>
  )
}
export function BoardCards({
  cards,
}: {
  cards: {
    hint?: string
    title: string
    value: string
    icon?: IconName
    money?: boolean
    tone?: 'warn' | 'danger' | 'ok' | 'brand'
  }[]
}) {
  if (!cards.length) return null
  const tones = {
    warn: 'bg-warn-bg text-warn',
    danger: 'bg-danger-bg text-danger',
    ok: 'bg-ok-bg text-ok',
    brand: 'bg-brand-50 text-brand-700',
  }
  return (
    <div className="v26-cards">
      {cards.map((card, index) => (
        <div
          data-tone={card.tone ?? 'brand'}
          key={card.title}
          className="flex min-w-0 flex-wrap items-start gap-3 rounded-xl border border-line-2 bg-surface p-3.5 shadow-sm sm:flex-nowrap"
        >
          <span
            className={cx(
              'grid size-9 shrink-0 place-items-center rounded-lg',
              tones[card.tone ?? 'brand'],
            )}
          >
            <Icon name={card.icon ?? statIcons[index % statIcons.length]!} size="card" />
          </span>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink-3">{card.title}</span>
            <strong className="mt-1 block break-words text-base font-bold tabular-nums text-ink sm:text-lg">
              {card.money ? (
                <>
                  {amountValue(card.value).replace(/\s*تومان$/, '')}{' '}
                  <small className="text-xs font-normal text-ink-3">{panelCopy.unit}</small>
                </>
              ) : (
                numberValue(card.value)
              )}
            </strong>
            {card.hint && <small className="text-ink-3">{card.hint}</small>}
          </div>
        </div>
      ))}
    </div>
  )
}
export function StatusTag({ value, title }: { value: string; title: string }) {
  const color = [
    copy.approved,
    copy.active,
    copy.available,
    copy.delivered,
    t.done,
    'DELIVERED',
  ].includes(value)
    ? 'bg-ok-bg text-ok'
    : [copy.failure, copy.expired, t.cancelled, 'FAILED'].includes(value)
      ? 'bg-danger-bg text-danger'
      : [copy.low, copy.near, copy.queued, t.due, t.partial, 'UNKNOWN'].includes(value)
        ? 'bg-warn-bg text-warn'
        : 'bg-neutral-bg text-ink-2'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 py-1 text-xs font-semibold',
        color,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {title}
    </span>
  )
}
export function BoardEmpty({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 border-t border-line bg-surface px-4 py-8 text-center text-sm text-ink-3">
      <span className="grid size-10 place-items-center rounded-pill bg-brand-50 text-brand-700">
        <Icon name={filtered ? 'search' : 'reports'} size="card" />
      </span>
      <p role="status">{filtered ? design.noResults : copy.emptyList}</p>
    </div>
  )
}
export function BoardPagination({
  page,
  count,
  total,
  balance,
  onPage,
}: {
  page: number
  count: number
  total: number
  balance?: string
  onPage: (page: number) => void
}) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2 px-4 py-2 text-sm text-ink-3">
      <span role="status">
        {balance !== undefined && (
          <span className="me-3">
            {board.amountDue} <strong className="text-ink">{amountValue(balance)}</strong>
          </span>
        )}
        {formatNumber(total)} {balance !== undefined ? ui.records : design.resultCount}
      </span>
      {(count > 1 || balance !== undefined) && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            icon="chevronStart"
            aria-label={design.previousPage}
            disabled={page === 0}
            onClick={() => onPage(page - 1)}
          />
          <span>
            <b className="v26-current">{formatNumber(page + 1)}</b>
          </span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            icon="chevronEnd"
            aria-label={design.nextPage}
            disabled={page >= count - 1}
            onClick={() => onPage(page + 1)}
          />
        </div>
      )}
    </footer>
  )
}
