import { ui, siteViews } from '../_panel-view/catalog'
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
  doctor: [{ label: ui.program, href: '/doctor', icon: 'calendar' }],
  reception: [{ label: ui.desk, href: '/reception/desk', icon: 'home' }],
  account: [
    { label: ui.dashboard, href: '/account', icon: 'dashboard' },
    { label: ui.appointments, href: '/account/appointments', icon: 'appointment' },
    { label: ui.care, href: '/account/care', icon: 'treatment' },
    { label: ui.payments, href: '/account/payments', icon: 'payment' },
    { label: ui.profile, href: '/account/profile', icon: 'customer' },
    { label: shortcuts.account, href: '/account/calls', icon: 'notification' },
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
          : (panel === 'doctor' && key === 'appointments' && can(ctx, 'view_own_schedule')) ||
            mayOpen(ctx, key)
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

  function add(item: NavItem | undefined, label?: string) {
    if (item) pages.push(label ? { ...item, label } : item)
  }
  const calls = operation('calls', 'phone')
  const cms = operation('cms', 'image')
  const stock = operation('inventory', 'services')
  const suppliers = operation('suppliers', 'staff')
  const receivable = page('installments', 'cash')
  const follow = page('debts', 'debt')
  const report = page('financial-reports', 'reports')
  const expenses = operation('expenses', 'invoice')
  function finance() {
    group(NAV_GROUPS.finance, 'invoice', [
      receivable && {
        ...receivable,
        label: navFinance.receivable,
        activePaths: [base + 'operations/receivables'],
      },
      follow && { ...follow, label: navFinance.follow },
      operation('payables', 'money'),
      expenses && { ...expenses, label: ui.expenses },
      report && { ...report, label: navFinance.reports, activePaths: [base + 'operations/costs'] },
    ])
  }
  function callLinks() {
    if (calls)
      group(ui.calls, 'phone', [
        { ...calls, label: ui.laser },
        { ...calls, label: ui.ordinary, href: calls.href + '?type=ordinary' },
      ])
  }
  function siteLinks() {
    if (cms)
      group(
        ui.cms,
        'image',
        Object.entries(siteViews).map(([view, label]) => ({
          ...cms,
          label,
          href: view === 'dashboard' ? cms.href : cms.href + '?view=' + view,
        })),
      )
  }
  function inventory() {
    group(ui.inventory, 'services', [
      stock && { ...stock, label: ui.stock },
      suppliers && { ...suppliers, label: ui.suppliers },
      operation('resources', 'clinic'),
    ])
  }
  const calendarTitle = {
    admin: ui.adminCalendar,
    reception: ui.deskCalendar,
    doctor: ui.doctorCalendar,
  }
  add(page('appointments', 'appointment'), calendarTitle[panel])
  if (panel !== 'reception')
    add(page('customers', 'customers'), panel === 'doctor' ? ui.patients : undefined)
  add(page('cycles', 'treatment'), ui.cycle)
  if (panel === 'doctor') finance()
  callLinks()
  if (panel === 'reception') {
    add(page('leads', 'customer'), ui.leads)
    add(page('customers', 'customers'))
    add(operation('attendance', 'clock'))
    finance()
    add(operation('disruptions', 'alert'), ui.disruptions)
    siteLinks()
    add(page('settings', 'settings'))
    inventory()
    add(page('campaigns', 'notification'))
    add(page('services', 'services'))
    add(page('staff', 'staff'), ui.staff)
  } else {
    add(page('campaigns', 'notification'))
    add(page('services', 'services'))
    inventory()
    add(page('staff', 'staff'), ui.staff)
    add(operation('attendance', 'clock'))
    add(page('settings', 'settings'))
    add(operation('disruptions', 'alert'), ui.disruptions)
    if (panel === 'admin') finance()
    siteLinks()
    group(ui.extra, 'reports', [
      page('leads', 'customer'),
      panel === 'admin'
        ? { label: NAV_LABELS.reports, href: '/admin/reports', icon: 'reports' }
        : undefined,
    ])
  }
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
