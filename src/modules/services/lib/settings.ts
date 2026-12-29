/**
 * The one tenant setting the catalogue's writes read — toggle 5.
 *
 * `04-roles-permissions.md` §4: «منشی بتواند قیمت خدمت را تغییر دهد», off by default
 * with the specification's own reason — «توصیه نمی‌شود — قیمت باید یکدست بماند». The
 * matrix decides who reaches the catalogue (`manage_services`); the toggle decides
 * whether a secretary who does reach it may set what a service costs.
 *
 * The value is the tenant's own row, read at the moment a write asks, and the default
 * is `TOGGLE_DEFAULTS` — the same constant `roles-permissions` owns — so a clinic that
 * has never opened settings gets the documented answer and not a second copy of it.
 */

import type { TransactionClient } from '@/core/db/scope'
import { TOGGLE_DEFAULTS, Toggle } from '@/modules/roles-permissions'

/** Toggle 5 off the tenant's row, or its documented default when the row cannot answer. */
export async function secretaryMayEditPrice(
  tx: TransactionClient,
  tenantId: string,
): Promise<boolean> {
  const fallback = TOGGLE_DEFAULTS[Toggle.SecretaryEditPrice]
  const row = await tx.tenantSettings.findUnique({
    where: { tenantId },
    select: { toggles: true },
  })
  if (row === null || row.toggles === null) return fallback

  try {
    const parsed: unknown = JSON.parse(row.toggles) as unknown
    if (parsed === null || typeof parsed !== 'object') return fallback
    const value: unknown = (parsed as Record<string, unknown>)[Toggle.SecretaryEditPrice]
    return typeof value === 'boolean' ? value : fallback
  } catch {
    return fallback
  }
}
