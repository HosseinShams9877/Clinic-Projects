/**
 * Toggle 5 — «منشی بتواند قیمت خدمت را تغییر دهد» — as a rule the catalogue's writes keep.
 *
 * `10-testing-strategy.md` §5.1's row 5: a secretary edits a service price while the
 * toggle is on and is refused while it is off. The default is **off**, with the
 * specification's own reason — the price must stay uniform.
 *
 * The toggle narrows `manage_services`; it does not replace it. A secretary's default
 * column stops before `manage_services`, so every secretary below holds it by a
 * manager's own grant — the only way a secretary reaches the catalogue at all — and the
 * cases then ask what the toggle lets that secretary do:
 *
 * - **change a price or a deposit** — only while the toggle is on;
 * - **create a service**, which is setting a price — only while the toggle is on;
 * - **edit anything else** (the name, the duration), or re-send the price the row
 *   already holds, the way an edit form does — always.
 *
 * The manager is the control in each direction: the toggle is about the desk.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { Permission, Role } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { asClinicId, asTenantId, asUserId, type TenantId, type UserId } from '@/core/types'
import type { PrismaClient } from '@prisma/client'

import { MESSAGES } from '../catalog'
import { createService, updateService } from '../index'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

const TENANT_ID: TenantId = asTenantId('tenant-price-toggle')
const CLINIC_ID = asClinicId('clinic-price-toggle')
const MANAGER_ID: UserId = asUserId('manager-price-toggle')
const SECRETARY_ID: UserId = asUserId('secretary-price-toggle')
const SERVICE_ID = 'service-price-toggle'

/** ۸۰۰٬۰۰۰ تومان, in Rial. */
const PRICE = 8_000_000n
/** ۲۰۰٬۰۰۰ تومان, in Rial. */
const DEPOSIT = 2_000_000n

let database: TestDatabase
let unscoped: PrismaClient

beforeAll(async () => {
  database = await createTestDatabase()
  unscoped = database.unscoped
})

afterAll(async () => {
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  await unscoped.$transaction([
    unscoped.serviceDoctor.deleteMany(),
    unscoped.appointment.deleteMany(),
    unscoped.service.deleteMany(),
    unscoped.clinic.deleteMany(),
    unscoped.tenantSettings.deleteMany(),
    unscoped.tenant.deleteMany(),
  ])

  await unscoped.tenant.createMany({
    data: [{ id: TENANT_ID, slug: 'price-toggle', name: 'الف', isActive: true }],
  })
  await unscoped.clinic.createMany({
    data: [{ id: CLINIC_ID, tenantId: TENANT_ID, name: 'کلینیک الف', isActive: true }],
  })
  await unscoped.tenantSettings.createMany({
    data: [{ tenantId: TENANT_ID, utcOffsetMinutes: 210 }],
  })
  await unscoped.service.createMany({
    data: [
      {
        id: SERVICE_ID,
        tenantId: TENANT_ID,
        name: 'لیزر',
        searchName: 'لیزر',
        category: 'LASER',
        price: PRICE,
        depositAmount: DEPOSIT,
        durationMinutes: 30,
        isActive: true,
      },
    ],
  })
})

function context(userId: UserId, role: Role, granted: readonly Permission[] = []): TenantContext {
  return Object.freeze({
    userId,
    tenantId: TENANT_ID,
    clinicId: CLINIC_ID,
    role,
    overrides: Object.freeze({ granted: [...granted], revoked: [] }),
  })
}

const manager = () => context(MANAGER_ID, Role.Manager)
/** A secretary the manager granted the catalogue to. */
const secretary = () => context(SECRETARY_ID, Role.Secretary, [Permission.ManageServices])

async function setEditPrice(on: boolean): Promise<void> {
  await unscoped.tenantSettings.update({
    where: { tenantId: TENANT_ID },
    data: { toggles: JSON.stringify({ SECRETARY_EDIT_PRICE: on }) },
  })
}

const stored = () => unscoped.service.findUniqueOrThrow({ where: { id: SERVICE_ID } })

function update(
  ctx: TenantContext,
  patch: { price?: bigint; depositAmount?: bigint; name?: string; durationMinutes?: number },
) {
  return updateService({ tx: unscoped as never, ctx, serviceId: SERVICE_ID, ...patch })
}

function create(ctx: TenantContext) {
  return createService({
    tx: unscoped as never,
    ctx,
    name: 'بوتاکس',
    price: 5_000_000n,
    durationMinutes: 20,
  })
}

describe('toggle 5 off — the default', () => {
  it('refuses a secretary changing the price, and leaves the row as it was', async () => {
    await expect(update(secretary(), { price: PRICE + 10n })).rejects.toMatchObject({
      messageKey: 'service.priceLocked',
    })
    expect((await stored()).price).toBe(PRICE)
  })

  it('refuses a secretary changing the deposit', async () => {
    await setEditPrice(false)

    await expect(update(secretary(), { depositAmount: 0n })).rejects.toMatchObject({
      messageKey: 'service.priceLocked',
    })
    expect((await stored()).depositAmount).toBe(DEPOSIT)
  })

  it('refuses the whole edit when a price change rides along with a rename', async () => {
    await expect(
      update(secretary(), { name: 'لیزر جدید', price: PRICE * 2n }),
    ).rejects.toMatchObject({ messageKey: 'service.priceLocked' })

    const row = await stored()
    expect(row.name).toBe('لیزر')
    expect(row.price).toBe(PRICE)
  })

  it('refuses a secretary creating a service, which is setting a price', async () => {
    await expect(create(secretary())).rejects.toMatchObject({ messageKey: 'service.priceLocked' })
    expect(await unscoped.service.count()).toBe(1)
  })

  it('lets a secretary edit what is not the price, re-sending the price the row holds', async () => {
    // The edit form posts every field; the two money fields arrive unchanged.
    const updated = await update(secretary(), {
      name: 'لیزر الکساندرایت',
      durationMinutes: 45,
      price: PRICE,
      depositAmount: DEPOSIT,
    })

    expect(updated.name).toBe('لیزر الکساندرایت')
    expect(updated.durationMinutes).toBe(45)
    expect(updated.price).toBe(PRICE)
  })

  it('does not bind the manager', async () => {
    await expect(update(manager(), { price: PRICE + 10n })).resolves.toMatchObject({
      price: PRICE + 10n,
    })
    await expect(create(manager())).resolves.toMatchObject({ price: 5_000_000n })
  })

  it('has a sentence that names the fix', () => {
    expect(MESSAGES['service.priceLocked']).not.toBe('')
  })
})

describe('toggle 5 on', () => {
  beforeEach(async () => {
    await setEditPrice(true)
  })

  it('lets a secretary change the price and the deposit', async () => {
    const updated = await update(secretary(), { price: 9_000_000n, depositAmount: 1_000_000n })

    expect(updated.price).toBe(9_000_000n)
    expect(updated.depositAmount).toBe(1_000_000n)
  })

  it('lets a secretary create a service', async () => {
    await expect(create(secretary())).resolves.toMatchObject({ name: 'بوتاکس' })
  })

  it('does not stand in for manage_services: a default secretary is still refused', async () => {
    const defaultSecretary = context(SECRETARY_ID, Role.Secretary)

    await expect(update(defaultSecretary, { price: 9_000_000n })).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
    await expect(create(defaultSecretary)).rejects.toMatchObject({
      messageKey: 'permission.denied',
    })
  })
})
