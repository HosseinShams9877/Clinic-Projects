import Link from 'next/link'
import { ui } from '../_panel-view/catalog'
import { FollowList } from '../_panel-view/follow-list'
import { BookingDialog } from '../_appointments/booking-dialog'
import { BlockDialog } from '../_appointments/block-dialog'
import { DayGrid, DayNav } from '../_appointments/day-grid'
import { DayPicker } from '../_appointments/day-picker'
import { FilterBar } from '../_appointments/filter-bar'
import { loadDayGrid } from '../_appointments/page-data'
import {
  asLocalDate,
  isValidLocalDate,
  formatDate,
  todayLocalDate,
  minutesToTime,
  toPersianDigits,
} from '@/core/localization'
import { can } from '@/modules/roles-permissions'
import { restricted } from '../_operations/permissions'
import type { Metadata } from 'next'

import { prisma, runInTenantReadScope } from '@/core/db'
import { formatNumber } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import { cx } from '@/core/lib'
import { Icon } from '@/core/components/icons'
import type { IconName } from '@/core/components/icons'

import { PANEL_HOMES } from '@/app/catalog'
import { requireStaffPanel } from '@/app/_shell/session'
import { DASHBOARD_FIELDS, readManagerHome } from '@/modules/dashboard'

export const metadata: Metadata = { title: PANEL_HOMES.admin }

export default async function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireStaffPanel('admin')
  const params = await searchParams
  const now = realClock()
  const day =
    typeof params.day === 'string' && isValidLocalDate(params.day)
      ? asLocalDate(params.day)
      : todayLocalDate(now)
  const ctx = session.permissions
  const hidden = await restricted(session)
  const canEdit = can(ctx, 'manage_appointments')
  const disruptions = canEdit && !hidden.includes('disruptions')
  const { home, grid, user, incident } = await runInTenantReadScope(ctx, prisma(), async (tx) => {
    const [home, grid, user, incident] = await Promise.all([
      readManagerHome(tx, session.tenantId, now),
      can(ctx, 'view_all_schedules') || canEdit
        ? loadDayGrid({ tx, ctx, clinicId: ctx.clinicId, localDate: day })
        : null,
      tx.user.findFirst({
        where: { tenantId: session.tenantId, id: ctx.userId },
        select: { firstName: true, lastName: true },
      }),
      disruptions
        ? tx.operationRecord.findFirst({
            where: {
              tenantId: session.tenantId,
              area: 'disruptions',
              kind: 'incident',
              ...(ctx.clinicId ? { scope: ctx.clinicId } : {}),
            },
            orderBy: { createdAt: 'desc' },
            select: { payload: true },
          })
        : null,
    ])
    return { home, grid, user, incident }
  })
  const filter = typeof params.doctor === 'string' ? params.doctor : ''
  const state = typeof params.status === 'string' ? params.status : ''
  const doctors = grid?.doctors.filter((d) => !filter || filter === d.id) ?? []
  const rows = grid?.rows.filter((r) => !r.isSlotBlock) ?? []
  const waiting = rows.filter((r) =>
    ['ARRIVED', 'AWAITING_ARRIVAL', 'RESULT_NOT_RECORDED'].includes(r.status),
  )
  const book = grid && {
    services: grid.services,
    customers: grid.customers,
    doctorsByServiceId: grid.doctorsByServiceId,
    freeSlotsByDoctorId: grid.freeSlotsByDoctorId,
    localDate: day,
    panel: 'admin' as const,
    variant: 'book' as const,
  }
  const own = doctors.find((d) => d.id === ctx.userId)
  const first = doctors
    .flatMap((d) => (grid?.freeSlotsByDoctorId[d.id] ?? []).map((time) => ({ d, time })))
    .sort((a, b) => a.time.localeCompare(b.time))[0]
  const windows = grid?.windows.filter((w) => !filter || w.id === filter) ?? []
  return (
    <div className="flex flex-col min-w-0 gap-4">
      <header className="v26-heading">
        <div>
          <h1>{ui.program}</h1>
          <p>
            {user?.firstName} {user?.lastName} · {formatDate(day, 'long')}
          </p>
        </div>
        <div>
          {canEdit && windows.length > 0 && (
            <details className="relative">
              <summary className="v26-secondary">{ui.dayBlock}</summary>
              <div className="absolute end-0 z-20 grid gap-2 w-64 v26-box">
                {windows.map((w) =>
                  w.ranges.map((r) => (
                    <div key={w.id + r.startMinute}>
                      <p>
                        {doctors.find((d) => d.id === w.id)?.name} ·{' '}
                        {toPersianDigits(minutesToTime(r.startMinute))}
                      </p>
                      <BlockDialog
                        panel="admin"
                        doctorId={w.id}
                        localDate={day}
                        time={minutesToTime(r.startMinute)}
                        durationMinutes={r.endMinute - r.startMinute}
                        label={
                          ui.dayBlock +
                          ' · ' +
                          toPersianDigits(minutesToTime(r.startMinute)) +
                          ' – ' +
                          toPersianDigits(minutesToTime(r.endMinute))
                        }
                      />
                    </div>
                  )),
                )}
              </div>
            </details>
          )}
          {book && (
            <BookingDialog
              {...book}
              doctorId={own?.id}
              doctorName={own?.name}
              triggerLabel={ui.booking}
              triggerVariant="primary"
              triggerIcon="add"
            />
          )}
        </div>
      </header>
      <div className="v26-cards">
        <div>
          <span className="text-sm text-ink-2">{ui.calendar}</span>
          <strong className="block">
            {formatNumber(rows.length)} {ui.appointmentsCount}
          </strong>
          <small>{formatDate(day, 'short')}</small>
        </div>
        <div>
          <span className="text-sm text-ink-2">{ui.waiting}</span>
          <strong className="block">
            {formatNumber(waiting.length)} {ui.countLabel}
          </strong>
        </div>
        {disruptions && (
          <div data-tone="warn">
            <span className="text-sm text-ink-2">{ui.latest}</span>
            <strong className="block">
              {incident ? JSON.parse(incident.payload).title : ui.noIncident}
            </strong>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {book && (
          <BookingDialog
            {...book}
            triggerLabel={ui.floating}
            triggerVariant="primary"
            triggerIcon="add"
          />
        )}
        {disruptions && (
          <>
            <Link className="v26-secondary" href="/admin/operations/disruptions?view=new">
              {ui.power}
            </Link>
            <Link className="v26-secondary" href="/admin/operations/disruptions">
              {ui.history}
            </Link>
          </>
        )}
        {can(ctx, 'act_on_cycles') && !hidden.includes('calls') && (
          <Link className="v26-secondary" href="/admin/operations/calls">
            {ui.calls}
          </Link>
        )}
        {grid && (
          <a className="v26-secondary" href="#calendar">
            {ui.session}
          </a>
        )}
      </div>
      <FollowList session={session} />
      {grid && (
        <section id="calendar" className="v26-box scroll-mt-20 space-y-3">
          <h2>{ui.grid}</h2>
          <div className="flex flex-wrap gap-2 items-center">
            <DayNav basePath="/admin" localDate={day} />
            <DayPicker basePath="/admin" localDate={day} />
          </div>
          <FilterBar
            basePath="/admin"
            doctor={filter}
            status={state}
            doctors={grid.doctors}
            day={day}
          />
          {book && (
            <div className="flex gap-2 flex-wrap">
              {first && (
                <BookingDialog
                  {...book}
                  doctorId={first.d.id}
                  doctorName={first.d.name}
                  defaultTime={first.time}
                  triggerLabel={ui.firstSlot}
                />
              )}
              <BookingDialog
                {...book}
                triggerLabel={ui.floating}
                triggerVariant="primary"
                triggerIcon="add"
              />
            </div>
          )}
          <DayGrid
            {...grid}
            localDate={day}
            panel="admin"
            writable={canEdit}
            doctors={doctors}
            windows={windows}
            rows={grid.rows.filter(
              (r) => (!filter || r.doctorId === filter) && (!state || r.status === state),
            )}
          />
        </section>
      )}
      <details className="v26-extra">
        <summary>{ui.miscellaneous}</summary>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-ink">{DASHBOARD_FIELDS.today}</h2>
          <div className="grid grid-cols-2 gap-3 panel:grid-cols-4">
            <CountCard
              label={DASHBOARD_FIELDS.todayTotal}
              value={home.today.total}
              icon="appointment"
              tone="bg-info-bg text-info"
            />
            <CountCard
              label={DASHBOARD_FIELDS.completed}
              value={home.today.completed}
              icon="success"
              tone="bg-ok-bg text-ok"
            />
            <CountCard
              label={DASHBOARD_FIELDS.noShows}
              value={home.today.noShows}
              icon="error"
              tone="bg-danger-bg text-danger"
            />
            <CountCard
              label={DASHBOARD_FIELDS.awaitingArrival}
              value={home.today.awaitingArrival}
              icon="clock"
              tone="bg-warn-bg text-warn"
            />
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-ink">{DASHBOARD_FIELDS.month}</h2>
          <div className="grid grid-cols-2 gap-3 panel:grid-cols-3">
            <CountCard
              label={DASHBOARD_FIELDS.newCustomers}
              value={home.month.newCustomers}
              icon="customer"
              tone="bg-brand-50 text-brand"
            />
            <CountCard
              label={DASHBOARD_FIELDS.cyclesCompleted}
              value={home.month.cyclesCompleted}
              icon="treatment"
              tone="bg-ok-bg text-ok"
            />
            <CountCard
              label={DASHBOARD_FIELDS.cyclesAbandoned}
              value={home.month.cyclesAbandoned}
              icon="blocked"
              tone="bg-neutral-bg text-ink-3"
            />
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-ink">{DASHBOARD_FIELDS.overdueLead}</h2>
          <div className="grid grid-cols-2 gap-3">
            <CountCard
              label={DASHBOARD_FIELDS.overdueCycles}
              value={home.overdueCycles}
              icon="alert"
              tone="bg-danger-bg text-danger"
            />
            <CountCard
              label={DASHBOARD_FIELDS.dormantCustomers}
              value={home.dormantCustomers}
              icon="phone"
              tone="bg-warn-bg text-warn"
            />
          </div>
        </section>
      </details>
    </div>
  )
}
/** One count, as the demo's KPI tile: a colored icon square, the label, and the number. */
function CountCard({
  label,
  value,
  icon,
  tone,
}: {
  readonly label: string
  readonly value: number
  readonly icon: IconName
  readonly tone: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-surface px-4 py-3">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-md', tone)}>
        <Icon name={icon} size="card" />
      </span>
      <span className="flex flex-col">
        <span className="text-xs text-ink-3">{label}</span>
        <span className="text-xl font-bold text-ink tabular-nums">{formatNumber(value)}</span>
      </span>
    </div>
  )
}
