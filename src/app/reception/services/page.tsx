/** The services page under the reception panel; the page itself is `@/app/_services/ServicesView`, one for every panel. */

import type { Metadata } from 'next'

import { SERVICES_PAGE } from '@/app/catalog'
import { ServicesView } from '@/app/_services/ServicesView'

export const metadata: Metadata = { title: SERVICES_PAGE.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <ServicesView panel="reception" searchParams={searchParams} />
}
