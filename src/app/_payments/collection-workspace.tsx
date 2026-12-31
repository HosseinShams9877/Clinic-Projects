'use client'

import { useState } from 'react'
import { Button } from '@/core/components/button'
import { formatMoney, fromUtcInstant, toPersianDigits } from '@/core/localization'
import type { DebtRow } from '@/modules/debts'
import { DebtsTable } from '@/app/_debts/debts-table'
import { ui } from '../_panel-view/catalog'
import { board } from '@/app/_operation-views/catalog'

export type CollectionItem = DebtRow & { type: string }
export type CollectionHistory = { key: string; at: Date; author: string; note: string | null }

export function CollectionWorkspace({
  rows,
  startFollow,
  history,
  panel,
  allowPayment,
  allowFollow,
  offset,
}: {
  startFollow: boolean
  rows: readonly CollectionItem[]
  history: Record<string, CollectionHistory[]>
  panel: 'admin' | 'reception' | 'doctor'
  allowPayment: boolean
  allowFollow: boolean
  offset: number
}) {
  const [chosen, setChosen] = useState<string>()
  const selected = rows.find((row) => row.appointmentId === chosen) ?? rows[0]
  const date = (value: Date | null) =>
    value ? toPersianDigits(fromUtcInstant(value, offset).localDate) : '—'
  return (
    <div className="v26-two">
      <section className="min-w-0 overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
        <h2 className="px-4 py-3 text-base font-bold">{board.collectionList}</h2>
        <DebtsTable
          startFollow={startFollow}
          rows={rows}
          showActions={allowPayment || allowFollow}
          allowPayment={allowPayment}
          allowFollow={allowFollow}
          panel={panel}
          selectedId={selected?.appointmentId}
          onSelect={(row) => setChosen(row.appointmentId)}
        />
      </section>
      {selected && (
        <aside className="self-start overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
          <header className="border-b border-line bg-surface-2 px-4 py-3 font-bold">
            {ui.followDetails}
          </header>
          <div className="space-y-4 p-4 text-sm">
            <div>
              <strong>
                {selected.customerFirstName} {selected.customerLastName}
              </strong>
              <p className="mt-1 text-ink-3">
                {selected.serviceName} {selected.doctorName && '· ' + selected.doctorName}
              </p>
            </div>
            <p className="text-ink-2">
              {selected.customerMobile} · {selected.lastFollowerName || '—'}
            </p>
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-brand-50 p-3">
              <div>
                <dt>{board.openingBalance}</dt>
                <dd className="font-bold">{formatMoney(selected.balance)}</dd>
              </div>
              <div>
                <dt>{board.dueDate}</dt>
                <dd>{toPersianDigits(selected.dueLocalDate)}</dd>
              </div>
              <div>
                <dt>{ui.promise}</dt>
                <dd>{toPersianDigits(selected.lastPromiseDate || '—')}</dd>
              </div>
              <div>
                <dt>{board.nextFollow}</dt>
                <dd>{date(selected.nextContactAt)}</dd>
              </div>
            </dl>
            <section>
              <h3 className="mb-2 font-bold">{board.collectionHistory}</h3>
              {history[selected.appointmentId]?.length ? (
                <ul className="space-y-2">
                  {history[selected.appointmentId]!.map((item) => (
                    <li className="rounded-lg border border-line p-3" key={item.key}>
                      <span className="text-xs text-ink-3">
                        {item.author} · {date(item.at)}
                      </span>
                      <p className="mt-1 whitespace-pre-wrap">{item.note || '—'}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-3">{board.noRelated}</p>
              )}
            </section>
            {chosen && (
              <Button
                type="button"
                size="small"
                variant="ghost"
                onClick={() => setChosen(undefined)}
              >
                {board.back}
              </Button>
            )}
          </div>
        </aside>
      )}
    </div>
  )
}
