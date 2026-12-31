/**
 * The tabs the customer profile renders under — «خلاصه پرونده»,
 * «مالی و پرداخت‌ها», «نقشه تزریق» و «یادداشت‌های داخلی».
 */

import { ui as panelCopy } from '@/app/_panel-view/catalog'
import Link from 'next/link'
import { cx } from '@/core/lib'

export type CustomerTab = 'history' | 'summary' | 'payments' | 'injections' | 'internal'

export function CustomerTabs({
  basePath,
  active,
  summaryLabel,
  paymentsLabel = panelCopy.payments,
  injectionsLabel,
}: {
  readonly basePath: string
  readonly active: CustomerTab
  readonly summaryLabel: string
  readonly paymentsLabel?: string
  readonly injectionsLabel: string
}) {
  return (
    <div role="tablist" aria-label={summaryLabel} className="v26-tabs">
      <TabLink href={basePath} active={active === 'summary'} label={summaryLabel} />
      <TabLink
        href={basePath + '?tab=history'}
        active={active === 'history'}
        label={panelCopy.treatment}
      />
      <TabLink
        href={`${basePath}?tab=payments`}
        active={active === 'payments'}
        label={paymentsLabel}
      />
      <TabLink
        href={`${basePath}?tab=injections`}
        active={active === 'injections'}
        label={injectionsLabel}
      />
      <TabLink
        href={`${basePath}?tab=internal`}
        active={active === 'internal'}
        label={panelCopy.notes}
      />
    </div>
  )
}

function TabLink({
  href,
  active,
  label,
}: {
  readonly href: string
  readonly active: boolean
  readonly label: string
}) {
  return (
    <Link
      aria-current={active ? 'page' : undefined}
      href={href}
      role="tab"
      aria-selected={active}
      className={cx(
        'whitespace-nowrap rounded-pill px-4 py-2 text-sm font-semibold no-underline transition-all',
        active
          ? 'bg-brand text-ink-inverse shadow-brand'
          : 'text-ink-2 hover:bg-surface hover:text-ink',
      )}
    >
      {label}
    </Link>
  )
}

export function tabFromParam(value: string | string[] | undefined): CustomerTab {
  if (value === 'history') return 'history'
  if (value === 'injections') return 'injections'
  if (value === 'payments') return 'payments'
  if (value === 'internal') return 'internal'
  return 'summary'
}
