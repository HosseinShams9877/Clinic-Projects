import { TenantResolutionError } from '@/core/db/context'
import { StaffLicenseError } from '@/modules/license'
import { redirect, notFound } from 'next/navigation'
import { resolveAnyStaffPanel } from './session'
import { ROLE_PANEL } from './navigation'
import { mayOpen, type Feature } from './features'
export async function requireFeature(feature: Feature) {
  const session = await resolveAnyStaffPanel().catch((error: unknown) => {
    if (error instanceof StaffLicenseError) redirect('/license')
    if (error instanceof TenantResolutionError) redirect('/login')
    throw error
  })
  if (!mayOpen(session.permissions, feature)) notFound()
  const panel = ROLE_PANEL[session.role]
  if (!panel || panel === 'account') notFound()
  return { ...session, panel, basePath: '/' + panel + '/' + feature }
}
