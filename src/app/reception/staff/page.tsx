/** The staff page under the reception panel; the page itself is `@/app/_staff/StaffView`, one for every panel. */

import type { Metadata } from 'next'

import { STAFF_PAGE } from '@/app/catalog'
import { StaffView } from '@/app/_staff/StaffView'

export const metadata: Metadata = { title: STAFF_PAGE.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <StaffView panel="reception" searchParams={searchParams} />
}
