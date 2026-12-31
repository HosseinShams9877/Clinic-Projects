import { prisma, runInTenantReadScope } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { isValidLocalDate, toLatinDigits } from '@/core/localization'
import { requireFeature } from '@/app/_shell/feature-session'
import { ADMIN_FINANCIAL_REPORTS } from '@/app/catalog'
import { loadFinancialReportData } from '@/app/_financial-reports/report-data'
import { DebtsReportClient } from '@/app/_components/DebtsReportClient'
import { FinanceTabs } from './finance-tabs'

export const metadata = { title: ADMIN_FINANCIAL_REPORTS.title }

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireFeature('financial-reports')
  const params = await searchParams
  const asText = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '')
  const q = asText(params.q)
  const bucket = asText(params.bucket)
  const doctorId = session.panel === 'doctor' ? '' : asText(params.doctor)
  const requested = toLatinDigits(asText(params.month))
  const month = isValidLocalDate(requested + '-01') ? requested : undefined
  const data = await runInTenantReadScope(session.permissions, prisma(), (tx) =>
    loadFinancialReportData({
      tx,
      ctx: session.permissions,
      now: realClock(),
      scope: session.panel === 'doctor' ? 'doctor' : 'clinic',
      q,
      doctorId,
      bucket,
      month,
    }),
  )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FinanceTabs session={session} active="financial-reports" />
      <DebtsReportClient
        {...data}
        basePath={session.basePath}
        q={q}
        doctorId={doctorId}
        bucket={bucket}
        allowDoctorFilter={session.panel !== 'doctor'}
      />
    </div>
  )
}
