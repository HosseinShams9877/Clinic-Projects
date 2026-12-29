import { Permission } from '@/core/constants'
import { requireAiPage } from '@/app/_shell/ai'
import { requirePanelPermission } from '@/app/_shell/session'
import { DeskChat } from '@/app/_desk-agent/DeskChat'
import { deskOptions } from '@/app/_desk-agent/actions'
import { copy } from '@/app/_desk-agent/catalog'

export const metadata = { title: copy.title }
export default async function Page() {
  requireAiPage()
  await requirePanelPermission('reception', Permission.ManageAppointments)
  const options = await deskOptions('reception').catch(() => null)
  return options ? (
    <DeskChat panel="reception" options={options} />
  ) : (
    <p role="alert">{copy.failed}</p>
  )
}
