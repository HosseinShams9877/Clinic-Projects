import { describe, expect, it } from 'vitest'
import { identify, matches, parse } from './agent'

// 1405-10-07 is a دوشنبه.
const today = '1405-10-07'
const none = { date: '', time: '', weekday: -1, text: 'دکتر نادری' }

describe('the desk assistant reader', () => {
  it('routes appointments from Persian speech and normalizes time and date', () => {
    expect(
      parse('برای خانم کریمی فردا ساعت چهار و نیم عصر پیش دکتر نادری برای لیزر نوبت بزن', today),
    ).toMatchObject({ tool: 'book', person: 'کریمی', date: '1405-10-08', time: '16:30' })
    expect(
      parse('نوبت خانم کریمی رو از سه شنبه به پنجشنبه ساعت ۱۸:۱۵ منتقل کن', today),
    ).toMatchObject({
      tool: 'move',
      person: 'کریمی',
      date: '1405-10-10',
      time: '18:15',
      from: { date: '', time: '', weekday: 3, text: 'سهشنبه' },
    })
    expect(parse('وقت خالی دكتر نادري پس فردا', today)).toMatchObject({
      tool: 'slots',
      date: '1405-10-09',
      doctor: 'نادری',
    })
    expect(parse('۰۹۱۲ ۱۲۳ ۴۵۶۷', today)).toMatchObject({ person: '09121234567', tool: 'search' })
    expect(parse('۱۴۰۶/۱/۹', today).date).toBe('1406-01-09')
    expect(parse('گزینه دوم', today)).toMatchObject({ choice: 2, bare: false })
    expect(parse('اولین وقت آزاد دکتر کیانی', today)).toMatchObject({ tool: 'slots', first: true })
    expect(parse('ساعت پنج و یک ربع عصر', today).time).toBe('17:15')
    expect(parse('کریمی رو پیدا کن', today)).toMatchObject({ tool: 'search', person: 'کریمی' })
  })

  it('reads a booking typed without the madd and with the doctor called آقای دکتر', () => {
    const said = parse('برای اقای محمدی در ساعت 17 برای لیزر با اقای دکتر احمدی نوبت بگیر', today)
    expect(said).toMatchObject({
      tool: 'book',
      person: 'محمدی',
      named: true,
      time: '17:00',
      date: '',
      doctor: 'احمدی',
    })
    expect(said.rest).not.toContain('محمدی')
    expect(said.rest).toContain('لیزر')
  })

  it('reads the appointment being moved apart from the place it moves to', () => {
    expect(
      parse('نوبت اقای محمدی رو از ساعت 17 ببر به تاریخ دو مهر و ساعت 18', today),
    ).toMatchObject({
      tool: 'move',
      person: 'محمدی',
      date: '1406-07-02',
      time: '18:00',
      doctor: '',
      saidDoctor: false,
      from: { date: '', time: '17:00', weekday: -1 },
    })
    const changed = parse(
      'نوبت اقای محمدی رو از ساعت 17 ببر به تاریخ دو مهر و ساعت 18 و با اقای دکتر ایزدی نوبت بگیر',
      today,
    )
    expect(changed).toMatchObject({
      tool: 'move',
      person: 'محمدی',
      date: '1406-07-02',
      time: '18:00',
      doctor: 'ایزدی',
    })
    expect(parse('نوبت خانم کریمی رو از دکتر نادری به دکتر کیانی منتقل کن', today)).toMatchObject({
      tool: 'move',
      doctor: 'کیانی',
      date: '',
      time: '',
      from: none,
    })
    expect(parse('نوبت آقای جعفری رو از ۱۴ دی بده به دکتر نادری', today)).toMatchObject({
      tool: 'move',
      person: 'جعفری',
      doctor: 'نادری',
      date: '',
      from: { date: '1405-10-14', time: '', weekday: -1 },
    })
    expect(parse('نوبت فردای خانم کریمی رو بنداز شنبه ساعت ۱۰ صبح', today)).toMatchObject({
      tool: 'move',
      date: '1405-10-12',
      time: '10:00',
    })
  })

  it('reads Jalali month names, ordinals and spoken numbers', () => {
    expect(parse('بیست و پنجم دی ساعت هفده و سی دقیقه', today)).toMatchObject({
      date: '1405-10-25',
      time: '17:30',
    })
    expect(parse('۳ دی', today).date).toBe('1406-10-03')
    expect(parse('سی‌ام بهمن ۱۴۰۵', today).date).toBe('1405-11-30')
    expect(parse('اول اسفند ماه ساعت شیش', today)).toMatchObject({
      date: '1405-12-01',
      time: '18:00',
    })
    expect(parse('۲ مهر', today)).toMatchObject({ date: '1406-07-02', time: '' })
    expect(parse('سه روز دیگه ساعت ۹ صبح', today)).toMatchObject({
      date: '1405-10-10',
      time: '09:00',
    })
    expect(parse('شنبه هفته بعد', today).date).toBe('1405-10-12')
    expect(parse('هفته آینده', today)).toMatchObject({ date: '', week: '1405-10-12' })
    expect(() => parse('۳۱ مهر', today)).toThrow()
    expect(parse('پنجشنبه ۱۷ دی ساعت ۱۰', today).date).toBe('1405-10-17')
    expect(() => parse('جمعه ۱۷ دی ساعت ۱۰', today)).toThrow()
  })

  it('reads an hour with no part of the day as a clinic hour', () => {
    expect(parse('ساعت ۵', today).time).toBe('17:00')
    expect(parse('ساعت ۵ صبح', today).time).toBe('05:00')
    expect(parse('ساعت ۹', today).time).toBe('09:00')
    expect(parse('ساعت ۱ ظهر', today).time).toBe('13:00')
    expect(parse('۱۷', today)).toMatchObject({ time: '17:00', choice: 0 })
    expect(parse('۵', today)).toMatchObject({ time: '17:00', choice: 5, bare: true })
    expect(parse('فردا عصر', today)).toMatchObject({ date: '1405-10-08', time: '', period: 'pm' })
  })

  it('does not mistake a name for a command, or a doctor for the customer', () => {
    expect(parse('برای خانم زینب برای فردا نوبت بزن', today)).toMatchObject({
      tool: 'book',
      person: 'زینب',
    })
    expect(parse('خانم آزاده رو پیدا کن', today)).toMatchObject({ tool: 'search', person: 'ازاده' })
    expect(parse('آقای بهمن رضایی', today)).toMatchObject({ tool: 'search', person: 'بهمن رضایی' })
    expect(parse('با آقای دکتر ایزدی', today)).toMatchObject({
      named: false,
      person: '',
      doctor: 'ایزدی',
    })
    expect(parse('خانم دکتر نادری فردا وقت داره؟', today)).toMatchObject({
      tool: 'slots',
      named: false,
      doctor: 'نادری',
    })
  })

  it('never chooses ambiguous staff or unsupported destructive commands', () => {
    const staff = [{ name: 'سارا نادری' }, { name: 'علی نادری' }]
    expect(identify('دکتر نادری', staff)).toBeUndefined()
    expect(matches('دکتر نادری', staff)).toHaveLength(2)
    expect(identify('دکتر علی نادری', staff)).toBe(staff[1])
    expect(identify('لیزر', [{ name: 'لیزر موهای زائد' }])).toBeDefined()
    expect(identify('فعلی', [{ name: 'علی نادری' }])).toBeUndefined()
    expect(() => parse('نوبت را لغو کن', today)).toThrow()
    expect(() => parse('ساعت ۲۵:۳۰', today)).toThrow()
  })
})
