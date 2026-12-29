/**
 * The settings page's writers, as the manager panel renders them.
 *
 * Each tab is one read and one write against the tenant's own row and the tables that
 * hang off it. The actions take the form the browser sent and parse it through the
 * module's own Zod schemas, because `03-data-model.md` §5 makes the boundary the place
 * a form's strings become the typed values a write takes — and a schema the module
 * owns is the one definition, shared with the page, rather than a second parse here.
 *
 * ## Why the toggles are one action and not eight
 *
 * The eight are one blob on one row, and a write that set one and unsent the other
 * seven would unset them. The action takes the map the form's checkboxes produced and
 * hands it to `saveToggles`, which merges it onto the row's own values.
 *
 * ## Why the working-hours tab adds and removes instead of replacing
 *
 * `saveWorkingHours` replaces the two lists wholesale, which is the contract a whole
 * tab edit needs. The tab renders rows a person adds and removes one at a time, so
 * the add and the remove read the current lists, apply the one change, and hand the
 * result to the same function — one writer, two surfaces, no second module entry.
 *
 * ## Why every action ends in `revalidatePath`
 *
 * The public site reads the clinic's name and the booking picker reads the mode and
 * the hours at request time; a write the page did not re-read is a holiday the next
 * customer's grid still offers a slot on.
 *
 * ## Why each image has its own actions
 *
 * The site's home hero and its about picture are two separate facts about the
 * clinic, and a single action that took a "which one" argument would be an action
 * a caller could aim at the wrong field. The actions share the same write path.
 */

'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { prisma, runInTenantScope } from '@/core/db'
import type { TransactionClient } from '@/core/db/scope'
import { AutomaticMessageKind, isMember, Permission } from '@/core/constants'
import { DomainError } from '@/core/types'
import type { TenantContext } from '@/core/tenant'
import { normalizeDigits, asLocalTime } from '@/core/localization'
import { removeFile, storeFile, type StoredFile } from '@/modules/storage'
import { requirePermission } from '@/modules/roles-permissions'

import { moduleFailureMessage } from '@/app/_shared/module-failure'
import { revalidatePanels } from '@/app/_shell/panel-paths'
import { resolveAnyStaffPanel } from '@/app/_shell/session'
import {
  bookingSchema,
  cycleSchema,
  holidaySchema,
  IDENTITY_IMAGES_FIELDS,
  identitySchema,
  messagesSchema,
  overrideDeclarationSchema,
  readWorkingHours,
  removeOverrideDeclaration,
  saveBooking,
  saveCycleTab,
  saveIdentity,
  saveMessagesTab,
  saveToggles,
  saveWorkingHours,
  setOverrideDeclaration,
  shiftSchema,
} from '@/modules/settings'
import { TOGGLES, type Toggle } from '@/modules/roles-permissions'

/**
 * The page the tabs render on, re-read after a write changes any of them. It is one
 * page under each panel: whoever holds `manage_clinic_settings` opens it in their own.
 */
const SETTINGS_PAGE_NAME = 'settings'

/**
 * The answer every form reads: a done, or a sentence about why it was not done.
 */
export type ActionResult =
  | { readonly ok: true; readonly message: null }
  | { readonly ok: false; readonly message: string }

export async function saveIdentityAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const values = parse(identitySchema, form, {
      tenantName: stringOf(form, 'tenantName'),
      clinicName: stringOf(form, 'clinicName'),
      phone: optionalOf(form, 'phone'),
      address: optionalOf(form, 'address'),
    })

    await saveIdentity(tx, ctx, {
      tenantName: values.tenantName,
      clinicName: values.clinicName,
      phone: values.phone ?? null,
      address: values.address ?? null,
    })
  })
}

export async function saveBookingAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const values = parse(bookingSchema, form, {
      mode: stringOf(form, 'mode'),
      timings: {
        slotDurationMinutes: wholeNumber(form, 'slotDurationMinutes'),
        reminderLeadHours: wholeNumber(form, 'reminderLeadHours'),
        bookingHoldMinutes: wholeNumber(form, 'bookingHoldMinutes'),
      },
      secretaryDiscountCap: moneyOrNone(form, 'secretaryDiscountCap'),
      depositRefundPolicy: stringOf(form, 'depositRefundPolicy') || null,
      debtGraceDays: graceDaysOrNull(form),
    })

    await saveBooking(tx, ctx, values)
  })
}

export async function addShiftAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const shift = parse(shiftSchema, form, {
      weekday: wholeNumber(form, 'weekday'),
      startTime: stringOf(form, 'startTime'),
      endTime: stringOf(form, 'endTime'),
    })

    const current = await readWorkingHours(tx, ctx.tenantId)
    await saveWorkingHours(tx, ctx, {
      shifts: [...current.shifts.map(toShiftInput), shift],
      holidays: current.holidays.map(toHolidayInput),
    })
  })
}

export async function removeShiftAction(id: string): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const current = await readWorkingHours(tx, ctx.tenantId)
    await saveWorkingHours(tx, ctx, {
      shifts: current.shifts.filter((row) => row.id !== id).map(toShiftInput),
      holidays: current.holidays.map(toHolidayInput),
    })
  })
}

export async function addHolidayAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const holiday = parse(holidaySchema, form, {
      localDate: stringOf(form, 'localDate'),
      title: stringOf(form, 'title'),
      isOfficial: form.get('isOfficial') === 'on',
    })

    const current = await readWorkingHours(tx, ctx.tenantId)
    await saveWorkingHours(tx, ctx, {
      shifts: current.shifts.map(toShiftInput),
      holidays: [...current.holidays.map(toHolidayInput), holiday],
    })
  })
}

export async function removeHolidayAction(id: string): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const current = await readWorkingHours(tx, ctx.tenantId)
    await saveWorkingHours(tx, ctx, {
      shifts: current.shifts.map(toShiftInput),
      holidays: current.holidays.filter((row) => row.id !== id).map(toHolidayInput),
    })
  })
}

export async function saveCycleTabAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const values = parse(cycleSchema, form, {
      noShowAddsToContactList: form.get('noShowAddsToContactList') === 'on',
      rescheduleShiftsDueDates: form.get('rescheduleShiftsDueDates') === 'on',
    })

    await saveCycleTab(tx, ctx, values)
  })
}

export async function saveMessagesAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const templates = [...form.entries()].flatMap(([name, value]) => {
      const key = TEMPLATE_KEY.exec(name)
      if (key === null || typeof value !== 'string') return []
      return [{ id: null as string | null, kind: key[1], channel: key[2], text: value }]
    })

    const values = parse(messagesSchema, form, {
      templates,
      sendWindowStart: stringOf(form, 'sendWindowStart'),
      sendWindowEnd: stringOf(form, 'sendWindowEnd'),
      dailyMessageCap: wholeNumber(form, 'dailyMessageCap'),
      duplicateWindowDays: wholeNumber(form, 'duplicateWindowDays'),
    })

    await saveMessagesTab(tx, ctx, {
      templates: values.templates.flatMap((template) =>
        isMember(AutomaticMessageKind, template.kind)
          ? [{
              id: template.id ?? null,
              kind: template.kind,
              channel: template.channel,
              text: template.text,
            }]
          : [],
      ),
      sendWindowStart: asLocalTime(values.sendWindowStart),
      sendWindowEnd: asLocalTime(values.sendWindowEnd),
      dailyMessageCap: values.dailyMessageCap,
      duplicateWindowDays: values.duplicateWindowDays,
    })
  })
}

/**
 * «ذخیره اختیارات» — writes all eight toggles from the Options form.
 *
 * A browser posts a checkbox only when it is ticked, so the form's keys cannot be the
 * list: an unticked box is absent, and a write built from `form.keys()` could turn a
 * toggle on and never off. The closed list `TOGGLES` is iterated instead and each of
 * the eight is `true` exactly when its box was posted — which also means a field the
 * list does not name is never written, whatever the request carried.
 *
 * `saveToggles` requires `manage_clinic_settings` on the server-resolved context, so a
 * direct POST from a session that does not hold it is refused before the row is read.
 */
export async function saveTogglesAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const values = Object.fromEntries(
      TOGGLES.map((toggle) => [toggle, form.get(toggle) === 'on']),
    ) as Readonly<Record<Toggle, boolean>>

    await saveToggles(tx, ctx, values)
  })
}

export async function addOverrideAction(
  _prev: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    const values = parse(overrideDeclarationSchema, form, {
      module: stringOf(form, 'module'),
      implementation: stringOf(form, 'implementation'),
    })

    await setOverrideDeclaration({ tx, ctx, module: values.module, implementation: values.implementation })
  })
}

export async function removeOverrideAction(module: string): Promise<ActionResult> {
  return run(async (ctx, tx) => {
    await removeOverrideDeclaration({ tx, ctx, module })
  })
}

/* ── The two image writes ─────────────────────────────────────────────────── */

/** The answer an image upload reads, richer because the form shows the stored URL. */
export type UploadResult =
  | { readonly ok: true; readonly url: string | null }
  | { readonly ok: false; readonly message: string }

/** The fields an image-upload form sends, as the form holds them. */
export interface ClinicImageInput {
  readonly filename: string
  readonly contentType: string
  readonly bytes: Uint8Array
}

/** «تصویر صفحه‌ی اصلی» — stores the hero image on the clinic row. */
export async function uploadClinicHeroAction(
  input: ClinicImageInput,
): Promise<UploadResult> {
  return changeClinicImage('heroImage', input)
}

/** «تصویر درباره ما» — stores the about image on the clinic row. */
export async function uploadClinicAboutAction(
  input: ClinicImageInput,
): Promise<UploadResult> {
  return changeClinicImage('aboutImage', input)
}

export async function removeClinicHeroAction(): Promise<UploadResult> {
  return changeClinicImage('heroImage', null)
}

export async function removeClinicAboutAction(): Promise<UploadResult> {
  return changeClinicImage('aboutImage', null)
}

async function changeClinicImage(
  field: 'heroImage' | 'aboutImage',
  input: ClinicImageInput | null,
): Promise<UploadResult> {
  const session = await resolveAnyStaffPanel().catch(() => null)
  if (session === null) {
    return { ok: false, message: IDENTITY_IMAGES_FIELDS.sessionExpired }
  }
  try {
    requirePermission(session.permissions, Permission.ManageClinicSettings)
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }

  const urlField = `${field}Url` as const
  const keyField = `${field}Key` as const
  const backendField = `${field}Backend` as const
  const clinic = await runInTenantScope(session.permissions, prisma(), (tx) =>
    tx.clinic.findFirst({
      where: { tenantId: session.permissions.tenantId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        heroImageUrl: true, heroImageKey: true, heroImageBackend: true,
        aboutImageUrl: true, aboutImageKey: true, aboutImageBackend: true,
      },
    }),
  ).catch(() => null)

  if (clinic === null) {
    return { ok: false, message: IDENTITY_IMAGES_FIELDS.clinicNotFound }
  }

  let stored: StoredFile | null = null
  try {
    if (input !== null) {
      stored = await storeFile({
        scope: {
          tenantId: session.permissions.tenantId,
          clinicId: clinic.id as never,
          userId: session.permissions.userId,
        },
        kind: 'clinic',
        ownerId: `${clinic.id}-${field}`,
        filename: input.filename,
        contentType: input.contentType,
        bytes: input.bytes,
      })
    }
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }

  const result = await runInTenantScope(session.permissions, prisma(), (tx) =>
    tx.clinic.updateMany({
      // A concurrent change must win over removal of the earlier file.
      where: {
        id: clinic.id,
        tenantId: session.permissions.tenantId,
        [urlField]: clinic[urlField],
        [keyField]: clinic[keyField],
        [backendField]: clinic[backendField],
      },
      data: {
        [urlField]: stored?.url ?? null,
        [keyField]: stored?.key ?? null,
        [backendField]: stored?.backend ?? null,
      },
    }),
  ).catch(() => null)

  if (result?.count !== 1) {
    if (stored !== null) await removeClinicImageFile(stored.key, stored.backend)
    return { ok: false, message: IDENTITY_IMAGES_FIELDS.updateFailed }
  }

  await removeClinicImageFile(clinic[keyField], clinic[backendField])

  revalidatePanels(SETTINGS_PAGE_NAME)
  revalidatePath('/')
  revalidatePath('/about')
  return { ok: true, url: stored?.url ?? null }
}

async function removeClinicImageFile(key: string | null, backend: string | null) {
  if (key === null) return
  if (backend === 'vercel-blob') await removeFile({ key, backend })
  if (backend === 'public' || backend === 'vercel-blob') {
    await removeFile({ key, backend: 'public' })
  }
}

/** A `template:<kind>:<channel>` field's two names, as the messages tab sends them. */
const TEMPLATE_KEY = /^template:(.+):(.+)$/

/** One shift row, as the wholesale write takes it. */
function toShiftInput(row: {
  readonly weekday: number
  readonly startTime: string
  readonly endTime: string
}) {
  return { weekday: row.weekday, startTime: row.startTime, endTime: row.endTime }
}

/** One holiday row, as the same write takes it. */
function toHolidayInput(row: {
  readonly localDate: string
  readonly title: string
  readonly isOfficial: boolean
}) {
  return { localDate: row.localDate, title: row.title, isOfficial: row.isOfficial }
}

/**
 * One action's resolution: the panel's session, a tenant-scoped transaction, and the
 * one answer every form reads back.
 */
async function run(
  block: (ctx: TenantContext, tx: TransactionClient) => Promise<void>,
): Promise<ActionResult> {
  try {
    const session = await resolveAnyStaffPanel()
    await runInTenantScope(session.permissions, prisma(), (tx) => block(session.permissions, tx))
    revalidatePanels(SETTINGS_PAGE_NAME)
    return { ok: true, message: null }
  } catch (error) {
    return { ok: false, message: moduleFailureMessage(error) }
  }
}

function parse<TSchema extends z.ZodType>(
  schema: TSchema,
  form: FormData,
  values: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(values)
  if (!result.success) {
    const field = Object.keys(result.error.flatten().fieldErrors)[0] ?? 'unknown'
    throw new DomainError(`The ${field} field the settings form sent is not valid.`, {
      messageKey: 'settings.invalidValue',
      detail: { field, tab: form.get('tab') },
    })
  }
  return result.data
}

function stringOf(form: FormData, name: string): string {
  const value = form.get(name)
  if (typeof value !== 'string') {
    throw new DomainError(`The ${name} field is missing.`, {
      messageKey: 'settings.invalidValue',
      detail: { field: name },
    })
  }
  return value.trim()
}

function optionalOf(form: FormData, name: string): string | undefined {
  const value = form.get(name)
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function wholeNumber(form: FormData, name: string): number {
  const normalized = normalizeDigits(stringOf(form, name))
  if (normalized === '') return 0
  const parsed = Number.parseInt(normalized, 10)
  if (Number.isNaN(parsed)) {
    throw new DomainError(`The ${name} field must be a whole number.`, {
      messageKey: 'settings.invalidValue',
      detail: { field: name },
    })
  }
  return parsed
}

function moneyOrNone(form: FormData, name: string): bigint | null {
  const value = form.get(name)
  if (typeof value !== 'string' || value.trim() === '') return null

  const normalized = normalizeDigits(value)
  if (!/^\d+$/.test(normalized)) {
    throw new DomainError(`The ${name} field must be an amount in tomans.`, {
      messageKey: 'settings.invalidValue',
      detail: { field: name },
    })
  }
  return BigInt(normalized)
}

function graceDaysOrNull(form: FormData): number | null {
  const normalized = normalizeDigits(stringOf(form, 'debtGraceDays'))
  if (normalized === '') return null
  const parsed = Number.parseInt(normalized, 10)
  if (Number.isNaN(parsed) || parsed < 0) {
    throw new DomainError('The debtGraceDays field must be a whole number of days.', {
      messageKey: 'settings.invalidValue',
      detail: { field: 'debtGraceDays' },
    })
  }
  return parsed
}
