'use client'

import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { useState, useTransition } from 'react'
import { QuickDetails } from '../_customers/quick-details'
import { formatMoney, dateToLocalDate } from '@/core/localization'
import { ui } from '../_panel-view/catalog'
import { ADMIN_INSTALLMENTS } from '@/app/catalog'
import { Icon } from '@/core/components/icons'
import { InstallmentPaymentDialog } from '@/app/admin/installments/_components/InstallmentPaymentDialog'
import { EditInstallmentDialog } from '@/app/_payments/EditInstallmentDialog'
import type { installmentSchedule } from '@/modules/payments'
import { deleteInstallmentAction } from '@/app/_debts/actions'
import { useRouter } from 'next/navigation'

import { FollowUpDialog as AdminFollowUpDialog } from '@/app/admin/debts/_components/FollowUpDialog'
import { FollowUpDialog as ReceptionFollowUpDialog } from '@/app/reception/debts/_components/FollowUpDialog'

export interface InstallmentRow {
  readonly id: string
  readonly sequence: number
  readonly amount: bigint
  readonly paidAmount: bigint
  readonly dueAt: Date
  readonly stages: ReturnType<typeof installmentSchedule>
  readonly type: string
  readonly method: string
  readonly doctorId: string
  readonly day: string
  readonly appointmentId: string
  readonly totalPlanAmount: bigint | null
  readonly totalPlanCount: number | null
  readonly intervalMonths: number | null
  readonly appointment: {
    readonly customer: {
      readonly id?: string
      readonly firstName: string
      readonly lastName: string | null
      readonly mobile: string
    } | null
    readonly doctor: { readonly firstName: string; readonly lastName: string | null } | null
    readonly service: { readonly name: string } | null
  }
}

export function PlanActions({
  row,
  allowPayment,
  allowFollow,
  panel,
}: {
  row: InstallmentRow
  allowPayment: boolean
  allowFollow: boolean
  panel: 'admin' | 'reception' | 'doctor'
}) {
  const router = useRouter()
  const customer = row.appointment.customer
  const customerName = [customer?.firstName, customer?.lastName].filter(Boolean).join(' ')
  const stages = row.stages
  const stage = stages[0]
  const due = stage?.dueAt ?? row.dueAt
  const perInstallmentAmount = stage?.amount ?? 0n
  const remainingForAppointment = (row.totalPlanAmount ?? row.amount) - row.paidAmount
  const [selectedInstallment, setSelectedInstallment] = useState<InstallmentRow | null>(null)
  const [followUpRow, setFollowUpRow] = useState<InstallmentRow | null>(null)
  const [isPending, startTransition] = useTransition()

  const FollowUpDialog = panel === 'reception' ? ReceptionFollowUpDialog : AdminFollowUpDialog

  const handleDelete = (id: string) => {
    if (!confirm(ADMIN_INSTALLMENTS.confirmRemoval)) return
    startTransition(async () => {
      const res = await deleteInstallmentAction(panel, id)
      if (res.ok) {
        router.refresh()
      } else {
        alert(res.message)
      }
    })
  }

  return (
    <>
      {(!stage || (!allowPayment && !allowFollow)) && (
        <QuickDetails title={customerName}>
          <p>
            {panelCopy.documentTotal} {formatMoney(row.totalPlanAmount ?? row.amount)}
          </p>
          <p>
            {panelCopy.alreadyPaid} {formatMoney(row.paidAmount)}
          </p>
          <p>
            {panelCopy.account} {formatMoney(remainingForAppointment)}
          </p>
        </QuickDetails>
      )}
      {stage && (
        <div className="flex items-center gap-1">
          {allowPayment && (
            <button
              type="button"
              className="v26-primary"
              onClick={() => setSelectedInstallment(row)}
            >
              {ui.receive}
            </button>
          )}
          {allowFollow && (
            <button type="button" className="v26-link" onClick={() => setFollowUpRow(row)}>
              {ui.follow}
            </button>
          )}
          {allowPayment && (
            <>
              <EditInstallmentDialog
                installmentId={row.id}
                appointmentId={row.appointmentId}
                customerId={customer?.id || ''}
                customerName={customerName}
                remainingAmount={remainingForAppointment}
                sequence={row.sequence}
                currentDueDate={stage?.day ?? dateToLocalDate(due)}
                currentAmount={perInstallmentAmount}
                panel={panel}
                stages={stages}
                expectedPaid={String(row.paidAmount)}
              />

              <button
                type="button"
                onClick={() => handleDelete(row.id)}
                disabled={isPending}
                className="grid size-7 place-items-center rounded-lg border border-line-2 text-ink-3 hover:bg-danger-bg hover:text-danger hover:border-danger transition-colors disabled:opacity-50"
                title={ADMIN_INSTALLMENTS.removeRow}
              >
                <Icon name="remove" size="compact" />
              </button>
            </>
          )}
        </div>
      )}
      {selectedInstallment && (
        <InstallmentPaymentDialog
          isOpen={!!selectedInstallment}
          onClose={() => setSelectedInstallment(null)}
          installmentId={selectedInstallment.id}
          panel={panel}
          customerName={`${selectedInstallment.appointment.customer?.firstName || ''} ${selectedInstallment.appointment.customer?.lastName || ''}`.trim()}
          amountDue={selectedInstallment.stages[0]?.amount ?? 0n}
          maxTotalRemaining={
            (selectedInstallment.totalPlanAmount ?? selectedInstallment.amount) -
            selectedInstallment.paidAmount
          }
          stageIndex={selectedInstallment.stages[0]?.index}
          expectedPaid={String(selectedInstallment.paidAmount)}
          onSuccess={() => {
            setSelectedInstallment(null)
          }}
        />
      )}

      {followUpRow && (
        <FollowUpDialog
          isOpen={true}
          onClose={() => setFollowUpRow(null)}
          appointmentId={followUpRow.appointmentId}
          customerName={`${followUpRow.appointment.customer?.firstName || ''} ${followUpRow.appointment.customer?.lastName || ''}`.trim()}
          amountDue={followUpRow.amount.toString()}
          panel={panel}
          onSuccess={() => {
            setFollowUpRow(null)
            window.location.reload()
          }}
        />
      )}
    </>
  )
}
