/**
 * The discount guard — toggle 3 and «سقف تخفیف منشی», in the units each is held in.
 *
 * `10-testing-strategy.md` §5.1:
 *
 * | # | Toggle | On | Off |
 * |---|---|---|---|
 * | 3 | Secretary gives discount | Succeeds up to the cap | Refused |
 * | 3b | Discount **above** the cap | Refused in both states | Refused |
 *
 * The ceiling is the one stored amount that is **Toman**: the settings field is
 * labelled «(تومان)» and stores the typed digits as they are. Every discount is Rial.
 * The cases therefore write both numbers out — a ceiling of ۵۰۰٬۰۰۰ تومان is
 * `500_000n` in the settings row and bounds a discount of `5_000_000n` Rial — because
 * the bug this guards against is comparing the two as if they were one unit, which
 * would make the ceiling ten times too strict and refuse a ۱۰۰٬۰۰۰ تومان discount
 * under a ۵۰۰٬۰۰۰ تومان ceiling.
 *
 * Pure: the guard takes the settings it is given. `_debts/permissions.test.ts` drives
 * the same rule through the Server Actions against a real settings row.
 */

import { describe, expect, it } from 'vitest'

import { RIAL_PER_TOMAN, Role } from '@/core/constants'

import { assertDiscountAllowed } from '../lib/discount'
import { DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from '../lib/settings'

/** «سقف تخفیف منشی» as the manager types it: ۵۰۰٬۰۰۰ تومان, stored as the digits. */
const CAP_TOMAN = 500_000n
/** The same ceiling in the unit a discount is in: ۵٬۰۰۰٬۰۰۰ ریال. */
const CAP_RIAL = 5_000_000n

function settings(patch: Partial<PaymentSettings> = {}): PaymentSettings {
  return { ...DEFAULT_PAYMENT_SETTINGS, secretaryDiscountCap: CAP_TOMAN, ...patch }
}

function attempt(role: Role, amountRial: bigint, patch: Partial<PaymentSettings> = {}) {
  return () => assertDiscountAllowed({ settings: settings(patch), role, amount: amountRial })
}

describe('the two units', () => {
  it('states the conversion the cases rely on', () => {
    expect(RIAL_PER_TOMAN).toBe(10n)
    expect(CAP_TOMAN * RIAL_PER_TOMAN).toBe(CAP_RIAL)
  })
})

describe('toggle 3 on — a secretary discounts up to the ceiling', () => {
  it('allows ۱۰۰٬۰۰۰ تومان (۱٬۰۰۰٬۰۰۰ ریال) under a ۵۰۰٬۰۰۰ تومان ceiling', () => {
    // 1_000_000 Rial is *more* than the stored number 500_000 — compared unit against
    // unit it is a fifth of the ceiling, and it passes.
    expect(attempt(Role.Secretary, 1_000_000n)).not.toThrow()
  })

  it('allows a discount of exactly the ceiling: ۵۰۰٬۰۰۰ تومان is ۵٬۰۰۰٬۰۰۰ ریال', () => {
    expect(attempt(Role.Secretary, CAP_RIAL)).not.toThrow()
  })

  it('refuses one Toman above the ceiling', () => {
    expect(attempt(Role.Secretary, CAP_RIAL + 10n)).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountAboveCap' }),
    )
  })

  it('refuses ۶۰۰٬۰۰۰ تومان (۶٬۰۰۰٬۰۰۰ ریال)', () => {
    expect(attempt(Role.Secretary, 6_000_000n)).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountAboveCap' }),
    )
  })

  it('refuses any discount when no ceiling is set — NULL is no discount for a secretary', () => {
    expect(attempt(Role.Secretary, 10n, { secretaryDiscountCap: null })).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountAboveCap' }),
    )
  })

  it('refuses any discount when the ceiling is zero, which §4 calls the same as the toggle off', () => {
    expect(attempt(Role.Secretary, 10n, { secretaryDiscountCap: 0n })).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountAboveCap' }),
    )
  })

  it('is on by default', () => {
    expect(DEFAULT_PAYMENT_SETTINGS.discountAllowed).toBe(true)
  })
})

describe('toggle 3 off — a secretary does not discount', () => {
  it('refuses a discount well inside the ceiling', () => {
    expect(attempt(Role.Secretary, 1_000_000n, { discountAllowed: false })).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountRefused' }),
    )
  })

  it('refuses a discount above the ceiling too, naming the toggle first', () => {
    expect(attempt(Role.Secretary, 6_000_000n, { discountAllowed: false })).toThrowError(
      expect.objectContaining({ messageKey: 'payment.discountRefused' }),
    )
  })
})

describe('who the toggle and the ceiling bind', () => {
  it('does not bind the manager: toggle off, no ceiling, any amount', () => {
    expect(
      attempt(Role.Manager, 50_000_000n, { discountAllowed: false, secretaryDiscountCap: null }),
    ).not.toThrow()
  })

  it('does not bind the manager by the secretary ceiling when the toggle is on', () => {
    expect(attempt(Role.Manager, CAP_RIAL * 4n)).not.toThrow()
  })

  it('does not bind a doctor, who records a payment only by a manager’s own grant', () => {
    expect(attempt(Role.Doctor, CAP_RIAL * 4n, { discountAllowed: false })).not.toThrow()
  })
})

describe('a payment with no discount', () => {
  it.each([Role.Manager, Role.Doctor, Role.Secretary])('is never refused — %s', (role) => {
    expect(attempt(role, 0n, { discountAllowed: false, secretaryDiscountCap: null })).not.toThrow()
  })
})
