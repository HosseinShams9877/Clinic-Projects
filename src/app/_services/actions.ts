/**
 * The services catalogue's writers, as the manager panel renders them.
 *
 * The catalogue is a read and six writes — a service is created, edited, reactivated,
 * deactivated, assigned its doctors, and given a new image — and the six are one
 * server-action file because they are one row's own affordances and one row is what
 * the manager acts on. A failure the module raised lands on the form that raised it,
 * as `moduleFailureMessage`'s Persian sentence, which is the same answer the customer
 * surfaces give and for the same reason (`05-conventions.md` §7).
 *
 * ## Why there is no delete action here (DoD 3)
 *
 * The module has no `deleteService`, so this file has no `deleteServiceAction`, no
 * name a page could call, and no sentence a button could render. The deactivation is
 * the only removal the catalogue has, and the row stays.
 *
 * ## Why the money arrives as a string, in Toman
 *
 * The form field is text and the column is `BigInt`, so the string the field holds is
 * parsed here and not in the module: the module's own contract is a `bigint` in
 * **Rial** (`06-constants.md` §6), and a caller that could not parse one is a caller
 * the module would have to explain a `null` to.
 *
 * The form is a Toman surface — its label reads «مبلغ (تومان)» and the person types
 * Toman — so the parse converts Toman to Rial before the `bigint` leaves this file.
 * The conversion is `× 10`, held in `TOMAN_TO_RIAL`, and it is here rather than in the
 * component because the component does not know what the column stores. A price typed
 * as `۶۰۰۰۰۰` (Toman) becomes `6_000_000n` (Rial), which is what every reader —
 * `formatMoney`, the public site, the booking summary — divides back by ten.
 *
 * ## Why the digits are normalised before the parse
 *
 * The form's fields are typed by a Persian speaker, and a Persian speaker types
 * Persian digits (`۰۱۲۳۴۵۶۷۸۹`). The column stores Latin digits, and `BigInt` reads
 * only Latin ones, so the two are normalised here — the one place a typed amount
 * becomes a stored one. Without the normalisation a form that looked correct to its
 * author would be refused by a regex that saw only half the world's digits.
 *
 * ## Why every action ends in `revalidatePath`
 *
 * The catalogue is the booking picker's source and the public site's price list, and
 * both read at request time; a write the page did not re-read is a price the next
 * customer sees as the old one. The paths are the catalogue and the desk's own grid,
 * because those are the two surfaces that name a service.
 *
 * ## Why the image upload is a separate action
 *
 * An image is bytes, and the five textual writes are JSON-shaped. Folding the image
 * into `ServiceInput` would make every edit form that changes only a price carry the
 * image's bytes back to the server — the form does not, but the type would permit it
 * — and would put the storage module's validation behind a parse that has nothing to
 * do with it. The image has its own action, its own result type, and its own failure
 * sentences; the edit form calls both when it changed both, and the two writes are
 * separate because they are separate facts.
 */

'use server'
import { calendarInput } from '@/modules/services/lib/calendar'

import { revalidatePath } from 'next/cache'

import { prisma, runInTenantScope } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import type { TenantContext } from '@/core/tenant'
import { RIAL_PER_TOMAN } from '@/core/constants'
import { normalizeDigits } from '@/core/localization'
import {
  activateService,
  assignServiceDoctors,
  createService,
  deactivateService,
  updateService,
} from '@/modules/services'
import { removeFile, storeFile, type StoredFile } from '@/modules/storage'

import { moduleFailureMessage } from '@/app/_shared/module-failure'
import { SERVICES_PAGE } from '@/app/catalog'

import { requireFeature } from '@/app/_shell/feature-session'

/** The catalogue's own panel, which the manager column holds. */

/**
 * The form is a Toman surface and the column is Rial, so every money field this file
 * parses is multiplied by this before it leaves. The value is `06-constants.md` §6's
 * own `RIAL_PER_TOMAN` read once and named here for what the parse does with it —
 * the reverse of the division `formatMoney` makes at the render boundary.
 */
const TOMAN_TO_RIAL = RIAL_PER_TOMAN

/** The answer every form reads: a done, or a sentence about why it was not done. */
export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

/** The answer an image upload reads, richer because the form shows the stored URL. */
export type UploadResult =
  | {
      readonly ok: true
      readonly url: string
      readonly backend: 'vercel-blob' | 'public'
      readonly key: string
    }
  | { readonly ok: false; readonly message: string }

/** The fields the new-service form sends, as the form holds them (money in Toman). */
export interface ServiceInput {
  readonly name: string
  readonly category?: string
  /** The price, as the text field holds it in Toman — parsed to Rial `bigint` here. */
  readonly price: string
  readonly depositAmount?: string
  readonly durationMinutes: string
  readonly defaultSessions?: string
  readonly defaultIntervalDays?: string
  readonly bookingCalendar?: string | null
  readonly showPriceOnSite?: boolean
}

/** The fields the edit form may send; the ones it omits are the ones it did not change. */
export type ServiceUpdateInput = Partial<ServiceInput>

/** The fields the doctor-assignment checkbox group sends. */
export interface ServiceDoctorsInput {
  /** The `User` ids the checked boxes hold, which is the column's own value. */
  readonly doctorIds: readonly string[]
}

/** The fields the image form sends, as the form holds them. */
export interface ServiceImageInput {
  readonly filename: string
  readonly contentType: string
  readonly bytes: Uint8Array
  /**
   * The key of the image the form is replacing, if any. Present because a
   * replacement leaves the previous file behind unless its key is named, and the
   * form is the one place that knows what the previous value was.
   */
  readonly previousKey?: string
  readonly previousBackend?: 'vercel-blob' | 'public'
}

/**
 * One action's own scope: the transaction and the caller's own context.
 */
interface ScopeArgs {
  readonly tx: TransactionClient
  readonly ctx: TenantContext
}

/** One action's pre-scope outcome: either the parsed input or the sentence the form reads. */
type Parsed<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }

/* ── The five textual writes ───────────────────────────────────────────────── */

/**
 * «افزودن خدمت» — the catalogue's one create.
 *
 * A duplicate name comes back onto the form as the catalogue's own sentence, because
 * the manager reads "choose another name" as information rather than as a refusal.
 */
export async function createServiceAction(input: ServiceInput): Promise<ActionResult> {
  try {
    calendarInput(input.bookingCalendar)
  } catch {
    return {
      ok: false,
      message: 'برنامه برگزاری معتبر نیست. ساعت‌ها، روزها و تاریخ‌های شمسی را بررسی کنید.',
    }
  }
  const parsed = parseServiceInput(input)
  if (!parsed.ok) return parsed
  const error = validateDurationAndSessions(parsed.value)
  if (error) return { ok: false, message: error }
  const result = await inTenantScope(({ tx, ctx }) =>
    createService({
      tx,
      ctx,
      name: input.name,
      category: input.category,
      price: parsed.value.price,
      depositAmount: parsed.value.depositAmount,
      durationMinutes: parsed.value.durationMinutes,
      defaultSessions: parsed.value.defaultSessions,
      defaultIntervalDays: parsed.value.defaultIntervalDays,
      bookingCalendar: input.bookingCalendar,
      showPriceOnSite: input.showPriceOnSite,
    }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCatalogue()
  return { ok: true }
}

/**
 * «ویرایش خدمت» — the catalogue's one update, on the fields the form sent.
 *
 * The service is resolved by the module, which raises `NotFoundError` for a row outside
 * the tenant; the form reads that as «این خدمت پیدا نشد.» and the row is gone for a
 * reason the catalogue does not need to explain.
 */
export async function updateServiceAction(
  serviceId: string,
  input: ServiceUpdateInput,
): Promise<ActionResult> {
  try {
    calendarInput(input.bookingCalendar)
  } catch {
    return {
      ok: false,
      message: 'برنامه برگزاری معتبر نیست. ساعت‌ها، روزها و تاریخ‌های شمسی را بررسی کنید.',
    }
  }
  const parsed = parseServiceUpdate(input)
  if (!parsed.ok) return parsed
  const error = validateDurationAndSessions(parsed.value)
  if (error) return { ok: false, message: error }
  const result = await inTenantScope(({ tx, ctx }) =>
    updateService({
      tx,
      ctx,
      serviceId,
      name: input.name,
      category: input.category,
      price: parsed.value.price,
      depositAmount: parsed.value.depositAmount,
      durationMinutes: parsed.value.durationMinutes,
      defaultSessions: parsed.value.defaultSessions,
      defaultIntervalDays: parsed.value.defaultIntervalDays,
      bookingCalendar: input.bookingCalendar,
      showPriceOnSite: input.showPriceOnSite,
    }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCatalogue()
  return { ok: true }
}

/**
 * «فعال کردن» — the only way a service returns to the picker and the public site.
 */
export async function activateServiceAction(serviceId: string): Promise<ActionResult> {
  const result = await inTenantScope(({ tx, ctx }) =>
    activateService({ tx, ctx, serviceId }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCatalogue()
  return { ok: true }
}

/**
 * «غیرفعال کردن» — the deactivation that replaces deletion (DoD 3, DoD 4).
 *
 * The row stays, every past appointment keeps its snapshot, and the service leaves the
 * booking picker. The page asks first, because the picker is empty the moment the
 * action lands and a manager who tapped by mistake is looking at a catalogue that no
 * longer offers the service.
 */
export async function deactivateServiceAction(serviceId: string): Promise<ActionResult> {
  const result = await inTenantScope(({ tx, ctx }) =>
    deactivateService({ tx, ctx, serviceId }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCatalogue()
  return { ok: true }
}

/**
 * «پزشکان مجاز» — the doctors a service is bookable by.
 *
 * The ids are the `User` ids the column stores, so the checked boxes round-trip: the
 * form reads them from `serviceDoctors` and writes the same values back. An id the
 * module does not keep — a non-doctor, an inactive membership, another tenant's person
 * — is dropped by the module and not refused here, because the catalogue's own column
 * is the record of who the service is bookable by.
 */
export async function assignServiceDoctorsAction(
  serviceId: string,
  input: ServiceDoctorsInput,
): Promise<ActionResult> {
  const result = await inTenantScope(({ tx, ctx }) =>
    assignServiceDoctors({ tx, ctx, serviceId, doctorIds: input.doctorIds }).then(() => SUCCESS),
  )
  if (!('succeeded' in result)) return result
  revalidateCatalogue()
  return { ok: true }
}

/* ── The image write ───────────────────────────────────────────────────────── */

/**
 * «تصویر خدمت» — stores one image and records its URL on the service row.
 *
 * ## Why this action is separate from `updateServiceAction`
 *
 * The image is bytes, not a field, and the storage module owns the path the bytes
 * land on — a path that carries the tenant and the clinic and that no form may
 * choose. Folding the upload into the update action would put the storage module's
 * validation behind a parse that has nothing to do with it and would let a caller
 * pass a `serviceId` that was never checked against the caller's own scope.
 *
 * ## Why the previous file is removed after the write, not before
 *
 * A replacement that removed first and wrote second would leave the service with no
 * image at all if the write failed — the failure the fallback exists to prevent, made
 * visible as a blank page. The new file is written first, the row is updated second,
 * and the previous file is removed third. A removal that fails is not a failure of the
 * action: the new image is live, the old one is orphaned, and the orphan is a cleanup
 * the operator's own sweep can find — a page that showed the wrong image would be a
 * failure the customer sees.
 */
export async function uploadServiceImageAction(
  serviceId: string,
  input: ServiceImageInput,
): Promise<UploadResult> {
  const session = await requireFeature('services').catch(() => null)
  if (session === null) {
    return { ok: false, message: SERVICES_PAGE.errors.sessionExpired }
  }

  let stored: StoredFile
  try {
    stored = await storeFile({
      scope: {
        tenantId: session.permissions.tenantId,
        clinicId: session.permissions.clinicId,
        userId: session.permissions.userId,
      },
      kind: 'service',
      ownerId: serviceId,
      filename: input.filename,
      contentType: input.contentType,
      bytes: input.bytes,
    })
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }

  const result = await inTenantScope(({ tx, ctx }) =>
    tx.service
      .updateMany({
        where: { id: serviceId, tenantId: ctx.tenantId },
        data: { imageUrl: stored.url, imageBackend: stored.backend, imageKey: stored.key },
      })
      .then((written) => (written.count === 1 ? SUCCESS : FAILED)),
  )
  if (!('succeeded' in result)) {
    // The row was not updated; the freshly written file is now an orphan, and the
    // one place that can name it is here.
    await removeFile({ key: stored.key, backend: stored.backend })
    return result.ok === false
      ? result
      : { ok: false, message: SERVICES_PAGE.errors.serviceNotFound }
  }

  // The row now names the new file; the previous one, if the form named it, is
  // the orphan this action exists to avoid leaving behind.
  if (input.previousKey !== undefined && input.previousBackend !== undefined) {
    await removeFile({ key: input.previousKey, backend: input.previousBackend })
  }

  revalidateCatalogue()
  return { ok: true, url: stored.url, backend: stored.backend, key: stored.key }
}

/* ── The scope every action runs in ────────────────────────────────────────── */

/**
 * One action's write, inside the tenant scope the shell resolved.
 *
 * The catch is the one place the file speaks Persian: a module's `AppError` carries an
 * English message and a catalog key, and the form reads the key's own sentence. A
 * throw that is not an `AppError` is the platform's, and the fallback sentence is the
 * catalog's apology for it.
 */
async function inTenantScope<T>(
  block: (args: ScopeArgs) => Promise<T>,
): Promise<T | { readonly ok: false; readonly message: string }> {
  const session = await requireFeature('services')
  return runInTenantScope(session.permissions, prisma(), (tx) =>
    block({ tx, ctx: session.permissions }),
  ).catch((error: unknown) => ({ ok: false, message: moduleFailureMessage(error) }) as const)
}

/**
 * The sentinel a block returns when it has nothing but a success to report.
 *
 * The module functions all answer the row they wrote, and the action does not render
 * the row — it revalidates the page and the form closes — so the sentinel is what the
 * two arms of the union are told apart with.
 */
const SUCCESS = { succeeded: true } as const

/**
 * The sentinel a block returns when the row it meant to write was not there.
 *
 * Separate from `SUCCESS` because the two are different facts: a `count` of zero is
 * a service that is not in this tenant, which the form reads as its own sentence and
 * not as the platform's apology.
 */
const FAILED = { succeeded: false } as const

/**
 * The catalogue and the desk's own grid — the two surfaces that name a service.
 *
 * The public site reads the same columns, and its pages revalidate on their own
 * request; the two paths here are the two the manager and the desk are looking at.
 */
function revalidateCatalogue(): void {
  for (const panel of ['admin', 'doctor', 'reception']) revalidatePath('/' + panel + '/services')
  for (const panel of ['admin', 'doctor', 'reception']) {
    revalidatePath('/' + panel + '/appointments')
    revalidatePath('/' + panel + '/cycles')
  }
}

/* ── The form's own four parses ────────────────────────────────────────────── */

/**
 * The new-service form's fields, parsed to the shapes the module takes.
 *
 * The parse runs before the scope, because a field that is not a number is the form's
 * own mistake and the sentence for it is the page's — the module's contract is a
 * `bigint`, and an error raised inside the scope would arrive as a key the catalogue
 * does not own.
 */
function validateDurationAndSessions({
  defaultSessions = 1,
  defaultIntervalDays = 0,
  durationMinutes = 1,
}: Partial<ServiceNumbers>) {
  if (
    defaultSessions > 365 ||
    defaultSessions < 1 ||
    defaultIntervalDays > 365 ||
    defaultIntervalDays < 0 ||
    durationMinutes < 1 ||
    durationMinutes > 1440
  )
    return 'تعداد جلسات باید ۱ تا ۳۶۵، فاصله صفر تا ۳۶۵ روز و مدت خدمت ۱ تا ۱۴۴۰ دقیقه باشد.'
  return null
}

function parseServiceInput(input: ServiceInput): Parsed<ServiceNumbers> {
  const price = parseMoney(input.price)
  if (!price.ok) return price
  const depositAmount = parseOptionalMoney(input.depositAmount)
  if (!depositAmount.ok) return depositAmount
  const durationMinutes = parseCount(input.durationMinutes)
  if (!durationMinutes.ok) return durationMinutes
  const defaultSessions = parseOptionalCount(input.defaultSessions)
  if (!defaultSessions.ok) return defaultSessions
  const defaultIntervalDays = parseOptionalCount(input.defaultIntervalDays)
  if (!defaultIntervalDays.ok) return defaultIntervalDays
  return {
    ok: true,
    value: {
      price: price.value,
      depositAmount: depositAmount.value,
      durationMinutes: durationMinutes.value,
      defaultSessions: defaultSessions.value,
      defaultIntervalDays: defaultIntervalDays.value,
    },
  }
}

/** The edit form's fields, parsed on the ones it sent. */
function parseServiceUpdate(input: ServiceUpdateInput): Parsed<Partial<ServiceNumbers>> {
  const price = input.price === undefined ? skip() : parseMoney(input.price)
  if (!price.ok) return price
  const depositAmount =
    input.depositAmount === undefined ? skip() : parseOptionalMoney(input.depositAmount)
  if (!depositAmount.ok) return depositAmount
  const durationMinutes =
    input.durationMinutes === undefined ? skip() : parseCount(input.durationMinutes)
  if (!durationMinutes.ok) return durationMinutes
  const defaultSessions =
    input.defaultSessions === undefined ? skip() : parseOptionalCount(input.defaultSessions)
  if (!defaultSessions.ok) return defaultSessions
  const defaultIntervalDays =
    input.defaultIntervalDays === undefined ? skip() : parseOptionalCount(input.defaultIntervalDays)
  if (!defaultIntervalDays.ok) return defaultIntervalDays
  return {
    ok: true,
    value: {
      price: price.value,
      depositAmount: depositAmount.value,
      durationMinutes: durationMinutes.value,
      defaultSessions: defaultSessions.value,
      defaultIntervalDays: defaultIntervalDays.value,
    },
  }
}

/** The five numeric fields the module takes, parsed once. */
interface ServiceNumbers {
  readonly price: bigint
  readonly depositAmount: bigint | undefined
  readonly durationMinutes: number
  readonly defaultSessions: number | undefined
  readonly defaultIntervalDays: number | undefined
}

/** A field the form did not send, which the module reads as "leave it". */
function skip(): { readonly ok: true; readonly value: undefined } {
  return { ok: true, value: undefined }
}

/** One required money field, as the column's Rial `bigint`. */
function parseMoney(value: string): Parsed<bigint> {
  const parsed = parseBigInt(value)
  if (parsed === null) return { ok: false, message: SERVICES_PAGE.validation.money }
  return { ok: true, value: parsed }
}

/** One optional money field, as the column's Rial `bigint` or the nothing the form sent. */
function parseOptionalMoney(value: string | undefined): Parsed<bigint | undefined> {
  if (value === undefined || value.trim() === '') return skip()
  const parsed = parseBigInt(value)
  if (parsed === null) return { ok: false, message: SERVICES_PAGE.validation.money }
  return { ok: true, value: parsed }
}

/** One required count field, as the column's number. */
function parseCount(value: string): Parsed<number> {
  const parsed = Number(normalizeDigits(value.trim()))
  if (!Number.isSafeInteger(parsed)) return { ok: false, message: SERVICES_PAGE.validation.count }
  return { ok: true, value: parsed }
}

/** One optional count field, or the nothing the form sent. */
function parseOptionalCount(value: string | undefined): Parsed<number | undefined> {
  if (value === undefined || value.trim() === '') return skip()
  const parsed = Number(normalizeDigits(value.trim()))
  if (!Number.isSafeInteger(parsed)) return { ok: false, message: SERVICES_PAGE.validation.count }
  return { ok: true, value: parsed }
}

/**
 * One money field, as a Rial `bigint` the column takes or `null` for a string that is
 * not a non-negative integer.
 *
 * The form types Toman — the label says so, and a price the clinic charges is a round
 * Toman amount — and the column stores Rial (`06-constants.md` §6), so this is the one
 * place the two meet: the digits are normalised, parsed as a whole Toman, and
 * multiplied by `TOMAN_TO_RIAL` before the `bigint` leaves. The reverse division is
 * `formatMoney`'s, at the render boundary, and the two together are what makes a typed
 * `۶۰۰۰۰۰` display back as `۶۰۰٬۰۰۰ تومان`.
 *
 * The catalogue's own fields are whole Toman — a decimal is a price the clinic cannot
 * charge — so the parse is an integer parse and not a float one. The digits are
 * normalised first, so a Persian speaker's `۸۰۰۰۰۰` and a Latin `800000` are the same
 * value.
 */
function parseBigInt(value: string): bigint | null {
  const trimmed = normalizeDigits(value.trim())
  if (!/^\d+$/.test(trimmed)) return null
  return BigInt(trimmed) * TOMAN_TO_RIAL
}
