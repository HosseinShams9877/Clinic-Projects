import { prisma, runInTenantReadScope } from '@/core/db'
import { can } from '@/modules/roles-permissions'
import type { PanelSession } from '../_shell/session'

/** A directory link may point to someone outside the popup's recent customer list. */
export async function bookingCustomer(session: PanelSession, id: unknown) {
  const ctx = session.permissions
  if (
    typeof id !== 'string' ||
    !id ||
    !can(ctx, 'manage_appointments') ||
    !can(ctx, 'view_all_customers')
  )
    return null
  return runInTenantReadScope(ctx, prisma(), (tx) =>
    tx.customer.findFirst({
      where: {
        id,
        tenantId: session.tenantId,
        isActive: true,
        ...(ctx.clinicId
          ? { OR: [{ primaryClinicId: null }, { primaryClinicId: ctx.clinicId }] }
          : {}),
      },
      select: { id: true, firstName: true, lastName: true, mobile: true },
    }),
  )
}
