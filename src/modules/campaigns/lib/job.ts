/** Schedules work that prepares campaign outbox rows. Provider calls run after its transaction. */

import { getEnv } from '@/core/config/env'
import { isPostgresUrl } from '@/core/config/datasource'
import type { TransactionClient } from '@/core/db/scope'
import { JobStatus } from '@/worker/status'
import { enqueueJob } from '@/worker/queue'
import type { JobHandler } from '@/worker/registry'

import { dispatchDueCampaigns } from './dispatch'

/** The job kind, as the registry is keyed and the queue stores it. */
export const CAMPAIGNS_DISPATCH_JOB_KIND = 'campaigns.dispatch'

/** How often the dispatch runs — a short sweep for scheduling campaign messages. */
export const CAMPAIGN_DISPATCH_TICK_INTERVAL_MS = 30 * 1000

/**
 * The dispatch job — sends every campaign the clock has reached, then books its own tick.
 *
 * `scope` is the default `own-tenant` and is stated anyway, for the reason the header
 * gives: the scan is the tenant's own, and there is no tenant to loop over.
 */
export const campaignsDispatchJobHandler: JobHandler = {
  scope: 'own-tenant',
  async run({ tx, job, now }) {
    const outcomes = await dispatchDueCampaigns({ tx, tenantId: job.tenantId, now })

    await scheduleCampaignJob({
      tx,
      tenantId: job.tenantId,
      now: new Date(now.getTime() + CAMPAIGN_DISPATCH_TICK_INTERVAL_MS),
    }, false)

    const queued = outcomes.reduce((total, outcome) => total + outcome.queued, 0)
    const suppressed = outcomes.reduce((total, outcome) => total + outcome.suppressed, 0)
    // The structured log is where a tick's detail lives; the job row carries one
    // `lastError` and this tick had none. `info` because a dispatch that sent is the
    // dispatch working, and one that skipped every campaign is a fact the outcomes name.
    console.info(
      `[campaigns] dispatch at ${now.toISOString()} tenant=${job.tenantId} ` +
        `campaigns=${outcomes.length} queued=${queued} suppressed=${suppressed}`,
    )
  },
}

/**
 * Ensures a tenant has a pending dispatch row, seeding the recurring schedule.
 *
 * Idempotent on the kind within the tenant, so a caller that runs it on every campaign
 * write does not create a second dispatch. A row in any other state is left alone, for
 * the reason `messages`'s seed gives.
 *
 * @returns whether a row was created, for the caller's own accounting.
 */
interface ScheduleArgs {
  readonly tx: TransactionClient
  readonly tenantId: string
  readonly now: Date
}

export function ensureCampaignsDispatchJob(args: ScheduleArgs): Promise<boolean> {
  return scheduleCampaignJob(args, true)
}

async function scheduleCampaignJob(args: ScheduleArgs, includeRunning: boolean): Promise<boolean> {
  if (isPostgresUrl(getEnv().databaseUrl)) {
    // Serialize seeding and rescheduling per tenant across web and worker processes.
    const key = CAMPAIGNS_DISPATCH_JOB_KIND + ':' + args.tenantId
    await args.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
  }
  const existing = await args.tx.jobQueue.findFirst({
    where: {
      tenantId: args.tenantId,
      kind: CAMPAIGNS_DISPATCH_JOB_KIND,
      status: { in: includeRunning ? [JobStatus.Pending, JobStatus.Running] : [JobStatus.Pending] },
    },
    select: { id: true },
  })
  if (existing !== null) return false

  await enqueueJob({
    tx: args.tx,
    tenantId: args.tenantId,
    kind: CAMPAIGNS_DISPATCH_JOB_KIND,
    runAt: args.now,
  })
  return true
}
