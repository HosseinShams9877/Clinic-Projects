import {
  addLocalMonths,
  asLocalDate,
  fromClockParts,
  fromUtcInstant,
  isValidLocalDate,
  toUtcInstant,
} from '@/core/localization'

export type PlanRecord = {
  amount: bigint
  paidAmount: bigint
  totalPlanAmount: bigint | null
  totalPlanCount: number | null
  intervalMonths: number | null
  dueAt: Date
  note: string | null
}

type Terms = { amount: string; date: string }
type Cursor = { index: number; startPaid: string; terms: Record<string, Terms> }
const tag = 'FINANCE_SCHEDULE_V1:'
const midnight = fromClockParts({ hour: 0, minute: 0 })
const min = (a: bigint, b: bigint) => (a < b ? a : b)

function cursor(row: PlanRecord): Cursor {
  const stored = row.note?.split('\n').find((line) => line.startsWith(tag))
  if (stored) {
    try {
      const parsed = JSON.parse(stored.slice(tag.length)) as Cursor
      if (
        Number.isSafeInteger(parsed.index) &&
        parsed.index >= 0 &&
        /^\d+$/.test(parsed.startPaid) &&
        BigInt(parsed.startPaid) <= row.paidAmount &&
        parsed.terms &&
        typeof parsed.terms === 'object'
      )
        return parsed
    } catch {
      // Older or manually imported notes can be projected from the base plan.
    }
  }
  const unit = row.amount > 0n ? row.amount : 1n
  const index = Math.min(Number(row.paidAmount / unit), Math.max(0, (row.totalPlanCount ?? 1) - 1))
  const date = row.note?.match(/OVERRIDE:(\d{4}-\d{2}-\d{2})/)?.[1]
  const amount = row.note?.match(/OVERRIDE_AMOUNT:(\d+)/)?.[1]
  const terms =
    row.paidAmount === 0n && date && isValidLocalDate(date) && amount && BigInt(amount) > 0n
      ? { [index]: { date, amount } }
      : {}
  return { index, startPaid: String(BigInt(index) * unit), terms }
}

export function stripScheduleState(note: string | null) {
  return (
    note
      ?.split('\n')
      .filter((line) => !line.startsWith(tag))
      .join('\n')
      .trim() || null
  )
}
function saveCursor(note: string | null, state: Cursor) {
  const clean = stripScheduleState(note)
    ?.replace(/OVERRIDE:\d{4}-\d{2}-\d{2}|OVERRIDE_AMOUNT:\d+/g, '')
    .trim()
  return [clean, tag + JSON.stringify(state)].filter(Boolean).join('\n')
}

export function installmentSchedule(row: PlanRecord, offset?: number) {
  const total = row.totalPlanAmount ?? row.amount
  const state = cursor(row)
  const start = BigInt(state.startPaid)
  let outstanding = total - row.paidAmount
  let priorPayment = row.paidAmount - start
  const base = fromUtcInstant(row.dueAt, offset).localDate
  // An edited stage can shorten or extend the schedule. Each later date is based on the original plan.
  const rows = []
  for (let index = state.index; outstanding > 0n && index < state.index + 120; index++) {
    const terms = state.terms[index]
    const nominal = terms && /^\d+$/.test(terms.amount) ? BigInt(terms.amount) : row.amount
    const available = nominal - priorPayment
    const final = index >= Math.max(0, (row.totalPlanCount ?? 1) - 1) && !terms
    const amount = final || available <= 0n ? outstanding : min(outstanding, available)
    const day =
      terms && isValidLocalDate(terms.date)
        ? asLocalDate(terms.date)
        : addLocalMonths(base, index * (row.intervalMonths ?? 1))
    rows.push({
      index,
      day,
      dueAt: toUtcInstant(day, midnight, offset),
      amount,
      maxAmount: outstanding,
    })
    outstanding -= amount
    priorPayment = 0n
  }
  return rows
}

export function editInstallmentStage(
  row: PlanRecord,
  index: number,
  amount: bigint,
  date: string,
  offset?: number,
) {
  const stage = installmentSchedule(row, offset).find((item) => item.index === index)
  if (!stage || amount <= 0n || amount > stage.maxAmount || !isValidLocalDate(date)) return null
  const state = cursor(row)
  const paidInStage = index === state.index ? row.paidAmount - BigInt(state.startPaid) : 0n
  state.terms[index] = { amount: String(amount + paidInStage), date }
  return saveCursor(row.note, state)
}

export function advanceInstallmentSchedule(row: PlanRecord, nextPaid: bigint, offset?: number) {
  const state = cursor(row)
  let payment = nextPaid - row.paidAmount
  let consumed = 0n
  for (const stage of installmentSchedule(row, offset)) {
    if (payment < stage.amount) break
    payment -= stage.amount
    consumed += stage.amount
    delete state.terms[stage.index]
    state.index = stage.index + 1
    state.startPaid = String(row.paidAmount + consumed)
  }
  return saveCursor(row.note, state)
}
