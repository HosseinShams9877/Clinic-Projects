import { requireStaffPanel } from '@/app/_shell/session'
import { mayOpen } from '@/app/_shell/features'
import { can } from '@/modules/roles-permissions'
import { notFound } from 'next/navigation'
import Shared from '@/app/admin/appointments/page'
import Home from '../page'
export default async function Calendar({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireStaffPanel('doctor')
  if (mayOpen(session.permissions, 'appointments')) return Shared({ searchParams })
  if (!can(session.permissions, 'view_own_schedule')) notFound()
  return Home({ searchParams: Promise.resolve({ ...(await searchParams), calendar: 'own' }) })
}
