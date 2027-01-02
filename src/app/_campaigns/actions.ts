/**
 * The campaigns surface's eight actions, as the manager and the secretary panels
 * render them.
 *
 * The page is a builder, an assistant and a results table, and the seven are what move a
 * campaign between them: the assistant reads a brief, the preview counts an audience, the
 * create writes a draft, and the four state actions walk the row through the gate
 * `03-data-model.md` §2.6's invariant keeps — `DRAFT → AWAITING_APPROVAL → APPROVED →
 * ACTIVE ⇄ PAUSED`, with `FINISHED` the one-time campaign's own end.
 *
 * ## Why the interpret action is a server action at all
 *
 * The interpreter is pure — no database, no tenant — and a client component could call a
 * pure function. The barrel is server-only because the module sits beside modules that
 * touch the database, and the boundary rule (`02-architecture.md` §10 rule 4) is one the
 * whole tier keeps rather than one it keeps where it is cheap. The action is the boundary,
 * and it does the one thing the client cannot: resolve the proposal's group *key* to the
 * tenant's own group *id*, which is what the builder's dropdown holds.
 *
 * ## Why the create cannot name an approval fact
 *
 * `createCampaign` writes a `DRAFT`, and the two columns the gate is written in stay
 * `null` — a row the action created and the row an approval state describes are two
 * different rows, and the create path has no argument for an approver because the module
 * offers none. The gate's server-side assertion is `activateCampaign`'s own
 * `assertApprovalFacts`, and no action here can reach around it.
 *
 * ## Why the shared actions resolve *any* staff panel
 *
 * The campaigns surface is reached from two panels — the manager's `/admin/campaigns`
 * and the secretary's `/reception/campaigns` — and both render the same
 * `CampaignWorkspace` and the same `CampaignBuilder`. The workspace's live count, the
 * assistant's interpretation, and the builder's create are the same Server Actions for
 * both, so a hard-coded panel would refuse one of the two. `resolveAnyStaffPanel`
 * answers whichever panel the caller's role opens, and the manager's own page keeps
 * calling `requireStaffPanel('admin')` in its shell, so a secretary who cannot open
 * the manager's page also cannot act as one.
 */

'use server'

import { revalidatePath } from 'next/cache'

import { CampaignType, Channel, isMember } from '@/core/constants'
import { prisma, runInTenantScope } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { DomainError } from '@/core/types'
import { realClock } from '@/core/lib/clock'
import {
  addLocalDays,
  asLocalDate,
  asLocalTime,
  fromUtcInstant,
  toUtcInstant,
} from '@/core/localization'

import { CAMPAIGNS_PAGE } from '@/app/catalog'
import { requireFeature } from '@/app/_shell/feature-session'
import { moduleFailureMessage } from '@/app/_shared/module-failure'
import { readSendSettings } from '@/modules/messages'
import {
  type CampaignInput,
  activateCampaign,
  approveAndScheduleCampaign,
  createCampaign,
  updateCampaign,
  ensureCampaignsDispatchJob,
  retryCampaignDelivery,
  previewCampaignAudience,
  pauseCampaign,
  resumeCampaign,
  submitCampaignForApproval,
} from '@/modules/campaigns'
import { type CampaignProposal, interpretCampaignBrief } from '@/modules/campaign-assistant'
import {
  type AudienceGroupRow,
  evaluateGroup,
  listAudienceGroups,
  loadAudienceGroup,
} from '@/modules/audience-groups'

/** The answer every form reads: a done, or a sentence about why it was not done. */
export type ActionResult = { readonly ok: true } | FormFailure

/** The one arm every failure is: a Persian sentence the form renders. */
export type FormFailure = { readonly ok: false; readonly message: string }

/** The assistant's proposal, with its group key resolved to the tenant's own row. */
export interface AssistantProposal {
  readonly draftId?: string
  readonly name?: string
  readonly endDate?: string | null
  readonly oncePerRecipient?: boolean
  readonly repeatDays?: number | null
  readonly dailyCap?: number | null
  readonly type: CampaignProposal['type']
  readonly audienceGroupId: string | null
  readonly messageText: string
  readonly scheduleKind: CampaignProposal['scheduleKind']
  /** The proposal's first run, as an ISO instant the form's date and time split. */
  readonly scheduledAt: string | null
  readonly scheduledTime: string | null
  readonly isRecurring: boolean
  readonly channel: Channel
  readonly confidence: number
}

/** The fields the builder sends, as the form holds them before the module parses them. */
export interface CampaignFormInput {
  readonly draftId?: string
  readonly name: string
  readonly type: string
  readonly channel: string
  readonly audienceGroupId: string
  readonly messageText: string
  readonly scheduleKind: string
  readonly localDate: string
  readonly localTime: string
  readonly isRecurring: boolean
  readonly oncePerRecipient?: boolean
  readonly repeatDays?: string
  readonly endDate?: string
  readonly dailyCap: string
}

/* ── The assistant and the preview ─────────────────────────────────────────── */

/**
 * «پیشنهاد بگیر» — reads the brief and answers the proposal the builder applies.
 *
 * A group the tenant does not hold — a fresh tenant the seed has not run for — resolves
 * to `null`, and the builder leaves the dropdown where it was rather than naming a group
 * the clinic has no row for.
 */
export async function interpretBriefAction(
  text: string,
): Promise<{ readonly ok: true; readonly proposal: AssistantProposal } | FormFailure> {
  const session = await requireFeature('campaigns')
  const result = await interpretCampaignBrief({
    brief: { text, channel: Channel.Sms },
    now: realClock(),
  }).then(
    (proposal) => ({ ok: true, proposal }) as const,
    (error: unknown) => ({ ok: false, message: moduleFailureMessage(error) }) as const,
  )
  if (!('proposal' in result)) return result

  // A key is a name; the builder's dropdown holds ids, so the tenant's own row for the
  // name is the one thing the assistant cannot supply from the text alone.
  let groups: readonly AudienceGroupRow[] = []
  try {
    groups = await runInTenantScope(session.permissions, prisma(), (tx) =>
      listAudienceGroups(tx, session.permissions.tenantId),
    )
  } catch {
    groups = []
  }
  const group = groups.find(
    (row) => row.key !== null && row.key === result.proposal.audienceGroupKey,
  )

  return {
    ok: true,
    proposal: {
      ...result.proposal,
      audienceGroupId: group?.id ?? null,
      scheduledAt: result.proposal.scheduledAt?.toISOString() ?? null,
    },
  }
}

/**
 * The live count beside the builder's group choice.
 *
 * Re-evaluated on each change of the dropdown, because a stored count is a number from a
 * clock the preview has not run on and a manager approving a campaign reads this number.
 */
export async function previewAudienceCountAction(
  audienceGroupId: string,
): Promise<{ readonly ok: true; readonly count: number } | FormFailure> {
  const session = await requireFeature('campaigns')
  try {
    const count = await runInTenantScope(session.permissions, prisma(), (tx) =>
      previewCampaignAudience({
        tx,
        tenantId: session.permissions.tenantId,
        audienceGroupId,
        now: realClock(),
      }),
    )
    return { ok: true, count }
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }
}

/* ── The assistant's sample ───────────────────────────────────────────────── */

/** The audience's own face, as the assistant's output panel renders it. */
export interface AudienceSample {
  /** The whole audience's size, which is the count the panel names beside the names. */
  readonly count: number
  /** Up to five of the audience's customers, in the evaluation's own order. */
  readonly names: readonly string[]
}

/** How many names the panel reads, because five is the panel the demo renders. */
const SAMPLE_SIZE = 5

/**
 * The audience behind the assistant's proposal — who it reaches, and how many of them.
 *
 * The same evaluation the dispatch runs, capped at the five names the panel shows, so a
 * manager reads the people a campaign is about and not only its count. The count is the
 * whole audience and the names are its first five, so the two never disagree about the
 * one group they describe.
 */
export async function previewAudienceSampleAction(
  audienceGroupId: string,
): Promise<{ readonly ok: true; readonly sample: AudienceSample } | FormFailure> {
  const session = await requireFeature('campaigns')
  try {
    const sample = await runInTenantScope(session.permissions, prisma(), async (tx) => {
      const group = await loadAudienceGroup(tx, session.permissions.tenantId, audienceGroupId)
      const customerIds = group.isActive
        ? await evaluateGroup({
            tx,
            tenantId: session.permissions.tenantId,
            predicate: group.predicate,
            now: realClock(),
          })
        : []
      return Object.freeze({
        count: customerIds.length,
        names: await customerNames(
          tx,
          session.permissions.tenantId,
          customerIds.slice(0, SAMPLE_SIZE),
        ),
      })
    })
    return { ok: true, sample }
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }
}

/**
 * The customers the sample names, in the order the evaluation returned them.
 *
 * An id the row no longer holds is a customer removed between the evaluation and the
 * read, and the panel drops it rather than naming someone who is gone.
 */
async function customerNames(
  tx: TransactionClient,
  tenantId: string,
  ids: readonly string[],
): Promise<readonly string[]> {
  if (ids.length === 0) return []
  const rows = await tx.customer.findMany({
    where: { id: { in: [...ids] }, tenantId },
    select: { id: true, firstName: true, lastName: true },
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  return ids
    .map((id) => {
      const row = byId.get(id)
      if (row === undefined) return null
      return row.lastName === null ? row.firstName : `${row.firstName} ${row.lastName}`
    })
    .filter((name): name is string => name !== null)
}

/* ── The builder's one write ──────────────────────────────────────────────── */

/**
 * «ساخت پیش‌نویس کمپین» — the builder's one create, which is a draft and nothing more.
 *
 * The date and time arrive as the form's own strings and become the instant the module's
 * contract takes, because a `LocalDate` and a `LocalTime` are branded types a form cannot
 * produce and the conversion is the boundary's job (`05-conventions.md` §7).
 */
export async function createCampaignAction(input: CampaignFormInput): Promise<ActionResult> {
  const type = input.type
  const channel = input.channel
  if (!isMember(CampaignType, type) || !isMember(Channel, channel)) {
    return {
      ok: false,
      message: moduleFailureMessage(
        new DomainError('The form sent a type or channel the closed sets do not hold.', {
          messageKey: 'campaigns.typeUnknown',
        }),
      ),
    }
  }

  const repeatDays = input.scheduleKind === 'DAILY_AT' ? Number(input.repeatDays || 1) : null
  const endDate = input.scheduleKind === 'ONE_TIME' ? null : input.endDate || null
  if (repeatDays !== null && (!Number.isInteger(repeatDays) || repeatDays < 1 || repeatDays > 365))
    return { ok: false, message: 'فاصله تکرار باید بین ۱ و ۳۶۵ روز باشد.' }
  const parsed = parseSchedule(input)
  if (!parsed.ok) return parsed

  const result = await inTenantScope(async ({ tx, ctx }) => {
    const now = realClock()
    const schedule = parsed.value
    const settings = await readSendSettings(tx, ctx.tenantId)
    let scheduledAt = schedule.scheduledAt
    if (schedule.scheduleKind === 'DAILY_AT' && schedule.scheduledTime !== null) {
      const today = fromUtcInstant(now, settings.utcOffsetMinutes).localDate
      const time = asLocalTime(schedule.scheduledTime)
      const todayAt = toUtcInstant(
        input.localDate > today ? asLocalDate(input.localDate) : today,
        time,
        settings.utcOffsetMinutes,
      )
      scheduledAt =
        todayAt >= now
          ? todayAt
          : toUtcInstant(addLocalDays(today, 1), time, settings.utcOffsetMinutes)
    } else if (input.localDate.trim() !== '' && schedule.scheduleKind !== 'DAILY_AT') {
      const time =
        input.localTime.trim() || (schedule.scheduleKind === 'MONTHLY_DAY' ? '00:00' : '09:00')
      scheduledAt = toUtcInstant(
        asLocalDate(input.localDate),
        asLocalTime(time),
        settings.utcOffsetMinutes,
      )
    }
    if (
      endDate &&
      scheduledAt &&
      endDate < fromUtcInstant(scheduledAt, settings.utcOffsetMinutes).localDate
    )
      return { ok: false as const, message: 'تاریخ پایان پیش از شروع برنامه است.' }
    const write = input.draftId ? updateCampaign : createCampaign
    await write({
      campaignId: input.draftId ?? '',
      tx,
      ctx,
      now,
      input: {
        name: input.name,
        type,
        channel,
        audienceGroupId: input.audienceGroupId,
        messageText: input.messageText,
        scheduleKind: parsed.value.scheduleKind,
        scheduledAt,
        scheduledTime: parsed.value.scheduledTime,
        isRecurring: parsed.value.scheduleKind !== 'ONE_TIME',
        oncePerRecipient: input.oncePerRecipient === true,
        repeatDays,
        endDate,
        dailyCap: parsed.value.dailyCap,
      },
    })
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

/* ── The row's four state actions ─────────────────────────────────────────── */

/** «ارسال برای تأیید» — the draft becomes an approver's question. */
export async function submitCampaignAction(campaignId: string): Promise<ActionResult> {
  const result = await inTenantScope(({ tx, ctx }) =>
    submitCampaignForApproval({ tx, ctx, campaignId }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

/**
 * «تأیید» — the gate's first half, and the one column-pair it writes.
 *
 * Approval and activation are recorded together before the worker can stage sends.
 */
export async function approveCampaignAction(campaignId: string): Promise<ActionResult> {
  const result = await inTenantScope(async ({ tx, ctx }) => {
    await approveAndScheduleCampaign({ tx, ctx, campaignId, now: realClock() })
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

/** «فعال کردن» — the gate's second half, and the edge immutable rule 4 is about. */
export async function activateCampaignAction(campaignId: string): Promise<ActionResult> {
  const result = await inTenantScope(async ({ tx, ctx }) => {
    await activateCampaign({ tx, ctx, campaignId })
    await ensureCampaignsDispatchJob({ tx, tenantId: ctx.tenantId, now: realClock() })
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

/** «توقف موقت» — holds an active campaign's schedule without closing it. */
export async function pauseCampaignAction(campaignId: string): Promise<ActionResult> {
  const result = await inTenantScope(({ tx, ctx }) =>
    pauseCampaign({ tx, ctx, campaignId }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

/** «از سرگیری» — the reverse, on the same row. */
export async function resumeCampaignAction(campaignId: string): Promise<ActionResult> {
  const result = await inTenantScope(async ({ tx, ctx }) => {
    await resumeCampaign({ tx, ctx, campaignId })
    await ensureCampaignsDispatchJob({ tx, tenantId: ctx.tenantId, now: realClock() })
    return SUCCESS
  })
  if (!('succeeded' in result)) return result
  revalidateCampaigns()
  return { ok: true }
}

export async function retryCampaignDeliveryAction() {
  const result = await inTenantScope(({ tx, ctx }) =>
    retryCampaignDelivery({ tx, ctx, now: realClock() }),
  )
  if ('ok' in result) return result
  revalidateCampaigns()
  return { ok: true, ...result } as const
}

/* ── The scope every action runs in ────────────────────────────────────────── */

/** One action's own scope: the transaction and the caller's own context. */
interface ScopeArgs {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
}

/**
 * One action's write, inside the tenant scope the caller's own role resolved.
 *
 * The catch is the one place the file speaks Persian: a module's `AppError` carries an
 * English message and a catalog key, and the form reads the key's own sentence.
 */
async function inTenantScope<T>(
  block: (args: ScopeArgs) => Promise<T>,
): Promise<T | { readonly ok: false; readonly message: string }> {
  const session = await requireFeature('campaigns')
  return runInTenantScope(session.permissions, prisma(), (tx) =>
    block({ tx, ctx: session.permissions }),
  ).catch((error: unknown) => ({ ok: false, message: moduleFailureMessage(error) }) as const)
}

/** The sentinel a block returns when it has nothing but a success to report. */
const SUCCESS = { succeeded: true } as const

/**
 * The two pages the builder and the results table render on.
 *
 * The campaigns surface is reached from both panels, and a create or a state change
 * lands on whichever page the caller is looking at — so both are revalidated and the
 * one the caller is not looking at simply has a fresh cache for the next visit.
 */
function revalidateCampaigns(): void {
  revalidatePath('/doctor/campaigns')
  revalidatePath('/admin/campaigns')
  revalidatePath('/reception/campaigns')
}

/* ── The builder's own parse ───────────────────────────────────────────────── */

/** The schedule the module takes, built from the two strings the form holds. */
interface ParsedSchedule {
  readonly scheduleKind: CampaignInput['scheduleKind']
  readonly scheduledAt: Date | null
  readonly scheduledTime: string | null
  readonly dailyCap: number | null
}

/** One action's pre-scope outcome: either the parsed schedule or the sentence the form reads. */
type Parsed<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }

/**
 * Turns the form's date and time into the instant and the `HH:mm` the module's contract
 * takes, or the page's own sentence about a date the form did not send.
 */
function parseSchedule(input: CampaignFormInput): Parsed<ParsedSchedule> {
  const dailyCap = input.dailyCap.trim()
  const parsedCap = dailyCap === '' ? null : Number(dailyCap)
  if (
    dailyCap !== '' &&
    (parsedCap === null ||
      !Number.isSafeInteger(parsedCap) ||
      parsedCap < 1 ||
      parsedCap > 2147483647)
  ) {
    return { ok: false, message: CAMPAIGNS_PAGE.builder.validation.dailyCap }
  }

  if (input.scheduleKind === 'DAILY_AT') {
    if (input.localTime.trim() === '') {
      return { ok: false, message: CAMPAIGNS_PAGE.builder.validation.scheduleRequired }
    }
    return {
      ok: true,
      value: {
        scheduleKind: 'DAILY_AT',
        scheduledAt: null,
        scheduledTime: asLocalTime(input.localTime),
        dailyCap: parsedCap,
      },
    }
  }

  if (input.scheduleKind === 'MONTHLY_DAY') {
    if (input.localDate.trim() === '') {
      return { ok: false, message: CAMPAIGNS_PAGE.builder.validation.scheduleRequired }
    }
    return {
      ok: true,
      value: {
        scheduleKind: 'MONTHLY_DAY',
        scheduledAt: toUtcInstant(asLocalDate(input.localDate), asLocalTime('00:00')),
        scheduledTime: input.localTime.trim() ? asLocalTime(input.localTime) : null,
        dailyCap: parsedCap,
      },
    }
  }

  if (input.localDate.trim() === '') {
    return { ok: false, message: CAMPAIGNS_PAGE.builder.validation.scheduleRequired }
  }
  const time = input.localTime.trim() === '' ? '09:00' : input.localTime
  return {
    ok: true,
    value: {
      scheduleKind: 'ONE_TIME',
      scheduledAt: toUtcInstant(asLocalDate(input.localDate), asLocalTime(time)),
      scheduledTime: asLocalTime(time),
      dailyCap: parsedCap,
    },
  }
}
