import { can } from '@/modules/roles-permissions'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { prisma, runInTenantReadScope } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { AcquisitionSource, AudienceGroupKey, isMember } from '@/core/constants'
import { ACQUISITION_SOURCE_LABELS } from '@/modules/customers'
import { evaluateGroup } from '@/modules/audience-groups'
import { mayOpen } from '../_shell/features'
import type { PanelSession } from '../_shell/session'
import { ADMIN_CUSTOMERS } from '../admin/catalog'
import { ui } from '../_panel-view/catalog'
import { loadCustomersList } from './page-data'
import { CustomerDirectory } from './customer-directory'
import { pageFromParam } from '../_components/Pagination'
import { CUSTOMER_QUERY_PARAM } from './customers-search'
import { ExportButton as AdminExport } from '../admin/customers/_components/ExportButton'
import { ExportButton as ReceptionExport } from '../reception/customers/_components/ExportButton'

export async function DirectoryPage({
  session,
  panel,
  params,
  add,
}: {
  session: PanelSession
  panel: 'admin' | 'reception'
  params: Record<string, string | string[] | undefined>
  add: ReactNode
}) {
  const now = realClock()
  const { permissions: ctx, tenantId } = session
  const data = await runInTenantReadScope(ctx, prisma(), async (tx) => {
    const list = await loadCustomersList({ tx, ctx, scope: 'all' })
    const ids = list.rows.map((row) => row.id)
    const group = async (key: AudienceGroupKey) =>
      new Set(await evaluateGroup({ tx, tenantId, predicate: { kind: 'BUILT_IN', key }, now }))
    const [customers, loyal, dormant, fresh, due] = await Promise.all([
      tx.customer.findMany({
        where: { tenantId, id: { in: ids } },
        select: {
          id: true,
          consentSms: true,
          _count: {
            select: {
              appointments: {
                where: {
                  tenantId,
                  isSlotBlock: false,
                  ...(ctx.clinicId ? { clinicId: ctx.clinicId } : {}),
                },
              },
            },
          },
          appointments: {
            where: {
              tenantId,
              status: 'COMPLETED',
              ...(ctx.clinicId ? { clinicId: ctx.clinicId } : {}),
            },
            orderBy: { scheduledAt: 'desc' },
            take: 1,
            select: { service: { select: { name: true } } },
          },
          cycles: {
            where: { tenantId, status: { in: ['ACTIVE', 'AT_RISK', 'DUE'] } },
            take: 1,
            select: { id: true },
          },
        },
      }),
      group(AudienceGroupKey.Loyal),
      group(AudienceGroupKey.Dormant),
      group(AudienceGroupKey.New),
      group(AudienceGroupKey.CycleDue),
    ])
    const byId = new Map(customers.map((row) => [row.id, row]))
    return {
      list,
      rows: list.rows.map((row) => {
        const extra = byId.get(row.id)
        const active = !!extra?.cycles.length
        const balance = row.chargedTotal - row.paidTotal
        const groups: string[] = []
        if (balance > 0n) groups.push(AudienceGroupKey.Debtors)
        if (active) groups.push('active')
        if (loyal.has(row.id)) groups.push(AudienceGroupKey.Loyal)
        if (dormant.has(row.id)) groups.push(AudienceGroupKey.Dormant)
        if (fresh.has(row.id)) groups.push(AudienceGroupKey.New)
        if (due.has(row.id)) groups.push(AudienceGroupKey.CycleDue)
        return {
          id: row.id,
          name: [row.firstName, row.lastName].filter(Boolean).join(' '),
          mobile: row.mobile,
          doctorId: row.primaryDoctorId ?? '',
          doctor: list.doctorNames[row.primaryDoctorId ?? ''] || '—',
          service: extra?.appointments[0]?.service?.name || '—',
          source: isMember(AcquisitionSource, row.acquisitionSource)
            ? ACQUISITION_SOURCE_LABELS[row.acquisitionSource]
            : '—',
          last: row.lastVisitAt,
          visits: row.completedSessions,
          balance,
          paid: row.paidTotal,
          birth: row.birthDate,
          active,
          groups,
          status: active
            ? ui.active
            : balance > 0n
              ? ui.debtor
              : dormant.has(row.id)
                ? ui.inactive
                : fresh.has(row.id)
                  ? ui.fresh
                  : ui.customer,
          appointments: extra?._count.appointments ?? 0,
          consent: extra?.consentSms
            ? ADMIN_CUSTOMERS.messageable.yes
            : ADMIN_CUSTOMERS.messageable.no,
        }
      }),
    }
  })
  const groups = [
    { key: '', label: ui.all },
    { key: AudienceGroupKey.Debtors, label: ui.debtor },
    { key: 'active', label: ui.active },
    { key: AudienceGroupKey.Loyal, label: ui.loyal },
    { key: AudienceGroupKey.Dormant, label: ui.inactive },
    { key: AudienceGroupKey.New, label: ui.fresh },
    { key: AudienceGroupKey.CycleDue, label: ui.dueCycles },
  ]
  const query = params[CUSTOMER_QUERY_PARAM]
  const dateStamp = now.toISOString().slice(0, 10)
  return (
    <CustomerDirectory
      rows={data.rows}
      initialPage={pageFromParam(params.page)}
      groups={groups}
      query={typeof query === 'string' ? query : ''}
      group={typeof params.group === 'string' ? params.group : ''}
      appointment={can(ctx, 'manage_appointments') ? '/' + panel + '/appointments' : undefined}
      base={panel === 'admin' ? '/admin/customer' : '/reception/customers'}
      actions={
        <>
          {mayOpen(ctx, 'campaigns') && (
            <Link className="v26-secondary" href={'/' + panel + '/campaigns#groups'}>
              {ui.audience}
            </Link>
          )}
          {panel === 'admin' ? (
            <AdminExport rows={data.list.rows} dateStamp={dateStamp} />
          ) : (
            <ReceptionExport
              rows={data.list.rows}
              doctorNames={data.list.doctorNames}
              dateStamp={dateStamp}
            />
          )}
          {add}
          {mayOpen(ctx, 'cycles') && (
            <Link className="v26-secondary" href={'/' + panel + '/cycles'}>
              {ui.newCycle}
            </Link>
          )}
        </>
      }
    />
  )
}
