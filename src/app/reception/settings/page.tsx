/** The settings page under the reception panel; the page itself is `@/app/_settings/SettingsView`, one for every panel. */

import type { Metadata } from 'next'

import { SETTINGS_FIELDS } from '@/modules/settings'
import { SettingsView } from '@/app/_settings/SettingsView'

export const metadata: Metadata = { title: SETTINGS_FIELDS.title }

export default function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <SettingsView panel="reception" searchParams={searchParams} />
}
