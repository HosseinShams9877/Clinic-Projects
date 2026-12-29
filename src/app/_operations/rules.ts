import { copy } from '@/app/_operations/catalog'
import {
  asLocalDate,
  asLocalTime,
  isValidLocalDate,
  isValidLocalTime,
  toLatinDigits,
  timeToMinutes,
  addLocalDays,
} from '@/core/localization'
import { fields, labels, type Data, type Options, type Row } from './catalog'
export class Invalid extends Error {}
export function check(value: unknown, message: string = copy.invalidData): asserts value {
  if (!value) throw new Invalid(message)
}
export function parse(kind: string, form: FormData, options: Options) {
  const data: Data = {}
  for (const field of fields(kind)) {
    const { name, required, type, source } = field
    let v = String(form.get(name) ?? '').trim()
    const error = copy.invalidPrefix + labels[name] + copy.invalidSuffix
    check(v.length <= (type === 'textarea' ? 6000 : 250), error)
    if (!v) {
      check(!required, error)
      data[name] = ''
      continue
    }
    if (type === 'day' || type === 'time' || type === 'number' || name === 'month')
      v = toLatinDigits(v).replaceAll('/', '-')
    if (source)
      check(
        options[source]?.some((o) => o.id === v),
        error,
      )
    if (field.options) check(field.options.includes(v), error)
    if (type === 'number')
      check(
        /^\d{1,12}(\.\d{1,3})?$/.test(v) &&
          (['quantity', 'factor', 'minimum'].includes(name) || Number.isInteger(+v)),
        error,
      )
    if (type === 'time') check(isValidLocalTime(v), error)
    if (type === 'day') check(isValidLocalDate(v), error)
    if (name === 'month') check(isValidLocalDate(v + '-01'), error)
    if (name === 'link' || name === 'image')
      check(
        /^\/(?!\/)[^\\\s]*$/.test(v) || (name === 'image' && /^https:\/\/[\w.-]+\//.test(v)),
        error,
      )
    if (name === 'image') check(!v.startsWith('/_next/') && !v.includes('..'), error)
    if (name === 'slug') check(/^[a-z0-9-]+$/.test(v), error)
    data[name] = v
  }
  if (data.start) check(data.end! > data.start, copy.invalidEnd)
  return data
}
export const minute = (v: string) => timeToMinutes(asLocalTime(v))
export const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b
export const round = (n: number) => Math.round(n * 1000) / 1000
export function purchase(d: Data) {
  const quantity = round(Number(d.factor) * Number(d.count))
  const total = Number(d.price) * Number(d.count) + Number(d.fee || 0) - Number(d.discount || 0)
  check(quantity > 0 && quantity < 1e9)
  check(total >= 0 && Number.isSafeInteger(total * 10), copy.invalidPrice)
  return { quantity: String(quantity), total: String(total), cost: String(total / quantity) }
}
export function movement(before: number, quantity: number, increase = false) {
  const after = round(before + (increase ? quantity : -quantity))
  check(quantity > 0 && after >= 0 && after < 1e12, copy.insufficient)
  return String(after)
}
export function attendance(d: Data, shift: Data, others: Row[]): Data {
  const intervals = others.map((r) => r.data)
  const present = d.status === copy.present
  check(present ? d.entry : !d.entry && !d.exit && !Number(d.pause), copy.missingEntry)
  const start = minute(shift.start!),
    end = minute(shift.end!)
  if (!present) {
    check(!others.length, copy.existingAttendance)
    return { work: String(d.status === copy.mission ? end - start : 0) }
  }
  const a = minute(d.entry!),
    b = d.exit ? minute(d.exit) : 1440
  check(b > a && Number(d.pause || 0) < b - a, copy.invalidInterval)
  check(
    intervals.every(
      (i) => i.entry && !overlaps(a, b, minute(i.entry), i.exit ? minute(i.exit) : 1440),
    ),
    copy.overlap,
  )
  const work = d.exit ? b - a - Number(d.pause || 0) : 0
  return {
    work: String(work),
    extra: String(d.exit ? Math.min(work, Math.max(0, start - a) + Math.max(0, b - end)) : 0),
  }
}
export function summary(shift: Data, rows: Data[]) {
  const sorted = rows.slice().sort((a, b) => (a.entry || '').localeCompare(b.entry || ''))
  const first = sorted[0],
    last = sorted.at(-1)
  const delta = first?.entry ? minute(first.entry) - minute(shift.start!) : 0
  return {
    work: rows.reduce((s, d) => s + Number(d.work || 0), 0),
    extra: rows.reduce((s, d) => s + Number(d.extra || 0), 0),
    late: delta > Number(shift.grace || 0) ? delta : 0,
    early: last?.exit ? Math.max(0, minute(shift.end!) - minute(last.exit)) : 0,
    status: !first ? copy.missing : last?.entry && !last.exit ? copy.incomplete : first.status,
  }
}
export function visible(rows: Row[], day: string, time: string) {
  const published = new Map(rows.filter((r) => r.kind === 'live').map((r) => [r.ref, r.data]))
  for (const { ref, kind, data } of rows)
    if (
      kind === 'content' &&
      data.status === copy.scheduled &&
      data.date! + ' ' + data.time <= day + ' ' + time
    )
      published.set(ref, data)
  return [...published.values()]
    .filter((d) => d.status !== copy.archived)
    .sort((a, b) => Number(a.position) - Number(b.position))
}
export const nearExpiry = (today: string) => addLocalDays(asLocalDate(today), 60)
