import { toPersianDigits, ZWNJ } from '@/core/localization'

export { RECEPTION_APPOINTMENTS, RECEPTION_CUSTOMERS, RECEPTION_CYCLES, RECEPTION_DEBTS, RECEPTION_DESK, RECEPTION_LEADS, DEBTS_PAGE } from './reception/catalog'
export const APP_NAME = 'سامانه مدیریت کلینیک'
export const APP_TITLE_TEMPLATE = `%s | ${APP_NAME}`
export const APP_DESCRIPTION = `سامانه مدیریت نوبت، پرونده مشتریان و پیگیری درمان کلینیک${ZWNJ}های زیبایی`
export const PANELS_PAGE = {
  title: 'ورود به سامانه',
  /** The line under it. */
  lead: 'یکی از دو مسیر ورود را انتخاب کنید.',
  staff: {
 
    description: 'ورود با شماره موبایل و گذرواژه',
  },
  customer: {
    description: `ورود با شماره موبایل و کد یک${ZWNJ}بار`,
  },
} as const
export const PANEL_NAMES = {
  admin: 'پنل مدیریت',
  doctor: 'پنل پزشک',
  reception: 'پنل پذیرش',
  account: 'پنل مشتری',
} as const satisfies Record<string, string>

export const PANEL_HOMES = {
  admin: 'داشبورد من',
  doctor: 'برنامه من',
  reception: 'میز کار امروز',
  account: 'داشبورد',
} as const satisfies Record<string, string>

export const PANEL_SCOPE = {
  admin: 'نمای کامل کلینیک: نوبت‌ها، مشتریان، دوره‌های درمان، مانده‌حساب، کمپین‌ها، خدمات، کارکنان و گزارش‌ها.',
  doctor: 'برنامه روز خود، پرونده مراجعین و دوره‌های درمان خودتان.',
  reception: 'میز کار امروز: نوبت‌ها، دوره‌های درمان، مانده‌حساب، لیدها و مشتریان.',
  account: 'نوبت‌های خود، دوره‌های درمان، پرداخت‌ها و پرونده خودتان.',
} as const satisfies Record<string, string>

export const navFinance = {
  title: 'حسابداری',
  receivable: 'حساب‌های دریافتنی',
  follow: 'پیگیری مطالبات',
  payables: 'حساب‌های پرداختنی',
  expenses: 'هزینه‌ها و حقوق',
  reports: 'گزارش‌های مالی',
  appointmentPlans: 'اقساط و چک‌های پرونده',
  documents: 'اسناد مستقل و وام‌ها',
  document: 'سند',
  documentType: 'نوع سند',
  standard: 'عادی',
  due: 'سررسید',
  method: 'روش',
  amount: 'مبلغ',
  paid: 'تسویه',
  receipts: 'دریافت‌ها و گزارش مالی',
  profit: 'سود و زیان',
} as const

export const NAV_GROUPS = {
  finance: 'حسابداری',
  outreach: 'ارتباط با مشتریان',
  resources: 'انبار و تجهیزات',
  team: 'پرسنل',
  clinic: 'مدیریت کلینیک',
} as const

export const NAV_LABELS = {
  desk: 'میز کار امروز',
  appointments: `نوبت${ZWNJ}ها`,
  customers: 'مشتریان',
  debts: `مانده${ZWNJ}حساب`,
  installments: 'اقساط',
  financialReports: 'گزارش مالی',
  cycles: `چرخه${ZWNJ}های درمان`,
  campaigns: `کمپین${ZWNJ}ها`,
  services: 'خدمات',
  staff: 'کارکنان',
  reports: `گزارش${ZWNJ}ها`,
  settings: 'تنظیمات',
  
  leads: 'کارتابل لید',

  accountAppointments: `نوبت${ZWNJ}های من`,
  accountCare: `مراقبت${ZWNJ}ها`,
  accountPayments: `پرداخت${ZWNJ}ها`,
  accountProfile: 'پروفایل',
  /** The topbar's sign-out. */
  logout: 'خروج',
} as const satisfies Record<string, string>


export const SHELL_ARIA = {
  /** The navigation region's name, which a screen reader uses to skip to it. */
  navigation: 'ناوبری اصلی',
  /** The hamburger's name — the §43 below-1000px drawer's only opener. */
  openMenu: 'باز کردن منو',
} as const satisfies Record<string, string>
export const STAFF_LOGIN_PAGE = {
  title: 'ورود کارکنان',
  /** The line above the two forms. */
  lead: 'کارکنان با گذرواژه و مشتریان با کد یک‌بار مصرف وارد می‌شوند.',
} as const
export const CUSTOMER_LOGIN_PAGE = {
  title: 'ورود مشتریان',
  lead: `کد یک${ZWNJ}بار مصرف به شماره موبایل شما پیامک می‌شود.`,

  backToEntry: 'بازگشت',
} as const
export const CODE_SENT_TO = 'کد ارسال شده به شماره {mobile} را وارد کنید'
export const CODE_COUNTDOWN_LABEL = 'اعتبار کد'
export const CODE_COUNTDOWN_DONE = 'اعتبار کد به پایان رسید'
export const DEV_CODE_LABEL = 'کد توسعه:'
export const REQUEST_NEW_CODE = 'دریافت کد جدید'
export const FIELD_REQUIRED = {
  mobile: 'شماره موبایل را وارد کنید',
  password: 'گذرواژه را وارد کنید',
  code: 'کد را وارد کنید',
} as const satisfies Record<string, string>

export const FIELD_INVALID = {
  mobile: 'شماره موبایل درست نیست.',
  /** The code's own length, which is `auth`'s `oneTimeCodeLength`. */
  codeLength: 'کد باید {length} رقم باشد.',
} as const satisfies Record<string, string>
export const NO_TENANT_FOR_THIS_ADDRESS = 'ورود ممکن نیست؛ کلینیک این نشانی شناسایی نشد.'

export const GLOBAL_ERROR_PAGE = {
  title: 'خطای سامانه',
  lead: 'مشکلی پیش آمد. دوباره تلاش کنید.',
  retry: 'تلاش دوباره',
} as const satisfies Record<string, string>

export const APPOINTMENTS_PAGE = {
  reception: {
    title: 'نوبت‌های امروز',
    /** The line under the title, naming what the grid's columns are. */
    lead: 'ستون هر پزشک و ساعت نوبت‌های او. برای ثبت نوبت جدید، «نوبت جدید» را باز کنید.',
    statusRefreshFailed: 'وضعیت نوبت‌ها به‌روز نشد. برای تلاش دوباره، صفحه را تازه کنید.',
  },
  admin: {
    title: 'نوبت‌های کلینیک',
    /** The manager sees every doctor's day and may book, edit, cancel and block on it. */
    lead: 'برنامه همه پزشکان کلینیک. برای ثبت، ویرایش یا لغو نوبت روی خانه‌های جدول عمل کنید.',
    /** The filters' own headings. */
    filters: { doctor: 'پزشک', status: 'وضعیت', date: 'تاریخ' },
  },
  doctor: {
    title: 'برنامه من',
    lead: 'برنامه روز خود. ثبت سریع نوبت برای ساعت خالی خودتان.',
  },
  /** The tab bar's three views, keyed as the search param is. */
  tabs: { day: 'روز', week: 'هفته', cartable: 'کارتابل نتیجه ثبت نشده' },
  /** The day grid's empty states. */
  empty: {
    /** A doctor's column with no appointment on the shown day. */
    column: 'نوبتی برای این روز ثبت نشده است.',
    /** A whole day with no row at all. */
    day: 'هیچ نوبتی در این روز نیست.',
    /** The cartable when nothing is outstanding. */
    cartable: 'هیچ نتیجه ثبت‌نشده‌ای وجود ندارد.',
  },
  /** The grid's controls. */
  controls: {
    newAppointment: 'نوبت جدید',
    blockHours: 'بستن یک ساعت',
    arrived: 'حاضر شد',
    noShow: 'عدم حضور',
    cancel: 'لغو نوبت',
    reschedule: 'جابه‌جایی نوبت',
    result: 'ثبت نتیجه',
    today: 'برای امروز',
    previousDay: 'روز قبل',
    nextDay: 'روز بعد',
    fullscreen: 'تمام‌صفحه',
    exitFullscreen: 'خروج از تمام‌صفحه',
  },
  /** The column header of the grid's time axis. */
  timeColumn: 'ساعت',
  noDoctors: 'پزشکی در این روز کاری ندارد',
  gridTitle: 'جدول روز',
  offSchedule: 'خارج از برنامه',
  firstFreeSlot: 'اولین زمان آزاد',
  registerAppointment: 'ثبت نوبت',
  windowTo: 'تا',
  countAppointments: 'نوبت',
  countDoctors: 'پزشک',
  countConnector: 'در',
  alertUnrecorded:
    'نتیجهٔ یک نوبت امروز ثبت نشده است. تا ثبت نشود، نه پرونده کامل می‌شود و نه موعد جلسهٔ بعد ساخته می‌شود.',
  remindersTitle: 'یادآوری‌های امروز',
  remindersEmpty: 'یادآوری‌ای برای امروز نیست.',
  remindersFooter:
    'مناسبت‌ها و موعدهای چرخهٔ درمان خودکار ساخته می‌شوند — نیازی به ورود دستی نیست.',
} as const satisfies Record<string, unknown>
export const BOOKING_POPUP = {
  /** The three steps, in order, as the progress indicator names them. */
  steps: { service: 'خدمت', time: 'روز و ساعت', customer: 'مشتری' },
  titles: {
    service: 'چه خدمتی؟',
    time: 'چه روز و ساعتی؟',
    customer: 'برای چه کسی؟',
  },
  /** The summary the third step shows before the row is written. */
  summary: {
    service: 'خدمت',
    doctor: 'پزشک',
    time: 'زمان',
    price: 'مبلغ',
    deposit: 'بیعانه',
  },
  fields: {
    service: 'خدمت',
    doctor: 'پزشک',
    localDate: 'تاریخ',
    localTime: 'ساعت',
    customerId: 'مشتری',
    customerSearch: 'جستجوی مشتری با شماره موبایل یا نام',
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    mobile: 'شماره موبایل',
    durationMinutes: 'مدت زمان (دقیقه)',
    priceAtBooking: 'مبلغ (تومان)',
    depositAmount: 'بیعانه (تومان)',
    blockReason: 'دلیل بستن ساعت',
    cancelReason: 'دلیل لغو',
  },
  hints: {
    /** The mobile hint, naming the format the normalizer expects. */
    mobile: 'با صفر شروع شود، بدون فاصله و خط تیره.',
    /** The price hint, naming the unit the field is in. */
    price: 'مبلغ به تومان وارد می‌شود.',
    deposit: 'بیعانه‌ای که هنگام رزرو دریافت می‌شود؛ صفر یعنی بدون بیعانه.',
    blockReason: 'اختیاری — مثلاً «جلسه تیم» یا «تعطیلی موقت».',
  },
  /** The new-customer branch, when the search names nobody. */
  newCustomer: {
    label: 'مشتری جدید',
    lead: 'این شماره در سیستم نیست. نام و نام خانوادگی را وارد کنید تا مشتری ساخته شود.',
  },
  actions: {
    back: 'بازگشت',
    next: 'مرحله بعد',
    confirm: 'ثبت نوبت',
    close: 'بستن',
  },
  /** The one sentence the popup shows when a step is missing a choice. */
  chooseService: 'ابتدا یک خدمت انتخاب کنید.',
  chooseDoctor: 'ابتدا یک پزشک انتخاب کنید.',
  chooseTime: 'ابتدا روز و ساعت را انتخاب کنید.',
  chooseCustomer: 'ابتدا شماره موبایل مشتری را وارد کنید.',
  /** The page's own sentence when the tenant has no service to book against. */
  noServices: 'هیچ خدمتی برای ثبت نوبت تعریف نشده است.',
  /** The duration line under the time field, naming the service's own length. */
  duration: 'مدت زمان این خدمت',
} as const satisfies Record<string, unknown>

export const CUSTOMERS_PAGE = {
  reception: {
    title: 'مشتریان',
    lead: 'پرونده مشتریان کلینیک. جستجو با نام یا شماره موبایل.',
  },
  admin: {
    title: 'مشتریان',
    lead: 'پرونده کامل مشتریان کلینیک، با تاریخچه نوبت‌ها و پرداخت‌ها.',
  },
  doctor: {
    title: 'مراجعین من',
    lead: 'پرونده مشتریانی که پزشک اول آن‌ها شما هستید.',
  },
  search: {
    label: 'جستجو',
    placeholder: 'نام یا شماره موبایل',
    /** The screen-reader name of the button that clears the field. */
    clear: 'پاک کردن جستجو',
  },
  columns: {
    name: 'نام و نام خانوادگی',
    mobile: 'شماره موبایل',
    lifecycle: 'وضعیت پرونده',
    leadStatus: 'وضعیت لید',
    primaryDoctor: 'پزشک اول',
    lastVisit: 'آخرین مراجعه',
    sessions: 'جلسات انجام شده',
    actions: 'عملیات',
  },
  actions: {
    open: 'باز کردن پرونده',
    book: 'ثبت نوبت',
     file: 'پرونده', // <-- اضافه شود
    note: 'ثبت یادداشت', // <-- اضافه شود
  },
  empty: {
    /** A search that named nobody. */
    noResults: 'مشتری‌ای با این مشخصات پیدا نشد.',
    /** A file with no customers in it at all. */
    noCustomers: 'هنوز مشتری‌ای ثبت نشده است.',
    /** A doctor with no patients of their own. */
    noPatients: 'هنوز مراجعی برای شما ثبت نشده است.',
  },
} as const satisfies Record<string, unknown>

/**
 * The customer profile — `admin/customer/[id]`'s full record.
 *
 * The page's own copy is the section headings, the field labels and the empty
 * states; the customer's facts are the row's, and the consent flags are the four the
 * module writes.
 */
export const CUSTOMER_PROFILE_PAGE = {
  /** `{name}` is filled by the message renderer, and the digits with it. */
  title: 'پرونده {name}',
  lead: 'مشخصات، تاریخچه نوبت‌ها و پرداخت‌ها، و تنظیمات ارسال.',
  sections: {
    details: 'مشخصات',
    contact: 'راه‌های ارتباطی',
    medical: 'پرونده پزشکی',
    appointments: 'نوبت‌ها',
    payments: 'پرداخت‌ها',
    consent: 'تنظیمات ارسال',
  },
  fields: {
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    mobile: 'شماره موبایل',
    birthDate: 'تاریخ تولد',
    acquisitionSource: 'نحوه آشنایی',
    residenceArea: 'محله سکونت',
    primaryDoctor: 'پزشک اول',
    primaryClinic: 'کلینیک اصلی',
    firstVisit: 'اولین مراجعه',
    lastVisit: 'آخرین مراجعه',
    completedSessions: 'جلسات انجام شده',
    chargedTotal: 'مجموع مبالغ',
    paidTotal: 'مجموع پرداخت‌ها',
    balance: 'مانده حساب',
    medicalHistory: 'سوابق پزشکی',
    sensitivities: 'حساسیت‌ها',
    doctorNote: 'یادداشت پزشک',
  },
  consent: {
    sms: 'پیامک',
    whatsApp: 'واتساپ',
    phone: 'تماس تلفنی',
    beforeAfter: 'استفاده از عکس‌های قبل و بعد',
    lead: 'کانال‌هایی که کلینیک می‌تواند با آن‌ها با شما تماس بگیرد.',
    save: 'ذخیره تنظیمات ارسال',
    saved: 'تنظیمات ارسال ذخیره شد.',
  },
   note: {
    save: 'ذخیره یادداشت',
    saved: 'یادداشت ذخیره شد.',
    placeholder: 'یادداشت بالینی این مشتری را اینجا بنویسید.',
    history: 'یادداشت‌های ثبت‌شده',
    historyEmpty: 'هنوز یادداشتی ثبت نشده است.',
    authorUnknown: 'سیستم',
    modalTitle: 'ثبت یادداشت جدید',
    modalPlaceholder: 'متن یادداشت را اینجا بنویسید...',
    close: 'بستن',
    cancel: 'انصراف',
  },
  edit: {
    title: 'ویرایش پرونده',
    save: 'ذخیره تغییرات',
    saved: 'تغییرات پرونده ذخیره شد.',
    cancel: 'انصراف',
  },
  history: {
    date: 'تاریخ',
    time: 'ساعت',
    service: 'خدمت',
    doctor: 'پزشک',
    status: 'وضعیت',
    price: 'مبلغ',
    amount: 'مبلغ',
    method: 'روش پرداخت',
    kind: 'نوع پرداخت',
    paidAt: 'تاریخ پرداخت',
  },
  empty: {
    appointments: 'این مشتری هنوز نوبتی نداشته است.',
    payments: 'برای این مشتری پرداختی ثبت نشده است.',
  },
  
} as const satisfies Record<string, unknown>

/**
 * The lead cartable — its KPI row, its filter chips and its table.
 *
 * The four KPI labels are the cartable's own vocabulary and are the module's
 * `LEAD_STATUS_LABELS` restated as a count, kept in step by review and not by a
 * derived name — the four counts are not the four states, and a derivation would be
 * a derivation that drops the count.
 */
export const LEADS_PAGE = {
  title: 'لیدها و پیگیری‌ها',
  lead: 'افرادی که با کلینیک تماس گرفته‌اند و هنوز خدمتی دریافت نکرده‌اند.',
  counts: {
    new: 'بی‌پاسخ',
    following: 'در حال پیگیری',
    converted: 'تبدیل شده این ماه',
    lost: 'از دست رفته',
  },
  chips: {
    all: 'همه',
    new: 'جدید',
    following: 'در پیگیری',
    converted: 'تبدیل شده',
    lost: 'از دست رفته',
  },
  newLead: {
    title: 'ثبت لید دستی',
    lead: 'شماره و نام فردی که تماس گرفته یا مراجعه کرده است.',
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    mobile: 'شماره موبایل',
    source: 'نحوه آشنایی',
    /** The sentence the source select renders when a filter named nothing. */
    sourceEmpty: 'هیچ منبعی با این نام پیدا نشد.',
    note: 'یادداشت',
    notePlaceholder: 'خلاصه تماس یا درخواست این فرد.',
    save: 'ثبت لید',
    saved: 'لید ثبت شد.',
  },
  columns: {
    name: 'نام و نام خانوادگی',
    mobile: 'شماره موبایل',
    source: 'نحوه آشنایی',
    status: 'وضعیت',
    nextContact: 'تماس بعدی',
    createdAt: 'تاریخ ثبت',
    actions: 'عملیات',
  },
  actions: {
    followUp: 'تماس',
    followUpTitle: 'ثبت پیگیری',
    nextContactAt: 'تاریخ تماس بعدی',
    confirm: 'ثبت پیگیری',
    book: 'نوبت',
    lost: 'از دست رفته',
    lostConfirm: 'این لید به عنوان از دست‌شده ثبت شود؟',
    lostConfirmYes: 'بله، از دست رفته',
    cancel: 'انصراف',
  },
  empty: 'هیچ لید بازی در کارتابل نیست.',
} as const satisfies Record<string, unknown>

/**
 * The treatment-cycle surfaces — the desk's contact list, the manager's oversight, and
 * the doctor's own courses.
 *
 * The three pages render the same row and differ in which rows and which writes, so the
 * copy names the three audiences and shares one set of column headers and action
 * labels: a course that the desk calls about is the same course the manager reads, and
 * a sentence spelled twice would be a sentence the two pages could disagree about.
 *
 * The abandonment reasons are not restated here — they are the closed list
 * `04-roles-permissions.md` §6 owns, and the page renders them from the cycles module's
 * own `ABANDONMENT_REASON_LABELS`.
 */
export const CYCLES_PAGE = {
  reception: {
    title: 'چرخه درمان',
    lead: 'مشتریانی که موعد جلسه بعدی رسیده و هنوز نوبت ندارند. تماس بگیرید و نتیجه را ثبت کنید.',
  },
  admin: {
    title: 'چرخه درمان',
    lead: 'نگاه کلی کلینیک به دوره‌های در حال انجام، موعد رسیده و ریزش. تکمیل دوره‌های نامحدود را مدیر انجام می‌دهد.',
  },
  doctor: {
    title: 'چرخه درمان',
    lead: 'دوره‌های درمانی که شما آن‌ها را انجام می‌دهید.',
  },
  /** The desk's two tabs: the follow-up queue, and every open course. */
  tabs: {
    list: 'در لیست تماس',
    active: 'همه‌ی فعال‌ها',
    ariaLabel: 'نمایش چرخه‌های درمان',
  },
  columns: {
    customer: 'مشتری',
    service: 'خدمت',
    doctor: 'پزشک',
    progress: 'جلسات',
    /** The noun the unbounded course's progress column names, as in «۳ جلسه». */
    session: 'جلسه',
    /** The separator the bounded course's progress column reads, as in «۳ از ۶». */
    of: 'از',
    interval: 'فاصله',
    nextDue: 'موعد جلسه بعدی',
    lastContact: 'آخرین تماس',
    nextContact: 'تماس بعدی',
    status: 'وضعیت',
    reason: 'علت ریزش',
    mobile: 'شماره موبایل',
    actions: 'عملیات',
  },
  actions: {
    contact: 'ثبت نتیجه تماس',
    contactTitle: 'ثبت نتیجه تماس',
    nextContactAt: 'تاریخ تماس بعدی',
    confirm: 'ثبت',
    book: 'رزرو جلسه بعدی',
    bookDate: 'روز',
    bookTime: 'ساعت',
    abandon: 'منصرف شد',
    abandonTitle: 'ثبت ریزش دوره',
    abandonReason: 'علت ریزش',
    abandonReasonPrompt: 'علت ریزش را از فهرست انتخاب کنید.',
    abandonConfirmYes: 'بله، منصرف شد',
    complete: 'تکمیل دوره',
    completeConfirm: 'این دوره تکمیل شود؟ برای دوره‌های نامحدود تنها مدیر این کار را انجام می‌دهد.',
    completeConfirmYes: 'بله، تکمیل شد',
    cancel: 'انصراف',
    saved: 'ثبت شد.',
  },
  empty: {
    list: 'هیچ دوره‌ای برای تماس در دسترس نیست.',
    activeList: 'هیچ چرخه‌ی درمان فعالی وجود ندارد.',
    clinic: 'هنوز دوره‌ای ثبت نشده است.',
    doctor: 'شما هنوز دوره‌ای ندارید.',
  },
} as const satisfies Record<string, unknown>

/**
 * The services catalogue, and the deactivation that replaces deletion.
 *
 * The page renders the catalogue's own columns and the state that replaces a remove,
 * so its copy names the state and not a deletion: there is no delete button here and
 * no sentence for one, which is DoD 3 held at the surface as well as the module.
 *
 * The `picture` block is the image dialog's own copy, and the `actions.picture`
 * label is the button the row renders to open it.
 */
export const SERVICES_PAGE = {
  title: 'خدمات',
  lead: 'فهرست خدمات کلینیک. غیرفعال کردن یک خدمت آن را از نوبت‌دهی حذف می‌کند ولی تاریخچه نوبت‌ها دست‌نخورده می‌ماند.',
  new: {
    title: 'افزودن خدمت',
    save: 'ثبت خدمت',
    saved: 'خدمت ثبت شد.',
    name: 'نام خدمت',
    category: 'دسته‌بندی',
    price: 'مبلغ (تومان)',
    deposit: 'بیعانه (تومان)',
    duration: 'مدت زمان (دقیقه)',
    sessions: 'تعداد جلسات پیش‌فرض',
    interval: 'فاصله بین جلسات (روز)',
    showPrice: 'نمایش مبلغ در سایت',
  },
  edit: {
    title: 'ویرایش خدمت',
    save: 'ذخیره تغییرات',
    saved: 'تغییرات خدمت ذخیره شد.',
    cancel: 'انصراف',
  },
  picture: {
    title: 'تصویر خدمت',
    lead: 'یک تصویر برای این خدمت انتخاب کنید.',
    field: 'تصویر',
    empty: 'تصویری ثبت نشده است.',
    noFile: 'لطفاً ابتدا یک تصویر انتخاب کنید.',
    save: 'ذخیره تصویر',
    cancel: 'انصراف',
  },
  doctors: {
    title: 'پزشکان مجاز',
    lead: 'پزشکانی که می‌توانند این خدمت را انجام دهند.',
    save: 'ذخیره پزشکان',
    saved: 'پزشکان مجاز ذخیره شدند.',
    none: 'هیچ پزشکی در این کلینیک ثبت نشده است.',
  },
  columns: {
    name: 'نام خدمت',
    category: 'دسته‌بندی',
    price: 'مبلغ',
    duration: 'مدت زمان',
    deposit: 'بیعانه',
    doctors: 'پزشکان مجاز',
    status: 'وضعیت',
    actions: 'عملیات',
  },
  actions: {
    activate: 'فعال کردن',
    deactivate: 'غیرفعال کردن',
    deactivateConfirm: 'این خدمت از نوبت‌دهی حذف شود؟ تاریخچه نوبت‌های قبلی دست‌نخورده می‌ماند.',
    deactivateConfirmYes: 'بله، غیرفعال شود',
    doctors: 'پزشکان',
    edit: 'ویرایش',
    picture: 'تصویر',
  },
  empty: 'هنوز خدمتی ثبت نشده است.',
  validation: {
    money: 'مبلغ باید یک عدد صحیح به تومان باشد.',
    count: 'مدت زمان و تعداد جلسات باید عدد صحیح باشند.',
  },
  money: {
    unit: 'تومان',
  },
  errors: {
    sessionExpired: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
    serviceNotFound: 'این خدمت پیدا نشد.',
  },
} as const satisfies Record<string, unknown>
export const STAFF_PAGE = {
  title: 'کارکنان و دسترسی',
  lead: 'نقش و دسترسی‌های هر کاربر، و درخواست‌های مرخصی پزشکان.',
  invite: {
    title: 'دعوت کاربر',
    lead: 'شماره موبایل، نام و نقش کاربر جدید را وارد کنید.',
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    mobile: 'شماره موبایل',
    password: 'رمز عبور اولیه',
    role: 'نقش',
    save: 'دعوت کاربر',
    saved: 'کاربر دعوت شد.',
    cancel: 'انصراف',
  },
  edit: {
    trigger: 'ویرایش',
    title: 'ویرایش کارمند',
    lead: 'نام و نام خانوادگی این کاربر را ویرایش کنید. شماره موبایل قابل تغییر نیست.',
    firstName: 'نام',
    lastName: 'نام خانوادگی',
    save: 'ذخیره تغییرات',
    saved: 'تغییرات ذخیره شد.',
    cancel: 'انصراف',
  },
  password: {
    trigger: 'تغییر رمز',
    title: 'تغییر رمز عبور',
    lead: 'رمز عبور جدید این کاربر را وارد کنید. رمز فعلی نمایش داده نمی‌شود.',
    newPassword: 'رمز عبور جدید',
    confirmPassword: 'تکرار رمز عبور',
    save: 'ذخیره رمز عبور',
    saved: 'رمز عبور تغییر کرد.',
    cancel: 'انصراف',
    mismatch: 'دو رمز وارد شده یکسان نیستند.',
    tooShort: 'رمز عبور باید حداقل ۸ کاراکتر باشد.',
  },
  avatar: {
    trigger: 'عکس کارمند',
    title: 'عکس کارمند',
    lead: 'یک تصویر برای این کارمند انتخاب کنید.',
    field: 'تصویر',
    empty: 'تصویری ثبت نشده است.',
    noFile: 'لطفاً ابتدا یک تصویر انتخاب کنید.',
    save: 'ذخیره تصویر',
    cancel: 'انصراف',
  },
  matrix: {
    title: 'ماتریس دسترسی‌ها',
    lead: 'هر ستون یک نقش و هر ردیف یک دسترسی است. تغییرات بلافاصله اعمال می‌شوند.',
    managerLocked: 'همیشه',
    hint: 'ستون مدیر قفل است و کسی نمی‌تواند دسترسی خودش را تغییر دهد.',
    note: 'تغییرات فقط برای همین کاربر اعمال می‌شوند.',
    countOf: 'از',
    countTotal: 16,
    save: 'ذخیره دسترسی‌ها',
    saved: 'دسترسی‌ها ذخیره شدند.',
  },
  membership: {
    active: 'فعال',
    inactive: 'غیرفعال',
    activate: 'فعال کردن',
    deactivate: 'غیرفعال کردن',
    applyRole: 'اعمال نقش جدید',
    leaveTitle: 'درخواست‌های مرخصی',
    leaveEmpty: 'هیچ درخواست مرخصی‌ای وجود ندارد.',
    approve: 'تأیید',
    reject: 'رد',
    leaveFrom: 'از تاریخ',
    leaveTo: 'تا تاریخ',
    leaveStatus: 'وضعیت',
    leaveApprover: 'تأییدکننده',
  },
  columns: {
    name: 'نام و نام خانوادگی',
    mobile: 'شماره موبایل',
    role: 'نقش',
    status: 'وضعیت',
    permissions: 'دسترسی‌ها',
    actions: 'عملیات',
  },
  empty: 'هنوز کاربری دعوت نشده است.',
  audit: {
    title: 'تاریخچه تغییرات دسترسی',
    empty: 'هیچ تغییری ثبت نشده است.',
    actor: 'انجام‌دهنده',
    action: 'عملیات',
    at: 'زمان',
    detail: 'جزئیات',
  },
  errors: {
    sessionExpired: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
    staffNotFound: 'این کارمند پیدا نشد.',
  },
} as const satisfies Record<string, unknown>
export const PAYMENTS_PAGE = {
  title: 'پرداخت‌های من',
  lead: 'پرداخت‌های شما و بدهی باز شما. هر پرداخت به یک نوبت ثبت شده است.',
  columns: {
    date: 'تاریخ',
    appointment: 'نوبت',
    kind: 'نوع',
    method: 'روش',
    amount: 'مبلغ',
    discount: 'تخفیف',
    note: 'یادداشت',
  },
  summary: {
    charged: 'مبلغ کل',
    discount: 'تخفیف',
    paid: 'پرداختی',
    balance: 'بدهی باز',
    settled: 'هیچ بدهی بازی ندارید.',
  },
  empty: 'هنوز پرداختی ثبت نشده است.',
} as const satisfies Record<string, unknown>


export const DESK_PAGE = {
  title: 'میز کار امروز',

  /** The header's two buttons and the working count's suffix. */
  header: {
    firstFree: 'اولین زمان آزاد',
    book: 'ثبت نوبت',
    /** The suffix of the header's working count, «N کار برای امروز». */
    countSuffix: 'کار برای امروز',
  },

  /** The four KPI cards. */
  kpi: {
    urgent: 'فوری',
    calls: 'تماس امروز',
    appointments: 'نوبت امروز',
    debt: 'مانده حساب باز',
    /** The debt card's subtitle suffix, «N مشتری». */
    debtorsSuffix: 'مشتری',
  },

  /** The task cartable. */
  cartable: {
    title: 'کارهای امروز',
    empty: 'کاری برای امروز ثبت نشده است.',
    footer: 'هر کاری که پیگیری می‌خواهد اینجا جمع می‌شود — لازم نیست چند صفحه را بگردید.',
    priority: {
      urgent: 'فوری',
      today: 'امروز',
    },
    filters: {
      all: 'همه',
      overdue: 'عقب‌افتاده',
      debt: 'بدحی',
      lead: 'لید',
      cycle: 'چرخه درمان',
      call: 'تماس',
      birthday: 'تولد',
    },
    actions: {
      recordResult: 'ثبت نتیجه',
      followDebt: 'پیگیری بدهی',
      sendMessage: 'ارسال پیام',
    },
    descriptions: {
      unrecordedResult: 'نتیجه نوبت {time} ثبت نشده',
      overdueDebts: '{count} بدهی سررسیدشان گذشته',
      debtTotal: 'مجموع {amount}',
    },
  },

  /** The free-slots card. */
  freeSlots: {
    title: 'ساعت‌های خالی امروز',
    empty: 'امروز ساعت خالی نیست.',
    gridAction: 'جدول کامل',
  },
} as const


export const CAMPAIGNS_PAGE = {
  title: `کمپین${ZWNJ}ها`,
  lead: 'ساخت کمپین با کمک دستیار، پیش‌نمایش تعداد مخاطبان، تأیید و فعال‌سازی، و گزارش ارسال‌ها.',
  builder: {
    title: 'کمپین جدید',
    lead: 'متن کوتاهی بنویسید؛ دستیار یک پیشنهاد می‌دهد. می‌توانید آن را ویرایش کنید.',
    /** The assistant's box, which the manager fills before the form is. */
    assistant: {
      title: 'دستیار کمپین',
      lead: 'هدف کمپین را به فارسی بنویسید تا گروه مخاطبان و متن پیشنهاد شوند.',
      placeholder: 'مثلاً: یک کمپین بساز برای همه مشتریانی که تاریخ تولدشان در مهر است',
      interpret: 'پیشنهاد بگیر',
      /** The label of the button that takes a proposal into the builder's fields. */
      apply: 'اعمال پیشنهاد',
    },
    fields: {
      name: 'نام کمپین',
      type: 'نوع کمپین',
      channel: 'کانال ارسال',
      audienceGroup: 'گروه مخاطبان',
      messageText: 'متن پیام',
      scheduleKind: 'زمان‌بندی',
      localDate: 'تاریخ ارسال',
      localTime: 'ساعت ارسال',
      dailyCap: 'سقف ارسال روزانه',
      isRecurring: 'تکرار شونده',
    },
    /** The schedule field's three options, keyed as the enum is. */
    scheduleOptions: {
      ONE_TIME: 'یک‌بار',
      DAILY_AT: 'روزانه در ساعت مشخص',
      MONTHLY_DAY: 'ماهانه در روز مشخص',
    },
       hints: {
      /** The count the preview renders beside the group the manager chose. */
      audienceCount: (n: number) => `${toPersianDigits(n)} مشتری در این گروه`,
      /** The count's loading state, before a number arrives. */
      audienceCountLoading: 'در حال شمارش مخاطبان…',
      /** The `{name}` and `{amount}` placeholders the text may carry. */
      placeholders: 'از {name} برای نام مشتری و {amount} برای مبلغ مانده استفاده کنید.',
      dailyCap: 'خالی یعنی بدون سقف.',
      /** The Jalali date field's placeholder, as the builder's form shows it. */
      datePlaceholder: '۱۴۰۵-۰۷-۰۱',
      /** The time field's own placeholder, which is also the value it carries by default. */
      defaultTime: '09:00',
    },
    validation: {
      /** The date the schedule kinds below a recurring one need and the form did not send. */
      scheduleRequired: 'تاریخ ارسال کمپین الزامی است.',
      /** A daily cap that is not a whole number, which the column cannot store. */
      dailyCap: 'سقف ارسال روزانه باید یک عدد صحیح باشد.',
    },
    actions: {
      create: 'ساخت پیش‌نویس کمپین',
      created: 'پیش‌نویس کمپین ساخته شد.',
      cancel: 'انصراف',
    },
  },
  /** The row's own five states, each the one action a state permits. */
  rowActions: {
    submit: 'ارسال برای تأیید',
    submitted: 'کمپین برای تأیید ارسال شد.',
    approve: 'تأیید',
    approved: 'کمپین تأیید شد و در برنامه ارسال قرار گرفت.',
    activate: 'فعال کردن',
    activated: 'کمپین فعال شد.',
    pause: 'توقف موقت',
    paused: 'کمپین متوقف شد.',
    resume: 'از سرگیری',
    resumed: 'کمپین از سر گرفته شد.',
    /** The gate's own sentence, when the approver is the creator. */
    cannotApproveOwn: 'تأیید کمپین باید توسط شخص دیگری غیر از سازنده آن انجام شود.',
  },
  /** The results table's own columns and counts. */
  results: {
    title: 'گزارش کمپین‌ها',
    columns: {
      name: 'نام کمپین',
      type: 'نوع',
      audience: 'گروه مخاطبان',
      status: 'وضعیت',
      schedule: 'زمان‌بندی',
      sent: 'ارسال شده',
      suppressed: 'متوقف شده',
      appointments: 'نوبت‌های ناشی از کمپین',
      createdAt: 'تاریخ ساخت',
      actions: 'عملیات',
    },
    /** The two counts a row carries, as one line each. */
    counts: {
      none: 'بدون ارسال',
      one: 'یک ارسال',
      many: (n: number) => `${toPersianDigits(n)} ارسال`,
    },
    empty: 'هنوز کمپینی ساخته نشده است.',
  },
} as const satisfies Record<string, unknown>
export const ADMIN_INSTALLMENTS = {
  confirmRemoval: 'آیا از حذف این قسط مطمئن هستید؟',
  removeRow: 'حذف قسط',
  recordFollow: 'ثبت پیگیری',
  debtTotal: 'مبلغ کل بدهی',
  fallbackCustomer: 'مشتری',
  percentSign: '٪',
  filterInstallment: 'قسط',
  filterCheque: 'چک',
  clearFilters: 'پاک کردن فیلترها',
  applyFilters: 'اعمال فیلترها',
  title: 'اقساط و چک‌ها',
  heading: 'اقساط و چک‌ها',
  subtitle: 'مدیریت سررسید پرداخت‌های آینده',
  alert: 'اقساط و چک‌هایی که تا یک روز پس از سررسید دریافت نشوند، به صورت خودکار به بخش بدهکاری‌ها منتقل می‌شوند.',
  kpi: {
    dueToday: 'سررسید امروز',
    dueTomorrow: 'سررسید فردا',
    next7Days: '۷ روز آینده',
    totalUpcoming: 'مجموع سررسیدهای پیش‌رو',
  },
  searchLabel: 'جستجو',
  searchPlaceholder: 'نام مشتری، شماره تماس...',
  allDoctors: 'همه پزشکان',
  filterAll: 'همه',
  filterToday: 'امروز',
  filterTomorrow: 'فردا',
  filterThisWeek: 'این هفته',
  filterThisMonth: 'این ماه',
  filterNextMonths: 'ماه‌های آتی',
  filterCustom: 'بازه دلخواه',
  filters: {
    today: 'امروز',
    tomorrow: 'فردا',
    past: 'گذشته',
  },
  daysRemainingSuffix: 'روز آینده',
  table: {
    empty: 'هیچ قسطی در این بازه یافت نشد.',
    title: 'لیست سررسیدها',
    countSuffix: 'مورد',
    columns: {
      customer: 'مشتری',
      doctor: 'پزشک',
      service: 'خدمت',
      dueDate: 'سررسید',
      daysRemaining: 'مانده تا سررسید',
      amount: 'مبلغ',
      stage: 'مرحله پرداخت',
      progress: 'پیشرفت کل پرداخت',
      action: 'عملیات',
    },
    payButton: 'ثبت پرداخت',
    collectButton: 'ثبت وصول',
    moreOptions: 'گزینه‌های بیشتر',
    progressOf: 'از این پرداخت:',
    paidPercent: 'پس از این پرداخت:',
    installmentPrefix: 'قسط',
    chequePrefix: 'چک',
    of: 'از',
    million: 'میلیون', // 👈 این دقیقاً باید داخل table باشه
  },
  form: {
    title: 'برنامه‌ریزی قسط جدید',
    appointmentId: 'شناسه نوبت',
    totalAmount: 'مبلغ کل (ریال)',
    count: 'تعداد اقساط',
    firstDueAt: 'تاریخ اولین سررسید',
    note: 'یادداشت (اختیاری)',
    submit: 'ثبت برنامه اقساط',
    error: 'خطایی رخ داد. دوباره تلاش کنید.',
    invalidData: 'اطلاعات وارد شده معتبر نیست.',
  },
  payment: {
    title: 'ثبت پرداخت قسط',
    amount: 'مبلغ پرداختی *',
    method: 'روش پرداخت *',
    cash: 'نقدی',
    pos: 'کارت‌خوان',
    cardToCard: 'کارت به کارت',
    online: 'درگاه آنلاین',
    trackingNumber: 'شماره پیگیری / شماره چک',
    trackingPlaceholder: 'مثلاً ۱۲۳۴۵۶',
    receiveDate: 'تاریخ دریافت',
    receiveTime: 'ساعت',
    note: 'توضیحات (اختیاری)',
    notePlaceholder: 'توضیحات پرداخت...',
    submit: 'ثبت پرداخت',
    amountDue: 'مبلغ قسط:',
    toman: 'تومان',
    cancel: 'انصراف',
    saving: 'در حال ثبت...',
  },
} as const
export const ADMIN_FINANCIAL_REPORTS = {
  title: 'گزارش مالی',
  heading: 'گزارش‌های مالی کلینیک',
  subtitle: 'خلاصه‌ای از درآمد و تخفیف‌های ثبت شده.',
  alert: 'پیگیری و ثبت پرداخت توسط منشی انجام می‌شود؛ این صفحه فقط جهت مشاهده گزارش است.',
  kpi: {
    weekDue: 'سررسیدهای این هفته',
    activeDebtors: 'بدهکاران فعال',
    followedToday: 'پیگیری‌شده امروز',
    awaitingResult: 'در انتظار نتیجه',
  },
  /** 👈 نوارِ خلاصه‌ی درآمدِ ماهِ جاری — `financialSummary` روی بازه‌ی ماهِ جلالی. */
  income: {
    title: 'درآمد این ماه',
    gross: 'درآمد ناخالص',
    discounts: 'تخفیف‌ها',
    refunds: 'برگشت‌ها',
    net: 'درآمد خالص',
    paymentCountSuffix: ' تراکنش',
    toman: 'تومان',
    byMethod: 'به تفکیک روش پرداخت',
    empty: 'این ماه هنوز پرداختی ثبت نشده است.',
  },
  units: { person: 'نفر' },
  searchLabel: 'جستجو',
  searchPlaceholder: 'نام بیمار یا خدمت...',
  doctorLabel: 'پزشک',
  allDoctors: 'همه پزشکان',
  statusLabel: 'وضعیت',
  filters: {
    all: 'همه موارد',
    past: 'گذشته',
    awaiting: 'در انتظار نتیجه',
    due: 'در انتظار سررسید',
  },
  clearFilters: 'پاک کردن فیلترها',
  applyFilters: 'اعمال فیلترها',
  table: {
    title: 'فهرست پیگیری‌ها',
    countSuffix: 'مورد',
    empty: 'هیچ موردی با این فیلترها یافت نشد.',
    details: 'جزئیات',
    columns: {
      customer: 'بیمار',
      service: 'خدمت',
      doctor: 'پزشک',
      dueDate: 'سررسید',
      amount: 'مبلغ',
      status: 'وضعیت',
      follower: 'مسئول پیگیری',
      lastAction: 'آخرین اقدام',
      result: 'نتیجه',
      nextFollowUp: 'پیگیری بعدی',
      action: 'جزئیات',
    },
  },
} as const
