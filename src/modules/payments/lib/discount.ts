/**
 * The discount guard — DoD 5 and immutable rule 7.
 *
 * `04-roles-permissions.md` §4's toggle 3 is not a permission: it says how much
 * authority a person has *inside* the payment page, and `can()` deliberately does not
 * read it. This file is where every payment path asks it, and the answer is two checks,
 * both about the **secretary** — the toggle is «منشی بتواند تخفیف بدهد» and the ceiling
 * is «سقف تخفیف منشی»:
 *
 * - **The toggle off refuses a secretary's discount, whatever its size.**
 * - **The ceiling bounds a secretary's discount.** NULL is no ceiling set, which for a
 *   secretary is no discount at all, and zero is the same answer (§4: "setting the
 *   ceiling to zero is the same as turning the toggle off").
 *
 * A manager is bound by neither: the two are the authority the manager hands the desk,
 * not a rule the manager works under, and a switch named for the secretary that locked
 * the manager out of a discount would be a switch nobody could explain. A doctor is not
 * bound either — a doctor records a payment only when a manager has granted
 * `record_payment` by hand, and §4 names no ceiling for them.
 *
 * ## The two units, and why the comparison multiplies
 *
 * A discount is money, and money is Rial (`03-data-model.md` §3): every payment path
 * hands this guard a Rial `bigint`. The ceiling is the one amount in the product that
 * is **not** stored in Rial. The settings field is labelled «سقف تخفیف منشی (تومان)»,
 * the action stores the digits the manager typed unconverted
 * (`_settings/actions.ts`'s `moneyOrNone`), and the page shows the stored digits back
 * unconverted — so `TenantSettings.secretaryDiscountCap` holds **Toman**. The guard
 * converts the ceiling to Rial before comparing; compared as stored, a ceiling of
 * ۵۰۰٬۰۰۰ تومان would refuse every discount above ۵۰٬۰۰۰ تومان.
 *
 * A discount that fails either check throws, and the receipt is never written — the
 * guard runs before the row, not after it.
 */

import { RIAL_PER_TOMAN, Role } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { DomainError } from '@/core/types'

import { readPaymentSettings, type PaymentSettings } from './settings'

/**
 * Refuses a discount the tenant does not allow the caller, and names why.
 *
 * @throws DomainError — `payment.discountRefused` when a secretary discounts with
 *   toggle 3 off; `payment.discountAboveCap` when a secretary passes the ceiling, or
 *   discounts on a clinic that has set none.
 */
export function assertDiscountAllowed(args: {
  readonly settings: PaymentSettings
  /** The person recording the receipt, whose role both checks read. */
  readonly role: Role
  /** The discount, in Rial. */
  readonly amount: bigint
}): void {
  if (args.amount <= 0n) return
  if (args.role !== Role.Secretary) return

  if (!args.settings.discountAllowed) {
    throw new DomainError('Discount recording by the secretary is disabled for this tenant', {
      messageKey: 'payment.discountRefused',
    })
  }

  // The ceiling is stored in Toman and the discount is Rial — see the file comment.
  const capToman = args.settings.secretaryDiscountCap
  const capRial = capToman === null ? null : capToman * RIAL_PER_TOMAN
  if (capRial === null || args.amount > capRial) {
    throw new DomainError(
      `Discount of ${args.amount} Rial exceeds the secretary ceiling of ` +
        `${capRial === null ? 'unset' : `${capRial} Rial`}`,
      { messageKey: 'payment.discountAboveCap' },
    )
  }
}

/**
 * The same guard for a caller that holds a transaction and not the settings — the
 * Server Actions that write a receipt beside the module's own `recordPayment`.
 *
 * Reads the tenant's row inside the caller's transaction, so the toggle the guard saw
 * is the toggle the row was written under. A payment with no discount reads nothing.
 *
 * @throws DomainError — as `assertDiscountAllowed`.
 */
export async function requireDiscountAllowed(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  /** The discount, in Rial. */
  readonly amount: bigint
}): Promise<void> {
  if (args.amount <= 0n) return

  const settings = await readPaymentSettings(args.tx, args.ctx.tenantId)
  assertDiscountAllowed({ settings, role: args.ctx.role, amount: args.amount })
}
