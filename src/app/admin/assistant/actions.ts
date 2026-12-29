'use server'

import { requireAi } from '@/app/_shell/ai'
import { resolveStaffPanel } from '@/app/_shell/session'
import { prisma, runInTenantReadScope } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { doctorPerformance } from '@/modules/doctor-ai'

export async function analyzeDoctors() {
  requireAi()
  const { permissions } = await resolveStaffPanel('admin')
  const now = realClock()
  return runInTenantReadScope(permissions, prisma(), tx => doctorPerformance(tx, permissions, now))
}
