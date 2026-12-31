import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { APPOINTMENT_STATUS_LABELS } from '@/modules/appointments'
import { toPersianDigits } from '@/core/localization'
type Visit = {
  id: string
  localDate: string
  localTime: string
  service: { name: string } | null
  doctor: { firstName: string; lastName: string | null }
  status: string
}
export function VisitHistory({ rows }: { rows: readonly Visit[] }) {
  return (
    <section className="v26-box overflow-auto">
      <table className="v26-table">
        <thead>
          <tr>
            {[
              panelCopy.dates,
              panelCopy.time,
              panelCopy.service,
              panelCopy.doctor,
              panelCopy.status,
            ].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{toPersianDigits(r.localDate)}</td>
              <td>{toPersianDigits(r.localTime)}</td>
              <td>{r.service?.name ?? '—'}</td>
              <td>
                {r.doctor.firstName} {r.doctor.lastName}
              </td>
              <td>
                {APPOINTMENT_STATUS_LABELS[r.status as keyof typeof APPOINTMENT_STATUS_LABELS] ??
                  r.status}
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={5}>{panelCopy.emptyLog}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  )
}
