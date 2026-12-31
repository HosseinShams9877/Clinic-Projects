import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import { formatMoney, toPersianDigits, fromUtcInstant } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import { can } from '@/modules/roles-permissions'
import { doctorDebts, clinicDebts, type DebtRow } from '@/modules/debts'
import type { PanelSession } from '../_shell/session'
import { ROLE_PANEL } from '../_shell/navigation'
import { ui } from './catalog'

export async function FollowList({ session }: { session: PanelSession }) {
  if (!can(session.permissions, 'view_debts')) return null
  const panel = ROLE_PANEL[session.role]
  const choose = panel === 'doctor' ? doctorDebts : clinicDebts
  const buckets = await runInTenantReadScope(session.permissions, prisma(), (tx) =>
    choose({ tx, ctx: session.permissions, now: realClock() }),
  )
  const items: DebtRow[] = Object.values(buckets).flat()
  const rows = items
    .filter((r) => r.nextContactAt || r.daysOverdue > 0)
    .sort(
      (a, b) =>
        (a.nextContactAt?.getTime() ?? Infinity) - (b.nextContactAt?.getTime() ?? Infinity) ||
        b.daysOverdue - a.daysOverdue,
    )
    .slice(0, 6)
  const path = '/' + panel + '/debts'
  return (
    <section className="v26-box">
      <header className="mb-2 flex items-center justify-between">
        <h2>{ui.upcoming}</h2>
        <Link href={path} className="v26-link">
          {ui.all}
        </Link>
      </header>
      <div className="overflow-x-auto">
        <table className="v26-table">
          <thead>
            <tr>
              {[ui.patientService, ui.account, ui.dateTime, ui.owner, ui.status, ui.action].map(
                (h) => (
                  <th key={h}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const next = r.nextContactAt ? fromUtcInstant(r.nextContactAt) : null
              return (
                <tr key={r.appointmentId}>
                  <td>
                    {r.customerFirstName} {r.customerLastName}
                    <small>{r.serviceName}</small>
                  </td>
                  <td>{formatMoney(r.balance)}</td>
                  <td>
                    {toPersianDigits(
                      next ? next.localDate + ' · ' + next.localTime : r.dueLocalDate,
                    )}
                  </td>
                  <td>{r.lastFollowerName || '—'}</td>
                  <td>{r.daysOverdue > 0 ? ui.late : ui.pending}</td>
                  <td>
                    <Link
                      className="v26-link"
                      href={path + '?q=' + encodeURIComponent(r.customerMobile)}
                    >
                      {ui.follow}
                    </Link>
                  </td>
                </tr>
              )
            })}
            {!rows.length && (
              <tr>
                <td colSpan={6}>{ui.noRows}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
