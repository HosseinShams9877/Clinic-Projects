/**
 * Toggle 8 — «ساخت خودکار لید از فرم سایت» — as the rule the site's form keeps.
 *
 * The site's consultation form has one effect: a lead in the desk's cartable. A
 * clinic that switches the toggle off has said it does not want those leads, and a
 * form that still took a visitor's name and number would then be a form nobody reads.
 * So off means closed: the page shows the clinic's phone in the form's place, and the
 * write refuses, because a hidden form is not what stops a request written by hand.
 *
 * The default is on, the specification's own, so a tenant with no settings row keeps
 * the form it has always had.
 */

import type { TransactionClient } from '@/core/db/scope'
import { TOGGLE_DEFAULTS, Toggle } from '@/modules/roles-permissions'

/** Whether the clinic takes consultation requests through its site. */
export async function siteFormOpen(tx: TransactionClient, tenantId: string): Promise<boolean> {
  const fallback = TOGGLE_DEFAULTS[Toggle.AutoLeadFromSiteForm]
  const row = await tx.tenantSettings.findUnique({
    where: { tenantId },
    select: { toggles: true },
  })
  if (row === null || row.toggles === null) return fallback

  try {
    const parsed: unknown = JSON.parse(row.toggles) as unknown
    if (parsed === null || typeof parsed !== 'object') return fallback
    const value: unknown = (parsed as Record<string, unknown>)[Toggle.AutoLeadFromSiteForm]
    return typeof value === 'boolean' ? value : fallback
  } catch {
    return fallback
  }
}
