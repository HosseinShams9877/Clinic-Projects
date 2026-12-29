/**
 * `nextDueDate = lastSessionAt + cycle.intervalDays` — `03-data-model.md` §2.4.1
 * rule 3, and the single most important arithmetic in the module.
 *
 * ## Why the result is a day and not an instant
 *
 * The column is a `DateTime` and the sweep compares it against the clock, so it holds
 * an instant — but the fact it holds is a **day**: «موعد رسیده» is a statement about a
 * date, and the contact list is a list of days the desk works through. The stored
 * instant is therefore the due day's own start, and a cycle becomes due at the
 * beginning of the day it is due on rather than at the hour of the session that
 * started the interval.
 *
 * That choice is what makes the list readable in the morning. A session completed at
 * 17:00 with a seven-day interval would be due at 17:00 the following week under
 * instant arithmetic, and at 09:00 on the due day the desk would not see it — the
 * customer's due day would open with the cycle missing from the list, and the desk
 * would not call them until the afternoon.
 *
 * ## Why the day comes from the library and not from `86_400_000`
 *
 * Iran does not observe daylight saving, so for this product the two are arithmetically
 * equal. They are not *semantically* equal: the day the customer reads is the Jalali
 * one, and `07-localization.md` §6.1 draws the line at exactly this — the library owns
 * the conversion, and a second implementation is the one that would be wrong. The
 * clinic's offset is therefore a required parameter here and not a default, because the
 * instant the column stores is only meaningful against the tenant's own calendar, and
 * the module that stores it has already loaded the settings.
 *
 * ## Why a month boundary is a boundary at all
 *
 * `intervalDays` is whole days and not whole months, so crossing a month is not the
 * arithmetic that makes the result — but the Jalali months are unequal (اسفند has 29 in
 * a common year and 30 in a leap one), and a day count that walked the Gregorian
 * calendar would land on the wrong Jalali day whenever the interval crosses one. The
 * test table in `tests/cycles.test.ts` is the DoD 2 assertion that it does not.
 */

import {
  addLocalDays,
  fromClockParts,
  fromUtcInstant,
  toUtcInstant,
  type LocalDate,
} from '@/core/localization'

/** The day's own start, which is the time a due date carries. */
const MIDNIGHT = fromClockParts({ hour: 0, minute: 0 })

/**
 * The Jalali day a session's interval expires on.
 *
 * The whole computation, in the library's own terms: the instant becomes the clinic's
 * Jalali day, the day shifts by the interval, and the result is a `LocalDate` the page
 * can render without a second conversion.
 */
export function nextDueLocalDate(
  lastSessionAt: Date,
  intervalDays: number,
  utcOffsetMinutes: number,
): LocalDate {
  const { localDate } = fromUtcInstant(lastSessionAt, utcOffsetMinutes)
  return addLocalDays(localDate, intervalDays)
}

/**
 * The instant the column stores for that day — the due day's own start, against the
 * tenant's offset.
 *
 * `nextDueDate` and `nextContactAt` are the two columns this module stores as a day,
 * and both use the day's start for the same reason the follow-up date does in
 * `_customers/actions.ts`: a day the person reads as «۱۴۰۵/۰۳/۰۴» has to land on that
 * day.
 */
export function nextDueInstant(
  lastSessionAt: Date,
  intervalDays: number,
  utcOffsetMinutes: number,
): Date {
  return toUtcInstant(
    nextDueLocalDate(lastSessionAt, intervalDays, utcOffsetMinutes),
    MIDNIGHT,
    utcOffsetMinutes,
  )
}

/**
 * The next due instant of a course whose due dates **do not follow a moved session**
 * — the «جابه‌جایی جلسه، موعد جلسات بعدی را هم جلو/عقب ببرد» setting switched off.
 *
 * With the setting on (the default) a due date is `lastSessionAt + interval`: a
 * session that happened a week late pushes every due date after it a week later.
 * With it off the course keeps the schedule it started on — the first session's day
 * plus whole intervals — so a session that moved does not move the ones after it:
 *
 *     due(n + 1) = startedAt + n × intervalDays        (n = completed sessions)
 *
 * One correction keeps the result usable. A customer who attends more than a whole
 * interval late would otherwise get a due date that is already behind their last
 * session, and be listed as due on the day they attended. So the answer is the first
 * point of the original schedule that falls **after the last session's day**, and
 * never an earlier point than the one their session count names.
 *
 * A pure function of the cycle's own rows, so the recompute that calls it stays
 * idempotent: the same sessions give the same day however often it runs.
 */
export function anchoredDueInstant(args: {
  /** The first session of the course — the day the schedule is anchored to. */
  readonly startedAt: Date
  readonly lastSessionAt: Date
  /** How many sessions of the course are completed; at least one. */
  readonly completedSessions: number
  readonly intervalDays: number
  readonly utcOffsetMinutes: number
}): Date {
  const { startedAt, lastSessionAt, intervalDays, utcOffsetMinutes } = args

  // No spacing to anchor to: the only meaningful answer is the ordinary one.
  if (intervalDays < 1) return nextDueInstant(lastSessionAt, intervalDays, utcOffsetMinutes)

  const lastDay = toUtcInstant(
    fromUtcInstant(lastSessionAt, utcOffsetMinutes).localDate,
    MIDNIGHT,
    utcOffsetMinutes,
  )

  let step = Math.max(1, args.completedSessions)
  let due = nextDueInstant(startedAt, intervalDays * step, utcOffsetMinutes)
  // Bounded by the course's own length in intervals; the cap is the guard against a
  // row whose two dates are years apart by mistake.
  for (
    let guard = 0;
    due.getTime() <= lastDay.getTime() && guard < MAX_SKIPPED_INTERVALS;
    guard += 1
  ) {
    step += 1
    due = nextDueInstant(startedAt, intervalDays * step, utcOffsetMinutes)
  }
  return due
}

/** The most schedule points `anchoredDueInstant` steps over looking for a future one. */
const MAX_SKIPPED_INTERVALS = 5000
