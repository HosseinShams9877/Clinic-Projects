import { it, expect, describe } from 'vitest'
import {
  purchase,
  movement,
  attendance,
  summary,
  overlaps,
  parse,
  visible,
  nearExpiry,
} from './rules'
import { fields, forms, labels } from './catalog'
describe('inventory', () => {
  it('converts packs and preserves fractional balances', () => {
    const item = purchase({ factor: '1', count: '20', price: '2000000' })
    expect(item.total).toBe('40000000')
    expect(movement(+item.quantity, 1.2)).toBe('18.8')
    expect(Number(item.cost) * 1.2).toBe(2400000)
  })
  it('includes discounts and freight', () =>
    expect(
      purchase({ factor: '5', count: '2', price: '100', discount: '30', fee: '10' }).cost,
    ).toBe('18'))
  it('rejects overdraft', () => expect(() => movement(4, 5)).toThrow())
  it('rejects a negative receipt', () =>
    expect(() => purchase({ factor: '1', count: '1', price: '5', discount: '8' })).toThrow())
  it('uses Jalali expiry windows', () => expect(nearExpiry('1405-01-01')).toBe('1405-02-30'))
})
describe('shifts', () => {
  const sh = { start: '08:00', end: '16:00', grace: '5' }
  const a = { status: 'حاضر', entry: '08:10', exit: '12:00', pause: '10' }
  it('counts breaks and multiple intervals once', () => {
    const b = { status: 'حاضر', entry: '13:00', exit: '16:30' }
    expect(
      summary(sh, [
        { ...a, ...attendance(a, sh, []) },
        { ...b, ...attendance(b, sh, []) },
      ]),
    ).toMatchObject({ work: 430, extra: 30, late: 10, early: 0 })
  })
  it('rejects overlapping sessions', () =>
    expect(() => attendance(a, sh, [{ kind: 'attendance', ref: '1', data: a }])).toThrow())
  it('tracks missing checkout', () => expect(summary(sh, [{ ...a, exit: '' }]).status).toBe('ناقص'))
  it('does not count absence as work', () =>
    expect(attendance({ status: 'غایب' }, sh, []).work).toBe('0'))
  it('finds partially interrupted but not adjacent visits', () => {
    expect(overlaps(20, 40, 30, 60)).toBe(true)
    expect(overlaps(20, 30, 30, 60)).toBe(false)
  })
})
describe('publication and validation', () => {
  it('retains the previous publication until scheduled release', () => {
    const rows: import('./catalog').Row[] = [
      { kind: 'live', ref: '1', data: { title: 'old' } },
      {
        kind: 'content',
        ref: '1',
        data: { title: 'new', status: 'زمان‌بندی', date: '1405-01-01', time: '09:00' },
      },
    ]
    expect(visible(rows, '1405-01-01', '08:59')[0]?.title).toBe('old')
    expect(visible(rows, '1405-01-01', '09:00')[0]?.title).toBe('new')
  })
  it('never exposes drafts', () =>
    expect(
      visible([{ kind: 'content', ref: '1', data: { status: 'پیش‌نویس' } }], '1405-01-01', '10:00'),
    ).toEqual([]))
  it('accepts Persian date digits', () => {
    const f = new FormData()
    f.set('day', '۱۴۰۵/۰۱/۰۲')
    f.set('time', '12:10')
    expect(parse('book', f, {}).day).toBe('1405-01-02')
  })
  it('rejects cross-branch ids', () => {
    const f = new FormData()
    f.set('supplier', 'outside')
    f.set('amount', '10')
    f.set('day', '1405-01-01')
    expect(() => parse('payment', f, {})).toThrow()
  })
  it('labels all input fields', () => {
    for (const k of Object.keys(forms))
      for (const f of fields(k)) expect(labels[f.name]).toBeTruthy()
  })
})
