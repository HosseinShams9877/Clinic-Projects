/**
 * The chat box end to end, against a real database: a secretary writes, a manager
 * publishes, a visitor is answered, and nobody does more than they may.
 *
 * The session and the tenant are the two things a test stands in for; everything
 * else is the code the pages run.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { Permission, Role } from '@/core/constants'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import type { PrismaClient } from '@prisma/client'

import {
  addSamples,
  boxState,
  dismissMissed,
  removeFaq,
  reviewFaq,
  saveFaq,
  savePhone,
} from './actions'
import { ask, starters } from './ask'
import { copy, live as words, samples } from './catalog'
import { FaqStatus } from './rules'
import { storeSamples } from './samples'

const A = 'tenant-chat-a'
const B = 'tenant-chat-b'
const NOW = new Date('2026-12-29T08:00:00.000Z')

type Who = {
  userId: string
  tenantId: string
  role: Role
  granted: Permission[]
  revoked?: Permission[]
}
const manager: Who = { userId: 'chat-manager', tenantId: A, role: Role.Manager, granted: [] }
const secretary: Who = { userId: 'chat-secretary', tenantId: A, role: Role.Secretary, granted: [] }
const trusted: Who = {
  userId: 'chat-trusted',
  tenantId: A,
  role: Role.Secretary,
  granted: [Permission.ManageClinicSettings],
}
const otherManager: Who = { userId: 'chat-other', tenantId: B, role: Role.Manager, granted: [] }

const ref = vi.hoisted(() => ({
  client: null as PrismaClient | null,
  who: null as Who | null,
  tenant: null as string | null,
}))

vi.mock('@/core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/db')>()
  return { ...actual, prisma: () => ref.client, unscopedPrisma: () => ref.client }
})

vi.mock('@/app/_shell/session', () => ({
  resolveStaffPanel: async () => {
    const who = ref.who
    if (who === null) throw new Error('No session')
    return {
      permissions: Object.freeze({
        userId: who.userId,
        tenantId: who.tenantId,
        clinicId: null,
        role: who.role,
        overrides: Object.freeze({ granted: who.granted, revoked: who.revoked ?? [] }),
      }),
      tenantId: who.tenantId,
      role: who.role,
    }
  },
}))

vi.mock('@/app/_shell/tenant', () => ({ resolveTenantId: async () => ref.tenant }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/core/lib/clock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/lib/clock')>()
  return { ...actual, realClock: () => NOW }
})

let database: TestDatabase
let db: PrismaClient

/** Acts as one person, on their own panel. */
function as(who: Who): 'admin' | 'reception' {
  ref.who = who
  return who.role === Role.Manager ? 'admin' : 'reception'
}

/** Asks as a visitor of one clinic's site. */
function visit(tenant: string, question: string, declined = false) {
  ref.tenant = tenant
  return ask(question, declined)
}

const parking = {
  question: 'پارکینگ دارید؟',
  alternates: 'جای پارک ماشین هست؟',
  answer: 'بله، پارکینگ اختصاصی داریم.',
}

async function idOf(question: string): Promise<string> {
  const row = await db.chatFaq.findFirst({ where: { question: { startsWith: question } } })
  if (row === null) throw new Error(`No stored question starts with ${question}`)
  return row.id
}

beforeAll(async () => {
  database = await createTestDatabase()
  db = database.unscoped
  ref.client = db
})

afterAll(async () => {
  ref.client = null
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  await db.$transaction([
    db.chatFaq.deleteMany(),
    db.chatMissedQuestion.deleteMany(),
    db.chatBoxSettings.deleteMany(),
    db.serviceDoctor.deleteMany(),
    db.service.deleteMany(),
    db.membership.deleteMany(),
    db.user.deleteMany(),
    db.clinic.deleteMany(),
    db.tenant.deleteMany(),
  ])
  await db.tenant.createMany({
    data: [
      { id: A, slug: 'chat-a', name: 'الف', isActive: true },
      { id: B, slug: 'chat-b', name: 'ب', isActive: true },
    ],
  })
  await db.clinic.createMany({
    data: [{ id: 'chat-clinic-a', tenantId: A, name: 'مرکزی', isActive: true }],
  })
  await db.user.createMany({
    data: [manager, secretary, trusted, otherManager].map((who, index) => ({
      id: who.userId,
      tenantId: who.tenantId,
      mobile: `0912000010${index}`,
      firstName: 'کاربر',
      lastName: String(index),
      passwordHash: 'x',
      isActive: true,
    })),
  })
})

describe('writing and publishing', () => {
  it('keeps a secretary’s question from the site until a manager publishes it', async () => {
    const proposed = await saveFaq(as(secretary), parking)
    expect(proposed).toMatchObject({ ok: true, note: copy.proposed })
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      status: FaqStatus.Pending,
      createdById: secretary.userId,
      reviewedById: null,
    })

    expect(await visit(A, 'پارکینگ دارید؟')).toEqual({ kind: 'none', phone: null })
    expect(await db.chatMissedQuestion.count()).toBe(1)

    const id = await idOf(parking.question)
    expect(await reviewFaq(as(secretary), id, true)).toEqual({ ok: false, message: copy.denied })
    expect((await db.chatFaq.findFirstOrThrow()).status).toBe(FaqStatus.Pending)

    expect(await reviewFaq(as(manager), id, true)).toMatchObject({ ok: true, note: copy.published })
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      status: FaqStatus.Published,
      createdById: secretary.userId,
      reviewedById: manager.userId,
      reviewedAt: NOW,
    })
    // The sentence nobody could answer is answered now, so it leaves the list.
    expect(await db.chatMissedQuestion.count()).toBe(0)

    expect(await visit(A, 'جای پارک هست؟')).toEqual({
      kind: 'answer',
      question: parking.question,
      answer: parking.answer,
    })
    expect(await starters()).toEqual([...words.starters, parking.question])
  })

  it('publishes at once for a secretary who was given the permission', async () => {
    const result = await saveFaq(as(trusted), parking)
    expect(result).toMatchObject({ ok: true, note: copy.published })
    if (result.ok) expect(result.state.publisher).toBe(true)
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      status: FaqStatus.Published,
      reviewedById: trusted.userId,
    })
    expect((await visit(A, 'پارکینگ دارین')).kind).toBe('answer')
  })

  it('lets a manager reject, and the writer correct and send again', async () => {
    await saveFaq(as(secretary), parking)
    const id = await idOf(parking.question)
    expect(await reviewFaq(as(manager), id, false)).toMatchObject({ ok: true, note: copy.rejected })
    expect((await visit(A, 'پارکینگ دارید؟')).kind).toBe('none')

    const again = await saveFaq(as(secretary), {
      ...parking,
      id,
      answer: 'بله، در طبقه‌ی منفی یک.',
    })
    expect(again).toMatchObject({ ok: true, note: copy.proposed })
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      status: FaqStatus.Pending,
      answer: 'بله، در طبقه‌ی منفی یک.',
      reviewedById: null,
    })
  })

  it('refuses a secretary who touches a published row or another person’s row', async () => {
    await saveFaq(as(manager), parking)
    const id = await idOf(parking.question)

    expect(await saveFaq(as(secretary), { ...parking, id, answer: 'خیر' })).toEqual({
      ok: false,
      message: copy.denied,
    })
    expect(await removeFaq(as(secretary), id)).toEqual({ ok: false, message: copy.denied })
    expect(await savePhone(as(secretary), '02188123456')).toEqual({
      ok: false,
      message: copy.denied,
    })
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      status: FaqStatus.Published,
      answer: parking.answer,
    })
    expect(await db.chatBoxSettings.count()).toBe(0)

    const state = await boxState(as(secretary))
    expect(state.publisher).toBe(false)
    expect(state.faqs).toMatchObject([{ question: parking.question, mine: false }])
  })

  it('is closed to a person whose manage_leads was taken away', async () => {
    const barred: Who = { ...secretary, revoked: [Permission.ManageLeads] }
    await expect(boxState(as(barred))).rejects.toThrow()
    expect(await saveFaq(as(barred), parking)).toEqual({ ok: false, message: copy.denied })
    expect(await db.chatFaq.count()).toBe(0)
  })

  it('holds one row per question, however it is spelt', async () => {
    await saveFaq(as(manager), parking)
    expect(await saveFaq(as(secretary), { ...parking, question: 'پاركينگ داريد' })).toEqual({
      ok: false,
      message: copy.duplicate,
    })
    expect(await saveFaq(as(manager), { ...parking, answer: ' ' })).toEqual({
      ok: false,
      message: copy.short,
    })
    expect(await db.chatFaq.count()).toBe(1)
  })

  it('adds the catalog’s samples once, published for a manager', async () => {
    await saveFaq(as(manager), parking)
    expect(await addSamples(as(manager))).toMatchObject({ ok: true, note: copy.samplesDone })
    expect(await db.chatFaq.count({ where: { status: FaqStatus.Published } })).toBe(
      samples.length + 1,
    )
    await addSamples(as(manager))
    expect(await db.chatFaq.count()).toBe(samples.length + 1)
    expect((await visit(A, 'میخوام وقت بگیرم')).kind).toBe('answer')
  })

  it('is seeded with the same samples, published and with no author, and only once', async () => {
    const author = { userId: null, publish: true, now: NOW }
    expect(await storeSamples(db, A, author)).toBe(samples.length)
    expect(await storeSamples(db, A, author)).toBe(0)
    expect(await db.chatFaq.count({ where: { tenantId: A, status: FaqStatus.Published } })).toBe(
      samples.length,
    )
    expect(await db.chatFaq.count({ where: { tenantId: B } })).toBe(0)
    for (const sample of samples) {
      expect(await visit(A, sample.question)).toMatchObject({
        kind: 'answer',
        answer: sample.answer,
      })
      for (const alternate of sample.alternates) {
        expect(await visit(A, alternate)).toMatchObject({ kind: 'answer', answer: sample.answer })
      }
    }
  })
})

describe('a question nobody wrote an answer for', () => {
  it('is answered with the support phone, then the clinic’s, then the contact page', async () => {
    expect(await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')).toEqual({ kind: 'none', phone: null })

    await db.clinic.updateMany({ where: { tenantId: A }, data: { phone: '02122000000' } })
    expect(await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')).toEqual({
      kind: 'none',
      phone: '02122000000',
    })

    expect(await savePhone(as(manager), '۰۲۱-۸۸ ۱۲ ۳۴ ۵۶')).toMatchObject({ ok: true })
    expect(await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')).toEqual({
      kind: 'none',
      phone: '02188123456',
    })

    expect(await savePhone(as(manager), 'تماس')).toEqual({ ok: false, message: copy.phoneInvalid })
    expect(await savePhone(as(manager), '')).toMatchObject({ ok: true })
    expect(await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')).toEqual({
      kind: 'none',
      phone: '02122000000',
    })
  })

  it('is kept once and counted, with no number a person could be reached by', async () => {
    await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')
    await visit(A, 'بيمه تكميلی قبول می‌کنید')
    await visit(A, 'شماره من 0912 345 6789 است، بیمه دارید؟')
    await visit(A, 'سلام')

    const rows = await db.chatMissedQuestion.findMany({ orderBy: { createdAt: 'asc' } })
    expect(rows.map((row) => [row.question, row.askedCount])).toEqual([
      ['بیمه تکمیلی قبول می‌کنید؟', 2],
      ['شماره من … است، بیمه دارید؟', 1],
    ])
  })

  it('becomes an answer the moment the desk writes one from the list', async () => {
    await visit(A, 'بیمه تکمیلی قبول می‌کنید؟')
    const state = await boxState(as(trusted))
    const missed = state.missed[0]
    expect(missed?.question).toBe('بیمه تکمیلی قبول می‌کنید؟')

    await saveFaq(as(trusted), {
      question: missed?.question ?? '',
      alternates: 'با بیمه هم حساب می‌کنید؟',
      answer: 'در حال حاضر با بیمه‌ی تکمیلی قرارداد نداریم.',
      ...(missed ? { missed: missed.id } : {}),
    })
    expect(await db.chatMissedQuestion.count()).toBe(0)
    expect(await visit(A, 'بیمه قبول میکنید')).toMatchObject({
      kind: 'answer',
      answer: 'در حال حاضر با بیمه‌ی تکمیلی قرارداد نداریم.',
    })
  })

  it('is kept when a visitor says none of the offered questions was theirs', async () => {
    await addSamples(as(manager))
    expect((await visit(A, 'نوبت')).kind).toBe('suggest')
    expect(await db.chatMissedQuestion.count()).toBe(0)

    expect((await visit(A, 'نوبت', true)).kind).toBe('none')
    const state = await boxState(as(secretary))
    expect(state.missed.map((row) => row.question)).toEqual(['نوبت'])

    const id = state.missed[0]?.id ?? ''
    expect(await dismissMissed(as(secretary), id)).toMatchObject({ ok: true })
    expect(await db.chatMissedQuestion.count()).toBe(0)
  })
})

/** A doctor of clinic A, with the role's membership. */
let doctors = 0
async function addDoctor(id: string, firstName: string, lastName: string, tenantId = A) {
  doctors += 1
  await db.user.create({
    data: {
      id,
      tenantId,
      mobile: `0935000${1000 + doctors}`,
      firstName,
      lastName,
      passwordHash: 'x',
    },
  })
  await db.membership.create({ data: { userId: id, tenantId, role: Role.Doctor } })
}

async function addService(
  id: string,
  name: string,
  doctorIds: string[],
  more: { price?: bigint; showPriceOnSite?: boolean; tenantId?: string } = {},
) {
  const tenantId = more.tenantId ?? A
  await db.service.create({
    data: {
      id,
      tenantId,
      name,
      searchName: name,
      category: 'عمومی',
      price: more.price ?? 5_000_000n,
      durationMinutes: 45,
      showPriceOnSite: more.showPriceOnSite ?? true,
    },
  })
  for (const doctorId of doctorIds) {
    await db.serviceDoctor.create({ data: { tenantId, serviceId: id, doctorId } })
  }
}

async function told(question: string, tenant = A): Promise<string> {
  const reply = await visit(tenant, question)
  if (reply.kind !== 'answer') throw new Error(`«${question}» was answered with ${reply.kind}`)
  return reply.answer
}

describe('the clinic’s own rows', () => {
  beforeEach(async () => {
    await addDoctor('doc-1', 'سارا', 'نادری')
    await addDoctor('doc-2', 'علی', 'رضایی')
    await addService('svc-1', 'لیزر موهای زائد', ['doc-1', 'doc-2'])
    await addService('svc-2', 'تزریق بوتاکس', ['doc-1'], { showPriceOnSite: false })
  })

  it('answers a greeting and what it can do with nothing stored', async () => {
    expect(await told('سلام')).toContain('مرکزی')
    expect(await told('تو چی بلدی؟')).toBe(words.skills)
    expect(await db.chatMissedQuestion.count()).toBe(0)
  })

  it('lists the services with a price only where the clinic shows it', async () => {
    const answer = await told('چه خدماتی ارائه می‌دهید؟')
    expect(answer).toContain('لیزر موهای زائد — ۴۵ دقیقه — ۵۰۰٬۰۰۰ تومان')
    expect(answer).toMatch(/تزریق بوتاکس — ۴۵ دقیقه$/m)
    expect(await told('چه خدماتی دارید')).toBe(answer)
    expect(await told('چه خدماتی ارائه میشه؟')).toBe(answer)
  })

  it('counts the doctors and says what each one offers', async () => {
    const answer = await told('چه پزشکانی دارید؟')
    expect(answer).toContain('۲ پزشک')
    expect(answer).toContain('دکتر سارا نادری — تزریق بوتاکس، لیزر موهای زائد')
    expect(answer).toContain('دکتر علی رضایی — لیزر موهای زائد')
    expect(await told('دکتر رضایی چه خدماتی ارائه میده؟')).toContain('• لیزر موهای زائد')
  })

  it('knows a doctor the moment one is added, renamed, moved or taken off', async () => {
    await addDoctor('doc-3', 'مینا', 'کریمی')
    expect(await told('چند تا دکتر دارید')).toContain('۳ پزشک')
    expect(await told('دکتر کریمی')).toBe(
      'دکتر مینا کریمی از پزشکان کلینیک است. هنوز خدمتی برای ایشان در سایت ثبت نشده است.',
    )

    await db.serviceDoctor.create({ data: { tenantId: A, serviceId: 'svc-2', doctorId: 'doc-3' } })
    expect(await told('دکتر کریمی')).toContain('• تزریق بوتاکس')

    await db.user.update({ where: { id: 'doc-3' }, data: { lastName: 'احمدی' } })
    expect(await told('چه پزشکانی دارید؟')).toContain('دکتر مینا احمدی — تزریق بوتاکس')
    expect(await told('چه پزشکانی دارید؟')).not.toContain('کریمی')

    await db.membership.updateMany({ where: { userId: 'doc-3' }, data: { isActive: false } })
    const after = await told('چه پزشکانی دارید؟')
    expect(after).toContain('۲ پزشک')
    expect(after).not.toContain('احمدی')
  })

  it('follows a service that is edited or closed', async () => {
    expect(await told('قیمت لیزر')).toContain('قیمت: ۵۰۰٬۰۰۰ تومان')
    await db.service.update({ where: { id: 'svc-1' }, data: { price: 7_000_000n } })
    expect(await told('هزینه لیزر چقدره')).toContain('قیمت: ۷۰۰٬۰۰۰ تومان')
    expect(await told('بوتاکس چنده')).toContain(words.priceHidden)

    await db.service.update({ where: { id: 'svc-1' }, data: { isActive: false } })
    expect(await told('چه خدماتی دارید')).not.toContain('لیزر')
  })

  it('leaves the desk’s own stored sentence, and what no row answers, to the desk', async () => {
    await saveFaq(as(manager), {
      question: 'چه خدماتی دارید؟',
      alternates: '',
      answer: 'فهرست کامل در صفحه‌ی خدمات است.',
    })
    expect(await told('چه خدماتی دارید؟')).toBe('فهرست کامل در صفحه‌ی خدمات است.')
    expect(await told('خدماتتون چیه')).toContain('لیزر موهای زائد')
    expect((await visit(A, 'لیزر درد دارد؟')).kind).toBe('none')
  })

  it('never tells one clinic’s services or doctors on another clinic’s site', async () => {
    const answer = await told('چه پزشکانی دارید؟', B)
    expect(answer).toBe(words.noDoctors)
    expect(await told('چه خدماتی دارید', B)).toBe(words.noServices)
    expect((await visit(B, 'دکتر نادری')).kind).toBe('none')
  })
})

describe('two clinics', () => {
  it('never answer with, list or change each other’s questions', async () => {
    await saveFaq(as(manager), parking)
    const id = await idOf(parking.question)

    expect((await visit(B, 'پارکینگ دارید؟')).kind).toBe('none')
    ref.tenant = B
    expect(await starters()).toEqual([...words.starters])

    const theirs = await boxState(as(otherManager))
    expect(theirs.faqs).toEqual([])
    // The sentence the other clinic's visitor asked is the other clinic's alone.
    expect(theirs.missed.map((row) => row.question)).toEqual(['پارکینگ دارید؟'])
    expect((await boxState(as(manager))).missed).toEqual([])

    expect(await reviewFaq(as(otherManager), id, false)).toEqual({
      ok: false,
      message: copy.missing,
    })
    expect(await removeFaq(as(otherManager), id)).toEqual({ ok: false, message: copy.missing })
    expect(await saveFaq(as(otherManager), { ...parking, id })).toEqual({
      ok: false,
      message: copy.missing,
    })
    expect(await db.chatFaq.findFirstOrThrow()).toMatchObject({
      tenantId: A,
      status: FaqStatus.Published,
    })

    // The same title is a different clinic's own question, not a duplicate.
    expect(await saveFaq(as(otherManager), parking)).toMatchObject({ ok: true })
    expect(await db.chatFaq.count()).toBe(2)
  })
})

describe('AI_ENABLED=false', () => {
  beforeEach(() => {
    vi.stubEnv('AI_ENABLED', 'false')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('answers no visitor, offers no chip and keeps no question', async () => {
    await addDoctor('doc-8', 'سارا', 'نادری')
    expect(await saveFaqWhileOn(parking)).toMatchObject({ ok: true })

    expect(await visit(A, 'چه پزشکانی دارید؟')).toEqual({ kind: 'none', phone: null })
    expect(await visit(A, 'پارکینگ دارید؟')).toEqual({ kind: 'none', phone: null })
    expect(await visit(A, 'یک پرسش بی‌پاسخ', true)).toEqual({ kind: 'none', phone: null })
    expect(await starters()).toEqual([])
    expect(await db.chatMissedQuestion.count()).toBe(0)
  })

  it('refuses the panel’s own reads and writes, whoever asks', async () => {
    await expect(boxState(as(manager))).rejects.toThrow('AI_ENABLED')
    expect(await saveFaq(as(manager), parking)).toEqual({ ok: false, message: copy.error })
    expect(await db.chatFaq.count()).toBe(0)
  })

  it('is back as it was the moment the variable is taken away', async () => {
    await addDoctor('doc-8', 'سارا', 'نادری')
    vi.unstubAllEnvs()
    expect(await told('چه پزشکانی دارید؟')).toContain('دکتر سارا نادری')
  })
})

/** Stores a question with the switch on, for a test that then runs with it off. */
async function saveFaqWhileOn(input: Parameters<typeof saveFaq>[1]) {
  vi.unstubAllEnvs()
  const result = await saveFaq(as(manager), input)
  vi.stubEnv('AI_ENABLED', 'false')
  return result
}

// Last in the file: it drops a table, and the database is deleted after it.
describe('a database the migration has not reached', () => {
  it('still answers from the clinic’s own rows', async () => {
    await addDoctor('doc-9', 'سارا', 'نادری')
    await db.$executeRawUnsafe('ALTER TABLE chat_faqs RENAME TO chat_faqs_away')
    try {
      expect(await told('چه پزشکانی دارید؟')).toContain('دکتر سارا نادری')
    } finally {
      await db.$executeRawUnsafe('ALTER TABLE chat_faqs_away RENAME TO chat_faqs')
    }
  })

  it('still gives the visitor the clinic’s phone, and the panel a failure it can show', async () => {
    await db.clinic.updateMany({ where: { tenantId: A }, data: { phone: '02122000000' } })
    await db.$executeRawUnsafe('DROP TABLE "chat_faqs"')

    expect(await visit(A, 'پارکینگ دارید؟')).toEqual({ kind: 'none', phone: '02122000000' })
    expect(await starters()).toEqual([...words.starters])
    await expect(boxState(as(manager))).rejects.toThrow()
    expect(await saveFaq(as(manager), parking)).toEqual({ ok: false, message: copy.error })
  })
})
