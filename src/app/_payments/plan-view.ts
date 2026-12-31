import type { TransactionClient } from '@/core/db'
import type { PanelSession } from '../_shell/session'
import { can } from '@/modules/roles-permissions'
import {
  readInstallmentHistory,
  installmentSchedule,
  PAYMENT_METHOD_LABELS,
} from '@/modules/payments'
import { readDebtSettings } from '@/modules/debts'
import { fromUtcInstant } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import { ledgerText } from '../_operations/catalog'
import type { Staff } from '../_operations/catalog'

export async function planView(
  tx: TransactionClient,
  session: PanelSession,
  panel: Staff,
  scope?: string,
) {
  const { tenantId, permissions } = session
  const [history, settings] = await Promise.all([
    readInstallmentHistory(
      tx,
      tenantId,
      panel === 'doctor' ? permissions.userId : undefined,
      permissions.clinicId ?? scope,
    ),
    readDebtSettings(tx, tenantId),
  ])
  const day = (value: Date) => fromUtcInstant(value, settings.utcOffsetMinutes).localDate
  const today = day(realClock())
  let receipts = 0n
  const plans = history.map(({ note, payments, ...plan }) => {
    const stages = installmentSchedule({ ...plan, note }, settings.utcOffsetMinutes)
    for (const payment of payments)
      if (day(payment.paidAt).slice(0, 7) === today.slice(0, 7)) receipts += payment.amount
    const method = payments.toSorted((a, b) => b.paidAt.getTime() - a.paidAt.getTime())[0]?.method
    return {
      ...plan,
      stages,
      day: stages[0]?.day ?? day(plan.dueAt),
      doctorId: plan.appointment.doctorId,
      method:
        plan.type === 'CHEQUE'
          ? ledgerText.cheque
          : method
            ? (PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS] ?? method)
            : '',
    }
  })
  return {
    plans,
    today,
    receipts,
    panel,
    allowFollow: can(permissions, 'follow_up_debt'),
    allowPayment: can(permissions, 'record_payment'),
  }
}
export type PlanView = Awaited<ReturnType<typeof planView>>
