// src/modules/debts/index.ts

/**
 * The `debts` module's complete public surface.
 */

export type { DebtBuckets, DebtRow, DebtsMessageKey, DebtsModule, LastFollowUp } from './types'

export { DEBT_BUCKET_LABELS, DEBT_BUCKET_ORDER, MESSAGES } from './catalog'

export {
  clinicDebts,
  contactList,
  customerDebts,
  doctorDebts,
  customerDebtFollowUps, // 👈 اضافه شد
} from './lib/queries'

export {
  assertMayMoveDueDate,
  getFollowUpsForAppointment,
  recordFollowUp,
  rescheduleDueDate,
} from './lib/follow-up'

export { bucketOf, daysOverdueOf, effectiveDueInstant } from './lib/buckets'

export { DEFAULT_DEBT_SETTINGS, readDebtSettings, type DebtSettings } from './lib/settings'
