import { prisma, runInTenantReadScope } from '@/core/db'
import type { TenantContext } from '@/core/tenant'
import { fromUtcInstant, toPersianDigits as fa } from '@/core/localization'
import { readUtcOffsetMinutes } from '@/modules/cycles/lib/settings'
import { can } from '@/modules/roles-permissions'
const labels: Record<string, string> = {
  QUEUED: 'در صف',
  SENT: 'ارسال‌شده',
  SUBMITTED: 'تحویل به درگاه',
  SENDING: 'در حال ارسال',
  DELIVERED: 'تحویل‌شده',
  FAILED: 'ناموفق',
  UNKNOWN: 'نامشخص',
  SUPPRESSED: 'ارسال نشد',
  CANCELLED: 'لغو شده',
}
export async function CampaignReport({
  ctx,
  id,
  name,
  page,
  close,
}: {
  ctx: TenantContext
  id: string
  name: string
  page: number
  close: string
}) {
  const tenantId = ctx.tenantId
  const full = can(ctx, 'view_all_customers')
  const [rows, offset] = await runInTenantReadScope(ctx, prisma(), (tx) =>
    Promise.all([
      tx.messageSend.findMany({
        where: { tenantId, campaignId: id },
        select: {
          id: true,
          customerId: true,
          status: true,
          createdAt: true,
          sentAt: true,
          customer: full ? { select: { firstName: true, lastName: true, mobile: true } } : false,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * 25,
        take: 26,
      }),
      readUtcOffsetMinutes(tx, tenantId),
    ]),
  )
  const conversions =
    full && rows.length
      ? await runInTenantReadScope(ctx, prisma(), (tx) =>
          tx.appointment.findMany({
            where: {
              tenantId,
              campaignId: id,
              customerId: { in: rows.map((r) => r.customerId) },
              status: { notIn: ['CANCELLED', 'NO_SHOW', 'RESCHEDULED'] },
            },
            select: { customerId: true, status: true },
          }),
        )
      : []
  const href = (n: number) =>
    '?report=' + encodeURIComponent(id) + '&logPage=' + n + '#delivery-report'
  return (
    <section className="v26-box grid gap-3" id="delivery-report">
      <header className="flex justify-between">
        <h2>گزارش ارسال · {name}</h2>
        <a className="v26-link" href={close}>
          بستن
        </a>
      </header>
      <div className="overflow-x-auto">
        <table className="v26-table">
          <thead>
            <tr>
              <th>ردیف</th>
              {full && <th>مراجع</th>}
              <th>زمان ثبت</th>
              <th>زمان ارسال</th>
              <th>وضعیت</th>
              {full && <th>نوبت منتسب به کمپین</th>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((row, i) => {
              const date = (d: Date) => {
                const l = fromUtcInstant(d, offset)
                return fa(l.localDate + ' · ' + l.localTime)
              }
              return (
                <tr key={row.id}>
                  <td>{fa(25 * (page - 1) + i + 1)}</td>
                  {full && (
                    <td>
                      {row.customer?.firstName} {row.customer?.lastName} ·{' '}
                      {fa(row.customer?.mobile ?? '')}
                    </td>
                  )}
                  <td>{date(row.createdAt)}</td>
                  <td>{row.sentAt ? date(row.sentAt) : '—'}</td>
                  <td>{labels[row.status] ?? row.status}</td>
                  {full && (
                    <td>
                      {conversions.some(
                        (c) => c.customerId === row.customerId && c.status === 'COMPLETED',
                      )
                        ? 'مراجعه انجام شد'
                        : conversions.some((c) => c.customerId === row.customerId)
                          ? 'رزرو شده'
                          : '—'}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>ارسالی در این صفحه ثبت نشده است.</p>}
      <nav className="flex gap-3">
        {page > 1 && (
          <a className="v26-link" href={href(page - 1)}>
            قبلی
          </a>
        )}
        {rows.length > 25 && (
          <a className="v26-link" href={href(page + 1)}>
            بعدی
          </a>
        )}
      </nav>
    </section>
  )
}
