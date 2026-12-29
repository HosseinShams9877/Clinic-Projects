/** The campaigns page under the reception panel; the page itself is `@/app/_campaigns/CampaignsView`, one for every panel. */

import type { Metadata } from 'next'

import { CAMPAIGNS_PAGE } from '@/app/catalog'
import { CampaignsView } from '@/app/_campaigns/CampaignsView'

export const metadata: Metadata = { title: CAMPAIGNS_PAGE.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <CampaignsView panel="reception" searchParams={searchParams} />
}
