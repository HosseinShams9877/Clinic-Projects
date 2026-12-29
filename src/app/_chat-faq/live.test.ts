/**
 * What the chat box answers from the clinic's own rows, and what it leaves alone.
 */

import { describe, expect, it } from 'vitest'

import { live as words } from './catalog'
import { live, type Facts } from './live'

const facts: Facts = {
  clinic: 'کلینیک آریا',
  services: [
    {
      name: 'لیزر موهای زائد',
      minutes: 45,
      sessions: 6,
      price: 12_000_000n,
      doctorIds: ['d1', 'd2'],
    },
    { name: 'تزریق بوتاکس', minutes: 30, sessions: 1, price: null, doctorIds: ['d1'] },
    { name: 'فیشیال تخصصی', minutes: 60, sessions: 1, price: 8_000_000n, doctorIds: [] },
    { name: 'مزوتراپی مو', minutes: 40, sessions: 4, price: 15_000_000n, doctorIds: ['d2'] },
  ],
  doctors: [
    { id: 'd1', firstName: 'سارا', lastName: 'نادری' },
    { id: 'd2', firstName: 'علی', lastName: 'رضایی' },
    { id: 'd3', firstName: 'مینا', lastName: 'کریمی' },
  ],
}

const empty: Facts = { clinic: 'کلینیک آریا', services: [], doctors: [] }

describe('greeting and what it can do', () => {
  it.each(['سلام', 'سلام؟', 'سلام وقت بخیر', 'درود'])(
    'greets «%s» by the clinic’s name',
    (text) => {
      expect(live(text, facts)).toContain('کلینیک آریا')
    },
  )

  it.each(['تو چی بلدی؟', 'چه کمکی میتونی بکنی', 'چیکار میتونی بکنی؟', 'سلام، چی بلدی'])(
    'says what it knows for «%s»',
    (text) => {
      expect(live(text, facts)).toBe(words.skills)
    },
  )
})

describe('the list of services', () => {
  it.each([
    'چه خدماتی ارائه می‌دهید؟',
    'چه خدماتی ارائه میشه؟',
    'چه خدماتی دارید',
    'خدماتتون چیه',
    'لیست خدمات',
    'قیمت خدمات چقدر است؟',
    'هزینه ها چقدره',
  ])('answers «%s» with every service', (text) => {
    const answer = live(text, facts) ?? ''
    expect(answer).toContain('۴ خدمت')
    expect(answer).toContain('• لیزر موهای زائد — ۴۵ دقیقه — ۱٬۲۰۰٬۰۰۰ تومان')
    expect(answer).toContain('• مزوتراپی مو — ۴۰ دقیقه — ۱٬۵۰۰٬۰۰۰ تومان')
  })

  it('shows no price the clinic keeps off its site', () => {
    expect(live('چه خدماتی دارید', facts)).toMatch(/^• تزریق بوتاکس — ۳۰ دقیقه$/m)
  })

  it('counts what it does not list', () => {
    const many: Facts = {
      ...empty,
      services: Array.from({ length: 15 }, (_, i) => ({
        name: `خدمت ${i + 1}`,
        minutes: 30,
        sessions: 1,
        price: null,
        doctorIds: [],
      })),
    }
    const answer = live('چه خدماتی دارید', many) ?? ''
    expect(answer).toContain('۱۵ خدمت')
    expect(answer).toContain('… و ۳ مورد دیگر')
  })

  it('says so when there is none', () => {
    expect(live('چه خدماتی دارید', empty)).toBe(words.noServices)
  })
})

describe('the doctors', () => {
  it.each([
    'چه پزشکانی دارید؟',
    'چند تا دکتر دارید',
    'دکتراتون کیا هستن',
    'تعداد پزشکان',
    'هر دکتر چه خدمتی ارائه میده',
    'تخصص دکترها چیه',
  ])('answers «%s» with the count and what each offers', (text) => {
    const answer = live(text, facts) ?? ''
    expect(answer).toContain('۳ پزشک')
    expect(answer).toContain('• دکتر سارا نادری — لیزر موهای زائد، تزریق بوتاکس')
    expect(answer).toContain('• دکتر علی رضایی — لیزر موهای زائد، مزوتراپی مو')
    expect(answer).toMatch(/^• دکتر مینا کریمی$/m)
  })

  it.each(['دکتر نادری چه خدماتی ارائه میده', 'خانم دکتر سارا نادری', 'نوبت دکتر نادری'])(
    'answers «%s» with that doctor’s services',
    (text) => {
      const answer = live(text, facts) ?? ''
      expect(answer).toContain('دکتر سارا نادری این خدمت‌ها را ارائه می‌دهد')
      expect(answer).toContain('• تزریق بوتاکس')
      expect(answer).not.toContain('مزوتراپی')
    },
  )

  it('tells two doctors of one family name apart by the first name', () => {
    const twins: Facts = {
      ...facts,
      doctors: [...facts.doctors, { id: 'd4', firstName: 'رضا', lastName: 'نادری' }],
    }
    expect(live('دکتر رضا نادری', twins)).toContain('دکتر رضا نادری از پزشکان کلینیک است')
    expect(live('دکتر نادری', twins)).toContain('دکتر سارا نادری')
    expect(live('دکتر نادری', twins)).toContain('دکتر رضا نادری')
  })

  it('says so when there is none', () => {
    expect(live('چه پزشکانی دارید؟', empty)).toBe(words.noDoctors)
  })
})

describe('one service', () => {
  it.each(['قیمت لیزر', 'هزینه لیزر چقدره', 'لیزر رو کدوم دکتر انجام میده', 'لیزر چقدر طول میکشه'])(
    'answers «%s» from the service’s row',
    (text) => {
      const answer = live(text, facts) ?? ''
      expect(answer).toContain('لیزر موهای زائد')
      expect(answer).toContain('مدت هر جلسه: ۴۵ دقیقه')
      expect(answer).toContain('جلسه‌های پیشنهادی: ۶')
      expect(answer).toContain('قیمت: ۱٬۲۰۰٬۰۰۰ تومان')
      expect(answer).toContain('پزشک: دکتر سارا نادری، دکتر علی رضایی')
    },
  )

  it('keeps a hidden price hidden', () => {
    expect(live('بوتاکس چنده', facts)).toContain(words.priceHidden)
  })

  it('is not named by a word half the services share', () => {
    expect(live('مو', facts)).toBeNull()
  })
})

describe('what the rows do not answer', () => {
  it.each([
    'لیزر درد دارد؟',
    'دکتر نادری بیمه قبول میکنه؟',
    'چطور نوبت بگیرم',
    'کلینیک کجاست',
    'پارکینگ دارید',
  ])('leaves «%s» to the stored questions', (text) => {
    expect(live(text, facts)).toBeNull()
  })
})

describe('the same questions in everyday words', () => {
  it.each([
    'چند تا دکتر دارید و هر کدوم چه کاری انجام میدن؟',
    'تعداد پزشکان و مشخصات هر پزشک',
    'پزشکاتون کیا هستن و چه خدمتی ارائه میدن',
    'چند نفر دکتر اینجا کار میکنن',
    'لیست دکترها رو بده',
    'اطلاعات پزشکان',
    'هر دکتر چه خدماتی میده',
    'اسم دکتراتون چیه',
  ])('lists the doctors and what each offers for «%s»', (text) => {
    const reply = live(text, facts) ?? ''
    expect(reply).toContain('۳ پزشک')
    expect(reply).toContain('سارا نادری')
    expect(reply).toContain('لیزر موهای زائد')
  })

  it.each(['چه کارهایی انجام میدید', 'همه خدمات رو بگو', 'لیست خدمات و قیمت ها'])(
    'lists the services for «%s»',
    (text) => {
      const reply = live(text, facts) ?? ''
      expect(reply).toContain('۴ خدمت')
      expect(reply).toContain('مزوتراپی مو')
    },
  )

  it.each(['سلام خوبی', 'سلام وقت بخیر خسته نباشید', 'حال شما چطوره'])('greets «%s»', (text) => {
    expect(live(text, facts)).toContain('کلینیک آریا')
  })

  it.each(['ممنون', 'مرسی', 'خیلی ممنونم'])('answers thanks for «%s»', (text) => {
    expect(live(text, facts)).toBe(words.thanks)
  })

  it.each(['سلام نوبت میخوام', 'دکترها چه ساعتی هستن', 'متخصص پوست دارید؟', 'ممنون، آدرس کجاست'])(
    'leaves «%s» to the clinic’s stored questions',
    (text) => {
      expect(live(text, facts)).toBeNull()
    },
  )
})
