import { requireStaffPanel } from '@/app/_shell/session'
import { analyzeDoctors } from './actions'
import { AssistantChat } from './AssistantChat'
import { assistant } from '../catalog'

export const metadata = { title: assistant.title }

export default async function AssistantPage({ searchParams }: {
  searchParams: Promise<{ report?: string }>
}) {
  await requireStaffPanel('admin')
  const requested = (await searchParams).report === 'doctors'
  const initial = requested ? await analyzeDoctors().catch(() => null) : null
  return <AssistantChat initial={initial} failed={requested && !initial} />
}
