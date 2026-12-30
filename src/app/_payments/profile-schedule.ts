import { installmentSchedule, stripScheduleState, type PlanRecord } from '@/modules/payments'
import type { InstallmentRow } from '@/app/_customers/payments-tab'

type ProfilePlan = PlanRecord & {
  id: string
  appointmentId: string
  sequence: number
  type: string
  payments?: readonly { paidAt: Date; method: string }[]
}

export function projectProfileSchedule(
  inst: ProfilePlan,
  now: Date,
  offset?: number,
): InstallmentRow {
  const stages = installmentSchedule(inst, offset)
  const current = stages[0]
  const payment = inst.payments?.[0]
  return {
    id: inst.id,
    appointmentId: inst.appointmentId,
    sequence: inst.sequence,
    amount: current?.amount ?? inst.amount,
    totalPlanAmount: inst.totalPlanAmount ?? inst.amount,
    dueAt: current?.dueAt ?? inst.dueAt,
    note: stripScheduleState(inst.note),
    type: inst.type,
    status: !current ? 'PAID' : current.dueAt < now ? 'OVERDUE' : 'PENDING',
    paidAmount: inst.paidAmount,
    paidAt: payment?.paidAt ?? null,
    paymentMethod: payment?.method ?? null,
    stages,
  }
}
