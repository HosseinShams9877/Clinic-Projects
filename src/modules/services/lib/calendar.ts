import {
  asLocalDate,
  daysInJalaliMonth,
  isValidLocalDate,
  isValidLocalTime,
  jalaliParts,
  timeToMinutes,
  asLocalTime,
  toLatinDigits,
  type LocalDate,
} from '@/core/localization'

export type Calendar = {
  resource?: string
  allowOverride?: boolean
  kind: 'ordinary' | 'monthly' | 'dates' | 'working'
  from: number
  to: number
  dates: string[]
  overrides?: Record<string, { start: string; end: string }>
  start: string
  end: string
}
export function calendarInput(raw: string | null | undefined): Calendar | null {
  if (!raw) return null
  const c = JSON.parse(raw) as Calendar
  if (
    (c.resource != null && typeof c.resource !== 'string') ||
    !['ordinary', 'monthly', 'dates', 'working'].includes(c.kind) ||
    !Number.isInteger(c.from) ||
    !Number.isInteger(c.to) ||
    c.from < 1 ||
    c.to > 31 ||
    c.from > c.to ||
    !Array.isArray(c.dates) ||
    c.dates.length > 730 ||
    c.dates.some((d) => typeof d !== 'string' || !isValidLocalDate(d)) ||
    (c.kind === 'dates' && !c.dates.length) ||
    !isValidLocalTime(c.start) ||
    !isValidLocalTime(c.end) ||
    c.start >= c.end
  )
    throw new Error('Invalid calendar')
  if (new Set(c.dates.map(asLocalDate)).size !== c.dates.length) throw new Error('Duplicate date')
  for (const [day, range] of Object.entries(c.overrides ?? {})) {
    if (
      !c.dates.includes(day) ||
      !isValidLocalTime(range.start) ||
      !isValidLocalTime(range.end) ||
      range.start >= range.end
    )
      throw new Error('Invalid custom hours')
  }
  return { ...c, dates: c.dates.map(asLocalDate) }
}
export function calendarFromForm(form: FormData) {
  const get = (key: string) => toLatinDigits(String(form.get(key) ?? '').trim())
  const kind = get('kind')
  const resource = String(form.get('resource') ?? '')
  if (kind === 'ordinary' && !resource) return null
  const days = get('dates')
    .split(/[،,\s]+/)
    .filter(Boolean)
    .map((d) => d.split('@'))
  const overrides = Object.fromEntries(
    days
      .filter((parts) => parts.length > 1)
      .map(([d, ...ranges]) => {
        const [start, end] = ranges.join('@').split('-')
        return [d, { start, end }]
      }),
  )
  return JSON.stringify({
    kind,
    resource,
    allowOverride: form.has('allowOverride'),
    from: Number(get('from') || 1),
    to: Number(get('to') || 31),
    dates: days.map((parts) => parts[0]),
    overrides,
    start: get('start') || '00:00',
    end: get('end') || '23:59',
  })
}
export function calendarAllows(
  raw: string | null | undefined,
  date: LocalDate,
  time: string,
  duration: number,
) {
  const c = calendarInput(raw)
  if (!c || c.kind === 'ordinary') return true
  const hours = c.overrides?.[date] ?? c
  if (
    time < hours.start ||
    timeToMinutes(asLocalTime(time)) + duration > timeToMinutes(asLocalTime(hours.end))
  )
    return false
  if (c.kind === 'dates') return c.dates.includes(date)
  if (c.kind === 'working') return true
  const { year, month, day } = jalaliParts(date)
  const max = daysInJalaliMonth(year, month)
  return day >= Math.min(c.from, max) && day <= Math.min(c.to, max)
}
