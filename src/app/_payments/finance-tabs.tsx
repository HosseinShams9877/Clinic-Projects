import Link from 'next/link'
import { Icon } from '@/core/components/icons'
import { cx } from '@/core/lib'
import { navFinance } from '@/app/catalog'
import { restricted } from '@/app/_operations/permissions'
import { mayOpen } from '@/app/_shell/features'
import type { PanelSession } from '@/app/_shell/session'

type Section =
  'installments' | 'receivables' | 'debts' | 'payables' | 'expenses' | 'financial-reports' | 'costs'

export async function FinanceTabs({
  session,
  active,
  panel,
}: {
  session: PanelSession
  active: Section
  panel?: 'admin' | 'reception' | 'doctor'
}) {
  const staffPanel =
    panel ??
    (session.role === 'MANAGER' ? 'admin' : session.role === 'DOCTOR' ? 'doctor' : 'reception')
  const prefix = '/' + staffPanel + '/'
  const denied = await restricted(session)
  const canView = mayOpen(session.permissions, 'installments')
  const area = (name: 'receivables' | 'payables' | 'expenses' | 'costs') =>
    canView && !denied.includes(name)
  const links = [
    {
      title: navFinance.receivable,
      href: prefix + 'installments',
      current: ['installments', 'receivables'].includes(active),
      show: canView,
    },
    {
      title: navFinance.follow,
      href: prefix + 'debts',
      current: active === 'debts',
      show: canView,
    },
    {
      title: navFinance.payables,
      href: prefix + 'operations/payables',
      current: active === 'payables',
      show: area('payables'),
    },
    {
      title: navFinance.expenses,
      href: prefix + 'operations/expenses',
      current: active === 'expenses',
      show: area('expenses'),
    },
    {
      title: navFinance.reports,
      href: prefix + 'financial-reports',
      current: ['financial-reports', 'costs'].includes(active),
      show: canView,
    },
  ]
  const subpages =
    ['installments', 'receivables'].includes(active) && area('receivables')
      ? [
          {
            title: navFinance.appointmentPlans,
            href: prefix + 'installments',
            current: active === 'installments',
          },
          {
            title: navFinance.documents,
            href: prefix + 'operations/receivables',
            current: active === 'receivables',
          },
        ]
      : ['financial-reports', 'costs'].includes(active) && area('costs')
        ? [
            {
              title: navFinance.receipts,
              href: prefix + 'financial-reports',
              current: active === 'financial-reports',
            },
            {
              title: navFinance.profit,
              href: prefix + 'operations/costs',
              current: active === 'costs',
            },
          ]
        : []
  return (
    <header className="min-w-0 space-y-4 rounded-xl border border-line-2 bg-surface px-4 py-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name="invoice" size="card" />
        </span>
        <h1 className="text-xl font-bold text-ink">{navFinance.title}</h1>
      </div>
      <nav
        aria-label={navFinance.title}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {links
          .filter((link) => link.show)
          .map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.current ? 'page' : undefined}
              className={cx(
                'shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold',
                link.current
                  ? 'border-brand text-brand-700'
                  : 'border-transparent text-ink-2 hover:bg-brand-50',
              )}
            >
              {link.title}
            </Link>
          ))}
      </nav>
      {subpages.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {subpages.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.current ? 'page' : undefined}
              className={cx(
                'rounded-pill border px-3 py-1.5 text-sm',
                link.current
                  ? 'border-brand-200 bg-brand-50 font-semibold text-brand-700'
                  : 'border-line-2 text-ink-2',
              )}
            >
              {link.title}
            </Link>
          ))}
        </div>
      )}
    </header>
  )
}
