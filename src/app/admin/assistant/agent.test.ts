import { expect, it } from 'vitest'
import { doctorIntent } from './agent'

it('routes natural-language reports, direct workbooks and follow-up downloads', () => {
  expect(doctorIntent('میخوام عملکرد پزشکان رو ببینم', false)).toBe('report')
  expect(doctorIntent('خروجی اکسل تحلیل پزشکان رو بهم بده', false)).toBe('report-excel')
  expect(doctorIntent('برو رفتار پزشکان رو تحلیل کن و خروجی اکسلشو بهم بده', false)).toBe('report-excel')
  expect(doctorIntent('من اکسلش هم میخوام', true)).toBe('export')
  expect(doctorIntent('اکسلش', false)).toBe('unsupported')
  expect(doctorIntent('گزارش شماره بیماران دکتر', true)).toBe('unsupported')
  expect(doctorIntent('اکسل کمپین', true)).toBe('unsupported')
})
