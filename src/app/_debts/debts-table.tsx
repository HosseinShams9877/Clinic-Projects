'use client'

import { Button } from '@/core/components/button'
import { board } from '@/app/_operation-views/catalog'
import { useState } from 'react'
import { formatMoney, formatPhone, toPersianDigits } from '@/core/localization'
import { cx } from '@/core/lib'
import { ui } from '../_panel-view/catalog'
import type { DebtRow } from '@/modules/debts'
import { PaymentDialog } from '@/app/admin/debts/_components/PaymentDialog'
import { FollowUpDialog } from '@/app/admin/debts/_components/FollowUpDialog'

export function DebtsTable({
  rows,
  showActions,
  allowPayment = showActions,
  allowFollow = showActions,
  startFollow,
  panel,

  onSelect,
  selectedId,
}: {
  rows: readonly DebtRow[]
  showActions: boolean
  allowPayment?: boolean
  allowFollow?: boolean
  startFollow?: boolean
  panel: 'admin' | 'reception' | 'doctor'
  onSelect?: (row: DebtRow) => void
  selectedId?: string
  today?: string
}) {
  const [selectedPaymentRow, setSelectedPaymentRow] = useState<DebtRow | null>(null)
  const [selectedFollowUpRow, setSelectedFollowUpRow] = useState<DebtRow | null>(
    startFollow && allowFollow ? (rows[0] ?? null) : null,
  )

  return (
    <>
      <div className="overflow-x-auto px-3">
        <table className="v26-table">
          <thead>
            <tr>
              {[ui.patientService, ui.account, ui.due, ui.status, ui.owner, ui.action].map(
                (text) => (
                  <th key={text}>{text}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.appointmentId}
                className={cx(selectedId === row.appointmentId && 'bg-brand-50')}
              >
                <td>
                  <button className="text-start font-bold" onClick={() => onSelect?.(row)}>
                    {row.customerFirstName} {row.customerLastName}
                  </button>
                  <small>
                    {row.serviceName} · {row.doctorName}
                  </small>
                  <small dir="ltr">{formatPhone(row.customerMobile)}</small>
                </td>
                <td>
                  {formatMoney(row.balance)}
                  {row.totalInstallments > 0 && (
                    <small>
                      {toPersianDigits(row.paidInstallments)} /{' '}
                      {toPersianDigits(row.totalInstallments)}
                    </small>
                  )}
                </td>
                <td>{toPersianDigits(row.dueLocalDate)}</td>
                <td>
                  <span
                    className={
                      row.daysOverdue > 0
                        ? 'v26-badge bg-danger-bg text-danger'
                        : 'v26-badge bg-warn-bg text-warn'
                    }
                  >
                    {row.daysOverdue > 0 ? ui.late : ui.pending}
                  </span>
                  <small>{row.lastActionResult}</small>
                </td>
                <td>{row.lastFollowerName || '—'}</td>
                <td>
                  <div className="flex gap-1 items-center">
                    {onSelect && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="small"
                        aria-pressed={selectedId === row.appointmentId}
                        onClick={() => onSelect(row)}
                      >
                        {board.details}
                      </Button>
                    )}
                    {showActions && allowFollow && (
                      <button className="v26-link" onClick={() => setSelectedFollowUpRow(row)}>
                        {ui.follow}
                      </button>
                    )}
                    {showActions && allowPayment && (
                      <button className="v26-primary" onClick={() => setSelectedPaymentRow(row)}>
                        {ui.pay}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6}>{ui.noRows}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {selectedPaymentRow && showActions && (
        <PaymentDialog
          isOpen={!!selectedPaymentRow}
          onClose={() => setSelectedPaymentRow(null)}
          customerId={selectedPaymentRow.customerId}
          appointmentId={selectedPaymentRow.appointmentId}
          customerName={`${selectedPaymentRow.customerFirstName} ${selectedPaymentRow.customerLastName ?? ''}`.trim()}
          amountDue={
            selectedPaymentRow.installmentAmount > 0n
              ? selectedPaymentRow.installmentAmount
              : selectedPaymentRow.balance
          }
          installmentId={selectedPaymentRow.installmentId}
          totalAmountDue={selectedPaymentRow.balance}
          remainingAmount={selectedPaymentRow.balance}
          panel={panel}
          onSuccess={() => setSelectedPaymentRow(null)}
        />
      )}

      {selectedFollowUpRow && showActions && (
        <FollowUpDialog
          isOpen={!!selectedFollowUpRow}
          onClose={() => setSelectedFollowUpRow(null)}
          appointmentId={selectedFollowUpRow.appointmentId}
          customerName={`${selectedFollowUpRow.customerFirstName} ${selectedFollowUpRow.customerLastName ?? ''}`.trim()}
          amountDue={selectedFollowUpRow.balance}
          panel={panel}
          onSuccess={() => setSelectedFollowUpRow(null)}
        />
      )}
    </>
  )
}
