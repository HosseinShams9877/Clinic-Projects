import { copy } from '@/app/_operations/catalog'
import { InvitationDate } from '@/app/_operations/invitation-date'
import { Field, FormError, SubmitButton, TextInput } from '@/core/components/form'
import { Icon } from '@/core/components/icons'
import { board } from '@/app/_operation-views/catalog'
import { dateValue } from '@/app/_operations/presentation-format'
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
  const today = fromUtcInstant(now).localDate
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
        event.until! < today ||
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
      <h1 className="text-2xl font-bold text-ink">{copy.invitations}</h1>
      {error && (
        <FormError error={error} className="rounded-lg border border-danger/20 bg-danger-bg p-4" />
      )}
      {!invites.length && (
        <p className="rounded-xl border border-line-2 bg-surface p-8 text-center text-sm text-ink-3 shadow-sm">
          {copy.noInvites}
        </p>
      )}
      {invites.map(({ ref, d, event }) => (
        <form
          key={ref}
          action={book.bind(null, ref)}
          className="overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm"
        >
          <header className="flex items-center gap-2 border-b border-line bg-brand-50 px-5 py-4 text-ink">
            <Icon name="appointment" size="card" />
            <h2 className="font-bold">
              {event.title}
              {event.area && ' • ' + event.area}
            </h2>
          </header>
          <div className="grid gap-4 p-5">
            <div className="grid gap-4 panel:grid-cols-[minmax(0,2fr)_minmax(14rem,1fr)]">
              <section
                aria-label={board.chooseSlot}
                className="min-w-0 rounded-xl border border-line-2 p-4"
              >
                <h3 className="mb-3 font-bold">{board.chooseSlot}</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <InvitationDate
                    initial={event.day! > today ? event.day! : today}
                    min={event.day! > today ? event.day : today}
                  />
                  <Field label={copy.hourLabel} required>
                    <TextInput type="time" name="time" required min={event.start} max={event.end} />
                  </Field>
                </div>
              </section>
              <aside className="rounded-xl border border-line bg-surface-2 p-4">
                <h3 className="mb-3 font-bold">{board.reservationSummary}</h3>
                <dl className="grid gap-3 text-sm">
                  <div>
                    <dt className="text-ink-3">{board.reservationWindow}</dt>
                    <dd>
                      {dateValue(event.day!)} {copy.until} {dateValue(event.until!)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">{copy.hourLabel}</dt>
                    <dd>
                      {event.start} {copy.until} {event.end}
                    </dd>
                  </div>
                  {d.remaining && (
                    <div>
                      <dd>
                        {d.remaining}
                        {copy.remainingLabel}
                      </dd>
                    </div>
                  )}
                </dl>
              </aside>
            </div>
          </div>
          <footer className="flex justify-end border-t border-line bg-surface-2 px-5 py-4">
            <SubmitButton>{board.bookingReview}</SubmitButton>
          </footer>
        </form>
      ))}
    </section>
  )
}
