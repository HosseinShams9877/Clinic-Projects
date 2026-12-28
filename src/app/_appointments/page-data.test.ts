import { afterAll, beforeAll, expect, it } from 'vitest'

import { Role } from '@/core/constants'
import { runInTenantReadScope } from '@/core/db'
import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'
import { asLocalDate, jalaliWeekday } from '@/core/localization'
import type { TenantContext } from '@/core/tenant'
import { asTenantId, asUserId } from '@/core/types'

import { loadAppointmentsPage } from './page-data'

const tenantId = asTenantId('grid-tenant')
const ctx: TenantContext = {
  tenantId,
  userId: asUserId('grid-manager'),
  clinicId: null,
  role: Role.Manager,
  overrides: { granted: [], revoked: [] },
}
const localDate = asLocalDate('1405-07-14')
const weekday = jalaliWeekday(localDate)
let database: TestDatabase | undefined

beforeAll(async () => {
  database = await createTestDatabase()
  const { unscoped } = database
  await unscoped.tenant.create({ data: { id: tenantId, slug: tenantId, name: 'Grid test' } })
  await unscoped.user.createMany({
    data: ['A', 'B', 'C'].map((id, index) => ({
      id, tenantId, mobile: '0912000001' + index, firstName: id, lastName: '', passwordHash: 'test',
    })),
  })
  await unscoped.membership.createMany({
    data: ['A', 'B', 'C'].map((userId) => ({ userId, tenantId, role: Role.Doctor, isActive: true })),
  })
  await unscoped.service.createMany({
    data: [
      { id: 'open', tenantId, name: 'Open service', searchName: 'open service', category: 'test', durationMinutes: 30, price: 0n },
      { id: 'closed', tenantId, name: 'Archived service', searchName: 'archived service', category: 'test', durationMinutes: 30, price: 0n, isActive: false },
    ],
  })
  await unscoped.serviceDoctor.createMany({
    data: [
      { tenantId, doctorId: 'A', serviceId: 'closed' },
      { tenantId, doctorId: 'C', serviceId: 'open' },
    ],
  })
  await unscoped.doctorShiftRange.createMany({
    data: [
      { tenantId, doctorId: 'A', weekday, startTime: '09:00', endTime: '10:00', slotMinutes: 15 },
      { tenantId, doctorId: 'A', weekday, startTime: '11:00', endTime: '12:00', slotMinutes: 30 },
    ],
  })
  await unscoped.doctorWorkingHours.create({
    data: { tenantId, doctorId: 'B', weekday, startTime: '09:00', endTime: '12:00' },
  })
})

afterAll(async () => {
  if (database) await deleteTestDatabase(database)
})

it('keeps both service maps and slot defaults while loading only the selected grid', async () => {
  if (!database) throw new Error('Schedule fixture is missing.')
  const args = { ctx, clinicId: null, localDate }
  const day = await runInTenantReadScope(ctx, database.client, (tx) =>
    loadAppointmentsPage({ ...args, tx, view: 'day' }),
  )
  expect(day.week).toEqual([])
  expect(day.day.servicesByDoctorId).toEqual({ A: ['closed'] })
  expect(day.day.doctorsByServiceId).toEqual({ open: [{ id: 'C', name: 'C' }] })
  expect(day.day.slotMinutesByDoctorId).toEqual({ A: 15, B: 30 })

  const week = await runInTenantReadScope(ctx, database.client, (tx) =>
    loadAppointmentsPage({ ...args, tx, view: 'week' }),
  )
  expect(week.week).toHaveLength(7)
  expect(week.week.find((item) => item.localDate === localDate)?.doctors.map((doctor) => doctor.id))
    .toEqual(['A', 'B'])
})
