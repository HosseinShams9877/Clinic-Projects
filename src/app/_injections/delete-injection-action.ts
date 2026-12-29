'use server'

/**
 * «حذف» on one injection record.
 *
 * A record of what was injected is part of the customer's medical file, so taking
 * one away is held to the same rule as writing one (`recordInjection`): a doctor,
 * and then only their own record, or a person holding `record_appointment_result`.
 * The delete runs inside the caller's tenant scope and names the tenant in its
 * `where`, so an id from another clinic deletes nothing.
 */

import { revalidatePath } from 'next/cache'

import { Permission, Role } from '@/core/constants'
import { prisma, runInTenantScope } from '@/core/db'
import { can } from '@/modules/roles-permissions'

import { resolveAnyStaffPanel } from '@/app/_shell/session'

export async function deleteInjection(
  id: string,
): Promise<{ readonly ok: true } | { readonly ok: false }> {
  try {
    const session = await resolveAnyStaffPanel()
    const ctx = session.permissions
    const mayAny = can(ctx, Permission.RecordAppointmentResult)
    if (!mayAny && ctx.role !== Role.Doctor) return { ok: false }

    const { count } = await runInTenantScope(ctx, prisma(), (tx) =>
      tx.injectionRecord.deleteMany({
        where: { id, tenantId: ctx.tenantId, ...(mayAny ? {} : { doctorId: ctx.userId }) },
      }),
    )
    if (count !== 1) return { ok: false }
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch {
    return { ok: false }
  }
}
