'use server'

/**
 * The public chat box's two server functions.
 *
 * A visitor holds no session, so both resolve a tenant and nothing else, the way
 * the consultation form does. They read the clinic's own services and doctors
 * (`live.ts`: what the site already shows, read afresh on every question) and its
 * published questions, and the one thing they write is the sentence nobody had an
 * answer for, so the desk can write one. A failure of any kind is answered with the clinic's phone and not
 * with an error: the chat box is on the home page, and a table that is missing
 * must not take the page's one way to reach a person with it.
 */

import { aiEnabled } from '@/core/config'
import { prisma, runInTenantScope, unscopedPrisma } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import { realClock } from '@/core/lib/clock'
import type { TenantPrincipal } from '@/core/tenant'
import { asTenantId, asUserId, type ClinicId } from '@/core/types'
import { resolveTenantId } from '@/app/_shell/tenant'

import { Role } from '@/core/constants/enums'

import { live as words } from './catalog'
import { live, type Facts } from './live'
import { FAQ_CAP, FaqStatus, MISSED_CAP, entryOf, phrasings, scrub } from './rules'
import { find, key, same, type Entry } from './search'

export type Reply =
  | { readonly kind: 'answer'; readonly question: string; readonly answer: string }
  | { readonly kind: 'suggest'; readonly options: readonly string[] }
  | { readonly kind: 'none'; readonly phone: string | null }
  | { readonly kind: 'empty' }

function visitor(tenantId: string): TenantPrincipal {
  return {
    tenantId: asTenantId(tenantId),
    clinicId: null as ClinicId | null,
    role: 'public',
    userId: asUserId('public'),
    overrides: { granted: [], revoked: [] },
  }
}

/** How many chips the chat box opens with. */
const STARTERS = 5

/**
 * The chips the chat box opens with: the two questions the clinic's own rows
 * answer, then its first published ones.
 */
export async function starters(): Promise<string[]> {
  if (!aiEnabled()) return []
  const own: string[] = [...words.starters]
  try {
    const tenantId = await resolveTenantId()
    if (tenantId === null) return own
    return await runInTenantScope(visitor(tenantId), prisma(), async (tx) => {
      const rows = await tx.chatFaq.findMany({
        where: { tenantId, status: FaqStatus.Published },
        orderBy: { createdAt: 'asc' },
        select: { question: true },
        take: STARTERS,
      })
      const titles = rows.map((row) => phrasings(row.question)[0] ?? '')
      return [...new Set([...own, ...titles])].filter((title) => title !== '').slice(0, STARTERS)
    })
  } catch {
    return own
  }
}

/**
 * The clinic's services and doctors as they stand now.
 *
 * A service is one the site lists (active); its price is here only when the
 * clinic shows it on the site. A doctor is a working member with the doctor role,
 * whether or not a service is theirs yet, so the count is the clinic's own.
 */
async function facts(tx: TransactionClient, tenantId: string): Promise<Facts> {
  const [clinic, tenant, services, members] = await Promise.all([
    tx.clinic.findFirst({
      where: { tenantId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { name: true },
    }),
    tx.tenant.findFirst({ where: { id: tenantId }, select: { name: true } }),
    tx.service.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      select: {
        name: true,
        durationMinutes: true,
        defaultSessions: true,
        price: true,
        showPriceOnSite: true,
        doctors: { select: { doctorId: true } },
      },
    }),
    tx.membership.findMany({
      where: { tenantId, role: Role.Doctor, isActive: true, user: { isActive: true } },
      orderBy: { createdAt: 'asc' },
      select: { user: { select: { id: true, firstName: true, lastName: true } } },
    }),
  ])
  return {
    clinic: clinic?.name ?? tenant?.name ?? '',
    services: services.map((service) => ({
      name: service.name,
      minutes: service.durationMinutes,
      sessions: service.defaultSessions,
      price: service.showPriceOnSite ? service.price : null,
      doctorIds: service.doctors.map((link) => link.doctorId),
    })),
    doctors: members.map((member) => member.user),
  }
}

/**
 * The answer to a visitor's sentence.
 *
 * `declined` is the visitor saying none of the offered questions was theirs: the
 * sentence is then kept as unanswered and the phone is the reply.
 */
export async function ask(text: string, declined = false): Promise<Reply> {
  // The chat box is not drawn while `AI_ENABLED` is off. A tab left open from before
  // gets the no-answer reply and nothing is read or stored.
  if (!aiEnabled()) return { kind: 'none', phone: null }
  const question = typeof text === 'string' ? scrub(text) : ''
  if (question === '') return { kind: 'empty' }
  const tenantId = await resolveTenantId().catch(() => null)
  if (tenantId === null) return { kind: 'none', phone: null }

  try {
    return await runInTenantScope(visitor(tenantId), prisma(), async (tx) => {
      const rows = await tx.chatFaq.findMany({
        where: { tenantId, status: FaqStatus.Published },
        orderBy: { createdAt: 'asc' },
        select: { id: true, question: true, answer: true },
        take: FAQ_CAP,
      })
      const entries = rows.map(entryOf)
      if (declined !== true) {
        // A sentence the desk stored word for word is the desk's to answer; any
        // other question about the clinic's own rows is answered from the rows.
        const stored = same(question, entries)
        if (stored !== undefined) return answerOf(stored)
        const told = live(question, await facts(tx, tenantId))
        if (told !== null) return { kind: 'answer', question: '', answer: told }
      }
      const found = find(question, entries)
      if (found.kind === 'empty') return { kind: 'empty' }
      if (found.kind === 'answer' && declined !== true) return answerOf(found.entry)
      if (found.kind === 'suggest' && declined !== true) {
        return { kind: 'suggest', options: found.entries.map((entry) => entry.phrasings[0] ?? '') }
      }
      await remember(tx, tenantId, question)
      return { kind: 'none', phone: await supportPhone(tx, tenantId) }
    })
  } catch {
    // The chat box's own tables failed; the clinic's rows may still answer.
    const told = declined === true ? null : await liveAlone(tenantId, question)
    if (told !== null) return { kind: 'answer', question: '', answer: told }
    return { kind: 'none', phone: await clinicPhone(tenantId) }
  }
}

function answerOf(entry: Entry): Reply {
  return { kind: 'answer', question: entry.phrasings[0] ?? '', answer: entry.answer }
}

async function liveAlone(tenantId: string, question: string): Promise<string | null> {
  try {
    return await runInTenantScope(visitor(tenantId), prisma(), async (tx) =>
      live(question, await facts(tx, tenantId)),
    )
  } catch {
    return null
  }
}

/** Keeps the sentence nobody answered: one row per sentence, counted. */
async function remember(tx: TransactionClient, tenantId: string, question: string) {
  const searchText = key(question)
  if (searchText.length < 3) return
  const now = realClock()
  const row = await tx.chatMissedQuestion.findFirst({
    where: { tenantId, searchText },
    select: { id: true },
  })
  if (row !== null) {
    await tx.chatMissedQuestion.update({
      where: { id: row.id },
      data: { askedCount: { increment: 1 }, lastAskedAt: now },
    })
    return
  }
  if ((await tx.chatMissedQuestion.count({ where: { tenantId } })) >= MISSED_CAP) return
  await tx.chatMissedQuestion.create({
    data: { tenantId, question, searchText, lastAskedAt: now },
  })
}

async function supportPhone(tx: TransactionClient, tenantId: string): Promise<string | null> {
  const settings = await tx.chatBoxSettings.findFirst({
    where: { tenantId },
    select: { supportPhone: true },
  })
  if (settings?.supportPhone) return settings.supportPhone
  const clinic = await tx.clinic.findFirst({
    where: { tenantId, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { phone: true },
  })
  return clinic?.phone || null
}

/** The clinic's own phone, read with nothing of the chat box's, for when the chat box's tables failed. */
async function clinicPhone(tenantId: string): Promise<string | null> {
  try {
    const clinic = await unscopedPrisma().clinic.findFirst({
      where: { tenantId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { phone: true },
    })
    return clinic?.phone || null
  } catch {
    return null
  }
}
