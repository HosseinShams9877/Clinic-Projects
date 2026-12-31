import {
  copy,
  kinds,
  labels,
  ledgerText as t,
  type Area,
  type Row,
} from '@/app/_operations/catalog'
import type { IconName } from '@/core/components/icons'
import { addLocalDays, asLocalDate } from '@/core/localization'

export const board = {
  expiryHint:'تا ۶۰ روز آینده', articleType:'مقاله',
  search: 'جست‌وجو',
  stockSearch: 'نام کالا، کد یا سری ساخت',
  patientSearch: 'نام مراجع یا شماره سند',
  partySearch: 'طرف حساب یا شماره سند',
  all: 'همه',
  details: 'مشاهده جزئیات',
  itemDetails: 'پرونده کالا',
  related: 'رکوردهای مرتبط',
  back: 'بازگشت به فهرست',
  amountDue: 'جمع مانده این فهرست',
  invoiceAmount: 'مبلغ سند / قسط',
  consumingStock: 'موجودی قابل مصرف',
  nextExpiry: 'نزدیک‌ترین انقضا',
  reservationWindow: 'بازه رزرو',
  range: 'بازه',
  coveredItems: 'اقلام تحت پوشش',
  purchaseUnit: 'واحد خرید',
  materialUnit: 'واحد مصرف',
  materials: 'مواد اولیه',
  warehouses: 'انبارها',
  definitions: 'تعاریف پایه',
  allDates: 'همه سررسیدها',
  dateFilter: 'بازه تاریخ',
  selectDay: 'تاریخ',
  dayExample: '۱۴۰۵-۰۱-۰۱',
  listSeparator: '، ',
  allDays: 'همه روزها',
  today: 'امروز',
  week: '۷ روز آینده',
  month: 'این ماه',
  monthRange: 'این ماه',
  upcoming: 'در انتظار پرداخت',
  late: 'معوق‌شده',
  paid: 'تسویه‌شده',
  openingBalance: 'مانده کل',
  currentMonthPayments: 'تسویه اسناد در این ماه',
  pendingRecipients: 'مخاطبان در انتظار',
  suppressed: 'متوقف‌شده',
  blocked: 'بازه مسدود',
  contactDone: 'پیگیری‌شده',
  incidents: 'اختلال ثبت‌شده',
  users: 'کارکنان',
  delay: 'تأخیر',
  absentLeave: 'غیبت / مرخصی',
  salaryShare: 'سهم همکاری',
  payableTotal: 'جمع قابل پرداخت',
  sessionsRecorded: 'جلسات دارای سند',
  article: 'مقالات',
  overview: 'میزکار سایت',
  pages: 'صفحات و بخش‌ها',
  latest: 'آخرین محتوا',
  publicSite: 'مشاهده سایت',
  layoutSettings: 'چیدمان و انتشار',
  records: 'رکوردها',
  recentChanges: 'آخرین تغییرات',
  previewSite: 'پیش‌نمایش محتوای منتشرشده',
  workChart: 'کارکرد ماهانه کارکنان',
  minutes: 'دقیقه',
  noPublication: 'محتوای منتشرشده‌ای برای پیش‌نمایش وجود ندارد.',
  stockLots: 'بچ‌های کالا',
  stockBook: 'سوابق گردش کالا',
  noRelated: 'رکورد مرتبطی ثبت نشده است.',
  dispatch: 'صف ارسال',
  bookingCounts: 'رزرو شده',
  invited: 'دعوت شده',
  quantities: 'مبلغ و مانده',
  claimDocuments: 'اسناد دریافتنی',
  billDocuments: 'اسناد پرداختنی',
  baseFields: 'نوع تعریف',
  values: 'عنوان تعریف',
  provider: 'پزشک',
  patient: 'مراجع',
  receipts: 'تسویه‌ها',
  capacity: 'برنامه و ظرفیت',
  recentlyPublished: 'محتوای منتشرشده',
  collectionList: 'فهرست مطالبات',
  collectionHistory: 'تاریخچه پیگیری',
  nextFollow: 'پیگیری بعدی',
  dueDate: 'تاریخ سررسید',
  noFollow: 'بدون پیگیری',
  todayFollow: 'پیگیری امروز',
  filterApply: 'اعمال فیلترها',
  minAmount: 'حداقل مانده (تومان)',
  maxAmount: 'حداکثر مانده (تومان)',
  pastDue: 'سررسید گذشته',
  paymentKind: 'نوع بدهی',
  collectionWaiting: 'در انتظار سررسید',
  collectionWindow: 'قدمت سررسید',
  collectionDate: 'تاریخ پیگیری',
  buckets: {
    OVER_30_DAYS: 'بیش از ۳۰ روز',
    OVER_7_DAYS: 'یک تا هفت روز',
    PAST_DUE: 'معوق',
    DUE_SOON: 'نزدیک سررسید',
  },
  reportSummary: 'خلاصه مالی',
  cashReport: 'دریافت و برگشت',
  debtReport: 'ریز مطالبات',
  byPaymentMethod: 'تفکیک روش دریافت',
  method: 'روش پرداخت',
  reportMonth: 'ماه گزارش',
  reservationSummary: 'خلاصه دعوت',
  chooseSlot: 'انتخاب تاریخ و ساعت',
  bookingReview: 'تأیید رزرو',
} as const

export type Column = { key: string; label?: string; secondary?: readonly string[] }
type View = {
  id: string
  title: string
  kind: string
  columns: Column[]
  filters: string[]
  create?: string
  date?: string
}
const columns = (...items: (string | Column)[]) =>
  items.map((item) => (typeof item === 'string' ? { key: item } : item))
const view = (
  id: string,
  title: string,
  items: Column[],
  filters: string[] = [],
  extra: Partial<Pick<View, 'kind' | 'create' | 'date'>> = {},
): View => ({ id, title, kind: id, columns: items, filters, ...extra })
const accountingColumns = columns(
  { key: 'party', secondary: ['document'] },
  'title',
  { key: 'amount', label: board.invoiceAmount, secondary: ['documentAmount'] },
  'remainingAmount',
  { key: 'due', label: board.dueDate },
  'method',
  'status',
)
function accounts(kind: 'claim' | 'bill', related: 'appointmentDebt' | 'purchaseDebt'): View[] {
  return [
    view('part', 'سررسیدها', accountingColumns, ['partyType', 'doctor', 'method', 'financeClass'], {
      date: 'due',
    }),
    view(
      kind,
      kind === 'claim' ? board.claimDocuments : board.billDocuments,
      accountingColumns,
      ['financeClass', 'status'],
      { date: 'due' },
    ),
    view(
      'settlement',
      board.receipts,
      columns('party', 'document', 'day', 'amount', 'method', 'status'),
      ['method', 'status'],
      { date: 'day' },
    ),
    view(
      related,
      kinds[related]!,
      columns('party', 'doctor', 'day', 'amount', 'paid', 'remainingAmount', 'note'),
      ['doctor'],
      { date: 'day' },
    ),
  ]
}

export const presentation: Record<
  Area,
  { heading?: string; description: string; icon: IconName; primary?: string; views: View[] }
> = {
  inventory: {
    heading: 'انبار',
    description: 'موجودی و گردش کالا',
    icon: 'services',
    primary: 'receipt',
    views: [
      view(
        'item',
        'موجودی کالا',
        columns(
          { key: 'name', label: 'نام کالا', secondary: ['category', 'code'] },
          { key: 'quantity', label: board.consumingStock },
          'unit',
          'minimum',
          { key: 'expiry', label: board.nextExpiry },
          'cost',
          'status',
        ),
        ['category', 'status'],
      ),
      view(
        'batch',
        'بچ‌ها و انقضا',
        columns(
          { key: 'title', secondary: ['lot'] },
          'warehouse',
          'quantity',
          'expiry',
          'cost',
          'status',
        ),
        ['warehouse', 'status'],
        { date: 'expiry' },
      ),
      view(
        'receipt',
        'ورود کالا',
        columns('invoice', 'supplier', 'warehouse', 'item', 'day', 'count', 'total', 'status'),
        ['supplier', 'warehouse', 'status'],
        { date: 'day' },
      ),
      view(
        'move',
        'گزارش گردش',
        columns(
          'item',
          'batch',
          'movement',
          'day',
          'quantity',
          'before',
          'after',
          'warehouse',
          'destination',
          'reason',
        ),
        ['movement', 'warehouse'],
        { create: 'move', date: 'day' },
      ),
      view(
        'template',
        'الگوی مصرف خدمات',
        columns('service', 'item', 'quantity', 'note'),
        ['service'],
        { create: 'template' },
      ),
      view(
        'consume',
        'مصرف جلسات',
        columns('day', 'service', 'doctor', 'item', 'batch', 'quantity', 'total', 'note'),
        ['service', 'doctor'],
        { create: 'consume', date: 'day' },
      ),
      view(
        'costReport',
        'بهای مصرف',
        columns('day', 'doctor', 'service', 'item', 'expected', 'actual', 'variance', 'total'),
        ['doctor', 'service'],
        { date: 'day' },
      ),
    ],
  },
  suppliers: {
    heading: 'تأمین‌کنندگان و مواد اولیه',
    description: 'اقلام، فروشندگان و تعاریف استفاده‌شده در انبار',
    icon: 'staff',
    primary: 'supplier',
    views: [
      view(
        'supplier',
        'تأمین‌کنندگان',
        columns(
          { key: 'name', label: 'تأمین‌کننده', secondary: ['address'] },
          {key:'mobile',label:'تماس'},
          { key: 'itemCount', label: board.coveredItems },
        ),
        ['enabled'],
      ),
      view(
        'material',
        board.materials,
        columns(
          { key: 'name', label: board.materials },
          'code',
          'category',
          'unit',
          { key: 'pack', label: board.purchaseUnit, secondary: ['factor'] },
          'supplierNames',
          'enabled',
        ),
        ['category', 'enabled'],
      ),
      view('warehouse', board.warehouses, columns('warehouse', 'itemCount', 'recordCount'), []),
      view(
        'definition',
        board.definitions,
        columns(
          { key: 'definitionType', label: board.baseFields },
          { key: 'name', label: board.values },
          'itemCount',
        ),
        ['definitionType'],
      ),
      view(
        'payment',
        'پرداخت فروشنده',
        columns('supplier', 'day', 'amount', 'note'),
        ['supplier'],
        { create: 'payment', date: 'day' },
      ),
    ],
  },
  attendance: {
    heading:'حضور و غیاب کارکنان', description: 'ثبت روزانه تردد و برنامه کاری',
    icon: 'clock',
    primary: 'attendance',
    views: [
      view(
        'shift',
        'حضور روزانه',
        columns(
          {key:'person',label:'کارمند'},
          { key: 'workWindow', label: 'شیفت برنامه‌ریزی‌شده' },
          'entry','exit',{key:'work',label:'کارکرد خالص'},{key:'difference',label:'کسری / اضافه'},
          'status',
        ),
        ['person', 'status'],
        { date: 'day' },
      ),
      view(
        'monthly',
        'گزارش ماهانه',
        columns('person', 'month', 'days', 'work', 'late', 'early', 'extra', 'absent'),
        ['person', 'month'],
      ),
      view(
        'schedule',
        'برنامه کاری کارکنان',
        columns(
          'person',
          'day',
          'until',
          { key: 'workWindow', label: 'ساعات کاری' },
          'grace',
          'note',
        ),
        ['person'],
        { kind: 'shift', create: 'shift', date: 'day' },
      ),
      view(
        'attendance',
        'جزئیات ثبت‌ها',
        columns(
          'person',
          'day',
          'entry',
          'exit',
          'pause',
          'work',
          'status',
          'statusRecord',
          'note',
        ),
        ['person', 'status', 'statusRecord'],
        { date: 'day' },
      ),
      view('lock', 'بستن ماه', columns('month', 'actor', 'stamp'), [], { create: 'lock' }),
    ],
  },
  disruptions: {
    heading: 'اطلاع‌رسانی اختلالات',
    description: 'مدیریت نوبت‌های متاثر و پیگیری تماس',
    icon: 'alert',
    primary: 'incident',
    views: [
      view(
        'incident',
        'سوابق اطلاع‌رسانی',
        columns(
          { key: 'title', label: 'اختلال / تاریخ', secondary: ['type', 'day'] },
          { key: 'workWindow', label: board.range },
          {key:'audience',label:'گیرندگان'},
          {key:'contacted',label:'پیگیری'},
          {key:'status',label:'وضعیت رزرو'},
        ),
        ['type', 'status'],
        { date: 'day' },
      ),
      view(
        'recipient',
        'گیرندگان و پیگیری',
        columns('recipient', 'source', 'day', 'status', 'result', 'provider', 'error', 'note'),
        ['status', 'result'],
        { date: 'day' },
      ),
    ],
  },
  calls: {
    heading: 'فراخوان نوبت‌دهی',
    description: 'مدیریت دوره‌های مراجعه و دعوت اختصاصی',
    icon: 'phone',
    primary: 'call',
    views: [
      view(
        'call',
        'همه فراخوان‌ها',
        columns(
          { key: 'title', label: 'عنوان فراخوان / خدمت', secondary: ['service', 'type'] },
          { key: 'workWindow', label: board.reservationWindow },
          'audience',
          'invited',
          'reserved',
          'status',
        ),
        ['type', 'status', 'doctor'],
      ),
      view(
        'recipient',
        'مخاطبان',
        columns(
          { key: 'recipient', secondary: ['source'] },
          'priority',
          'status',
          'result',
          'day',
          'time',
          'note',
        ),
        ['status', 'result'],
      ),
      view(
        'queue',
        board.dispatch,
        columns('source', 'recipient', 'sendAt', 'status', 'provider', 'error'),
        ['status'],
        { kind: 'recipient' },
      ),
      view(
        'capacity',
        board.capacity,
        columns(
          { key: 'title', secondary: ['service'] },
          'day',
          'until',
          'start',
          'end',
          'capacity',
          'reserved',
          'resource',
          'status',
        ),
        ['doctor', 'resource'],
        { kind: 'call', date: 'day' },
      ),
      view(
        'enrollment',
        'دوره‌ها و بسته لیزر',
        columns('program', 'area', 'settlement', 'enabled', 'note'),
        ['settlement', 'enabled'],
        { create: 'enrollment' },
      ),
    ],
  },
  resources: {
    description: 'تعریف منابع و کنترل ظرفیت در بازه‌های رزرو',
    icon: 'clinic',
    primary: 'resource',
    views: [
      view(
        'resource',
        'دستگاه‌ها و اتاق‌ها',
        columns('name', 'type', 'capacity', 'enabled', 'note'),
        ['type', 'enabled'],
      ),
      view(
        'allocation',
        'برنامه و ظرفیت',
        columns(
          'resource',
          'day',
          { key: 'workWindow', label: 'ساعت رزرو' },
          'units',
          'doctor',
          'status',
          'note',
        ),
        ['resource', 'doctor', 'status'],
        { create: 'allocation', date: 'day' },
      ),
    ],
  },
  cms: {
    description: 'مدیریت صفحات، مقالات، خدمات و محتوای عمومی وب‌سایت کلینیک',
    icon: 'image',
    primary: 'content',
    views: [
      view(
        'overview',
        board.overview,
        columns({ key: 'title', secondary: ['type'] }, 'page', 'status', 'stamp'),
        ['page', 'status'],
        { kind: 'content' },
      ),
      view(
        'content',
        board.pages,
        columns('title', 'page', 'type', 'position', 'status', 'stamp'),
        ['page', 'type', 'status'],
      ),
      view(
        'article',
        board.article,
        columns('title', 'slug', 'status', 'date', 'stamp'),
        ['status'],
        { kind: 'content' },
      ),
      view('live', board.recentlyPublished, columns('title', 'page', 'type', 'position', 'stamp'), [
        'page',
        'type',
      ]),
      view('layout', 'چیدمان صفحه اصلی', columns('heroOrder', 'visible', 'stamp'), []),
      view('policy', 'اختیار انتشار', columns('enabled', 'actor', 'stamp'), [], {
        create: 'policy',
      }),
      view('history', 'تاریخچه نسخه‌ها', columns('title', 'page', 'type', 'status', 'stamp'), [
        'page',
        'type',
      ]),
    ],
  },
  receivables: {
    description: 'مدیریت مطالبات و پیگیری دریافت‌ها',
    icon: 'invoice',
    primary: 'claim',
    views: accounts('claim', 'appointmentDebt'),
  },
  payables: {
    description: 'مدیریت بدهی‌ها و سررسید پرداخت‌ها',
    icon: 'invoice',
    primary: 'bill',
    views: accounts('bill', 'purchaseDebt'),
  },
  expenses: {
    heading: 'هزینه‌ها',
    description: 'مدیریت حقوق، هزینه‌های عمومی و مصرف مواد',
    icon: 'invoice',
    views: [
      view(
        'salary',
        'حقوق و درصد همکاری',
        columns('personName', 'fixed', 'share', 'total', 'status', 'note'),
        ['personName', 'status'],
        { create: 'salary' },
      ),
      view(
        'expense',
        'هزینه‌های عمومی',
        columns('title', 'day', 'party', 'category', 'amount', 'paid', 'remainingAmount', 'status'),
        ['category', 'status'],
        { create: 'expense', date: 'day' },
      ),
      view(
        'materials',
        'هزینه مواد اولیه',
        columns('day', 'doctor', 'service', 'item', 'quantity', 'total'),
        ['doctor', 'service'],
        { date: 'day' },
      ),
    ],
  },
  costs: {
    description: 'خلاصه درآمد، هزینه و سود دوره',
    icon: 'reports',
    views: [
      view(
        'profit',
        'خلاصه مالی',
        columns('month', 'income', 'materialCost', 'salaryCost', 'otherCost', 'profit', 'estimate'),
        [],
      ),
      view(
        'doctorProfit',
        'تفکیک پزشکان',
        columns('doctor', 'income', 'materialCost', 'salaryCost', 'profit', 'estimate'),
        ['doctor'],
      ),
      view(
        'materials',
        'ریز مصرف مواد',
        columns('day', 'doctor', 'service', 'item', 'quantity', 'total'),
        ['doctor', 'service'],
        { date: 'day' },
      ),
    ],
  },
}

export const columnLabels: Record<string, string> = {
  ...labels,
  ...kinds,
  documentAmount: 'مبلغ سند',
  due: board.dueDate,
  statusRecord: copy.validation,
  audience: copy.recipients,
  reserved: board.bookingCounts,
  invited: board.invited,
  workWindow: board.range,
  contacted: board.contactDone,
  sendAt: 'زمان ارسال',
  personName: labels.person!,
  itemCount: board.coveredItems,
  recordCount: board.records,
  supplierNames: 'تأمین‌کنندگان',
  definitionType: board.baseFields,
  financeClass: 'نوع سند',
  partyType: 'نوع طرف حساب',
  monthly: copy.monthly,
  days: copy.days,
  absent: copy.absence,
}

export type Entry = Row & { actions: string[] }
export const ledgerStates = [
  { id: 'pending', label: board.upcoming },
  { id: 'late', label: board.late },
  { id: 'paid', label: board.paid },
  { id: 'all', label: board.all },
] as const

export function matchesLedgerState(
  row: Row,
  state: (typeof ledgerStates)[number]['id'],
  today: string,
) {
  if (state === 'all') return true
  const { status, due } = row.data
  if (status === t.cancelled || status === t.rescheduled) return false
  if (state === 'paid') return status === t.done
  if (status === t.done) return false
  return state === 'late' ? Boolean(due && due < today) : Boolean(!due || due >= today)
}
export function insideRange(value: string | undefined, range: string, today: string) {
  if (!range) return true
  if (!value) return false
  const day = value.slice(0, 10)
  if (range === 'today') return day === today
  if (range === 'week') return day >= today && day <= addLocalDays(asLocalDate(today), 6)
  if (range === 'month') return day.slice(0, 7) === today.slice(0, 7)
  return day === range
}

export function inView(row: Row, id: string, kind: string) {
  if (row.kind !== kind) return false
  if (id === 'article') return row.data.type === 'مقاله'
  if (id === 'content') return row.data.type !== 'مقاله'
  if (id === 'queue') return Boolean(row.data.sendAt)
  return true
}
