import { copy } from '@/app/_operations/catalog'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireCustomerPanel } from '@/app/_shell/session'
import { prisma, runInTenantScope, runInTenantReadScope } from '@/core/db'
import { parse, check, Invalid } from '@/app/_operations/rules'
import { reserve } from '@/app/_operations/contacts'
import type { Data } from '@/app/_operations/catalog'
import { realClock } from '@/core/lib/clock'
import { fromUtcInstant } from '@/core/localization'

async function book(ref: string, form: FormData) {
  'use server'
  const { permissions, tenantId, customerId } = await requireCustomerPanel()
  let error = ''
  try {
    const when = parse('book', form, {})
    await runInTenantScope(
      permissions,
      prisma(),
      async (tx) => {
        const entry = await tx.operationRecord.findFirstOrThrow({
          where: { tenantId, area: 'calls', kind: 'recipient', ref },
        })
        const where = { tenantId, area: 'calls', scope: entry.scope }
        const d = JSON.parse(entry.payload) as Data
        check(d.target === customerId)
        const clock = fromUtcInstant(realClock())
        check(
          Number(d.sendAt) <= realClock().getTime() &&
            when.day! + ' ' + when.time > clock.localDate + ' ' + clock.localTime,
        )
        check(
          (
            await tx.operationRecord.updateMany({
              where: { ...where, kind: 'version' },
              data: { revision: { increment: 1 } },
            })
          ).count === 1,
        )
        const event = await tx.operationRecord.findFirstOrThrow({
          where: { ...where, kind: 'call', ref: d.source! },
        })
        const data = JSON.parse(event.payload) as Data
        const rows = await tx.operationRecord.findMany({
          where: { ...where, kind: 'recipient' },
          select: { payload: true },
        })
        check(
          rows.filter((r) => {
            const x = JSON.parse(r.payload) as Data
            return x.source === d.source && x.appointment
          }).length < Number(data.capacity),
          copy.full,
        )
        const appointment = await reserve(tx, tenantId, entry.scope, data, d, when)
        check(
          (
            await tx.operationRecord.updateMany({
              where: { ...where, id: entry.id, revision: entry.revision },
              data: {
                payload: JSON.stringify({
                  ...d,
                  ...when,
                  result: copy.reserved,
                  appointment: appointment.id,
                }),
                actor: customerId,
                revision: { increment: 1 },
              },
            })
          ).count === 1,
        )
      },
      { timeout: 20000, maxWait: 5000 },
    )
  } catch (e) {
    error = e instanceof Invalid ? e.message : copy.bookingFailed
  }
  revalidatePath('/account/calls')
  redirect(error ? '/account/calls?error=' + encodeURIComponent(error) : '/account/appointments')
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { tenantId, permissions, customerId } = await requireCustomerPanel()
  const { error } = await searchParams
  const rows = await runInTenantReadScope(permissions, prisma(), (tx) =>
    tx.operationRecord.findMany({
      where: {
        tenantId,
        area: 'calls',
        OR: [
          { kind: 'call' },
          { kind: 'recipient', payload: { contains: '"target":' + JSON.stringify(customerId) } },
        ],
      },
      select: { ref: true, kind: true, scope: true, payload: true },
    }),
  )
  const now = realClock()
  const events = rows
    .filter((r) => r.kind === 'call')
    .map((r) => ({ ...r, data: JSON.parse(r.payload) as Data }))
  const invites = rows
    .filter((r) => r.kind === 'recipient')
    .flatMap((r) => {
      const d = JSON.parse(r.payload) as Data
      const event = events.find((e) => e.ref === d.source && e.scope === r.scope)?.data
      if (
        !event ||
        event.status !== copy.active ||
        event.until! < fromUtcInstant(now).localDate ||
        d.target !== customerId ||
        d.appointment ||
        d.result === copy.decline ||
        Number(d.sendAt) > now.getTime()
      )
        return []
      return [{ ref: r.ref, d, event }]
    })
  return (
    <section className="grid gap-4">
      <h1 className="text-2xl font-bold">{copy.invitations}</h1>
      {error && <p role="alert">{error}</p>}
      {!invites.length && <p>{copy.noInvites}</p>}
      {invites.map(({ ref, d, event }) => (
        <form
          key={ref}
          action={book.bind(null, ref)}
          className="grid gap-4 rounded-xl border border-line bg-surface p-6"
        >
          <h2 className="font-bold">
            {event.title} • {event.area}
          </h2>
          <p>
            {d.remaining}
            {copy.remainingLabel}
            {event.day}
            {copy.until}
            {event.until} • {event.start}
            {copy.until}
            {event.end}
          </p>
          <label>
            {copy.dayLabel}
            <input className="rounded border p-2" required name="day" defaultValue={event.day} />
          </label>
          <label>
            {copy.hourLabel}
            <input
              required
              className="rounded border p-2"
              type="time"
              name="time"
              min={event.start}
              max={event.end}
            />
          </label>
          <button className="rounded-lg bg-brand-btn p-3 text-white">{copy.book}</button>
        </form>
      ))}
    </section>
  )
}
