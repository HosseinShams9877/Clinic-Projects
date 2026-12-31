import { requireFeature } from '@/app/_shell/feature-session'
import { navFinance } from '@/app/catalog'
import { AccountsPage } from '@/app/_payments/accounts-page'

export const metadata = { title: navFinance.receivable }
export const dynamic = 'force-dynamic'
export default async function InstallmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireFeature('installments')
  const values = await searchParams
  const params = Object.fromEntries(
    Object.entries(values).filter((pair): pair is [string, string] => typeof pair[1] === 'string'),
  )
  return <AccountsPage session={session} panel={session.panel} params={params} />
}
