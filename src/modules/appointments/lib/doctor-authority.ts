/**
 * Toggles 1 and 2 — how much a doctor may do to the calendar on their own.
 *
 * `04-roles-permissions.md` §4 separates the matrix ("who has which page") from the
 * toggles ("how much authority inside it"). `manage_appointments` is the matrix's
 * answer for the desk; a doctor's default column does not hold it. The two toggles
 * are the clinic's answer for the doctor's *own* column of the day:
 *
 * | Toggle | Default | What it decides |
 * |---|---|---|
 * | 1 `DOCTOR_SELF_BOOKING` | on | whether a doctor may write a booking at all |
 * | 2 `DOCTOR_CLOSE_OWN_HOURS` | off | whether a doctor may close their own hours without a manager |
 *
 * ## Toggle 1 — the rule, for every booking path
 *
 * - The caller holds `manage_appointments` — the desk, the manager, or a doctor the
 *   manager ticked it for: allowed, in any column. The toggles are the clinic's
 *   answer for a doctor who was *not* given the desk's permission; a tick in the
 *   staff page that a switch elsewhere silently cancelled would be a tick that
 *   does nothing.
 * - The caller is a doctor without it and the toggle is **off**: refused, whichever
 *   action called. A switch that only one of two buttons obeyed would be the hidden
 *   button §4 says a toggle is not.
 * - The caller is a doctor without it and the toggle is **on**: a booking in their
 *   own column (`doctorId === ctx.userId`) needs nothing more — the toggle is the
 *   grant. A colleague's column is desk work and needs `manage_appointments`.
 *
 * ## Toggle 2 — the rule
 *
 * `blockHours` writes the block row at once; nobody approves it. That makes it the
 * closure §4 describes as «بدون نیاز به تأیید مدیر», so it is the path the toggle
 * governs: a doctor without `manage_appointments` closes their own hours only while
 * it is on, and then needs no further permission. A leave *request* (`staff/lib/leave.ts`) is a `PENDING` row the
 * calendar ignores until a manager approves it, so it stays open to every doctor.
 * Closing a colleague's hours is desk work and needs `manage_appointments`.
 */

import { Role } from '@/core/constants'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { DomainError } from '@/core/types'
import { can, requirePermission, TOGGLE_DEFAULTS, Toggle } from '@/modules/roles-permissions'

import type { AppointmentsMessageKey } from '../catalog'
import { readBookingSettings, type BookingSettings } from './settings'

/** What both guards read off a write: who is asking, and whose column it lands in. */
interface CalendarWrite {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
  readonly doctorId: string
}

/**
 * Decides whether the caller may write a booking, and hands back the settings it read.
 *
 * The settings are returned because every booking path reads them next; reading them
 * once keeps the toggle the guard saw and the toggle the slot rules see the same row.
 *
 * @throws PermissionError — a non-doctor, or a doctor booking a colleague's column,
 *   without `manage_appointments`.
 * @throws DomainError, as `appointment.quickBookDisabled` — a doctor without
 *   `manage_appointments`, with toggle 1 off.
 */
export async function authorizeBooking(args: CalendarWrite): Promise<BookingSettings> {
  if (args.ctx.role !== Role.Doctor) {
    requirePermission(args.ctx, 'manage_appointments')
    return readBookingSettings(args.tx, args.ctx.tenantId)
  }
  // A doctor the manager gave the desk's permission books as the desk does.
  if (can(args.ctx, 'manage_appointments')) return readBookingSettings(args.tx, args.ctx.tenantId)

  const settings = await readBookingSettings(args.tx, args.ctx.tenantId)
  if (!settings.doctorSelfBooking) {
    throw doctorAuthorityError(
      `Doctor ${args.ctx.userId} cannot book: the tenant's ${Toggle.DoctorSelfBooking} toggle is off.`,
      'appointment.quickBookDisabled',
      args.doctorId,
    )
  }
  if (args.doctorId !== args.ctx.userId) requirePermission(args.ctx, 'manage_appointments')

  return settings
}

/**
 * Decides whether the caller may close a range of a doctor's day.
 *
 * @throws PermissionError — anyone closing hours that are not their own doctor column,
 *   without `manage_appointments`.
 * @throws DomainError, as `appointment.closeOwnHoursDisabled` — a doctor without
 *   `manage_appointments` closing their own hours with toggle 2 off.
 */
export async function authorizeBlock(args: CalendarWrite): Promise<void> {
  const ownHours = args.ctx.role === Role.Doctor && args.doctorId === args.ctx.userId
  if (!ownHours || can(args.ctx, 'manage_appointments')) {
    requirePermission(args.ctx, 'manage_appointments')
    return
  }

  if (await doctorMayCloseOwnHours(args.tx, args.ctx.tenantId)) return

  throw doctorAuthorityError(
    `Doctor ${args.ctx.userId} cannot close their own hours: the tenant's ` +
      `${Toggle.DoctorCloseOwnHours} toggle is off.`,
    'appointment.closeOwnHoursDisabled',
    args.doctorId,
  )
}

/** Toggle 2 off the tenant's row, or its documented default when the row cannot answer. */
async function doctorMayCloseOwnHours(tx: TransactionClient, tenantId: string): Promise<boolean> {
  const fallback = TOGGLE_DEFAULTS[Toggle.DoctorCloseOwnHours]
  const row = await tx.tenantSettings.findUnique({
    where: { tenantId },
    select: { toggles: true },
  })
  if (row === null || row.toggles === null) return fallback

  try {
    const parsed: unknown = JSON.parse(row.toggles) as unknown
    if (parsed === null || typeof parsed !== 'object') return fallback
    const value: unknown = (parsed as Record<string, unknown>)[Toggle.DoctorCloseOwnHours]
    return typeof value === 'boolean' ? value : fallback
  } catch {
    return fallback
  }
}

/** The refusal both toggles raise — a `DomainError`, because §4 says this is not the matrix. */
function doctorAuthorityError(
  message: string,
  key: AppointmentsMessageKey,
  doctorId: string,
): DomainError {
  return new DomainError(message, { messageKey: key, messageParams: { doctorId } })
}
