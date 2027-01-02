import { APPOINTMENT_STATUS_LABELS } from '@/modules/appointments'
import { VisitList } from './visit-list'
type Visit = {
  id: string
  localDate: string
  localTime: string
  service: { name: string } | null
  doctor: { firstName: string; lastName: string | null }
  serviceOutcome?: string | null
  status: string
  cycleId: string | null
  durationMinutes: number
  priceAtBooking: bigint
}
export function VisitHistory({ rows, active }: { rows: readonly Visit[]; active: number }) {
  const counts = new Map<string, number>()
  const visits = rows.map((r) => ({
    id: r.id,
    date: r.localDate,
    time: r.localTime,
    service: r.service?.name ?? '—',
    doctor: [r.doctor.firstName, r.doctor.lastName].filter(Boolean).join(' '),
    status:
      r.serviceOutcome === 'NOT_DONE'
        ? 'حاضر · انجام نشد'
        : (APPOINTMENT_STATUS_LABELS[r.status as keyof typeof APPOINTMENT_STATUS_LABELS] ??
          r.status),
    duration: r.durationMinutes,
    price: r.priceAtBooking,
    session: 0,
  }))
  const sorted = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.localDate + a.r.localTime).localeCompare(b.r.localDate + b.r.localTime))
  for (const { r, i } of sorted) {
    if (!r.cycleId) continue
    const next = (counts.get(r.cycleId) ?? 0) + 1
    visits[i]!.session = next
    if (r.status === 'COMPLETED') counts.set(r.cycleId, next)
  }
  return (
    <VisitList
      visits={visits}
      active={active}
      done={rows.filter((r) => r.status === 'COMPLETED').length}
    />
  )
}
