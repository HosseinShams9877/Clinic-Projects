/** The leads page under the reception panel; the page itself is `@/app/_customers/LeadsView`, one for every panel. */

import type { Metadata } from 'next'

import { LEADS_PAGE } from '@/app/catalog'
import { LeadsView } from '@/app/_customers/LeadsView'

export const metadata: Metadata = { title: LEADS_PAGE.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <LeadsView panel="reception" searchParams={searchParams} />
}
