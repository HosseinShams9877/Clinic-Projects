import { Permission as P } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'
import { can } from '@/modules/roles-permissions'

export const features = {
  appointments: [P.ViewAllSchedules, P.ManageAppointments],
  customers: [P.ViewAllCustomers, P.ViewOwnCustomerRecords],
  cycles: [P.ActOnCycles, P.ViewOwnCycles],
  leads: [P.ManageLeads],
  campaigns: [P.ManageCampaigns],
  staff: [P.ManageUsers],
  services: [P.ManageServices],
  settings: [P.ManageClinicSettings],
  debts: [P.ViewDebts],
  installments: [P.ViewDebts],
  'financial-reports': [P.ViewDebts],
} as const
export type Feature = keyof typeof features
export function mayOpen(ctx: TenantContext, key: Feature) {
  // Only the doctor routes provide a personal list. Other panels load clinic-wide data.
  if (ctx.role !== 'DOCTOR' && (key === 'customers' || key === 'cycles')) {
    return can(ctx, features[key][0])
  }
  return features[key].some((p) => can(ctx, p))
}
export const privilegedFeatures = ['services', 'settings', 'staff', 'campaigns', 'leads'] as const
