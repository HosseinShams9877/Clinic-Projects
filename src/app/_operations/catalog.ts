export const rights = {
  title: 'دسترسی به ماژول‌های جدید',
  hint: 'برداشتن تیک دسترسی این کاربر را می‌بندد. دسترسی‌های پایه نقش همچنان لازم‌اند.',
  save: 'ذخیره دسترسی',
}
export const design = {
  home: 'خانه',
  hero: 'بنر',
  layout: 'چیدمان صفحه اصلی',
  visible: 'نمایش',
  hidden: 'پنهان',
  lines: 'افزودن ردیف خرید',
  remove: 'حذف ردیف',
  confirmAll: 'تأیید کل فاکتور',
  preview: 'پیش‌نمایش',
  helper: 'ترتیب هر بخش را با یک عدد تعیین کنید. بخش‌های سفارشی هم با همین اعداد مرتب می‌شوند.',
}
import { Permission as P } from '@/core/constants'

export const titles = {
  inventory: 'انبار و مصرف',
  suppliers: 'تأمین‌کنندگان',
  attendance: 'حضور و غیاب',
  disruptions: 'قطعی برق و اختلال',
  calls: 'فراخوان‌ها',
  cms: 'مدیریت سایت',
}
export type Area = keyof typeof titles
export type Staff = 'admin' | 'reception' | 'doctor'
export const access: Record<Staff, Partial<Record<Area, P>>> = {
  admin: {
    inventory: P.ManageServices,
    suppliers: P.ManageServices,
    attendance: P.ManageUsers,
    disruptions: P.ManageAppointments,
    calls: P.ActOnCycles,
    cms: P.ManageClinicSettings,
  },
  reception: {
    attendance: P.ManageAppointments,
    disruptions: P.ManageAppointments,
    calls: P.ActOnCycles,
    cms: P.ManageAppointments,
  },
  doctor: { inventory: P.ViewOwnSchedule },
}
export const menu = (panel: Staff) =>
  Object.entries(access[panel]).map(([key, permission]) => ({
    label: titles[key as Area],
    permission,
    href: '/' + panel + '/operations/' + key,
    icon: 'reports' as const,
  }))
export type Data = Record<string, string>
export type Row = { ref: string; kind: string; data: Data }
export type Option = { id: string; label: string }
export type Options = Record<string, Option[]>
export const labels: Data = {
  supplier: 'تأمین‌کننده',
  name: 'نام',
  mobile: 'تلفن',
  address: 'نشانی',
  note: 'توضیحات',
  code: 'کد کالا',
  category: 'دسته',
  unit: 'واحد مصرف',
  pack: 'واحد خرید',
  factor: 'واحد مصرف در بسته',
  minimum: 'حداقل موجودی',
  item: 'کالا',
  warehouse: 'انبار',
  invoice: 'فاکتور',
  quantity: 'مقدار',
  price: 'بهای هر بسته (تومان)',
  lot: 'بچ',
  expiry: 'انقضا',
  discount: 'تخفیف',
  fee: 'هزینه جانبی',
  reason: 'علت',
  batch: 'بچ و انبار',
  movement: 'نوع گردش',
  destination: 'مقصد',
  service: 'خدمت',
  appointment: 'نوبت',
  person: 'کارمند',
  day: 'تاریخ',
  start: 'شروع',
  end: 'پایان',
  entry: 'ورود',
  exit: 'خروج',
  pause: 'استراحت (دقیقه)',
  status: 'وضعیت',
  title: 'عنوان',
  doctor: 'پزشک',
  message: 'پیامک',
  capacity: 'ظرفیت',
  type: 'نوع',
  body: 'متن',
  image: 'نشانی تصویر',
  link: 'پیوند داخلی',
  position: 'ترتیب',
  page: 'صفحه',
  alt: 'شرح تصویر',
  seo: 'توضیح جستجو',
  result: 'نتیجه پیگیری',
  date: 'تاریخ انتشار',
  time: 'ساعت',
  amount: 'مبلغ (تومان)',
  area: 'ناحیه',
  count: 'تعداد بسته',
  target: 'مخاطب',
  before: 'قبل',
  after: 'بعد',
  cost: 'بهای واحد (تومان)',
  paid: 'پرداخت خرید',
  late: 'تأخیر',
  early: 'تعجیل',
  work: 'کارکرد',
  extra: 'اضافه‌کار',
  total: 'جمع (تومان)',
  shift: 'شیفت',
  month: 'ماه شمسی',
  until: 'آخرین روز',
  priority: 'اولویت',
  size: 'نفر در هر گروه',
  gap: 'فاصله گروه‌ها (دقیقه)',
  text: 'متن پیام',
  recipient: 'گیرنده',
  provider: 'شناسه پیامک',
  error: 'خطا',
  source: 'مرجع',
  ref: 'شناسه',
  actor: 'ثبت‌کننده',
  stamp: 'زمان ثبت',
  balance: 'مانده',
  tracking: 'کنترل انقضا',
  layout: 'چیدمان',
  tone: 'رنگ',
  slug: 'شناسه صفحه',
  grace: 'فرجه (دقیقه)',
  enabled: 'وضعیت',
  action: 'عملیات',
}
export const kinds: Data = {
  supplier: 'تأمین‌کننده',
  payment: 'پرداخت به تأمین‌کننده',
  item: 'کالا',
  receipt: 'سند ورود',
  batch: 'موجودی بچ',
  move: 'گردش',
  template: 'الگوی مصرف',
  consume: 'مصرف جلسه',
  shift: 'شیفت',
  attendance: 'تردد',
  lock: 'بستن ماه',
  incident: 'اختلال',
  call: 'فراخوان',
  recipient: 'پیگیری',
  content: 'محتوا',
  live: 'نسخه عمومی',
  policy: 'اختیار انتشار',
  audit: 'تاریخچه',
}
export const forms: Record<string, [string, string]> = {
  supplier: ['تعریف تأمین‌کننده', 'name mobile? address? note? enabled=فعال|غیرفعال'],
  payment: ['ثبت پرداخت', 'supplier@supplier amount# day:D note?'],
  item: [
    'تعریف کالا',
    'name code category unit pack factor# minimum# tracking=الزامی|اختیاری enabled=فعال|غیرفعال',
  ],
  receipt: [
    'ورود کالا • پیش‌نویس',
    'supplier@supplier invoice warehouse day:D item@item count# price# lot expiry:D? discount#? fee#?',
  ],
  move: [
    'گردش دستی',
    'batch@batch movement=ضایعات|برگشت‌خرید|انتقال|افزایش|کاهش quantity# destination? reason',
  ],
  template: ['الگوی مصرف خدمت', 'service@service item@item quantity# note?'],
  consume: ['ثبت مصرف واقعی', 'appointment@appointment batch@batch quantity# note?'],
  apply: ['مصرف طبق الگوی خدمت', 'appointment@appointment note?'],
  shift: ['تعریف شیفت', 'person@person day:D until:D? start:T end:T grace#? note?'],
  attendance: [
    'ثبت تردد',
    'shift@shift status=حاضر|غایب|مرخصی|مأموریت entry:T? exit:T? pause#? note?',
  ],
  lock: ['بستن ماه', 'month'],
  incident: [
    'ثبت اختلال',
    'title type=قطعی‌برق|خرابی‌دستگاه|غیبت‌پزشک|سایر day:D start:T end:T doctor@doctor? service@service? message:M delivery=دستی|خودکار',
  ],
  call: [
    'ساخت فراخوان',
    'title type=لیزر|عادی service@service doctor@doctor day:D until:D start:T end:T capacity# area? date:D time:T size# gap# message:M delivery=دستی|خودکار',
  ],
  follow: ['ثبت نتیجه تماس', 'result=تماس‌گرفته‌شد|بی‌پاسخ|انصراف|نیازمند‌پیگیری note? priority#?'],
  book: ['رزرو در فراخوان', 'day:D time:T'],
  content: [
    'افزودن محتوای سایت',
    'page=خانه|خدمات|پزشکان|درباره|تماس|مقالات type=بخش|بنر|مقاله|سؤال|نظر|نمونه‌کار|رسانه|خدمت|پزشک title body:M image? alt? link? position# layout=عادی|تصویری|وسط‌چین tone=روشن|آبی|تیره seo? slug? date:D? time:T?',
  ],
  policy: ['انتشار توسط پذیرش', 'enabled=غیرفعال|فعال'],
}
export const creation: Record<Area, string[]> = {
  inventory: ['item', 'receipt', 'move', 'template', 'consume'],
  suppliers: ['supplier', 'payment'],
  attendance: ['shift', 'attendance', 'lock'],
  disruptions: ['incident'],
  calls: ['call'],
  cms: ['content', 'policy'],
}
labels.delivery = 'ارسال پیامک پس از تأیید'
labels.suppressed = 'متوقف شده'
kinds.history = 'نسخه‌های قبلی'
labels.restore = 'بازیابی در پیش‌نویس'
export const laser = {
  title: 'لیزر',
  hint: 'برای لیزر ابتدا بسته دوره را تعریف و پرداخت را بررسی کنید. نام ناحیه در بسته و فراخوان باید یکسان باشد.',
  invalid: 'ناحیه، بازه یک ماه شمسی و برنامه روزها را بررسی کنید.',
  unpaid: 'بسته فعال و دارای تأیید پرداخت برای این ناحیه یافت نشد.',
  empty: 'مخاطب واجد شرایط پیدا نشد. اطلاعات دوره یا بازه را بررسی کنید.',
  paid: 'تأیید‌شده',
}
labels.program = 'دوره درمان'
labels.settlement = 'پرداخت بسته'
labels.exclusions = 'روزهای تعطیل با جداکننده ویرگول'
kinds.enrollment = 'بسته لیزر'
forms.enrollment = [
  'تعریف بسته لیزر',
  'program@program area settlement=تأیید‌شده|در‌انتظار enabled=فعال|غیرفعال note?',
]
creation.calls.push('enrollment')
forms.call![1] += ' exclusions?'
labels.heroOrder = 'ترتیب بنر'
labels.trustOrder = 'ترتیب نوار اعتماد'
labels.servicesOrder = 'ترتیب خدمات'
labels.teamOrder = 'ترتیب پزشکان و گالری'
labels.trust = 'نوار اعتماد'
labels.listServices = 'خدمات'
labels.team = 'پزشکان و گالری'
labels.confirmAll = design.confirmAll
forms.layout = [
  design.layout,
  'heroOrder# trustOrder# servicesOrder# teamOrder# trust=نمایش|پنهان listServices=نمایش|پنهان team=نمایش|پنهان',
]
kinds.layout = design.layout
creation.cms.push('layout')
labels.expected = 'مصرف معیار'
labels.variance = 'اختلاف مصرف'
labels.sessions = 'تعداد جلسات'
labels.actual = 'مصرف واقعی'
kinds.costReport = 'بهای مستقیم جلسات'
creation.inventory.push('apply')
export const shortcuts = {
  service: 'الگوی اقلام مصرفی',
  doctor: 'ثبت مصرف جلسه',
  account: 'دعوت‌های من',
  articles: 'مقالات کلینیک',
}
export function fields(kind: string) {
  return forms[kind]![1].split(' ').map((raw) => {
    const [key, options] = raw.replace('?', '').split('=')
    const [name, source] = key!.split('@')
    return {
      name: name!.split(/[:#]/)[0]!,
      source,
      options: options?.split('|'),
      required: !raw.endsWith('?'),
      type: key!.includes('#')
        ? 'number'
        : key!.includes(':T')
          ? 'time'
          : key!.includes(':D')
            ? 'day'
            : key!.includes(':M')
              ? 'textarea'
              : 'text',
    }
  })
}

export const copy = {
  unknownResult: 'نتیجه درگاه هنوز مشخص نیست. استعلام را تکرار کنید.',
  checkResult: 'وضعیت درگاه را در فهرست بررسی کنید.',
  saved: 'تغییرات ثبت شد.',
  failed: 'عملیات تکمیل نشد. وضعیت رکورد، مجوز و زمان انتخابی را بررسی و صفحه را تازه کنید.',
  active: 'فعال',
  decline: 'انصراف',
  invalidInvitation: 'زمان یا دعوت معتبر نیست.',
  invalidService: 'خدمت یا ساعت پایان معتبر نیست.',
  inactiveCycle: 'دوره فعال نیست.',
  alreadyBooked: 'این دوره نوبت باز دارد.',
  full: 'ظرفیت تکمیل شده است.',
  reserved: 'رزرو',
  missingGateway: 'درگاه پیامک تنظیم نشده است. پیامی ارسال نشد.',
  notDue: 'هنوز زمان ارسال نرسیده یا فراخوان پایان یافته است.',
  noConsent: 'رضایت پیامک فعال نیست.',
  ineligible: 'نوبت یا دوره دیگر واجد شرایط نیست.',
  atCapacity: 'ظرفیت تکمیل است.',
  invalidPlan: 'ظرفیت، تاریخ‌ها و اندازه گروه را بررسی کنید.',
  draft: 'پیش‌نویس',
  queued: 'در صف',
  dark: 'تیره',
  blue: 'آبی',
  centered: 'وسط‌چین',
  visual: 'تصویری',
  faq: 'سؤال',
  more: 'بیشتر بدانید',
  articles: 'مقالات',
  invalidData: 'اطلاعات معتبر نیست یا تغییر کرده است. دوباره بررسی کنید.',
  invalidPrefix: 'مقدار «',
  invalidSuffix: '» معتبر نیست.',
  invalidEnd: 'ساعت پایان باید بعد از شروع باشد.',
  invalidPrice: 'مبلغ خرید یا تخفیف معتبر نیست.',
  insufficient: 'مقدار باید مثبت و موجودی کافی باشد.',
  present: 'حاضر',
  missingEntry: 'ورود برای حضور الزامی است و برای غیبت یا مرخصی نباید تردد وارد شود.',
  existingAttendance: 'برای این شیفت قبلاً تردد ثبت شده است.',
  mission: 'مأموریت',
  invalidInterval: 'بازه ورود و خروج یا استراحت معتبر نیست.',
  overlap: 'تداخل با تردد قبلی',
  missing: 'ثبت نشده',
  incomplete: 'ناقص',
  scheduled: 'زمان‌بندی',
  archived: 'بایگانی',
  low: 'کمبود',
  near: 'نزدیک انقضا',
  expired: 'منقضی',
  empty: 'تمام‌شده',
  available: 'موجود',
  items: 'اقلام',
  reorder: 'در حد سفارش',
  value: 'ارزش قابل مصرف • تومان',
  approved: 'تأیید',
  suppliers: 'تعداد تأمین‌کننده',
  outstanding: 'مانده خرید • تومان',
  absent: 'غایب',
  leave: 'مرخصی',
  today: ' امروز',
  reviewing: 'در بررسی',
  published: 'منتشر',
  recipients: 'مخاطبان',
  failure: 'ناموفق',
  delivered: 'تحویل شده',
  noBranch: 'شعبه فعال پیدا نشد.',
  stale: 'اطلاعات تغییر کرده است. صفحه را تازه کنید.',
  conflict: 'تغییر هم‌زمان ثبت شد. دوباره بررسی کنید.',
  cancel: 'لغو',
  end: 'پایان',
  invalidCode: 'کد تکراری یا ضریب نامعتبر است.',
  fixedUnit: 'واحد پایه کالای دارای سابقه قابل تغییر نیست.',
  invalidPayment: 'مبلغ باید مثبت و حداکثر برابر با مانده خرید باشد.',
  required: 'الزامی',
  expiryRequired: 'انقضا الزامی است.',
  invalidExpiry: 'تاریخ انقضا پیش از ورود است.',
  duplicateInvoice: 'ردیف تکراری فاکتور',
  futureReceipt: 'ورود آینده قابل تأیید نیست.',
  incoming: 'ورود',
  invalidTemplate: 'الگوی تکراری یا مقدار نامعتبر است.',
  noTemplate: 'برای این خدمت الگوی مصرف ثبت نشده است.',
  alreadyConsumed: 'برای این نوبت قبلاً مصرف ثبت شده است.',
  shortage: 'موجودی قابل استفاده کافی نیست • ',
  consumption: 'مصرف جلسه',
  expiredBatch: 'مصرف بچ منقضی مجاز نیست.',
  duplicateUsage: 'مصرف این بچ برای نوبت ثبت شده است.',
  increase: 'افزایش',
  transfer: 'انتقال',
  noDestination: 'انبار مقصد را مشخص کنید.',
  receivedTransfer: 'دریافت انتقال',
  invalidRepeat: 'تکرار فقط برای شیفت جدید و حداکثر ۳۱ روز است.',
  lockedOrBusy: 'ماه بسته است یا تداخل شیفت دارید.',
  assignedShift: 'شیفت دارای تردد قابل تغییر نیست.',
  shiftOverlap: 'شیفت هم‌پوشان وجود دارد.',
  locked: 'ماه بسته است.',
  fixedShift: 'شیفت تردد را تغییر ندهید.',
  futurePunch: 'تردد آینده مجاز نیست.',
  punchOverlap: 'هم‌پوشانی ترددها',
  invalidClosure: 'فقط ماه گذشته با تمام ترددهای تأییدشده قابل بستن است.',
  altRequired: 'شرح تصویر لازم است.',
  duplicateSlug: 'شناسه تکراری است.',
  dateTime: 'تاریخ و ساعت را با هم وارد کنید.',
  monthly: 'گزارش ماهانه',
  days: 'شیفت حاضر',
  absence: 'غیبت',
  validation: 'اعتبار',
  remaining: 'جلسه باقی‌مانده',
  reservations: 'رزروها',
  due: 'موعد ارسال',
  edit: 'ویرایش',
  reopen: 'بازگشایی',
  follow: 'پیگیری',
  send: 'ارسال پیامک',
  refresh: 'استعلام',
  publish: 'انتشار',
  review: 'درخواست بررسی',
  approve: 'تأیید محتوا',
  offline: 'ارتباط برقرار نشد. پیش از تلاش بعدی وضعیت را بررسی کنید.',
  sending: 'در حال ارسال',
  sent: 'ارسال شده',
  unknown: 'نامشخص',
  submitted: 'پذیرفته شده',
  supplierShortcut: 'تعریف تأمین‌کننده و تسویه خریدها',
  applyHint: 'با تأیید، تمام اقلام الگوی خدمت از نزدیک‌ترین بچ‌های معتبر به انقضا کسر می‌شوند.',
  search: 'جستجو در این فهرست، تاریخ یا ماه',
  status: 'وضعیت',
  allStatuses: 'تمام وضعیت‌ها',
  exportCsv: 'خروجی CSV',
  emptyList: 'موردی برای نمایش وجود ندارد.',
  actions: 'عملیات',
  smsHint:
    'در حالت خودکار، پس از تأیید، ورکر برای واجدان شرایط پیامک واقعی می‌فرستد. متغیرهای مجاز متن پیام شامل ',
  variables: '{نام}، {تاریخ} و {ساعت}',
  suffix: ' است.',
  select: 'انتخاب کنید',
  noOptions: 'گزینه‌ای ثبت نشده',
  dayHint: '۱۴۰۵-۰۱-۰۱',
  monthHint: '۱۴۰۵-۰۱',
  confirm: 'این عملیات انجام شود؟',
  busy: 'در حال ثبت…',
  confirmSend: 'تأیید ارسال واقعی',
  submit: 'تأیید و ثبت',
  bookingFailed: 'رزرو ممکن نشد. زمان دیگری انتخاب کنید یا با پذیرش تماس بگیرید.',
  invitations: 'دعوت‌های من',
  noInvites: 'دعوت فعالی ندارید.',
  remainingLabel: ' جلسه مانده • ',
  until: ' تا ',
  dayLabel: 'روز شمسی ',
  hourLabel: 'ساعت ',
  book: 'بررسی و ثبت نوبت',
  nameVar: '{نام}',
  dateVar: '{تاریخ}',
  timeVar: '{ساعت}',
  autoQuery: '"delivery":"خودکار"',
  queueQuery: '"status":"در صف"',
} as const
