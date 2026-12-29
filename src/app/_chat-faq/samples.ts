/**
 * Stores the catalog's starting questions for one clinic.
 *
 * The panel's «افزودن پرسش‌های نمونه» and the chat box's own seed
 * (`prisma/seed-chatbox.ts`) both come here, so a question stored by one is never
 * stored twice by the other: a sample the clinic already holds, under any status,
 * is left exactly as it is.
 */

import type { TransactionClient } from '@/core/db/scope'

import { samples } from './catalog'
import { FaqStatus, check } from './rules'

/** The part of a client this needs: a transaction's, or the seed's own client. */
export type FaqStore = Pick<TransactionClient, 'chatFaq'>

export interface SampleAuthor {
  /** Who is adding them; `null` for the seed. */
  readonly userId: string | null
  /** Whether they go live at once, or wait for a manager. */
  readonly publish: boolean
  readonly now: Date
}

/** Adds every sample the clinic does not hold yet, and returns how many it added. */
export async function storeSamples(
  store: FaqStore,
  tenantId: string,
  author: SampleAuthor,
): Promise<number> {
  let added = 0
  for (const sample of samples) {
    const draft = check({ ...sample, alternates: sample.alternates.join('\n') })
    if (typeof draft === 'string') continue
    const twin = await store.chatFaq.findFirst({
      where: { tenantId, searchText: draft.searchText },
      select: { id: true },
    })
    if (twin !== null) continue
    await store.chatFaq.create({
      data: {
        tenantId,
        ...draft,
        createdById: author.userId,
        ...(author.publish
          ? { status: FaqStatus.Published, reviewedById: author.userId, reviewedAt: author.now }
          : { status: FaqStatus.Pending }),
      },
    })
    added += 1
  }
  return added
}
