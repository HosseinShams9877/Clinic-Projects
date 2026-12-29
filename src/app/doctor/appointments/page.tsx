/** The appointments page under the doctor panel; the page itself is `@/app/_appointments/AppointmentsDeskView`, one for every panel. */

import type { Metadata } from 'next'

import { APPOINTMENTS_PAGE } from '@/app/catalog'
import { AppointmentsDeskView } from '@/app/_appointments/AppointmentsDeskView'

export const metadata: Metadata = { title: APPOINTMENTS_PAGE.admin.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <AppointmentsDeskView panel="doctor" searchParams={searchParams} />
}
