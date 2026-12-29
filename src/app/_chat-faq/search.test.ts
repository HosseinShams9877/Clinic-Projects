import { describe, expect, it } from 'vitest'

import { samples } from './catalog'
import { find, fold, key, things, type Entry } from './search'

/**
 * A clinic's stored questions, as a desk writes them. It is the test's own, so a
 * change to the catalog's samples is not a change to what the matcher is held to.
 */
const bank = [
  {
    question: 'چطور نوبت بگیرم؟',
    alternates: ['رزرو نوبت چگونه است؟', 'می‌خواهم وقت بگیرم', 'نوبت‌دهی اینترنتی دارید؟'],
    answer: 'از دکمه‌ی رزرو نوبت.',
  },
  {
    question: 'چطور نوبتم را لغو یا جابه‌جا کنم؟',
    alternates: ['می‌خواهم نوبتم را کنسل کنم', 'تغییر ساعت نوبت', 'نمی‌توانم سر نوبتم بیایم'],
    answer: 'با پذیرش تماس بگیرید.',
  },
  {
    question: 'قیمت خدمات چقدر است؟',
    alternates: ['هزینه‌ی لیزر چنده؟', 'تعرفه‌ها را کجا ببینم؟', 'لیست قیمت دارید؟'],
    answer: 'در صفحه‌ی خدمات.',
  },
  {
    question: 'آدرس و شماره‌ی تماس کلینیک کجاست؟',
    alternates: ['کلینیک کجاست؟', 'لوکیشن بفرستید', 'شماره تلفن کلینیک'],
    answer: 'پایین همین صفحه.',
  },
  {
    question: 'پزشکان کلینیک چه کسانی هستند؟',
    alternates: ['کدام دکترها در کلینیک هستند؟', 'تخصص پزشک‌ها چیست؟'],
    answer: 'در صفحه‌ی پزشکان.',
  },
  {
    question: 'چطور مشاوره بگیرم؟',
    alternates: ['مشاوره‌ی قبل از درمان دارید؟', 'می‌خواهم با مشاور صحبت کنم'],
    answer: 'در صفحه‌ی تماس و مشاوره.',
  },
  {
    question: 'نوبت‌ها و پرداخت‌هایم را کجا ببینم؟',
    alternates: ['چطور وارد حساب کاربری شوم؟', 'ورود به پنل مشتری', 'سابقه‌ی پرداخت من'],
    answer: 'از ورود کاربران.',
  },
]

const extra = [
  {
    question: 'ساعت کاری کلینیک چیست؟',
    alternates: ['چه روزهایی باز هستید؟', 'جمعه‌ها تعطیل هستید؟'],
    answer: 'شنبه تا پنجشنبه ۹ تا ۲۰',
  },
  {
    question: 'پرداخت اقساطی دارید؟',
    alternates: ['می‌شود قسطی پرداخت کرد؟'],
    answer: 'بله، با هماهنگی پذیرش.',
  },
  {
    question: 'لیزر درد دارد؟',
    alternates: ['لیزر موهای زائد دردناک است؟'],
    answer: 'بیشتر مراجعان درد کمی حس می‌کنند.',
  },
]

const entries: Entry[] = [...bank, ...extra].map((row) => ({
  id: row.question,
  phrasings: [row.question, ...row.alternates],
  answer: row.answer,
}))

/** The title of the question a sentence is answered with, or the kind of what came back. */
function answered(question: string, among = entries): string {
  const found = find(question, among)
  return found.kind === 'answer' ? found.entry.id : found.kind
}

describe('fold', () => {
  it('gives one spelling to the ways a sentence is typed', () => {
    expect(fold('هزينه‌ي ليزر چه قدر است؟')).toBe(fold('هزینهی لیزر چقدر است'))
    expect(fold('  نوبت‌دهی   ۱۲۳ ')).toBe('نوبتدهی 123')
    expect(key('آدرس كلينيك؟')).toBe(key('ادرس کلینیک'))
  })

  it('reads different words for one thing as that thing', () => {
    expect(things('هزینه‌ها')).toEqual(things('تعرفه'))
    expect(things('می‌خواهم نوبتم را کنسل کنم')).toEqual(['نوبت', 'لغو'])
    expect(things('سلام خسته نباشید')).toEqual([])
  })
})

describe('find', () => {
  it.each([
    ['چطور نوبت بگیرم؟', 'چطور نوبت بگیرم؟'],
    ['میخوام وقت بگیرم', 'چطور نوبت بگیرم؟'],
    ['سلام برای رزرو ویزیت چیکار کنم', 'چطور نوبت بگیرم؟'],
    ['نوبتمو میخوام کنسل کنم', 'چطور نوبتم را لغو یا جابه‌جا کنم؟'],
    ['میشه ساعت نوبتم رو عوض کنم', 'چطور نوبتم را لغو یا جابه‌جا کنم؟'],
    ['هزینه لیزر چقدره', 'قیمت خدمات چقدر است؟'],
    ['تعرفه ها', 'قیمت خدمات چقدر است؟'],
    ['کلینیک کجاست', 'آدرس و شماره‌ی تماس کلینیک کجاست؟'],
    ['نشانی مطب رو میخواستم', 'آدرس و شماره‌ی تماس کلینیک کجاست؟'],
    ['دکتراتون کیا هستن', 'پزشکان کلینیک چه کسانی هستند؟'],
    ['مشاوره رایگان دارید', 'چطور مشاوره بگیرم؟'],
    ['چطوری وارد پنلم بشم', 'نوبت‌ها و پرداخت‌هایم را کجا ببینم؟'],
    ['جمعه باز هستید؟', 'ساعت کاری کلینیک چیست؟'],
    ['تا ساعت چند باز هستید', 'ساعت کاری کلینیک چیست؟'],
    ['قسطی هم میشه پرداخت کرد', 'پرداخت اقساطی دارید؟'],
    ['لیزر درد داره؟', 'لیزر درد دارد؟'],
  ])('«%s» is answered with «%s»', (question, title) => {
    expect(answered(question)).toBe(title)
  })

  it('forgives a typo in a word a stored question uses', () => {
    expect(answered('مشاورع میخواستم')).toBe('چطور مشاوره بگیرم؟')
    expect(answered('ادرص کلینیک')).toBe('آدرس و شماره‌ی تماس کلینیک کجاست؟')
  })

  it.each([
    'پارکینگ دارید؟',
    'بیمه تکمیلی قبول میکنید',
    'کاشت مو انجام میدید؟',
    'بوتاکس چند وقت میمونه',
  ])('has no answer for «%s»', (question) => {
    expect(find(question, entries).kind).not.toBe('answer')
  })

  it('asks which one when a word belongs to several questions', () => {
    const found = find('نوبت', entries)
    expect(found.kind).toBe('suggest')
    if (found.kind === 'suggest') {
      expect(found.entries.map((entry) => entry.id)).toContain('چطور نوبت بگیرم؟')
      expect(found.entries.length).toBeGreaterThan(1)
    }
  })

  it('answers every stored phrasing with its own answer, whatever else is close', () => {
    for (const entry of entries) {
      for (const phrasing of entry.phrasings) expect(answered(phrasing)).toBe(entry.id)
    }
  })

  it('answers every phrasing of the catalog’s samples with its own sample', () => {
    const seeded: Entry[] = samples.map((row) => ({
      id: row.question,
      phrasings: [row.question, ...row.alternates],
      answer: row.answer,
    }))
    for (const entry of seeded) {
      for (const phrasing of entry.phrasings) expect(answered(phrasing, seeded)).toBe(entry.id)
    }
  })

  it.each([
    ['میخوام وقت بگیرم', 'چطور نوبت بگیرم؟'],
    ['نوبتمو میخوام کنسل کنم', 'چطور نوبتم را لغو یا جابه‌جا کنم؟'],
    ['کلینیک کجاست', 'آدرس و شماره‌ی تماس کلینیک کجاست؟'],
    ['ساعت کاریتون چیه', 'ساعت کاری کلینیک چیست؟'],
    ['جمعه ها باز هستید؟', 'ساعت کاری کلینیک چیست؟'],
    ['قسطی میشه پرداخت کرد', 'شرایط پرداخت چگونه است؟'],
    ['با یک جلسه نتیجه میگیرم', 'چند جلسه لازم است؟'],
    ['بعد از لیزر چه مراقبتی لازمه', 'بعد از درمان چه مراقبت‌هایی لازم است؟'],
    ['عکس قبل و بعد', 'نمونه‌ی کارهای قبل و بعد را کجا ببینم؟'],
    ['میخوام با مشاور حرف بزنم', 'چطور مشاوره بگیرم؟'],
    ['چجوری وارد پنلم بشم', 'نوبت‌ها و پرداخت‌هایم را کجا ببینم؟'],
  ])('with only the samples stored, «%s» is answered with «%s»', (question, title) => {
    const seeded: Entry[] = samples.map((row) => ({
      id: row.question,
      phrasings: [row.question, ...row.alternates],
      answer: row.answer,
    }))
    expect(answered(question, seeded)).toBe(title)
  })

  it('offers the close question when a sentence adds something nobody stored', () => {
    const found = find('مشاوره آنلاین تصویری دارید', entries)
    expect(found.kind).toBe('suggest')
    if (found.kind === 'suggest') expect(found.entries[0]?.id).toBe('چطور مشاوره بگیرم؟')
  })

  it('says a greeting names nothing, and an empty bank answers nothing', () => {
    expect(find('سلام وقت بخیر', entries).kind).toBe('empty')
    expect(find('قیمت لیزر', []).kind).toBe('none')
  })

  it('learns a question the moment it is stored', () => {
    expect(find('پارکینگ دارید؟', entries).kind).not.toBe('answer')
    const taught = [...entries, { id: 'parking', phrasings: ['پارکینگ دارید؟'], answer: 'بله' }]
    expect(answered('جای پارک هست؟', taught)).toBe('parking')
    expect(answered('پارکینگ دارین', taught)).toBe('parking')
  })
})
