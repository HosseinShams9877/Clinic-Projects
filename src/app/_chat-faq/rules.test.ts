import { describe, expect, it } from 'vitest'

import { copy, samples } from './catalog'
import {
  ALTERNATES_MAX,
  ANSWER_MAX,
  FaqStatus,
  QUESTION_MAX,
  check,
  entryOf,
  mayChange,
  phoneOf,
  phrasings,
  scrub,
} from './rules'

describe('check', () => {
  it('stores the title first and each other phrasing once', () => {
    const draft = check({
      question: '  پارکینگ   دارید؟ ',
      alternates: 'جای پارک هست؟\n\nپاركينگ داريد\nجای پارک هست؟',
      answer: ' بله، پارکینگ اختصاصی داریم. ',
    })
    expect(draft).toEqual({
      question: 'پارکینگ دارید؟\nجای پارک هست؟',
      answer: 'بله، پارکینگ اختصاصی داریم.',
      searchText: 'پارکینگ دارید',
    })
  })

  it('refuses a question or an answer that says nothing', () => {
    expect(check({ question: '؟', alternates: '', answer: 'بله' })).toBe(copy.short)
    expect(check({ question: 'پارکینگ دارید؟', alternates: '', answer: ' ' })).toBe(copy.short)
  })

  it('refuses what is longer than the chat box shows', () => {
    const base = { question: 'پارکینگ دارید؟', alternates: '', answer: 'بله' }
    expect(check({ ...base, question: 'پ'.repeat(QUESTION_MAX + 1) })).toBe(copy.long)
    expect(check({ ...base, answer: 'ب'.repeat(ANSWER_MAX + 1) })).toBe(copy.long)
    const many = Array.from({ length: ALTERNATES_MAX + 1 }, (_, i) => `پرسش ${i}`).join('\n')
    expect(check({ ...base, alternates: many })).toBe(copy.long)
  })

  it('accepts every sample the catalog ships', () => {
    for (const sample of samples) {
      const draft = check({ ...sample, alternates: sample.alternates.join('\n') })
      expect(typeof draft).toBe('object')
    }
  })
})

describe('a stored row', () => {
  it('reads back as its phrasings, the title first', () => {
    expect(phrasings('پارکینگ دارید؟\n\n جای پارک هست؟ ')).toEqual([
      'پارکینگ دارید؟',
      'جای پارک هست؟',
    ])
    expect(entryOf({ id: 'a', question: 'الف\nب', answer: 'ج' })).toEqual({
      id: 'a',
      phrasings: ['الف', 'ب'],
      answer: 'ج',
    })
  })
})

describe('scrub', () => {
  it('keeps a question and drops a number that could be a phone or an identity', () => {
    expect(scrub('شماره من 0912 345 6789 است تماس بگیرید')).toBe('شماره من … است تماس بگیرید')
    expect(scrub('کد ملی ۰۰۱۲۳۴۵۶۷۸')).toBe('کد ملی …')
    expect(scrub('ساعت 10 - 12 باز هستید؟')).toBe('ساعت 10 - 12 باز هستید؟')
    expect(scrub('لیزر 2500000 تومان است؟')).toBe('لیزر 2500000 تومان است؟')
  })

  it('cuts a sentence to the length the form allows', () => {
    expect(scrub('ب'.repeat(QUESTION_MAX + 50))).toHaveLength(QUESTION_MAX)
  })
})

describe('phoneOf', () => {
  it('stores digits, whatever they were typed with', () => {
    expect(phoneOf('۰۲۱-۸۸ ۱۲ ۳۴ ۵۶')).toBe('02188123456')
    expect(phoneOf('+98 912 000 0000')).toBe('+989120000000')
    expect(phoneOf('  ')).toBe('')
  })

  it('refuses what is not a phone', () => {
    expect(phoneOf('تماس بگیرید')).toBeNull()
    expect(phoneOf('12')).toBeNull()
  })
})

describe('mayChange', () => {
  const secretary = { userId: 'secretary', publisher: false }
  const manager = { userId: 'manager', publisher: true }
  const row = (status: string, createdById: string | null) => ({ status, createdById })

  it('lets a publisher change any row', () => {
    for (const status of Object.values(FaqStatus)) {
      expect(mayChange(row(status, 'secretary'), manager)).toBe(true)
      expect(mayChange(row(status, null), manager)).toBe(true)
    }
  })

  it('lets anyone else change only their own row, and only before it is published', () => {
    expect(mayChange(row(FaqStatus.Pending, 'secretary'), secretary)).toBe(true)
    expect(mayChange(row(FaqStatus.Rejected, 'secretary'), secretary)).toBe(true)
    expect(mayChange(row(FaqStatus.Published, 'secretary'), secretary)).toBe(false)
    expect(mayChange(row(FaqStatus.Pending, 'manager'), secretary)).toBe(false)
    expect(mayChange(row(FaqStatus.Pending, null), secretary)).toBe(false)
  })
})
