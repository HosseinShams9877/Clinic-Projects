/** Records campaign decisions before the worker attempts delivery. */

import type { Channel } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'

import type { MessageSendRow } from '../types'
import { recordCampaignRow, campaignSendRecorded } from './ledger'

/** Why a campaign send was held back — the four the ledger records for a campaign. */
export type CampaignSuppressedReason =
  | 'NO_CONSENT'
  | 'DUPLICATE_WINDOW'
  | 'DAILY_CAP'
  | 'SEND_WINDOW'

/** Queues one approved campaign message for the worker. */
export async function sendCampaignMessage(args: {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly customerId: string
  readonly campaignId: string
  readonly channel: Channel
  readonly renderedText: string
  readonly now: Date
}): Promise<MessageSendRow> {
  return recordCampaignRow({
    tx: args.tx,
    tenantId: args.tenantId,
    customerId: args.customerId,
    campaignId: args.campaignId,
    channel: args.channel,
    renderedText: args.renderedText,
    status: 'QUEUED',
    suppressedReason: null,
    now: args.now,
  })
}

/**
 * Records a campaign send the rules refused, with the reason the ledger keeps.
 *
 * `03` §7.6: the row rather than the send is the unit of record, so a message the
 * customer never consented to exists in the ledger as `SUPPRESSED` — the decision is
 * auditable, and the customer record shows the clinic tried and names why it did not
 * arrive.
 */
export async function recordCampaignSuppression(args: {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly customerId: string
  readonly campaignId: string
  readonly channel: Channel
  readonly renderedText: string
  readonly reason: CampaignSuppressedReason
  readonly now: Date
}): Promise<MessageSendRow> {
  return recordCampaignRow({
    tx: args.tx,
    tenantId: args.tenantId,
    customerId: args.customerId,
    campaignId: args.campaignId,
    channel: args.channel,
    renderedText: args.renderedText,
    status: 'SUPPRESSED',
    suppressedReason: args.reason,
    now: args.now,
  })
}

/**
 * Whether this campaign already recorded a send for this customer — the dispatch's
 * idempotency read, across every status, scoped to one period.
 *
 * A suppressed row is still a decision that was made, and a repeated run that
 * re-evaluated it would write a second row for the same refusal. A recurring campaign
 * sends again next period: `since` is the period's start as the dispatch read it (the
 * campaign's own `scheduledAt`, before the advance), so this period's row answers this
 * period's run and next period's run is answered by nothing — the key is
 * `(customer, campaign, period)`, which is what makes "does not re-send within its
 * period" a ledger fact and not a clock guess.
 */
export async function campaignSendRecordedFor(args: {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly customerId: string
  readonly campaignId: string
  readonly since?: Date | null
}): Promise<boolean> {
  return campaignSendRecorded(
    args.tx,
    args.tenantId,
    args.customerId,
    args.campaignId,
    args.since,
  )
}
