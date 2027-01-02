'use client'
import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { savePlan } from './plan-actions'
import { createBookingAction, reverseSession } from '../_appointments/actions'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { Field } from '@/core/components/form'
import type { Panel } from '../_shell/navigation'
import type { SessionPlan } from '@/modules/cycles/lib/session-plan'
import { addLocalDays, asLocalDate, formatMoney } from '@/core/localization'
import { useTransition, useState } from 'react'
import { APPOINTMENT_STATUS_LABELS } from '@/modules/appointments'
import { toPersianDigits as fa } from '@/core/localization'
import { ui } from './catalog'

type Course = {
  area: string
  credit: string
  customerId: string
  doctorId: string
  serviceId: string
  profile: string
  interval: number
  statusLabel: string
  open: boolean
  base: string
  plan: Record<string, SessionPlan>
  id: string
  name: string
  service: string
  doctor: string
  done: number
  total: number
  due: string
  follow: boolean
}
type Visit = {
  reversible: boolean
  serviceOutcome?: string | null
  id: string
  amount: string
  cycleId: string | null
  doctor: string
  localDate: string
  localTime: string
  status: string
}
type Access = {
  mayReverse: boolean
  panel: Panel
  mayBook: boolean
  mayEdit: boolean
  mayPrice: boolean
}
export function CycleList({
  rows,
  visits,
  ...access
}: { rows: Course[]; visits: Visit[] } & Access) {
  const [search, setSearch] = useState(''),
    [due, setDue] = useState(false),
    [selected, pick] = useState('')
  const filtered = rows.filter(
    (r) => (!due || r.follow) && [r.name, r.service, r.doctor].join(' ').includes(search.trim()),
  )
  const row = filtered.find((r) => r.id === selected) ?? filtered[0]
  const history = visits.filter((v) => v.cycleId === row?.id)
  return (
    <div className="grid min-w-0 gap-4 v26-course-grid">
      <section className="v26-box grid content-start gap-3">
        <h2>{ui.cycles}</h2>
        <input
          type="search"
          className="v26-control w-full"
          placeholder={panelCopy.cycleQuery}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <nav className="v26-tabs">
          <button aria-pressed={!due} onClick={() => setDue(false)}>
            {panelCopy.allWithCount}
            {fa(rows.length)})
          </button>
          <button aria-pressed={due} onClick={() => setDue(true)}>
            {panelCopy.contactNeeded}
            {fa(rows.filter((r) => r.follow).length)})
          </button>
        </nav>
        <div className="max-h-[480px] overflow-auto">
          {filtered.map((r) => (
            <button
              key={r.id}
              onClick={() => pick(r.id)}
              aria-pressed={row === r}
              className="block w-full rounded-lg border-b border-line p-3 text-start hover:bg-surface-sunken aria-pressed:bg-brand-50 aria-pressed:text-brand"
            >
              <b>{r.name}</b>
              <span className="float-end">
                {fa(r.done)} / {fa(r.total)}
              </span>
              <p>{r.service}</p>
              <small>
                {r.doctor} · {r.statusLabel} {r.open && fa(r.due)}
              </small>
            </button>
          ))}
        </div>
      </section>
      <section className="v26-box min-w-0">
        {!row ? (
          panelCopy.emptyCourse
        ) : (
          <>
            <h2>
              {row.name} · {row.service}
            </h2>
            <p className="my-3">
              {row.doctor} · {fa(row.interval)} روز ·{' '}
              {row.open ? (
                <>
                  {ui.nextDue} {fa(row.due)}
                </>
              ) : (
                row.statusLabel
              )}{' '}
              {row.profile && (
                <a className="v26-secondary" href={row.profile}>
                  مشاهده پرونده
                </a>
              )}
            </p>
            <div className="flex justify-between">
              <b>{ui.progress}</b>
              <span>
                {fa(row.done)} {panelCopy.of} {fa(row.total)} {panelCopy.sessionLabel}
              </span>
            </div>
            <div className="flex flex-wrap justify-between text-sm">
              {row.area && <span>ناحیه · {row.area}</span>}
              {row.credit && <span>اعتبار باقی‌مانده · {row.credit}</span>}
            </div>
            <progress className="mb-5 w-full accent-brand" max={row.total || 1} value={row.done} />
            <div className="overflow-auto">
              <table className="v26-table">
                <thead>
                  <tr>
                    {[
                      panelCopy.sessionLabel,
                      panelCopy.dates,
                      panelCopy.time,
                      panelCopy.doctor,
                      panelCopy.attendance,
                      panelCopy.stage,
                      'مبلغ جلسه',
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.map((v, i) => (
                    <tr key={v.id}>
                      <td>{fa(i + 1)}</td>
                      <td>{fa(v.localDate)}</td>
                      <td>{fa(v.localTime)}</td>
                      <td>{v.doctor}</td>
                      <td>
                        {v.serviceOutcome === 'NOT_DONE' ||
                        ['COMPLETED', 'ARRIVED'].includes(v.status)
                          ? panelCopy.presentLabel
                          : v.status === 'NO_SHOW'
                            ? panelCopy.absentLabel
                            : '—'}
                      </td>
                      <td>
                        {v.serviceOutcome === 'NOT_DONE'
                          ? 'انجام نشد'
                          : (APPOINTMENT_STATUS_LABELS[
                              v.status as keyof typeof APPOINTMENT_STATUS_LABELS
                            ] ?? v.status)}
                      </td>
                      <td>
                        {v.amount || '—'}
                        {access.mayReverse && v.reversible && <Reopen id={v.id} />}
                      </td>
                    </tr>
                  ))}
                  {!history.length && (
                    <tr>
                      <td colSpan={7}>{panelCopy.noVisit}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {row.open && (
              <SessionEditor
                key={row.id + row.done + JSON.stringify(row.plan) + history.length}
                row={row}
                access={access}
                reserved={history.some((v) =>
                  ['BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED', 'RESULT_NOT_RECORDED'].includes(
                    v.status,
                  ),
                )}
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}

function SessionEditor({
  row,
  access,
  reserved,
}: {
  row: Course
  access: Access
  reserved: boolean
}) {
  const [pending, start] = useTransition()
  const [message, notify] = useState('')
  const first = row.done + 1
  const [index, choose] = useState(first + (reserved ? 1 : 0))
  const initial = (n: number): SessionPlan =>
    row.plan[n] ?? {
      date: row.due === '—' ? '' : addLocalDays(asLocalDate(row.due), (n - first) * row.interval),
      time: '09:00',
      price: '',
    }
  const [data, change] = useState(() => initial(index))
  if (index > row.total) return null
  return (
    <section className="mt-4 grid gap-3">
      <h3 className="font-bold">برنامه جلسات باقی‌مانده</h3>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: row.total - first + 1 }, (_, i) => first + i).map((n) => (
          <button
            className={index === n ? 'v26-primary' : 'v26-secondary'}
            disabled={pending || (reserved && n === first)}
            key={n}
            onClick={() => {
              choose(n)
              change(initial(n))
              notify('')
            }}
          >
            جلسه {fa(n)} · {reserved && n === first ? 'رزرو شده' : fa(initial(n).date)}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="تاریخ پیشنهادی">
          <JalaliDatePicker value={data.date} onChange={(date) => change({ ...data, date })} />
        </Field>
        <label>
          ساعت
          <input
            type="time"
            className="v26-control w-full"
            value={data.time}
            onChange={(e) => change({ ...data, time: e.target.value })}
          />
        </label>
        <Field label="مهلت رزرو">
          <JalaliDatePicker
            value={data.deadline ?? ''}
            onChange={(deadline) => change({ ...data, deadline })}
          />
        </Field>
        <label>
          یادآوری چند روز قبل
          <input
            type="number"
            min={0}
            max={90}
            className="v26-control w-full"
            value={data.reminderDays ?? 3}
            onChange={(e) => change({ ...data, reminderDays: Number(e.target.value) })}
          />
        </label>
        {access.mayPrice ? (
          <label>
            مبلغ جلسه (تومان)
            <input
              className="v26-control w-full"
              inputMode="numeric"
              placeholder={row.base}
              value={data.price}
              onChange={(e) => change({ ...data, price: e.target.value })}
            />
          </label>
        ) : (
          row.base && <span>{data.price ? formatMoney(BigInt(data.price) * 10n) : row.base}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {access.mayEdit && (
          <button
            disabled={pending}
            className="v26-secondary"
            onClick={() =>
              start(async () => notify((await savePlan(row.id, index, data)) || 'برنامه ذخیره شد.'))
            }
          >
            ذخیره برنامه
          </button>
        )}
        {access.mayBook && index === first && !reserved && (
          <button
            disabled={pending || data.price !== initial(index).price}
            className="v26-primary"
            onClick={() =>
              start(async () => {
                const result = await createBookingAction(access.panel, {
                  customerId: row.customerId,
                  doctorId: row.doctorId,
                  serviceId: row.serviceId,
                  cycleId: row.id,
                  localDate: data.date,
                  localTime: data.time,
                })
                notify(result.ok ? 'جلسه رزرو شد.' : result.message)
              })
            }
          >
            رزرو جلسه بعدی
          </button>
        )}
        {data.price !== initial(index).price && (
          <small>برای اعمال مبلغ، ابتدا برنامه را ذخیره کنید.</small>
        )}
      </div>
      <p role="status">{message}</p>
    </section>
  )
}

function Reopen({ id }: { id: string }) {
  const [pending, start] = useTransition()
  const [reason, set] = useState('')
  const [message, show] = useState('')
  return (
    <details>
      <summary className="v26-link cursor-pointer">بازگردانی جلسه</summary>
      <input
        className="v26-control"
        placeholder="علت بازگردانی"
        value={reason}
        onChange={(e) => set(e.target.value)}
      />
      <button
        disabled={pending || !reason.trim()}
        className="v26-secondary"
        onClick={() => start(async () => show(await reverseSession(id, reason)))}
      >
        تأیید برگشت مصرف و نتیجه
      </button>
      <p role="status">{message}</p>
    </details>
  )
}
