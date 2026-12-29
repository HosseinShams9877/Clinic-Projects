// src/app/_appointments/day-grid.tsx

'use client'

import Link from 'next/link'

import { DEFAULT_SLOT_DURATION_MINUTES } from '@/core/constants'
import { cx } from '@/core/lib'
import {
  addLocalDays,
  asLocalTime,
  formatTime,
  minutesToTime,
  timeToMinutes,
  type LocalDate,
} from '@/core/localization'
import {
  APPOINTMENT_STATUS_LABELS,
  type AppointmentRow,
  type DoctorColumn,
  type DoctorDayWindow,
} from '@/modules/appointments'

import { APPOINTMENTS_PAGE } from '@/app/catalog'
import { Icon } from '@/core/components/icons'
import type { IconName } from '@/core/components/icons'
import type { BookingDialogProps, LockedSlot } from './booking-dialog'
import { BookingDialog, type CustomerOption, type ServiceOption } from './booking-dialog'
import { BlockDialog } from './block-dialog'
import { DAY_GRID } from './catalog'
import { axisMinutes, cellAt, rowCoveringMinute, rowsStartingIn, stepOf } from './grid-cells'
import { RowActions, type RowEditContext } from './row-actions'
import { useDragScroll } from './use-drag-scroll'

/** The grid's own props: the day's facts and what the page may do with them. */
export interface DayGridProps {
  readonly localDate: LocalDate
  readonly doctors: readonly DoctorColumn[]
  readonly windows?: readonly DoctorDayWindow[]
  readonly rows: readonly AppointmentRow[]
  readonly services: readonly ServiceOption[]
  readonly customers: readonly CustomerOption[]
  readonly panel: BookingDialogProps['panel']
  readonly writable: boolean
  readonly servicesByDoctorId?: Readonly<Record<string, readonly string[]>>
  readonly workingDaysByDoctorId?: Readonly<Record<string, readonly number[]>>
  readonly slotMinutesByDoctorId?: Readonly<Record<string, number | null>>
  /** اگر true باشد، جدول تمام ارتفاع کانتینر را پر می‌کند (برای حالت فول‌اسکرین) */
  readonly fullHeight?: boolean
  /**
   * The clinic's configured slot length («مدت هر نوبت»), in minutes.
   *
   * Every range the page reads already carries its own step, so this is only what a
   * range with no usable step falls back to — the setting, never a fixed thirty.
   */
  readonly slotDurationMinutes?: number
  /**
   * The day's holiday, when it is one. With `bookable: false` the clinic keeps the
   * day closed: no free cell is offered, and what is already booked still shows.
   */
  readonly holiday?: { readonly title: string; readonly bookable: boolean } | null
}

const DOCTOR_COLUMN_WIDTH = 'w-[320px]'

const CELL_MIN_HEIGHT = 'min-h-[96px]'

/** The day grid, as the two breakpoints each render it. */
export function DayGrid(props: DayGridProps) {
  const windows = props.windows ?? []
  const columns: readonly DoctorColumn[] =
    windows.length > 0 ? windows.map((w) => ({ id: w.id, name: w.name })) : props.doctors

  const { containerRef } = useDragScroll<HTMLDivElement>()

  if (columns.length === 0) {
    return <p className="text-sm text-ink-3">{APPOINTMENTS_PAGE.empty.day}</p>
  }

  const fallbackStep = props.slotDurationMinutes ?? DEFAULT_SLOT_DURATION_MINUTES
  const times = axisMinutes(windows, props.rows, fallbackStep)
  const windowOf = new Map(windows.map((w) => [w.id, w]))
  const holiday = props.holiday ?? null
  const closed = holiday !== null && !holiday.bookable

  return (
    <>
      {holiday === null ? null : (
        <p
          role="status"
          className={cx(
            'mb-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm',
            closed ? 'bg-warn-bg text-warn' : 'bg-info-bg text-info',
          )}
        >
          <Icon name="info" size="compact" />
          <span className="font-semibold">{holiday.title}</span>
          <span>{closed ? DAY_GRID.holidayClosed : DAY_GRID.holidayOpen}</span>
        </p>
      )}
      <div
        ref={containerRef}
        className={cx(
          'hidden overflow-auto rounded-lg border border-line bg-surface shadow-sh-1 panel:block',
          props.fullHeight ? 'h-full' : 'max-h-[70vh]',
        )}
      >
        <table className="min-w-full w-max table-fixed border-separate border-spacing-0 text-sm">
          <thead>
            <tr data-drag-scroll className="select-none">
              <th
                scope="col"
                className="sticky inset-inline-start-0 top-0 z-30 w-[68px] border-b border-e border-line-2 bg-surface-sunken px-2 py-2.5 text-center align-middle text-[11px] font-semibold tracking-wide text-ink-3"
              >
                {APPOINTMENTS_PAGE.timeColumn}
              </th>
              {columns.map((doctor) => {
                const window = windowOf.get(doctor.id) ?? null
                return (
                  <th
                    key={doctor.id}
                    scope="col"
                    className={cx(
                      'sticky top-0 z-10 border-b border-e border-line-2 bg-surface-sunken px-3 py-2.5 text-start align-middle',
                      DOCTOR_COLUMN_WIDTH,
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-pill bg-brand-50 text-[11px] font-bold text-brand-700">
                        {doctor.name.trim().charAt(0)}
                      </span>
                      <span className="flex min-w-0 flex-col leading-tight">
                        <span className="truncate text-[13px] font-semibold text-ink">
                          {doctor.name}
                        </span>
                        {window === null ? null : (
                          <span className="text-[11px] font-medium text-ink-3 tabular-nums">
                            {formatTime(minutesToTime(window.startMinute))}
                            {` ${APPOINTMENTS_PAGE.windowTo} `}
                            {formatTime(minutesToTime(window.endMinute))}
                          </span>
                        )}
                      </span>
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {times.map((minute) => {
              if (isBreakRow(columns, windowOf, props.rows, minute)) {
                return (
                  <tr key={minute} className="brk">
                    <td
                      colSpan={columns.length + 1}
                      className="border-b border-line bg-surface-sunken px-3 py-1.5 text-center text-[11px] font-medium text-ink-3"
                    >
                      {APPOINTMENTS_PAGE.controls.blockHours}
                    </td>
                  </tr>
                )
              }
              return (
                <tr key={minute}>
                  <th
                    scope="row"
                    className="sticky inset-inline-start-0 z-20 w-[68px] border-b border-e border-line bg-surface-sunken px-2 py-2 text-center align-top text-[12px] font-semibold text-ink-2 tabular-nums"
                  >
                    {formatTime(minutesToTime(minute))}
                  </th>
                  {columns.map((doctor) => {
                    const window = windowOf.get(doctor.id) ?? null
                    const cell = cellAt(window, minute, fallbackStep)
                    if (cell === null) return null
                    // Looked up before anything is decided about the cell: every row
                    // that starts inside the cell's span is drawn in it, whether or not
                    // its start sits on the current step.
                    const held = rowsStartingIn(props.rows, doctor.id, cell.start, cell.end)
                    const carried =
                      held.length > 0 ? null : rowCoveringMinute(props.rows, doctor.id, cell.start)
                    const offSchedule = window !== null && !inAnyRange(window, minute)
                    return (
                      <td
                        key={doctor.id}
                        rowSpan={Math.max(
                          1,
                          times.filter((m) => m >= cell.start && m < cell.end).length,
                        )}
                        className="border-b border-e border-line bg-surface p-1.5 align-top transition-colors"
                      >
                        {held.length > 0 ? (
                          <div className="flex flex-col gap-1.5">
                            {held.map((row) => (
                              <BookedCell
                                key={row.id}
                                row={row}
                                writable={props.writable}
                                panel={props.panel}
                                services={props.services}
                                doctorOptions={columns}
                                servicesByDoctorId={props.servicesByDoctorId}
                              />
                            ))}
                          </div>
                        ) : carried !== null ? (
                          <CarriedCell row={carried} />
                        ) : offSchedule ? (
                          <OffScheduleCell />
                        ) : closed ? (
                          <ClosedCell />
                        ) : (
                          <FreeCell
                            doctor={doctor}
                            localDate={props.localDate}
                            time={minutesToTime(minute)}
                            durationMinutes={slotMinutesAt(window, minute, fallbackStep)}
                            services={props.services}
                            customers={props.customers}
                            panel={props.panel}
                            writable={props.writable}
                            servicesByDoctorId={props.servicesByDoctorId}
                            workingDaysByDoctorId={props.workingDaysByDoctorId}
                            slotMinutesByDoctorId={props.slotMinutesByDoctorId}
                          />
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-3 panel:hidden">
        {props.rows.map((row) => (
          <li key={row.id} className="rounded-md border border-line bg-surface p-3 shadow-sh-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-ink tabular-nums">{formatTime(timeAsLocal(row.localTime))}</span>
              <StatusChip status={row.status} />
            </div>
            <p className="mt-1 text-ink-2">{rowDescription(row)}</p>
            <p className="mt-1 text-xs text-ink-3">{row.doctorName}</p>
            {row.isSlotBlock && row.cancelReason !== null && row.cancelReason !== '' ? (
              <p className="mt-1 rounded-xs bg-surface-2 px-2 py-1 text-xs text-ink-2">
                {row.cancelReason}
              </p>
            ) : null}
            {row.resultNote !== null && row.resultNote !== '' ? (
              <p className="mt-1 rounded-xs bg-surface-2 px-2 py-1 text-xs text-ink-2">
                {row.resultNote}
              </p>
            ) : null}
                        {props.writable ? (
              <div className="mt-3">
                <RowActions
                  appointmentId={row.id}
                  status={row.status}
                  panel={props.panel}
                  charged={row.priceAtBooking}
                  alreadyPaid={row.paidTotal}
                  isSlotBlock={row.isSlotBlock}
                  isDoctorApproved={row.isDoctorApproved} // 👈 اینجا اضافه کن
                  edit={editContext(row, props.services, columns, props.servicesByDoctorId)}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  )
}

function BookedCell({
  row,
  writable,
  panel,
  services,
  doctorOptions,
  servicesByDoctorId,
}: {
  readonly row: AppointmentRow
  readonly writable: boolean
  readonly panel: BookingDialogProps['panel']
  readonly services: readonly ServiceOption[]
  readonly doctorOptions: readonly DoctorColumn[]
  readonly servicesByDoctorId?: Readonly<Record<string, readonly string[]>>
}) {
  return (
    <div
      className={cx(
        'flex h-full flex-col gap-2 rounded-sm p-2 transition-shadow [border-inline-start:3px_solid] hover:shadow-sh-1',
        CELL_MIN_HEIGHT,
        CELL_BG[row.status] ?? CELL_BG.default,
        BORDER_CLASSES[row.status] ?? BORDER_CLASSES.default,
      )}
    >
      <Cell
        row={row}
        writable={writable}
        panel={panel}
        services={services}
        doctorOptions={doctorOptions}
        servicesByDoctorId={servicesByDoctorId}
      />
    </div>
  )
}

const CELL_BG: Readonly<Record<string, string>> = {
  default: 'bg-brand-50',
  BOOKED: 'bg-brand-50',
  AWAITING_ARRIVAL: 'bg-brand-50',
  ARRIVED: 'bg-warn-bg',
  COMPLETED: 'bg-ok-bg',
  NO_SHOW: 'bg-neutral-bg',
  RESULT_NOT_RECORDED: 'bg-danger-bg',
}

function FreeCell({
  doctor,
  localDate,
  time,
  durationMinutes,
  services,
  customers,
  panel,
  writable,
  servicesByDoctorId,
  workingDaysByDoctorId,
  slotMinutesByDoctorId,
}: {
  readonly doctor: DoctorColumn
  readonly localDate: LocalDate
  readonly time: string
  readonly durationMinutes: number
  readonly services: readonly ServiceOption[]
  readonly customers: readonly CustomerOption[]
  readonly panel: BookingDialogProps['panel']
  readonly writable: boolean
  readonly servicesByDoctorId?: Readonly<Record<string, readonly string[]>>
  readonly workingDaysByDoctorId?: Readonly<Record<string, readonly number[]>>
  readonly slotMinutesByDoctorId?: Readonly<Record<string, number | null>>
}) {
  if (!writable) {
    return (
      <span
        className={cx(
          'grid h-full place-items-center rounded-sm border border-dashed border-line-2 bg-surface-2 text-ink-3',
          CELL_MIN_HEIGHT,
        )}
      >
        <Icon name="add" size="compact" />
      </span>
    )
  }
  const lockedSlot: LockedSlot = { localDate, localTime: time }
  return (
    <span className={cx('flex h-full flex-col gap-1.5', CELL_MIN_HEIGHT)}>
      <span className="flex flex-1 [&>button]:flex [&>button]:h-full [&>button]:w-full [&>button]:items-center [&>button]:justify-center [&>button]:border-dashed [&>button]:border-line-2 [&>button]:bg-surface-2 [&>button]:text-ink-3 [&>button]:transition-colors hover:[&>button]:border-brand-300 hover:[&>button]:bg-brand-50 hover:[&>button]:text-brand-700">
        <BookingDialog
          variant="book"
          panel={panel}
          triggerLabel="+"
          triggerVariant="outline"
          triggerIcon={null}
          doctorId={doctor.id}
          doctorName={doctor.name}
          localDate={localDate}
          defaultTime={time}
          lockedSlot={lockedSlot}
          services={services}
          customers={customers}
          allowedServiceIds={servicesByDoctorId?.[doctor.id]}
          workingWeekdays={workingDaysByDoctorId?.[doctor.id]}
          slotMinutes={slotMinutesByDoctorId?.[doctor.id] ?? null}
        />
      </span>
      <span className="[&_button]:[border-style:solid]">
        <BlockDialog
          panel={panel}
          doctorId={doctor.id}
          localDate={localDate}
          time={time}
          durationMinutes={durationMinutes}
        />
      </span>
    </span>
  )
}

/**
 * A slot an earlier, longer appointment is still running through.
 *
 * Not free — the booking guard would refuse it — and not a second copy of the row's
 * own actions either: the appointment is drawn once, in the slot it starts in.
 */
function CarriedCell({ row }: { readonly row: AppointmentRow }) {
  const end = timeToMinutes(asLocalTime(row.localTime)) + row.durationMinutes
  return (
    <span
      className={cx(
        'flex h-full flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-line-2 bg-surface-sunken px-2 text-center text-[11px] font-medium text-ink-3',
        CELL_MIN_HEIGHT,
      )}
    >
      <span>{DAY_GRID.carried}</span>
      <span className="font-semibold text-ink-2">{rowDescription(row)}</span>
      <span className="tabular-nums">
        {`${DAY_GRID.carriedUntil} ${formatTime(minutesToTime(Math.min(end, MINUTES_IN_DAY - 1)))}`}
      </span>
    </span>
  )
}

/** A free slot on a holiday the clinic keeps closed: shown, and not bookable. */
function ClosedCell() {
  return (
    <span
      className={cx(
        'grid h-full place-items-center rounded-sm border border-dashed border-line bg-warn-bg text-[11px] font-medium text-warn',
        CELL_MIN_HEIGHT,
      )}
    >
      {DAY_GRID.closedCell}
    </span>
  )
}

function OffScheduleCell() {
  return (
    <span
      className={cx(
        'grid h-full place-items-center rounded-sm border border-dashed border-line text-[11px] font-medium text-ink-3 [background:repeating-linear-gradient(135deg,var(--surface-sunken),var(--surface-sunken)_6px,transparent_6px,transparent_12px)]',
        CELL_MIN_HEIGHT,
      )}
    >
      {APPOINTMENTS_PAGE.offSchedule}
    </span>
  )
}

function Cell({
  row,
  writable,
  panel,
  services,
  doctorOptions,
  servicesByDoctorId,
}: {
  readonly row: AppointmentRow
  readonly writable: boolean
  readonly panel: BookingDialogProps['panel']
  readonly services: readonly ServiceOption[]
  readonly doctorOptions: readonly DoctorColumn[]
  readonly servicesByDoctorId?: Readonly<Record<string, readonly string[]>>
}) {
  const srcIcon = sourceIcon(row.source)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1 font-semibold text-ink">
          {srcIcon === null ? null : <Icon name={srcIcon} size="compact" className="text-ink-3" />}
          {rowDescription(row)}
        </span>
        <StatusChip status={row.status} isDoctorApproved={row.isDoctorApproved} />
      </div>
      {row.serviceName === null ? null : (
        <span className="text-xs text-ink-3">{row.serviceName}</span>
      )}
      {row.isSlotBlock ? (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-3">
            {APPOINTMENTS_PAGE.controls.blockHours}
          </span>
          {row.cancelReason === null || row.cancelReason === '' ? null : (
            <span className="rounded-xs bg-surface-2 px-2 py-1 text-xs text-ink-2">
              {row.cancelReason}
            </span>
          )}
        </div>
      ) : null}
      {row.resultNote !== null && row.resultNote !== '' ? (
        <span className="rounded-xs bg-surface-2 px-2 py-1 text-xs text-ink-2">
          {row.resultNote}
        </span>
      ) : null}
           {writable ? (
        <RowActions
          appointmentId={row.id}
          status={row.status}
          panel={panel}
          charged={row.priceAtBooking}
          alreadyPaid={row.paidTotal}
          isSlotBlock={row.isSlotBlock}
          isDoctorApproved={row.isDoctorApproved} // 👈 اینجا اضافه کن
          edit={editContext(row, services, doctorOptions, servicesByDoctorId)}
        />
      ) : null}
    </div>
  )
}

function editContext(
  row: AppointmentRow,
  services: readonly ServiceOption[],
  doctorOptions: readonly DoctorColumn[],
  servicesByDoctorId?: Readonly<Record<string, readonly string[]>>,
): RowEditContext {
  return {
    doctorId: row.doctorId,
    doctorName: row.doctorName,
    serviceId: row.serviceId,
    localDate: row.localDate,
    localTime: row.localTime,
    isSlotBlock: row.isSlotBlock,
    services,
    doctorOptions,
    servicesByDoctorId,
  }
}

function sourceIcon(source: string | null): IconName | null {
  switch (source) {
    case 'WEBSITE':
    case 'INSTAGRAM':
    case 'CAMPAIGN':
      return 'treatment'
    case 'RECEPTION':
    case 'PHONE':
      return 'phone'
    default:
      return null
  }
}

function inAnyRange(window: DoctorDayWindow, minute: number): boolean {
  return window.ranges.some((r) => minute >= r.startMinute && minute < r.endMinute)
}

function slotMinutesAt(
  window: DoctorDayWindow | null,
  minute: number,
  fallbackStep: number,
): number {
  const range = window?.ranges.find((r) => minute >= r.startMinute && minute < r.endMinute)
  return range === undefined ? fallbackStep : stepOf(range.slotMinutes, fallbackStep)
}

/** The last minute of a day, so a session that runs past midnight still formats. */
const MINUTES_IN_DAY = 24 * 60

function isBreakRow(
  doctors: readonly DoctorColumn[],
  windowOf: ReadonlyMap<string, DoctorDayWindow>,
  rows: readonly AppointmentRow[],
  minute: number,
): boolean {
  if (doctors.length === 0) return false
  return doctors.every((doctor) => {
    if (rowsStartingIn(rows, doctor.id, minute, minute + 1).length > 0) return false
    if (rowCoveringMinute(rows, doctor.id, minute) !== null) return false
    const window = windowOf.get(doctor.id)
    return window !== undefined && !inAnyRange(window, minute)
  })
}

function rowDescription(row: AppointmentRow): string {
  if (row.isSlotBlock) return APPOINTMENTS_PAGE.controls.blockHours
  return row.customerName ?? APPOINTMENTS_PAGE.controls.blockHours
}

function StatusChip({ status, isDoctorApproved }: { readonly status: string; readonly isDoctorApproved?: boolean }) {
  const isApproved = isDoctorApproved && status === 'COMPLETED'
  const displayStatus = isApproved ? 'APPROVED' : status
  
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-pill px-2 py-[2px] text-[11px] font-semibold',
        CHIP_CLASSES[displayStatus] ?? CHIP_CLASSES.default,
      )}
    >
      {isApproved ? 'تایید شد' : (APPOINTMENT_STATUS_LABELS[status as keyof typeof APPOINTMENT_STATUS_LABELS] ?? status)}
    </span>
  )
}

const CHIP_CLASSES: Readonly<Record<string, string>> = {
  default: 'bg-neutral-bg text-ink-2',
  BOOKED: 'bg-info-bg text-info',
  AWAITING_ARRIVAL: 'bg-warn-bg text-warn',
  ARRIVED: 'bg-info-bg text-info',
  COMPLETED: 'bg-ok-bg text-ok',
  NO_SHOW: 'bg-neutral-bg text-ink-3',
  CANCELLED: 'bg-danger-bg text-danger',
  RESCHEDULED: 'bg-neutral-bg text-ink-3',
  RESULT_NOT_RECORDED: 'bg-danger-bg text-danger',
  APPROVED: 'bg-brand-100 text-brand-700',
}

const BORDER_CLASSES: Readonly<Record<string, string>> = {
  default: '[border-inline-start-color:var(--line-2)]',
  BOOKED: '[border-inline-start-color:var(--info)]',
  AWAITING_ARRIVAL: '[border-inline-start-color:var(--warn)]',
  ARRIVED: '[border-inline-start-color:var(--info)]',
  COMPLETED: '[border-inline-start-color:var(--ok)]',
  NO_SHOW: '[border-inline-start-color:var(--line-2)]',
  CANCELLED: '[border-inline-start-color:var(--danger)]',
  RESCHEDULED: '[border-inline-start-color:var(--ink-3)]',
  RESULT_NOT_RECORDED: '[border-inline-start-color:var(--danger)]',
}

export function DayNav({
  localDate,
  basePath,
}: {
  readonly localDate: LocalDate
  readonly basePath: string
}) {
  const previous = shiftDay(localDate, -1)
  const next = shiftDay(localDate, 1)
  const chip =
    'rounded-xs border border-line-2 bg-surface px-3 py-[6px] text-xs text-ink-2 no-underline hover:bg-surface-2'

  return (
    <nav className="flex items-center gap-2" aria-label={APPOINTMENTS_PAGE.timeColumn}>
      <Link href={`${basePath}?day=${previous}`} className={chip}>
        {APPOINTMENTS_PAGE.controls.previousDay}
      </Link>
      <Link href={`${basePath}?day=${next}`} className={chip}>
        {APPOINTMENTS_PAGE.controls.nextDay}
      </Link>
      <Link href={basePath} className={chip}>
        {APPOINTMENTS_PAGE.controls.today}
      </Link>
    </nav>
  )
}

function shiftDay(localDate: LocalDate, days: number): LocalDate {
  return addLocalDays(localDate, days)
}

function timeAsLocal(value: string): ReturnType<typeof asLocalTime> {
  return asLocalTime(value)
}