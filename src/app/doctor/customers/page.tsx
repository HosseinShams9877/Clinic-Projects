import { doctorCycles } from '@/modules/cycles'
import { fromUtcInstant, formatNumber } from '@/core/localization'
import { ui } from '@/app/_panel-view/catalog'
import { can } from '@/modules/roles-permissions'
// src/app/doctor/customers/page.tsx

/**
 * The doctor's own patients — `02-architecture.md` §9's `doctor/customers.html`.
 */

import type { Metadata } from 'next'

import { prisma, runInTenantScope } from '@/core/db'

import { CUSTOMERS_PAGE } from '@/app/catalog'
import { loadCustomersList } from '@/app/_customers/page-data'
import { CustomersTable } from '@/app/_customers/customers-table'
import { CUSTOMER_QUERY_PARAM } from '@/app/_customers/customers-search'
import { Pagination, paginate, pageFromParam } from '@/app/_components/Pagination'
import { requireFeature } from '@/app/_shell/feature-session'

export const metadata: Metadata = { title: CUSTOMERS_PAGE.doctor.title }

const BASE_PATH = '/doctor/customers'

type PageSearchParams = Promise<{ readonly [key: string]: string | string[] | undefined }>

export default async function DoctorCustomersPage({
  searchParams,
}: {
  readonly searchParams: PageSearchParams
}) {
  const session = await requireFeature('customers')
  const all = can(session.permissions, 'view_all_customers')
  const params = await searchParams
  const query = asString(params[CUSTOMER_QUERY_PARAM])
  const page = pageFromParam(params.page)

  const { data, cycles, visits } = await runInTenantScope(
    session.permissions,
    prisma(),
    async (tx) => {
      const data = await loadCustomersList({
        tx,
        ctx: session.permissions,
        scope: can(session.permissions, 'view_all_customers') ? 'all' : 'own',
        query,
      })
      const cycles = can(session.permissions, 'view_own_cycles')
        ? await doctorCycles({ tx, ctx: session.permissions })
        : []
      const visits = await tx.appointment.findMany({
        where: {
          tenantId: session.tenantId,
          doctorId: session.permissions.userId,
          customerId: { in: data.rows.map((r) => r.id) },
        },
        select: { customerId: true, service: { select: { name: true } } },
        orderBy: { scheduledAt: 'desc' },
        distinct: ['customerId'],
      })
      return { data, cycles, visits }
    },
  )
  const service = asString(params.service),
    filter = asString(params.filter)
  const active = cycles.filter((c) => ['ACTIVE', 'DUE', 'AT_RISK'].includes(c.status))
  const courses = new Map([...cycles, ...active].map((c) => [c.customerId, c]))
  const services = new Map(visits.map((v) => [v.customerId, v.service?.name]))
  const info = Object.fromEntries(
    data.rows.map((row) => {
      const c = courses.get(row.id)
      const state = c?.inContactList
        ? 'follow'
        : c?.status === 'COMPLETED'
          ? 'done'
          : c && active.includes(c)
            ? 'active'
            : !c
              ? 'single'
              : 'other'
      return [
        row.id,
        {
          state,
          service: c?.serviceName ?? services.get(row.id) ?? '—',
          due: c?.nextDueDate ? fromUtcInstant(c.nextDueDate).localDate : '—',
          progress: c
            ? formatNumber(c.completedSessions) + ' / ' + formatNumber(c.totalSessions)
            : formatNumber(row.completedSessions),
        },
      ]
    }),
  )
  const types = {
    all: ui.all,
    active: ui.activeCycle,
    follow: ui.needsFollow,
    single: ui.single,
    done: ui.completed,
  }
  const filtered = data.rows.filter((r) => {
    const i = info[r.id]!
    return (
      (!service || i.service === service) &&
      (!filter ||
        filter === 'all' ||
        i.state === filter ||
        (filter === 'active' && i.state === 'follow'))
    )
  })

  const { slice, totalPages } = paginate(filtered, page)
  const hrefFor = (next: number): string => {
    const sp = new URLSearchParams()
    if (service) sp.set('service', service)
    if (filter) sp.set('filter', filter)
    if (query !== '') sp.set(CUSTOMER_QUERY_PARAM, query)
    if (next > 1) sp.set('page', String(next))
    const qs = sp.toString()
    return qs === '' ? BASE_PATH : `${BASE_PATH}?${qs}`
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold text-ink">
          {all ? CUSTOMERS_PAGE.admin.title : CUSTOMERS_PAGE.doctor.title}
        </h1>
        <p>
          {formatNumber(data.rows.length)} {ui.patientCount} · {formatNumber(active.length)}{' '}
          {ui.cycleCount}
        </p>
        <a className="v26-primary self-start" href="/doctor/appointments">
          {ui.book}
        </a>
      </div>

      <form className="flex flex-wrap gap-3">
        <input
          type="search"
          className="v26-control grow"
          name={CUSTOMER_QUERY_PARAM}
          defaultValue={query}
          placeholder={ui.patientSearch}
        />
        <select
          className="v26-control grow"
          name="service"
          defaultValue={service}
          aria-label={ui.service}
        >
          <option value="">{ui.allServices}</option>
          {Array.from(new Set(Object.values(info).map((i) => i.service))).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button className="v26-secondary">{ui.search}</button>
        <nav className="v26-tabs w-full">
          {Object.entries(types).map(([id, label]) => (
            <button key={id} name="filter" value={id} aria-pressed={id === (filter || 'all')}>
              {label}
            </button>
          ))}
        </nav>
      </form>

      <CustomersTable
        courseInfo={Object.fromEntries(slice.map((r) => [r.id, info[r.id]!]))}
        rows={slice}
        doctorNames={data.doctorNames}
        emptyMessage={
          query === '' ? CUSTOMERS_PAGE.empty.noPatients : CUSTOMERS_PAGE.empty.noResults
        }
        panel="doctor"
        profileBasePath="/doctor/customers"
      />

      <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
    </div>
  )
}

function asString(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : ''
}
