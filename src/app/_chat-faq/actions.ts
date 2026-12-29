'use server'

/**
 * The «تنظیم چت‌باکس» page's server functions, for the manager's and the
 * secretary's panels alike.
 *
 * The page opens for whoever holds `manage_leads` — the visitors who ask are the
 * clinic's leads — and anyone it opens for may write a question and its answer.
 * Whether it goes live is the other permission question: a person holding
 * `manage_clinic_settings` publishes what they confirm, and everyone else's row
 * waits as PENDING until such a person approves or rejects it. Every function
 * resolves the session again and answers with the page's whole state, so the
 * list a person sees after acting is the list the database holds.
 */

import { Permission } from '@/core/constants'
import { prisma, runInTenantReadScope, runInTenantScope } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import { realClock } from '@/core/lib/clock'
import { formatDate, fromUtcInstant, renderMessage } from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import { PermissionError } from '@/core/types'
import { can, requirePermission } from '@/modules/roles-permissions'
import { revalidatePanels } from '../_shell/panel-paths'
import { requireAi } from '../_shell/ai'
import { resolveStaffPanel } from '../_shell/session'

import { copy } from './catalog'
import { storeSamples } from './samples'
import {
  FAQ_CAP,
  FaqStatus,
  MISSED_CAP,
  check,
  entryOf,
  mayChange,
  phoneOf,
  phrasings,
} from './rules'
import { find } from './search'

export type Desk = 'admin' | 'reception' | 'doctor'

export interface FaqRow {
  readonly id: string
  readonly question: string
  readonly alternates: string
  readonly answer: string
  readonly status: FaqStatus
  readonly author: string
  /** Whether the person looking may edit or delete this row. */
  readonly mine: boolean
}

export interface MissedRow {
  readonly id: string
  readonly question: string
  readonly asked: string
}

export interface BoxState {
  readonly publisher: boolean
  readonly phone: string
  readonly clinicPhone: string
  readonly faqs: readonly FaqRow[]
  readonly missed: readonly MissedRow[]
}

export type BoxResult =
  | { readonly ok: true; readonly state: BoxState; readonly note: string }
  | { readonly ok: false; readonly message: string }

interface Me {
  readonly ctx: TenantContext
  readonly publisher: boolean
}

/** A sentence for the person, thrown so the transaction that reached it writes nothing. */
class Refusal extends Error {}

async function authorize(panel: Desk): Promise<Me> {
  requireAi()
  if (panel !== 'admin' && panel !== 'reception' && panel !== 'doctor') throw Error('Wrong panel')
  const { permissions: ctx } = await resolveStaffPanel(panel)
  requirePermission(ctx, Permission.ManageLeads)
  return { ctx, publisher: can(ctx, Permission.ManageClinicSettings) }
}

function isStatus(value: string): value is FaqStatus {
  return Object.values(FaqStatus).some((status) => status === value)
}

async function load(tx: TransactionClient, me: Me): Promise<BoxState> {
  const tenantId = me.ctx.tenantId
  const rows = await tx.chatFaq.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    take: FAQ_CAP,
  })
  const missed = await tx.chatMissedQuestion.findMany({
    where: { tenantId },
    orderBy: { lastAskedAt: 'desc' },
    take: MISSED_CAP,
  })
  const settings = await tx.chatBoxSettings.findFirst({
    where: { tenantId },
    select: { supportPhone: true },
  })
  const clinic = await tx.clinic.findFirst({
    where: { tenantId, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { phone: true },
  })
  const authorIds = [...new Set(rows.flatMap((row) => (row.createdById ? [row.createdById] : [])))]
  const authors = await tx.user.findMany({
    where: { tenantId, id: { in: authorIds } },
    select: { id: true, firstName: true, lastName: true },
  })
  const names = new Map(
    authors.map((user) => [user.id, `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()]),
  )
  const who = { userId: me.ctx.userId, publisher: me.publisher }

  return {
    publisher: me.publisher,
    phone: settings?.supportPhone ?? '',
    clinicPhone: clinic?.phone ?? '',
    faqs: rows.map((row) => {
      const [title = '', ...rest] = phrasings(row.question)
      return {
        id: row.id,
        question: title,
        alternates: rest.join('\n'),
        answer: row.answer,
        status: isStatus(row.status) ? row.status : FaqStatus.Pending,
        author: (row.createdById && names.get(row.createdById)) || '',
        mine: mayChange(row, who),
      }
    }),
    missed: missed.map((row) => ({
      id: row.id,
      question: row.question,
      asked: renderMessage(copy.asked, {
        count: row.askedCount,
        date: formatDate(fromUtcInstant(row.lastAskedAt).localDate, 'long'),
      }),
    })),
  }
}

/** The page's state, for its first render. */
export async function boxState(panel: Desk): Promise<BoxState> {
  const me = await authorize(panel)
  return runInTenantReadScope(me.ctx, prisma(), (tx) => load(tx, me))
}

/** One change and the state after it, or the sentence saying why it was not made. */
async function change(
  panel: Desk,
  block: (tx: TransactionClient, me: Me) => Promise<string>,
): Promise<BoxResult> {
  try {
    const me = await authorize(panel)
    const result = await runInTenantScope(me.ctx, prisma(), async (tx) => {
      const note = await block(tx, me)
      return { ok: true as const, state: await load(tx, me), note }
    })
    revalidatePanels('chatbox')
    return result
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, message: error.message }
    return { ok: false, message: error instanceof PermissionError ? copy.denied : copy.error }
  }
}

/** Drops every unanswered question the published ones now answer. */
async function prune(tx: TransactionClient, tenantId: string) {
  const published = await tx.chatFaq.findMany({
    where: { tenantId, status: FaqStatus.Published },
    select: { id: true, question: true, answer: true },
    take: FAQ_CAP,
  })
  const entries = published.map(entryOf)
  const missed = await tx.chatMissedQuestion.findMany({
    where: { tenantId },
    select: { id: true, question: true },
    take: MISSED_CAP,
  })
  const answered = missed.filter((row) => find(row.question, entries).kind === 'answer')
  if (answered.length === 0) return
  await tx.chatMissedQuestion.deleteMany({
    where: { tenantId, id: { in: answered.map((row) => row.id) } },
  })
}

/**
 * Stores a question and its answer: a new one, or `id`'s new wording.
 *
 * A person who may publish stores it published, which is their confirmation;
 * anyone else stores it pending. `missed` is the unanswered question the form was
 * opened from, which the stored row replaces.
 */
export async function saveFaq(
  panel: Desk,
  input: {
    readonly id?: string
    readonly question: string
    readonly alternates: string
    readonly answer: string
    readonly missed?: string
  },
): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    const draft = check(input)
    if (typeof draft === 'string') throw new Refusal(draft)
    const tenantId = me.ctx.tenantId
    const now = realClock()

    const twin = await tx.chatFaq.findFirst({
      where: { tenantId, searchText: draft.searchText },
      select: { id: true },
    })
    if (twin !== null && twin.id !== input.id) throw new Refusal(copy.duplicate)

    const review = me.publisher
      ? { status: FaqStatus.Published, reviewedById: me.ctx.userId, reviewedAt: now }
      : { status: FaqStatus.Pending, reviewedById: null, reviewedAt: null }

    if (input.id === undefined) {
      await tx.chatFaq.create({
        data: { tenantId, ...draft, ...review, createdById: me.ctx.userId },
      })
    } else {
      const row = await tx.chatFaq.findFirst({
        where: { tenantId, id: input.id },
        select: { id: true, status: true, createdById: true },
      })
      if (row === null) throw new Refusal(copy.missing)
      if (!mayChange(row, { userId: me.ctx.userId, publisher: me.publisher })) {
        throw new Refusal(copy.denied)
      }
      await tx.chatFaq.update({ where: { id: row.id }, data: { ...draft, ...review } })
    }

    if (typeof input.missed === 'string') {
      await tx.chatMissedQuestion.deleteMany({ where: { tenantId, id: input.missed } })
    }
    if (me.publisher) await prune(tx, tenantId)
    return me.publisher ? copy.published : copy.proposed
  })
}

/** The manager's verdict on a waiting question: publish it, or reject it. */
export async function reviewFaq(panel: Desk, id: string, publish: boolean): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    if (!me.publisher) throw new Refusal(copy.denied)
    const tenantId = me.ctx.tenantId
    const row = await tx.chatFaq.findFirst({ where: { tenantId, id }, select: { id: true } })
    if (row === null) throw new Refusal(copy.missing)
    await tx.chatFaq.update({
      where: { id: row.id },
      data: {
        status: publish === true ? FaqStatus.Published : FaqStatus.Rejected,
        reviewedById: me.ctx.userId,
        reviewedAt: realClock(),
      },
    })
    if (publish === true) await prune(tx, tenantId)
    return publish === true ? copy.published : copy.rejected
  })
}

export async function removeFaq(panel: Desk, id: string): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    const tenantId = me.ctx.tenantId
    const row = await tx.chatFaq.findFirst({
      where: { tenantId, id },
      select: { id: true, status: true, createdById: true },
    })
    if (row === null) throw new Refusal(copy.missing)
    if (!mayChange(row, { userId: me.ctx.userId, publisher: me.publisher })) {
      throw new Refusal(copy.denied)
    }
    await tx.chatFaq.deleteMany({ where: { tenantId, id: row.id } })
    return copy.removed
  })
}

/** Drops an unanswered question nobody means to answer. */
export async function dismissMissed(panel: Desk, id: string): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    await tx.chatMissedQuestion.deleteMany({ where: { tenantId: me.ctx.tenantId, id } })
    return copy.removed
  })
}

/** The number a visitor gets when the chat box has no answer. Empty goes back to the clinic's own phone. */
export async function savePhone(panel: Desk, phone: string): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    if (!me.publisher) throw new Refusal(copy.denied)
    const supportPhone = phoneOf(phone)
    if (supportPhone === null) throw new Refusal(copy.phoneInvalid)
    const tenantId = me.ctx.tenantId
    const row = await tx.chatBoxSettings.findFirst({ where: { tenantId }, select: { id: true } })
    const data = { supportPhone: supportPhone === '' ? null : supportPhone }
    if (row === null) await tx.chatBoxSettings.create({ data: { tenantId, ...data } })
    else await tx.chatBoxSettings.update({ where: { id: row.id }, data })
    return copy.phoneSaved
  })
}

/** The catalog's starting questions, each one the clinic does not already hold. */
export async function addSamples(panel: Desk): Promise<BoxResult> {
  return change(panel, async (tx, me) => {
    const tenantId = me.ctx.tenantId
    await storeSamples(tx, tenantId, {
      userId: me.ctx.userId,
      publish: me.publisher,
      now: realClock(),
    })
    if (me.publisher) await prune(tx, tenantId)
    return me.publisher ? copy.samplesDone : copy.proposed
  })
}
