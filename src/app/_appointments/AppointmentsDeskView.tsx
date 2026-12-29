/**
 * The clinic's appointments desk: every doctor's day, the week and the cartable.
 *
 * It is the reception panel's page, and a doctor's too once «مشاهده‌ی برنامه‌ی همه»
 * or «مدیریت نوبت‌ها» is ticked for them — a permission opens a page inside the
 * person's own panel, never another panel's door. What they may do on it is the
 * second question: the booking buttons are `manage_appointments`, and the row
 * buttons ask the capabilities the shell provides.
 */

import { Prisma } from '@prisma/client'

import { prisma, runInTenantReadScope, runInTenantScope } from '@/core/db'
import {
  asLocalDate,
  asLocalTime,
  formatDate,
  formatNumber,
  formatTime,
  isValidLocalDate,
  jalaliWeekday,
  todayLocalDate,
  weekdayName,
  type LocalDate,
} from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import {
  readBookingSettings,
  runLifecycleSweep,
  type DoctorDayWindow,
} from '@/modules/appointments'

import { Button } from '@/core/components/button'
import { Icon } from '@/core/components/icons'
import { APPOINTMENTS_PAGE, RECEPTION_APPOINTMENTS } from '@/app/catalog'
import { BookingDialog } from '@/app/_appointments/booking-dialog'
import { DayGrid, DayNav } from '@/app/_appointments/day-grid'
import { DayPicker } from '@/app/_appointments/day-picker'
import { FilterBar } from '@/app/_appointments/filter-bar'
import {
  loadAppointmentsPage,
  type AppointmentsPageData,
  type AppointmentsView,
} from '@/app/_appointments/page-data'
import { RowActions } from '@/app/_appointments/row-actions'
import { ViewTabs } from '@/app/_appointments/view-tabs'
import { WeekGrid } from '@/app/_appointments/week-grid'
import { Permission } from '@/core/constants'
import type { StaffPanel } from '@/app/_shell/panel-paths'
import { requirePanelPermission } from '@/app/_shell/session'
import { can } from '@/modules/roles-permissions'
import { FullscreenWrapper } from '@/app/_appointments/fullscreen-wrapper'

type PageSearchParams = Promise<{ readonly [key: string]: string | string[] | undefined }>

export async function AppointmentsDeskView({
  panel,
  searchParams,
}: {
  readonly panel: StaffPanel
  readonly searchParams: PageSearchParams
}) {
  const session = await requirePanelPermission(
    panel,
    Permission.ViewAllSchedules,
    Permission.ManageAppointments,
  )
  const BASE_PATH = `/${panel}/appointments`
  const mayManage = can(session.permissions, Permission.ManageAppointments)
  const title =
    panel === 'reception' ? APPOINTMENTS_PAGE.reception.title : APPOINTMENTS_PAGE.admin.title
  const params = await searchParams
  const view = viewFromParam(params.view)
  const localDate = dateFromParam(params.day)
  const rest = carriedSearch(params)
  const now = realClock()

  const client = prisma()
  const statusesCurrent = await runInTenantScope(
    session.permissions,
    client,
    async (tx) => {
      const settings = await readBookingSettings(tx, session.tenantId)
      await runLifecycleSweep({
        tx,
        tenantId: session.tenantId,
        now,
        utcOffsetMinutes: settings.utcOffsetMinutes,
      })
      return true
    },
    { maxWait: 5_000, timeout: 12_000 },
  ).catch((error: unknown) => {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2028') {
      throw error
    }
    console.warn('appointments.reception.lifecycle_failed', { code: error.code })
    return false
  })

  const data = await runInTenantReadScope(session.permissions, client, (tx) =>
    loadAppointmentsPage({
      tx,
      ctx: session.permissions,
      clinicId: session.permissions.clinicId,
      localDate,
      view,
    }),
  )

  const liveRows = data.day.rows.filter(
    (row) => !row.isSlotBlock && row.status !== 'CANCELLED' && row.status !== 'RESCHEDULED',
  )
  const doctorCount = new Set<string>([
    ...data.day.windows.map((w) => w.id),
    ...liveRows.map((row) => row.doctorId),
  ]).size
  const subtitle = `${weekdayName(jalaliWeekday(localDate))} ${formatDate(asLocalDate(localDate), 'long')} — ${formatNumber(liveRows.length)} ${APPOINTMENTS_PAGE.countAppointments} ${APPOINTMENTS_PAGE.countConnector} ${formatNumber(doctorCount)} ${APPOINTMENTS_PAGE.countDoctors}`
  const firstFree = firstFreeSlot(data.day.windows, data.day.freeSlotsByDoctorId)

  const doctorFilter = asString(params.doctor)
  const statusFilter = asString(params.status)

  const filteredRows = data.day.rows.filter(
    (row) =>
      (doctorFilter === '' || row.doctorId === doctorFilter) &&
      (statusFilter === '' || row.status === statusFilter),
  )

  const filteredDoctors = doctorFilter
    ? data.day.doctors.filter((doctor) => doctor.id === doctorFilter)
    : data.day.doctors

  const filteredWindows = doctorFilter
    ? data.day.windows.filter((window) => window.id === doctorFilter)
    : data.day.windows

  return (
    <div className="flex h-[calc(100vh-120px)] flex-col gap-3">
      {!statusesCurrent && (
        <p role="status" className="rounded-md bg-warn-bg px-4 py-3 text-sm text-warn">
          {APPOINTMENTS_PAGE.reception.statusRefreshFailed}
        </p>
      )}
      {/* هدر صفحه (عنوان و دکمه‌ها) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-xl font-bold text-ink">{title}</h1>
          <p className="text-xs text-ink-2">{subtitle}</p>
        </div>
        <div className={mayManage ? 'flex flex-wrap items-center gap-2' : 'hidden'}>
          {!mayManage ? null : firstFree === null ? (
            <Button variant="outline" leadingIcon="clock" disabled>
              {APPOINTMENTS_PAGE.firstFreeSlot}
            </Button>
          ) : (
            <BookingDialog
              variant="book"
              panel={panel}
              triggerLabel={APPOINTMENTS_PAGE.firstFreeSlot}
              triggerVariant="outline"
              triggerSize="default"
              triggerIcon="clock"
              doctorId={firstFree.doctorId}
              doctorName={firstFree.doctorName}
              localDate={localDate}
              defaultTime={firstFree.time}
              services={data.day.services}
              customers={data.day.customers}
              doctorsByServiceId={data.day.doctorsByServiceId}
              freeSlotsByDoctorId={data.day.freeSlotsByDoctorId}
            />
          )}
          {mayManage ? (
            <BookingDialog
              variant="book"
              panel={panel}
              triggerLabel={APPOINTMENTS_PAGE.registerAppointment}
              triggerVariant="primary"
              triggerSize="default"
              triggerIcon="add"
              localDate={localDate}
              services={data.day.services}
              customers={data.day.customers}
              doctorsByServiceId={data.day.doctorsByServiceId}
              freeSlotsByDoctorId={data.day.freeSlotsByDoctorId}
            />
          ) : null}
        </div>
      </div>

      {/* کادر اصلی با قابلیت فول‌اسکرین */}
      <FullscreenWrapper>
        {/* هدر جدول: شامل تب‌ها، دکمه‌های تاریخ و فیلترها */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5 pl-12">
          <div className="flex flex-wrap items-center gap-3">
            <ViewTabs
              view={view}
              cartableCount={data.cartable.length}
              basePath={BASE_PATH}
              search={rest}
            />
            <div className="h-4 w-px bg-line-2" />
            <DayNav localDate={localDate} basePath={BASE_PATH} />
            <DayPicker localDate={localDate} basePath={BASE_PATH} />
            <FilterBar
              basePath={BASE_PATH}
              doctors={data.day.doctors}
              doctor={doctorFilter}
              status={statusFilter}
              day={typeof params.day === 'string' ? params.day : null}
            />
          </div>
        </div>

        {/* بدنه جدول */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {view === 'cartable' ? (
            <Cartable rows={data.cartable} panel={panel} />
          ) : view === 'week' ? (
            <WeekGrid
              days={data.week}
              services={data.day.services}
              customers={data.day.customers}
              panel={panel}
              writable={mayManage}
            />
          ) : (
            <DayGrid
              localDate={localDate}
              doctors={filteredDoctors}
              windows={filteredWindows}
              rows={filteredRows}
              services={data.day.services}
              customers={data.day.customers}
              servicesByDoctorId={data.day.servicesByDoctorId}
              workingDaysByDoctorId={data.day.workingDaysByDoctorId}
              slotDurationMinutes={data.day.slotDurationMinutes}
              holiday={data.day.holiday}
              panel={panel}
              writable={mayManage}
              fullHeight={true} // <-- بسیار مهم
            />
          )}
        </div>

        {/* فوتر (فقط برای حالت روز) */}
        {view === 'day' && (
          <div className="flex flex-wrap items-center gap-5 border-t border-line px-4 py-2 text-xs text-ink-3">
            <span className="flex items-center gap-1">
              <Icon name="treatment" size="compact" />
              {RECEPTION_APPOINTMENTS.legend.platform}
            </span>
            <span className="flex items-center gap-1">
              <Icon name="phone" size="compact" />
              {RECEPTION_APPOINTMENTS.legend.secretary}
            </span>
          </div>
        )}
      </FullscreenWrapper>
    </div>
  )
}

/**
 * The earliest free time of the day, and the doctor who has it.
 *
 * Read from the page's own free-slot map rather than walked again here: that map is
 * already cut to each doctor's step (the clinic's configured slot length, or the
 * doctor's own range step), already leaves out every time a live row overlaps, and
 * is already empty on a holiday the clinic keeps closed. A second walk with its own
 * step would be a second answer to "what is free".
 */
function firstFreeSlot(
  windows: readonly DoctorDayWindow[],
  freeSlotsByDoctorId: Readonly<Record<string, readonly string[]>>,
): { readonly doctorId: string; readonly doctorName: string; readonly time: string } | null {
  let best: {
    readonly doctorId: string
    readonly doctorName: string
    readonly time: string
  } | null = null
  for (const w of windows) {
    const time = freeSlotsByDoctorId[w.id]?.[0]
    if (time === undefined) continue
    if (best === null || time < best.time) {
      best = { doctorId: w.id, doctorName: w.name, time }
    }
  }
  return best
}

function Cartable({
  rows,
  panel,
}: {
  readonly rows: AppointmentsPageData['cartable']
  readonly panel: StaffPanel
}) {
  if (rows.length === 0) {
    return <p className="p-4 text-sm text-ink-3">{APPOINTMENTS_PAGE.empty.cartable}</p>
  }

  return (
    <ul className="flex flex-1 flex-col gap-3 overflow-auto p-4">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-col gap-2 rounded-md border border-line bg-surface p-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-ink">
              {row.customerName ?? APPOINTMENTS_PAGE.controls.blockHours}
            </span>
            <span className="text-xs text-ink-3 tabular-nums">{cartableWhen(row)}</span>
          </div>
          <p className="text-sm text-ink-2">
            {row.doctorName}
            {row.serviceName === null ? '' : ` — ${row.serviceName}`}
          </p>
          <RowActions
            appointmentId={row.id}
            status={row.status}
            panel={panel}
            charged={row.priceAtBooking}
            alreadyPaid={row.paidTotal}
          />
        </li>
      ))}
    </ul>
  )
}

function cartableWhen(row: AppointmentsPageData['cartable'][number]): string {
  return `${formatDate(asLocalDate(row.localDate), 'short')} ${formatTime(asLocalTime(row.localTime))}`
}

function viewFromParam(value: string | string[] | undefined): AppointmentsView {
  if (typeof value === 'string' && (value === 'day' || value === 'week' || value === 'cartable')) {
    return value
  }
  return 'day'
}

function dateFromParam(value: string | string[] | undefined): LocalDate {
  if (typeof value === 'string' && isValidLocalDate(value)) return asLocalDate(value)
  return todayLocalDate(realClock())
}

function asString(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : ''
}

function carriedSearch(params: Awaited<PageSearchParams>): string {
  const kept = Object.entries(params).filter(([key]) => key !== 'view' && key !== 'day')
  return kept.map(([key, value]) => `&${key}=${String(value)}`).join('')
}
