import { Channel } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { requirePermission } from '@/modules/roles-permissions'
import { JobStatus } from '@/worker/status'

import { CAMPAIGNS_DISPATCH_JOB_KIND, ensureCampaignsDispatchJob } from './job'
import { activateCampaign, approveCampaign } from './manage'

export async function approveAndScheduleCampaign(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly campaignId: string
  readonly now: Date
}) {
  await approveCampaign(args)
  await activateCampaign(args)
  await ensureCampaignsDispatchJob({ tx: args.tx, tenantId: args.ctx.tenantId, now: args.now })
}

const RETRYABLE_FAILURES = {
  channel: Channel.Sms,
  campaignId: { not: null },
  status: 'FAILED',
  OR: [
    { error: { startsWith: 'SMS_API_' } },
    { error: { startsWith: 'SMS_DELIVERY_' } },
  ],
} as const

async function failedCampaignJob(tx: TransactionClient, tenantId: string) {
  const where = { tenantId, kind: CAMPAIGNS_DISPATCH_JOB_KIND }
  const pending = await tx.jobQueue.findFirst({
    where: { ...where, status: { in: [JobStatus.Pending, JobStatus.Running] } },
    select: { id: true },
  })
  if (pending) return null
  return tx.jobQueue.findFirst({
    where: { ...where, status: JobStatus.Failed },
    orderBy: { createdAt: 'desc' },
    select: { id: true, attempts: true },
  })
}

export async function campaignDeliveryOverview(tx: TransactionClient, tenantId: string) {
  const where = { tenantId, channel: Channel.Sms, campaignId: { not: null } } as const
  const [groups, retryable, incidents, job, runningRetry] = await Promise.all([
    tx.messageSend.groupBy({ by: ['status'], where, _count: { _all: true } }),
    tx.messageSend.count({ where: { tenantId, ...RETRYABLE_FAILURES, OR: [...RETRYABLE_FAILURES.OR] } }),
    tx.messageSend.findMany({
      where: { ...where, status: { in: ['FAILED', 'UNKNOWN', 'SENDING'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, status: true, error: true, campaign: { select: { name: true } } },
    }),
    failedCampaignJob(tx, tenantId),
    tx.jobQueue.findFirst({
      where: {
        tenantId, kind: CAMPAIGNS_DISPATCH_JOB_KIND,
        status: { in: [JobStatus.Pending, JobStatus.Running] }, lastError: { not: null },
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, attempts: true },
    }),
  ])
  const byStatus = new Map(groups.map((row) => [row.status, row._count._all]))
  return {
    queued: byStatus.get('QUEUED') ?? 0,
    submitted: byStatus.get('SUBMITTED') ?? 0,
    failed: byStatus.get('FAILED') ?? 0,
    uncertain: (byStatus.get('UNKNOWN') ?? 0) + (byStatus.get('SENDING') ?? 0),
    retryable,
    job,
    runningRetry,
    incidents: incidents.map(({ id, status, campaign, error }) => ({
      id,
      status,
      campaignName: campaign?.name ?? '',
      code: error?.split(':')[0] ?? null,
    })),
  }
}

export async function retryCampaignDelivery(args: {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly now: Date
}) {
  const { tx, ctx, now } = args
  requirePermission(ctx, 'manage_campaigns')
  const tenantId = ctx.tenantId
  const messages = await tx.messageSend.updateMany({
    where: { tenantId, ...RETRYABLE_FAILURES, OR: [...RETRYABLE_FAILURES.OR] },
    data: { status: 'QUEUED', providerMessageId: null, sentAt: null },
  })
  const failedJob = await failedCampaignJob(tx, tenantId)
  const job = failedJob === null ? false : await ensureCampaignsDispatchJob({ tx, tenantId, now })
  return { messages: messages.count, job }
}
