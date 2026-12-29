import { requireStaffPanel } from '@/app/_shell/session'
import { DeskChat } from '@/app/_desk-agent/DeskChat'
import { deskOptions } from '@/app/_desk-agent/actions'
import { copy } from '@/app/_desk-agent/catalog'

export const metadata = { title: copy.title }
export default async function Page() {
  await requireStaffPanel('admin')
  const options = await deskOptions('admin').catch(() => null)
  return options ? <DeskChat panel="admin" options={options} /> : <p role="alert">{copy.failed}</p>
}
