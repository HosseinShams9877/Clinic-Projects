/**
 * Toggle 8 — «ساخت خودکار لید از فرم سایت» — at the site's own form.
 *
 * `10-testing-strategy.md` §5.1's row 8: the form makes a lead while the toggle is on
 * and makes none while it is off. Off is the clinic closing the form: the visitor is
 * told to call, and nothing they typed is kept.
 *
 * The toggle is about the site. The desk's own «لید جدید» is a person at the clinic
 * typing what a caller said, and stays open in both positions.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { Role } from '@/core/constants'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { runInTenantScope } from '@/core/db'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId } from '@/core/types'
import { createLead, siteFormOpen } from '@/modules/customers'
import { PUBLIC_FAILURES } from '@/modules/public-site'
import type { PrismaClient } from '@prisma/client'

import { requestConsultation } from './consultation-action'

const A = 'tenant-site-form-a'
const B = 'tenant-site-form-b'

const ref = vi.hoisted(() => ({
  client: null as PrismaClient | null,
  tenant: null as string | null,
}))

vi.mock('@/core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/db')>()
  return { ...actual, prisma: () => ref.client, unscopedPrisma: () => ref.client }
})
vi.mock('@/app/_shell/tenant', () => ({ resolveTenantId: async () => ref.tenant }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

let database: TestDatabase
let db: PrismaClient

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
    db.customer.deleteMany(),
    db.clinic.deleteMany(),
    db.tenantSettings.deleteMany(),
    db.tenant.deleteMany(),
  ])
  await db.tenant.createMany({
    data: [
      { id: A, slug: 'site-form-a', name: 'الف', isActive: true },
      { id: B, slug: 'site-form-b', name: 'ب', isActive: true },
    ],
  })
  ref.tenant = A
})

/** Writes the tenant's toggles as the settings page stores them. */
async function setToggles(tenantId: string, toggles: string | null): Promise<void> {
  await db.tenantSettings.upsert({
    where: { tenantId },
    create: { tenantId, utcOffsetMinutes: 210, toggles },
    update: { toggles },
  })
}

const closeForm = (tenantId = A) =>
  setToggles(tenantId, JSON.stringify({ AUTO_LEAD_FROM_SITE_FORM: false }))

/** What a visitor of `tenantId`'s site sends. */
function send(tenantId: string, mobile = '09121112233') {
  ref.tenant = tenantId
  return requestConsultation({
    firstName: 'نگار',
    lastName: 'امینی',
    mobile,
    service: 'لیزر',
    note: 'عصرها تماس بگیرید',
  })
}

const leads = (tenantId = A) => db.customer.count({ where: { tenantId, lifecycle: 'LEAD' } })

describe('the form while the toggle is on', () => {
  it('makes a lead for a clinic that never opened its settings', async () => {
    expect(await send(A)).toMatchObject({ ok: true })
    expect(await leads()).toBe(1)
    expect(await db.customer.findFirstOrThrow()).toMatchObject({
      mobile: '09121112233',
      firstName: 'نگار',
      acquisitionSource: 'WEBSITE',
    })
  })

  it('makes a lead when the manager left the toggle on', async () => {
    await setToggles(A, JSON.stringify({ AUTO_LEAD_FROM_SITE_FORM: true }))
    expect(await send(A)).toMatchObject({ ok: true })
    expect(await leads()).toBe(1)
  })

  it('stays open when the stored toggles cannot be read', async () => {
    for (const stored of [
      null,
      'not json',
      '[]',
      JSON.stringify({ AUTO_LEAD_FROM_SITE_FORM: 'no' }),
    ]) {
      await setToggles(A, stored)
      expect(await open(A)).toBe(true)
    }
  })
})

describe('the form while the toggle is off', () => {
  beforeEach(async () => {
    await closeForm()
  })

  it('tells the visitor to call and keeps nothing they typed', async () => {
    expect(await send(A)).toEqual({ ok: false, message: PUBLIC_FAILURES.consultation.closed })
    expect(await db.customer.count()).toBe(0)
  })

  it('is closed for the page that decides whether to draw the form', async () => {
    expect(await open(A)).toBe(false)
  })

  it('leaves another clinic’s form as that clinic set it', async () => {
    expect(await open(B)).toBe(true)
    expect(await send(B, '09123334455')).toMatchObject({ ok: true })
    expect(await leads(B)).toBe(1)
    expect(await leads(A)).toBe(0)
  })

  it('still lets the desk write down a lead by hand', async () => {
    const secretary: TenantContext = Object.freeze({
      userId: asUserId('site-form-secretary'),
      tenantId: asTenantId(A),
      clinicId: asClinicId('site-form-clinic'),
      role: Role.Secretary,
      overrides: Object.freeze({ granted: [], revoked: [] }),
    })
    await runInTenantScope(secretary, db, (tx) =>
      createLead({ tx, ctx: secretary, mobile: '09125556677', firstName: 'مینا' }),
    )
    expect(await leads()).toBe(1)
  })

  it('opens again the moment the manager switches it back on', async () => {
    await setToggles(A, JSON.stringify({ AUTO_LEAD_FROM_SITE_FORM: true }))
    expect(await send(A)).toMatchObject({ ok: true })
    expect(await leads()).toBe(1)
  })
})

/** Reads the rule as the contact page does, through a visitor's own scope. */
function open(tenantId: string): Promise<boolean> {
  return runInTenantScope(
    { tenantId: asTenantId(tenantId), clinicId: null, role: 'public', userId: asUserId('public') },
    db,
    (tx) => siteFormOpen(tx, tenantId),
  )
}
