import { afterAll, beforeAll, expect, it } from 'vitest'

import { runInTenantReadScope, tenantContextOf } from '@/core/db'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { readManagerHome, readNewCustomersThisMonth } from '@/modules/dashboard'

const NOW = new Date('2026-10-06T10:00:00Z')
const tenant = tenantContextOf({ tenantId: 'dashboard-test' })
let database: TestDatabase | undefined

beforeAll(async () => {
  database = await createTestDatabase()
  await database.unscoped.tenant.create({
    data: { id: tenant.tenantId, slug: 'dashboard-test', name: 'Dashboard Test' },
  })
  await database.unscoped.customer.create({
    data: {
      tenantId: tenant.tenantId,
      mobile: '09120000100',
      firstName: 'Test',
      searchName: 'Test',
      lifecycle: 'CUSTOMER',
      createdAt: NOW,
      firstVisitAt: NOW,
    },
  })
})

afterAll(async () => {
  if (database) await deleteTestDatabase(database)
})

it('loads grouped dashboard counts and shares the monthly count with the customer list', async () => {
  if (!database) throw new Error('Dashboard fixture is missing.')

  const result = await runInTenantReadScope(tenant, database.client, async (tx) => ({
    home: await readManagerHome(tx, tenant.tenantId, NOW),
    newCustomers: await readNewCustomersThisMonth(tx, tenant.tenantId, NOW),
  }))

  expect(result).toEqual({
    home: {
      today: { total: 0, completed: 0, noShows: 0, awaitingArrival: 0 },
      month: { newCustomers: 1, cyclesCompleted: 0, cyclesAbandoned: 0 },
      overdueCycles: 0,
      dormantCustomers: 0,
    },
    newCustomers: 1,
  })
})
