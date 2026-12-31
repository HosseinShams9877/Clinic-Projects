import { realClock } from '@/core/lib/clock'
import { fromUtcInstant } from '@/core/localization'
import Link from 'next/link'
import { prisma, runInTenantReadScope } from '@/core/db'
import type { PanelSession } from '../_shell/session'
import { restricted } from '../_operations/permissions'
import { load } from '../_operations/store'
import { ledgerView } from '../_operations/ledger'
import { submit } from '../_operations/actions'
import { createKinds } from '../_operations/transactions'
import type { Staff } from '../_operations/catalog'
import { Workspace } from '../_operations/workspace'
import { planView } from './plan-view'
import { Accounts } from './accounts'

export async function AccountsPage({
  session,
  panel,
  params,
  area = 'receivables',
}: {
  session: PanelSession
  panel: Staff
  params: Record<string, string | undefined>
  area?: 'receivables' | 'payables'
}) {
  const documents = !(await restricted(session)).includes(area)
  const model = await runInTenantReadScope(session.permissions, prisma(), async (tx) => {
    const branchAvailable =
      documents &&
      (await tx.clinic.findFirst({
        where: {
          tenantId: session.tenantId,
          isActive: true,
          id: session.permissions.clinicId ?? undefined,
        },
        select: { id: true },
      }))
    const ledger = branchAvailable
      ? await load(tx, session, panel, area, params.branch || '')
      : null
    const plans =
      area === 'receivables' ? await planView(tx, session, panel, ledger?.scope) : undefined
    if (!ledger) return { plans }
    return {
      plans,
      ledger: {
        ...(await ledgerView(ledger, ledger.today.slice(0, 7))),
        options: ledger.options,
        scope: ledger.scope,
        clinics: ledger.clinics,
        version: ledger.version,
        today: plans?.today ?? ledger.today,
        create: createKinds(ledger),
      },
    }
  })
  const { ledger, plans } = model
  if (!ledger)
    return (
      <Accounts
        area={area}
        rows={[]}
        stats={{}}
        plans={plans}
        today={plans?.today ?? fromUtcInstant(realClock()).localDate}
        params={params}
      />
    )
  return (
    <Workspace
      key={[area, ledger.scope, params.document, params.state, params.q].join(':')}
      {...ledger}
      area={area}
      document={params.document}
      plans={plans}
      initial={params}
      headerControls={
        ledger.clinics.length > 1 && (
          <nav className="v26-tabs">
            {ledger.clinics.map((c) => (
              <Link
                key={c.id}
                aria-current={ledger.scope === c.id ? 'page' : undefined}
                href={'?branch=' + encodeURIComponent(c.id)}
              >
                {c.name}
              </Link>
            ))}
          </nav>
        )
      }
      submit={submit.bind(null, panel, area, ledger.scope, ledger.version)}
    />
  )
}
