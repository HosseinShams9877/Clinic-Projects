/** The cycles page under the reception panel; the page itself is `@/app/_cycles/CyclesBoardView`, one for every panel. */

import type { Metadata } from 'next'

import { CYCLES_PAGE } from '@/app/catalog'
import { CyclesBoardView } from '@/app/_cycles/CyclesBoardView'

export const metadata: Metadata = { title: CYCLES_PAGE.reception.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <CyclesBoardView panel="reception" searchParams={searchParams} />
}
