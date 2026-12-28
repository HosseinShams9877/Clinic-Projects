import { randomBytes } from 'node:crypto'

import { CampaignStatus, Channel } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import type { Clock } from '@/core/lib'
import { hasChannelConsent } from '@/modules/notifications'

import { type CampaignSmsGateway, type SmsResult } from './campaign-sms-gateway'
import { readSendSettings } from './settings'
import { isWithinSendWindow } from './window'

const SEND_BATCH = 5
const STATUS_BATCH = 50
const DAY_MS = 86_400_000
const SMS_QUEUED = { campaignId: { not: null }, channel: Channel.Sms, status: 'QUEUED' }
const CAN_DELIVER = {
  OR: [
    { status: CampaignStatus.Active },
    { status: CampaignStatus.Finished, audienceLockedAt: { not: null } },
  ],
}
const SEND_SELECT = { id: true, customerId: true, campaignId: true, renderedText: true } as const

type Scope = <T>(work: (tx: TransactionClient) => Promise<T>) => Promise<T>
type Report = (fields: { messageId?: string; campaignId?: string | null; code: string }) => void

/** Claim and commit one row before making the external request. */
export async function deliverCampaignSms(args: {
  readonly tenantId: string
  readonly scope: Scope
  readonly gateway: CampaignSmsGateway
  readonly clock: Clock
  readonly report: Report
  readonly cursor: string | undefined
}): Promise<string | undefined> {
  const { tenantId, scope, gateway, clock, report } = args
  const cursor = await refreshStatus(args)
  for (let index = 0; index < SEND_BATCH; index += 1) {
    const now = clock()
    const attempt = ((randomBytes(8).readBigUInt64BE() >> 1n) || 1n).toString()
    const claim = await scope(async (tx) => {
      const settings = await readSendSettings(tx, tenantId)
      if (!isWithinSendWindow(now, settings)) return null
      const row = await tx.messageSend.findFirst({
        where: { tenantId, ...SMS_QUEUED, campaign: { is: CAN_DELIVER } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: SEND_SELECT,
      })
      if (row === null) return null

      const owned = await tx.messageSend.updateMany({
        where: { tenantId, id: row.id, ...SMS_QUEUED, campaign: { is: CAN_DELIVER } },
        data: { status: 'SENDING', error: 'SMS_IN_FLIGHT:' + attempt },
      })
      if (owned.count === 0) return { skip: true } as const

      const suppress = async (reason: string) => {
        await tx.messageSend.update({
          where: { id: row.id },
          data: { status: 'SUPPRESSED', suppressedReason: reason, error: null },
        })
        return { skip: true } as const
      }
      if (!(await hasChannelConsent(tx, tenantId, row.customerId, Channel.Sms))) {
        return suppress('NO_CONSENT')
      }

      const reached = ['SENDING', 'SUBMITTED', 'SENT', 'DELIVERED', 'UNKNOWN']
      const recent = await tx.messageSend.findMany({
        where: {
          tenantId,
          customerId: row.customerId,
          id: { not: row.id },
          status: { in: reached },
          OR: [
            { sentAt: { gt: new Date(now.getTime() - settings.duplicateWindowDays * DAY_MS) } },
            { createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
          ],
        },
        select: { sentAt: true, createdAt: true },
      })
      if (recent.filter((send) => (send.sentAt ?? send.createdAt).getTime() >= now.getTime() - DAY_MS).length >= settings.dailyMessageCap) {
        return suppress('DAILY_CAP')
      }
      if (recent.some((send) => send.sentAt !== null && send.sentAt.getTime() > now.getTime() - settings.duplicateWindowDays * DAY_MS)) {
        return suppress('DUPLICATE_WINDOW')
      }

      const customer = await tx.customer.findUnique({ where: { id: row.customerId }, select: { mobile: true } })
      if (customer === null) return suppress('CUSTOMER_UNAVAILABLE')
      return { row, mobile: customer.mobile }
    })
    if (claim === null) break
    if ('skip' in claim) continue

    const { row, mobile } = claim
    const result = await gateway.send({ mobile, text: row.renderedText, attempt })
    await scope((tx) => storeResult(tx, {
      tenantId, id: row.id, status: 'SENDING', error: 'SMS_IN_FLIGHT:' + attempt,
    }, result, clock(), attempt))
    if (result.error) report({ messageId: row.id, campaignId: row.campaignId, code: result.error })
  }
  return cursor
}

type PendingRow = {
  readonly id: string
  readonly status: string
  readonly error: string | null
}

async function storeResult(
  tx: TransactionClient,
  row: PendingRow & { tenantId: string },
  result: SmsResult,
  now: Date,
  attempt?: string,
) {
  const sent = result.status === 'SENT' || result.status === 'DELIVERED'
  const updated = await tx.messageSend.updateMany({
    where: { tenantId: row.tenantId, id: row.id, status: row.status, error: row.error },
    data: {
      status: result.status,
      providerMessageId: result.providerMessageId,
      error: result.status === 'UNKNOWN' && attempt ? result.error + ':' + attempt : result.error,
      ...(sent && row.status !== 'SENT' ? { sentAt: now } : {}),
      ...(result.status === 'FAILED' ? { sentAt: null } : {}),
    },
  })
  const wasSent = row.status === 'SENT' || row.status === 'DELIVERED'
  if (updated.count === 0 || sent === wasSent) return
  const send = await tx.messageSend.findUnique({ where: { id: row.id }, select: { campaignId: true } })
  if (send?.campaignId) {
    await tx.campaign.update({
      where: { id: send.campaignId },
      data: { sentCount: { increment: sent ? 1 : -1 } },
    })
  }
}

async function refreshStatus(args: {
  tenantId: string; scope: Scope; gateway: CampaignSmsGateway; clock: Clock; report: Report;
  cursor: string | undefined;
}): Promise<string | undefined> {
  const { tenantId, scope, gateway, cursor, clock, report } = args
  const rows = await scope((tx) => tx.messageSend.findMany({
    where: {
      tenantId,
      campaignId: { not: null },
      channel: Channel.Sms,
      ...(cursor ? { id: { gt: cursor } } : {}),
      OR: [
        { status: { in: ['SUBMITTED', 'UNKNOWN'] }, providerMessageId: { not: null } },
        { status: 'SENT', sentAt: { gte: new Date(clock().getTime() - 2 * DAY_MS) }, providerMessageId: { not: null } },
        { status: { in: ['SENDING', 'UNKNOWN'] }, providerMessageId: null },
      ],
    },
    select: { id: true, campaignId: true, status: true, error: true, providerMessageId: true },
    orderBy: { id: 'asc' },
    take: STATUS_BATCH,
  }))
  const ids = rows.flatMap((row) => row.providerMessageId && /^[1-9]\d{0,18}$/.test(row.providerMessageId) ? [row.providerMessageId] : [])
  let statuses: ReadonlyMap<string, SmsResult> = new Map()
  if (ids.length > 0) {
    try {
      statuses = await gateway.status(ids)
    } catch (error) {
      const code = error instanceof Error && /^SMS_(STATUS_API_\d{3}|RESPONSE_UNKNOWN|CONNECTION_UNKNOWN)$/.test(error.message)
        ? error.message : 'SMS_STATUS_LOOKUP_FAILED'
      report({ code })
    }
  }
  // One ambiguous lookup per sweep. Every fetched row gets a turn via the rotating cursor.
  const ambiguous = rows.find((row) => row.providerMessageId === null && attemptOf(row.error) !== undefined)
  const attempt = attemptOf(ambiguous?.error)
  const reconciled = attempt === undefined ? undefined : await gateway.reconcile(attempt)
  for (const row of rows) {
    const result = row === ambiguous ? reconciled
      : row.providerMessageId === null ? undefined : statuses.get(row.providerMessageId)
    if (!result || (row.status === 'SENT' && (result.status === 'SUBMITTED' || result.status === 'UNKNOWN'))) continue
    if (row.status === result.status && row.error === result.error) continue
    await scope((tx) => storeResult(tx, { ...row, tenantId }, result, clock(), row === ambiguous ? attempt : undefined))
    if (result.error) report({ messageId: row.id, campaignId: row.campaignId, code: result.error })
  }
  // Do not skip ambiguous rows that did not get an individual lookup in this sweep.
  const nextAmbiguous = rows.findIndex((row) => row !== ambiguous && row.providerMessageId === null && attemptOf(row.error) !== undefined)
  if (nextAmbiguous > 0) return rows[nextAmbiguous - 1]?.id
  return rows.length === STATUS_BATCH ? rows.at(-1)?.id : undefined
}

function attemptOf(error: string | null | undefined): string | undefined {
  return /:(\d{1,19})$/.exec(error ?? '')?.[1]
}
