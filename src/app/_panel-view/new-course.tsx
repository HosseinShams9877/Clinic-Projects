'use client'
import { useState, useTransition } from 'react'
import { Field } from '@/core/components/form'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { newCourse } from './plan-actions'
type Option = { serviceId: string; doctorId: string; label: string; total: number; days: number }
export function NewCourse({
  customerId,
  options,
  collect,
}: {
  collect: boolean
  customerId: string
  options: Option[]
}) {
  const [index, choose] = useState(0)
  const [date, setDate] = useState('')
  const [pending, start] = useTransition()
  const [message, show] = useState('')
  const option = options[index]
  if (!option) return null
  return (
    <details className="v26-box">
      <summary className="cursor-pointer font-bold text-brand">تعریف دوره درمان</summary>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          start(async () =>
            show(
              (await newCourse(
                customerId,
                option.serviceId,
                option.doctorId,
                Number(form.get('total')),
                Number(form.get('days')),
                date,
                String(form.get('time')),
                String(form.get('advance') ?? ''),
                String(form.get('laserArea') ?? ''),
              )) || 'دوره درمان ثبت شد. برای ثبت نوبت، رزرو جلسه بعدی را بزنید.',
            ),
          )
        }}
      >
        <label className="sm:col-span-2">
          خدمت و پزشک
          <select
            className="v26-control w-full"
            value={index}
            onChange={(e) => {
              choose(Number(e.target.value))
              show('')
            }}
          >
            {options.map((o, i) => (
              <option value={i} key={i}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          تعداد جلسات
          <input
            key={'total' + index}
            className="v26-control w-full"
            name="total"
            type="number"
            min="1"
            max="365"
            required
            defaultValue={option.total}
          />
        </label>
        <label>
          فاصله جلسات (روز)
          <input
            key={'days' + index}
            className="v26-control w-full"
            name="days"
            type="number"
            min="1"
            max="365"
            required
            defaultValue={option.days || 30}
          />
        </label>
        <Field label="تاریخ شروع">
          <JalaliDatePicker value={date} onChange={setDate} />
        </Field>
        <label>
          ساعت پیشنهادی
          <input
            type="time"
            className="v26-control w-full"
            name="time"
            required
            defaultValue="09:00"
          />
        </label>
        <label>
          ناحیه لیزر (اختیاری)
          <input
            name="laserArea"
            className="v26-control w-full"
            maxLength={120}
            placeholder="مثلاً زیر بغل، پا کامل"
          />
        </label>
        {collect && (
          <label>
            پیش‌پرداخت نقدی کل دوره (تومان)
            <input
              name="advance"
              inputMode="numeric"
              className="v26-control w-full"
              placeholder="۰"
            />
          </label>
        )}
        <button disabled={pending || !date} className="v26-primary">
          ذخیره دوره
        </button>
        <p role="status">{message}</p>
      </form>
    </details>
  )
}
