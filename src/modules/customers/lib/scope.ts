/**
 * Which customers a person reads: the clinic's whole file, or a doctor's own patients.
 *
 * `view_all_customers` is the whole file. Without it — a doctor, by default — the
 * person reads only their own patients, and "own" is two facts: the customer names
 * them as the primary doctor, or the customer has had an appointment with them.
 * The second is what makes the scope hold for a clinic's day-to-day customers:
 * the primary doctor is a column few flows write, and a doctor's patient is first
 * of all the person they treated.
 *
 * One file, because the list, the search and the single-customer reads must agree:
 * a customer a doctor can find is a customer whose file they can open, and no other.
 */

import type { TenantContext } from '@/core/tenant'
import { can } from '@/modules/roles-permissions'

/** The filter that keeps a query to one doctor's own patients. */
export function ownPatientsFilter(userId: string) {
  return {
    OR: [{ primaryDoctorId: userId }, { appointments: { some: { doctorId: userId } } }],
  }
}

/** The `where` of every customer in the caller's reach. */
export function customersInReach(ctx: TenantContext) {
  return can(ctx, 'view_all_customers')
    ? { tenantId: ctx.tenantId }
    : { tenantId: ctx.tenantId, ...ownPatientsFilter(ctx.userId) }
}

/**
 * The `where` one customer is read through. A customer outside the caller's reach
 * is not found, the same as one that does not exist.
 */
export function customerScope(ctx: TenantContext, customerId: string) {
  return { id: customerId, ...customersInReach(ctx) }
}
