/** «تنظیم چت‌باکس» under the doctor panel: open to whoever holds `manage_leads`. */

import { Permission } from '@/core/constants'

import { ChatSettings } from '@/app/_chat-faq/ChatSettings'
import { boxState } from '@/app/_chat-faq/actions'
import { copy } from '@/app/_chat-faq/catalog'
import { requireAiPage } from '@/app/_shell/ai'
import { requirePanelPermission } from '@/app/_shell/session'

export const metadata = { title: copy.title }

export default async function Page() {
  requireAiPage()
  await requirePanelPermission('doctor', Permission.ManageLeads)
  const state = await boxState('doctor').catch(() => null)
  return state ? <ChatSettings panel="doctor" initial={state} /> : <p role="alert">{copy.failed}</p>
}
