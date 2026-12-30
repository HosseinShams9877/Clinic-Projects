/**
 * The navigation model of the four panel shells.
 */

import {
  shortcuts,
  initialRestrictions,
  operationGate,
  titles,
  type Area,
} from '../_operations/catalog'
import { mayOpen, type Feature } from './features'
import type { IconName } from '@/core/components/icons'
import { Permission, type Role } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'

import { NAV_GROUPS, navFinance, NAV_LABELS, PANEL_HOMES } from '@/app/catalog'

import { can } from '@/modules/roles-permissions'

/** The four panels of `02-architecture.md` §9, keyed as their routes are. */
export type Panel = 'admin' | 'doctor' | 'reception' | 'account'

/**
 * One destination in a panel's navigation.
 */
export interface NavItem {
  readonly label: string
  readonly href?: string
  readonly activePaths?: readonly string[]
  readonly icon: IconName
  readonly permission?: Permission
  readonly badge?: number
  readonly children?: readonly NavItem[]
}

const PANEL_PAGES: Readonly<Record<Panel, readonly NavItem[]>> = {
  admin: [{ label: PANEL_HOMES.admin, href: '/admin', icon: 'dashboard' }],
  doctor: [{ label: PANEL_HOMES.doctor, href: '/doctor', icon: 'calendar' }],
  reception: [{ label: NAV_LABELS.desk, href: '/reception/desk', icon: 'home' }],
  account: [
    { label: PANEL_HOMES.account, href: '/account', icon: 'dashboard' },
    { label: NAV_LABELS.accountAppointments, href: '/account/appointments', icon: 'appointment' },
    { label: shortcuts.account, href: '/account/calls', icon: 'notification' },
    { label: NAV_LABELS.accountCare, href: '/account/care', icon: 'treatment' },
    { label: NAV_LABELS.accountPayments, href: '/account/payments', icon: 'payment' },
    { label: NAV_LABELS.accountProfile, href: '/account/profile', icon: 'customer' },
  ],
}

export const ROLE_PANEL: Readonly<Record<Role, Panel>> = {
  MANAGER: 'admin',
  DOCTOR: 'doctor',
  SECRETARY: 'reception',
}

export function staffNavigation(
  panel: Panel,
  ctx: TenantContext,
  hidden?: readonly Area[],
): readonly NavItem[] {
  if (panel === 'account') return PANEL_PAGES.account
  const denied = hidden ?? initialRestrictions(panel)
  const pages = [...PANEL_PAGES[panel]]
  const base = '/' + panel + '/'
  function page(key: Feature, icon: IconName): NavItem | undefined {
    const allowed =
      panel !== 'doctor' && key === 'customers'
        ? can(ctx, Permission.ViewAllCustomers)
        : panel !== 'doctor' && key === 'cycles'
          ? can(ctx, Permission.ActOnCycles)
          : mayOpen(ctx, key)
    if (!allowed) return
    const label = key === 'financial-reports' ? NAV_LABELS.financialReports : NAV_LABELS[key]
    return { label, icon, href: base + key }
  }
  function operation(area: Area, icon: IconName): NavItem | undefined {
    if (panel === 'account' || denied.includes(area)) return
    const gate = operationGate(panel, area)
    if (gate && !can(ctx, gate)) return
    return { label: titles[area], href: base + 'operations/' + area, icon }
  }
  function group(label: string, icon: IconName, items: (NavItem | undefined)[]) {
    const children = items.filter((item): item is NavItem => !!item)
    if (children.length === 1) pages.push(children[0]!)
    if (children.length > 1) pages.push({ label, icon, children })
  }
  for (const link of [
    page('appointments', 'appointment'),
    page('customers', 'customers'),
    page('cycles', 'treatment'),
  ]) {
    if (link) pages.push(link)
  }
  const receivable = page('installments', 'cash')
  const followUp = page('debts', 'debt')
  const reports = page('financial-reports', 'reports')
  group(NAV_GROUPS.finance, 'invoice', [
    receivable && {...receivable, label:navFinance.receivable, activePaths:[base+'operations/receivables']},
    followUp && {...followUp,label:navFinance.follow},
    operation('payables', 'money'),
    operation('expenses', 'invoice'),
    reports && {...reports,label:navFinance.reports,activePaths:[base+'operations/costs']},
  ])
  group(NAV_GROUPS.outreach, 'message', [
    page('leads', 'customer'),
    operation('calls', 'phone'),
    page('campaigns', 'notification'),
  ])
  group(NAV_GROUPS.resources, 'services', [
    operation('inventory', 'services'),
    operation('suppliers', 'staff'),
    operation('resources', 'clinic'),
  ])
  group(NAV_GROUPS.team, 'staff', [page('staff', 'staff'), operation('attendance', 'clock')])
  if (panel === 'admin')
    pages.push({ label: NAV_LABELS.reports, href: '/admin/reports', icon: 'reports' })
  group(NAV_GROUPS.clinic, 'settings', [
    page('services', 'services'),
    operation('disruptions', 'alert'),
    operation('cms', 'image'),
    page('settings', 'settings'),
  ])
  return pages
}

export function customerNavigation(): readonly NavItem[] {
  return PANEL_PAGES.account
}

export function panelPath(panel: Panel): string {
  const home = PANEL_PAGES[panel][0]
  if (home === undefined || home.href === undefined) {
    throw new Error(`The panel ${panel} has no home in the navigation table.`)
  }
  return home.href
}
