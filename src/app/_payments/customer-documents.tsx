import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import { asLocalDate, formatDate, formatMoney, isValidLocalDate } from '@/core/localization'
import type { TenantContext } from '@/core/db/scope'
import type { PanelSession } from '@/app/_shell/session'
import { restricted } from '@/app/_operations/permissions'
import { ledgerText, type Data } from '@/app/_operations/catalog'
import { navFinance } from '@/app/catalog'
import { can } from '@/modules/roles-permissions'

export async function CustomerDocuments({
  ctx,
  customerId,
  staff,
  returnTo,
}: {
  ctx: TenantContext
  customerId: string
  staff?: PanelSession
  returnTo?: string
}) {
  if (staff && !can(staff.permissions, 'view_debts')) return null
  const records = await runInTenantReadScope(ctx, prisma(), async (tx) => {
    const rows = await tx.operationRecord.findMany({
      where: {
        tenantId: ctx.tenantId,
        area: 'ledger',
        kind: { in: ['claim', 'part'] },
        ...(ctx.clinicId ? { scope: ctx.clinicId } : {}),
        payload: { contains: '"customer":' + JSON.stringify(customerId) },
      },
      select: { kind: true, ref: true, scope: true, payload: true },
    })
    return rows
      .map((row) => ({ ...row, data: JSON.parse(row.payload) as Data }))
      .filter((row) => row.data.customer === customerId)
  })
  const claims = records.filter((row) => row.kind === 'claim')
  if (!claims.length) return null
  const canOpen = Boolean(
    staff &&
    returnTo &&
    can(staff.permissions, 'view_debts') &&
    !(await restricted(staff)).includes('receivables'),
  )
  return (
    <section className="overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
      <h2 className="border-b border-line px-4 py-3 text-base font-bold">{navFinance.documents}</h2>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse whitespace-nowrap text-start text-sm">
          <thead className="bg-surface-2 text-ink-3">
            <tr>
              {[
                navFinance.document,
                navFinance.documentType,
                navFinance.due,
                navFinance.method,
                navFinance.amount,
                navFinance.paid,
              ].map((title) => (
                <th key={title} scope="col" className="px-4 py-3 text-start">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {claims.flatMap((claim) =>
              records
                .filter(
                  (row) =>
                    row.kind === 'part' &&
                    row.scope === claim.scope &&
                    row.data.source === claim.ref &&
                    (row.data.status !== ledgerText.rescheduled || Number(row.data.paid) > 0),
                )
                .map((part) => (
                  <tr key={part.ref}>
                    <td className="px-4 py-3">
                      {canOpen ? (
                        <Link
                          className="font-semibold text-brand-700 hover:underline"
                          href={
                            returnTo +
                            '?' +
                            new URLSearchParams({ branch: claim.scope, document: claim.ref })
                          }
                        >
                          {claim.data.title}
                        </Link>
                      ) : (
                        claim.data.title
                      )}
                    </td>
                    <td className="px-4 py-3">{claim.data.financeClass || navFinance.standard}</td>
                    <td className="px-4 py-3">
                      {part.data.due && isValidLocalDate(part.data.due)
                        ? formatDate(asLocalDate(part.data.due), 'short')
                        : '—'}
                    </td>
                    <td className="px-4 py-3">{part.data.method}</td>
                    <td className="px-4 py-3">
                      {money(
                        part.data.status === ledgerText.rescheduled
                          ? part.data.paid
                          : part.data.amount,
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {claim.data.status === ledgerText.cancelled
                        ? ledgerText.cancelled
                        : money(part.data.paid)}
                    </td>
                  </tr>
                )),
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
function money(value?: string) {
  return formatMoney(/^\d+$/.test(value ?? '') ? BigInt(value!) * 10n : 0n)
}
