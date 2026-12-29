/**
 * When an installment stage counts as overdue on a customer's profile.
 *
 * The three profile pages (manager, desk, doctor) each drew a stage red the moment
 * its due date passed, while the debts list waited for the clinic's «مهلت پرداخت
 * بدهی» — the grace days of the «نوبتدهی» settings tab. One customer could be
 * "overdue" on their profile and "not yet due" on the debts list on the same day.
 *
 * This is the debts module's own rule (`effectiveDueInstant`), applied to a stage:
 *
 * - A stage on its **standard** due date is overdue once the due date **plus the
 *   grace days** has passed.
 * - A stage whose due date the desk **moved by hand** is a promise the customer made,
 *   and a promise carries no grace: it is overdue once that date has passed.
 */

import { effectiveDueInstant } from '@/modules/debts'

/** The instant from which a stage is overdue. */
export function installmentOverdueFrom(args: {
  /** The stage's due date before any manual edit. */
  readonly standardDueAt: Date
  /** The due date the table shows — the manual edit when there is one. */
  readonly shownDueAt: Date
  /** The clinic's grace period in days; `0` is no grace. */
  readonly graceDays: number
}): Date {
  const movedByHand = args.shownDueAt.getTime() !== args.standardDueAt.getTime()
  return effectiveDueInstant({
    scheduledAt: args.standardDueAt,
    override: movedByHand ? args.shownDueAt : null,
    graceDays: args.graceDays,
  })
}

/** Whether the stage's due date — grace included — is behind `now`. */
export function isPastDueWithGrace(args: {
  readonly standardDueAt: Date
  readonly shownDueAt: Date
  readonly graceDays: number
  readonly now: Date
}): boolean {
  return installmentOverdueFrom(args).getTime() < args.now.getTime()
}
