import { asLocalDate, asLocalTime, toUtcInstant } from '@/core/localization'
export type SessionPlan = {
  date: string
  time: string
  price: string
  reminderDays?: number
  deadline?: string
}
export function plans(raw?: string | null): Record<string, SessionPlan> {
  return raw ? JSON.parse(raw) : {}
}
export function dueForPlan(raw: string | null, index: number, offset: number) {
  const item = plans(raw)[index]
  return item?.date
    ? toUtcInstant(asLocalDate(item.date), asLocalTime(item.time || '00:00'), offset)
    : null
}
