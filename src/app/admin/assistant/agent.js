/** @param {string} message @param {boolean} hasReport */
export function doctorIntent(message, hasReport) {
  const text = message.normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064b-\u065f\u200cـ\s]/g, '')
  const excel = /اکسل|اکسِل|اگسل|excel|xlsx/.test(text)
  const doctors = /پزشک|دکتر|دکاتره|طبیب|doctor/.test(text)
  const analysis = /عملکرد|تحلیل|رفتار|کارکرد|بازده|درآمد|درامد|مقایسه|آمار|امار|ارزیابی|راندمان|گزارش|ویزیت|بیمار|performance/.test(text)
  if (/حذف|ویرایش|لغوکن|شماره|پرونده|لیستبیمار|فهرستبیمار|رمز|مشخصات/.test(text)) return 'unsupported'
  if (doctors && (analysis || excel)) return excel ? 'report-excel' : 'report'
  if (excel && hasReport && !/محصول|حسابداری|کارمند|منشی|مشتری|بیمار|کمپین/.test(text)) return 'export'
  return 'unsupported'
}
