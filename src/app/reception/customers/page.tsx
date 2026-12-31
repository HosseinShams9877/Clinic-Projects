import { DirectoryPage } from '@/app/_customers/directory-page'
import { requireStaffPanel } from '@/app/_shell/session'
import { CUSTOMERS_PAGE } from '@/app/catalog'
import { AddCustomerDialog } from './_components/AddCustomerDialog'
import { mayOpen } from '@/app/_shell/features'
import { notFound } from 'next/navigation'

export const metadata = { title: CUSTOMERS_PAGE.reception.title }
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireStaffPanel('reception')
  if (!mayOpen(session.permissions, 'customers')) notFound()
  return (
    <DirectoryPage
      session={session}
      panel="reception"
      params={await searchParams}
      add={<AddCustomerDialog />}
    />
  )
}
