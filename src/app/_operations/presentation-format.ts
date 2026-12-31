import {
  formatMoney,
  formatNumber,
  formatDate,
  asLocalDate,
  isValidLocalDate,
  toPersianDigits,
} from '@/core/localization'

export const dateValue = (value: string) =>
  isValidLocalDate(value) ? formatDate(asLocalDate(value), 'short') : toPersianDigits(value)
export function numberValue(value: string) {
  return /^-?\d+(\.\d+)?$/.test(value) && value.length < 13
    ? formatNumber(Number(value))
    : toPersianDigits(value)
}
export function amountValue(value: string) {
  const amount = Number(value)
  return Number.isSafeInteger(Math.round(amount * 10))
    ? formatMoney(BigInt(Math.round(amount * 10)))
    : numberValue(value)
}
