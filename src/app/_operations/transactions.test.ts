import { beforeAll, afterAll, it, expect, vi } from 'vitest'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { runInTenantScope } from '@/core/db'
import { asTenantId, asUserId } from '@/core/types'
import { seedTenants, TENANT_A } from '@/worker/tests/fixtures'
import { deliverOperations } from '@/worker/operations'
import type { PanelSession } from '@/app/_shell/session'
import { load } from './store'
import { change } from './transactions'
import { plan, ledgerView } from './ledger'
import { fits } from './resources'
import { restrictionsFor } from './permissions'
import type { Area, Data, Staff } from './catalog'
let db: TestDatabase
const tenantId = asTenantId(TENANT_A)
beforeAll(async () => {
  db = await createTestDatabase()
  await seedTenants(db.unscoped)
  await db.unscoped.clinic.create({ data: { id: 'clinic-a', name: 'A', tenantId } })
})
afterAll(async () => {
  if (db) await deleteTestDatabase(db)
})
const session: PanelSession = {
  tenantId,
  role: 'MANAGER',
  permissions: {
    userId: asUserId('a'),
    tenantId,
    role: 'MANAGER',
    clinicId: null,
    overrides: { granted: [], revoked: [] },
  },
}
async function operate(
  area: Area,
  kind: string,
  values: Data,
  action = 'new',
  ref = '',
  panel: Staff = 'admin',
) {
  return runInTenantScope(session.permissions, db.client, async (tx) => {
    const s = await load(tx, session, panel, area, '')
    await s.lock(s.version)
    const form = new FormData()
    for (const [k, v] of Object.entries({ action, kind, ref, ...values })) form.set(k, v)
    await change(s, form)
    return s.list(kind).at(-1)!
  })
}
const doc = {
  document: 'a1',
  party: 'party',
  title: 'sample',
  amount: '101',
  parts: '2',
  interval: '1',
  day: '1400-01-01',
  due: '1400-01-01',
  method: 'نقد',
}
it('splits integer amounts without losing the remainder', () => {
  expect(plan(101, doc).map((r) => r.amount)).toEqual(['51', '50'])
  expect(plan(101, doc)[1]?.due).toBe('1400-02-01')
  expect(() => plan(1, doc)).toThrow()
})
it('reserves the last seat using peak concurrent demand', () => {
  const a = { resource: 'r', day: '1405-01-01', start: '08:00', end: '09:00', units: '1' }
  const b = { ...a, start: '09:00', end: '10:00' }
  expect(fits([a], b, 1)).toBe(true)
  expect(fits([a, b], { ...a, end: '10:00' }, 2)).toBe(true)
  expect(fits([a, b], { ...a, end: '10:00' }, 1)).toBe(false)
})
it('preserves old restrictions and never carries an extra grant across role changes', () => {
  expect(restrictionsFor('DOCTOR', '[]')).toContain('payables')
  const saved = JSON.stringify({ role: 'DOCTOR', enabled: ['payables'] })
  expect(restrictionsFor('DOCTOR', saved)).not.toContain('payables')
  expect(restrictionsFor('SECRETARY', saved)).toContain('payables')
})
it('settles part of a bill and reschedules only the remainder, keeping ledgers isolated', async () => {
  const bill = await operate('payables', 'bill', doc)
  const view = async (area: Area) =>
    runInTenantScope(session.permissions, db.client, async (tx) =>
      ledgerView(await load(tx, session, 'admin', area, ''), '1400-01'),
    )
  const line = (await view('payables')).rows.find(
    (r) => r.kind === 'part' && r.data.amount === '51',
  )!
  const payment = { day: '1400-01-02', amount: '20', method: 'نقد' }
  await expect(operate('receivables', 'part', payment, 'settle', line.ref)).rejects.toThrow()
  await operate('payables', 'part', payment, 'settle', line.ref)
  await expect(
    operate('payables', 'part', { ...payment, amount: '32' }, 'settle', line.ref),
  ).rejects.toThrow()
  await operate('payables', 'part', { ...doc, parts: '3' }, 'split', line.ref)
  const after = await view('payables')
  expect(
    after.rows
      .filter((r) => r.kind === 'part')
      .reduce((n, r) => n + Number(r.data.remainingAmount), 0),
  ).toBe(81)
  expect(after.rows.find((r) => r.ref === bill.ref)?.data.paid).toBe('20')
  expect((await view('receivables')).rows).toHaveLength(0)
})
it('counts expenses in profit only once and removes voided expenses', async () => {
  const cost = await operate('expenses', 'expense', { ...doc, document: 'e1', category: 'rent' })
  const profit = async () =>
    runInTenantScope(
      session.permissions,
      db.client,
      async (tx) =>
        (await ledgerView(await load(tx, session, 'admin', 'costs', ''), '1400-01')).rows.find(
          (r) => r.kind === 'profit',
        )!.data.profit,
    )
  expect(await profit()).toBe('-101')
  await operate('expenses', 'expense', { reason: 'duplicate' }, 'void', cost.ref)
  expect(await profit()).toBe('0')
})
it('posts purchase once, rejects an overdraft and preserves quantity on rollback', async () => {
  const supplier = await operate('suppliers', 'supplier', { name: 'A', enabled: 'فعال' })
  const item = await operate('inventory', 'item', {
    name: 'item',
    code: '001',
    category: 'test',
    pack: 'box',
    unit: 'ml',
    factor: '1',
    minimum: '2',
    tracking: 'الزامی',
    enabled: 'فعال',
  })
  const receipt = await operate('inventory', 'receipt', {
    item: item.ref,
    supplier: supplier.ref,
    day: '1400-01-01',
    warehouse: 'A',
    invoice: '101',
    count: '20',
    price: '2000000',
    lot: '123',
    expiry: '1450-01-01',
  })
  await operate('inventory', 'receipt', {}, 'confirm', receipt.ref)
  await expect(operate('inventory', 'receipt', {}, 'confirm', receipt.ref)).rejects.toThrow()
  const move = { batch: receipt.ref, movement: 'ضایعات', quantity: '1.2', reason: 'test' }
  await operate('inventory', 'move', move)
  await expect(operate('inventory', 'move', { ...move, quantity: '19' })).rejects.toThrow()
  const b = await db.unscoped.operationRecord.findFirstOrThrow({
    where: { tenantId, kind: 'batch' },
  })
  expect(JSON.parse(b.payload)).toMatchObject({ quantity: '18.8' })
})
it('prevents a doctor posting an invoice through the shared action', async () => {
  await expect(operate('inventory', 'item', { name: 'x' }, 'new', '', 'doctor')).rejects.toThrow()
})
it('separates editorial review, release and subsequent draft changes', async () => {
  const content = {
    page: 'خانه',
    type: 'بخش',
    title: 'v1',
    body: 'body',
    position: '1',
    layout: 'عادی',
    tone: 'آبی',
  }
  const r = await operate('cms', 'content', content, 'new', '', 'reception')
  await expect(operate('cms', 'content', {}, 'publish', r.ref, 'reception')).rejects.toThrow()
  await operate('cms', 'content', {}, 'review', r.ref, 'reception')
  await operate('cms', 'content', {}, 'approve', r.ref)
  await operate('cms', 'content', {}, 'publish', r.ref)
  await operate('cms', 'content', { ...content, title: 'v2' }, 'edit', r.ref, 'reception')
  const live = await db.unscoped.operationRecord.findFirstOrThrow({
    where: { tenantId, kind: 'live' },
  })
  expect(JSON.parse(live.payload)).toMatchObject({ title: 'v1' })
})
it('suppresses queued automatic notifications without active customer consent', async () => {
  const where = { tenantId, scope: 'clinic-a', actor: 'a', area: 'disruptions' }
  await db.unscoped.operationRecord.createMany({
    data: [
      { ...where, kind: 'version', ref: 'version', payload: '{}' },
      {
        ...where,
        kind: 'incident',
        ref: 'i',
        payload: JSON.stringify({ delivery: 'خودکار', status: 'فعال', message: 'test' }),
      },
      {
        ...where,
        kind: 'recipient',
        ref: 'r',
        payload: JSON.stringify({ source: 'i', target: 'not-eligible', status: 'در صف' }),
      },
    ],
  })
  const send = vi.fn()
  await deliverOperations(
    tenantId,
    new Date('2026-01-01'),
    { send, status: vi.fn(), reconcile: vi.fn() },
    (work) => runInTenantScope(session.permissions, db.client, work),
  )
  expect(send).not.toHaveBeenCalled()
  const row = await db.unscoped.operationRecord.findFirstOrThrow({
    where: { tenantId, kind: 'recipient' },
  })
  expect(JSON.parse(row.payload)).toMatchObject({ status: 'SUPPRESSED' })
})
