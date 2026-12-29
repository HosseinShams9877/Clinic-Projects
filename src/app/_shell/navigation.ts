/**
 * The navigation model of the four panel shells.
 */

import type { IconName } from '@/core/components/icons'
import { Permission, type Role } from '@/core/constants'
import type { TenantContext } from '@/core/tenant'

import { NAV_LABELS, PANEL_HOMES } from '@/app/catalog'
import { assistant } from '@/app/admin/catalog'
import { copy as desk } from '@/app/_desk-agent/catalog'
import { copy as chatbox } from '@/app/_chat-faq/catalog'

import { can } from '@/modules/roles-permissions'

/** The four panels of `02-architecture.md` §9, keyed as their routes are. */
export type Panel = 'admin' | 'doctor' | 'reception' | 'account'

/**
 * One destination in a panel's navigation.
 */
export interface NavItem {
  readonly label: string
  readonly href?: string
  readonly icon: IconName
  readonly permission?: Permission
  /** Several permissions, any one of which opens the page. */
  readonly anyOf?: readonly Permission[]
  readonly badge?: number
  readonly children?: readonly NavItem[]
  /** An assistant's page: left out of the menu while `AI_ENABLED` is off. */
  readonly ai?: true
}

const PANEL_PAGES: Readonly<Record<Panel, readonly NavItem[]>> = {
  admin: [
    { label: PANEL_HOMES.admin, href: '/admin', icon: 'dashboard' },
    {
      label: assistant.title,
      href: '/admin/assistant',
      ai: true,
      icon: 'message',
      permission: Permission.ViewDebts,
    },
    {
      label: NAV_LABELS.appointments,
      href: '/admin/appointments',
      icon: 'appointment',
      permission: Permission.ViewAllSchedules,
    },
    {
      label: NAV_LABELS.customers,
      href: '/admin/customers',
      icon: 'customers',
      permission: Permission.ViewAllCustomers,
    },
    // 👈 منوی حسابداری ادمین
    {
      label: NAV_LABELS.accounting,
      icon: 'invoice',
      children: [
        {
          label: NAV_LABELS.debts,
          href: '/admin/debts',
          icon: 'debt',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.installments,
          href: '/admin/installments',
          icon: 'payment',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.financialReports,
          href: '/admin/financial-reports',
          icon: 'reports',
          permission: Permission.ViewDebts,
        },
      ],
    },
    {
      label: NAV_LABELS.cycles,
      href: '/admin/cycles',
      icon: 'treatment',
      permission: Permission.ActOnCycles,
    },
    {
      label: NAV_LABELS.campaigns,
      href: '/admin/campaigns',
      icon: 'notification',
      permission: Permission.ManageCampaigns,
    },
    {
      label: NAV_LABELS.leads,
      href: '/admin/leads',
      icon: 'message',
      permission: Permission.ManageLeads,
    },
    {
      label: NAV_LABELS.services,
      href: '/admin/services',
      icon: 'services',
      permission: Permission.ManageServices,
    },
    {
      label: NAV_LABELS.staff,
      href: '/admin/staff',
      icon: 'staff',
      permission: Permission.ManageUsers,
    },
    {
      label: chatbox.title,
      href: '/admin/chatbox',
      ai: true,
      icon: 'info',
      permission: Permission.ManageLeads,
    },
    {
      label: NAV_LABELS.reports,
      href: '/admin/reports',
      icon: 'reports',
    },
    {
      label: NAV_LABELS.settings,
      href: '/admin/settings',
      icon: 'settings',
      permission: Permission.ManageClinicSettings,
    },
  ],

  doctor: [
    { label: PANEL_HOMES.doctor, href: '/doctor', icon: 'calendar' },
    {
      label: NAV_LABELS.appointments,
      href: '/doctor/appointments',
      icon: 'appointment',
      anyOf: [Permission.ViewAllSchedules, Permission.ManageAppointments],
    },
    {
      label: NAV_LABELS.customers,
      href: '/doctor/customers',
      icon: 'customers',
      anyOf: [Permission.ViewOwnCustomerRecords, Permission.ViewAllCustomers],
    },
    {
      label: NAV_LABELS.cycles,
      href: '/doctor/cycles',
      icon: 'treatment',
      anyOf: [Permission.ViewOwnCycles, Permission.ActOnCycles],
    },
    // 👈 منوی حسابداری دکتر (با هر ۳ زیرمنو)
    {
      label: NAV_LABELS.accounting,
      icon: 'invoice',
      children: [
        {
          label: NAV_LABELS.debts,
          href: '/doctor/debts',
          icon: 'debt',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.installments,
          href: '/doctor/installments',
          icon: 'payment',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.financialReports,
          href: '/doctor/financial-reports',
          icon: 'reports',
          permission: Permission.ViewDebts,
        },
      ],
    },
    {
      label: NAV_LABELS.campaigns,
      href: '/doctor/campaigns',
      icon: 'notification',
      permission: Permission.ManageCampaigns,
    },
    {
      label: NAV_LABELS.leads,
      href: '/doctor/leads',
      icon: 'message',
      permission: Permission.ManageLeads,
    },
    {
      label: NAV_LABELS.services,
      href: '/doctor/services',
      icon: 'services',
      permission: Permission.ManageServices,
    },
    {
      label: NAV_LABELS.staff,
      href: '/doctor/staff',
      icon: 'staff',
      permission: Permission.ManageUsers,
    },
    {
      label: NAV_LABELS.settings,
      href: '/doctor/settings',
      icon: 'settings',
      permission: Permission.ManageClinicSettings,
    },
    {
      label: chatbox.title,
      href: '/doctor/chatbox',
      ai: true,
      icon: 'info',
      permission: Permission.ManageLeads,
    },
  ],

  reception: [
    {
      label: NAV_LABELS.desk,
      href: '/reception/desk',
      icon: 'home',
    },
    {
      label: desk.title,
      href: '/reception/assistant',
      ai: true,
      icon: 'message',
      permission: Permission.ManageAppointments,
    },
    {
      label: NAV_LABELS.appointments,
      href: '/reception/appointments',
      icon: 'appointment',
      anyOf: [Permission.ViewAllSchedules, Permission.ManageAppointments],
    },
    // 👈 منوی حسابداری منشی (با هر ۳ زیرمنو، دقیقاً مثل ادمین)
    {
      label: NAV_LABELS.accounting,
      icon: 'invoice',
      children: [
        {
          label: NAV_LABELS.debts,
          href: '/reception/debts',
          icon: 'debt',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.installments,
          href: '/reception/installments',
          icon: 'payment',
          permission: Permission.ViewDebts,
        },
        {
          label: NAV_LABELS.financialReports,
          href: '/reception/financial-reports',
          icon: 'reports',
          permission: Permission.ViewDebts,
        },
      ],
    },
    {
      label: NAV_LABELS.cycles,
      href: '/reception/cycles',
      icon: 'treatment',
      permission: Permission.ActOnCycles,
    },
    {
      label: NAV_LABELS.campaigns,
      href: '/reception/campaigns',
      icon: 'notification',
      permission: Permission.ManageCampaigns,
    },
    {
      label: NAV_LABELS.services,
      href: '/reception/services',
      icon: 'services',
      permission: Permission.ManageServices,
    },
    {
      label: NAV_LABELS.staff,
      href: '/reception/staff',
      icon: 'staff',
      permission: Permission.ManageUsers,
    },
    {
      label: NAV_LABELS.settings,
      href: '/reception/settings',
      icon: 'settings',
      permission: Permission.ManageClinicSettings,
    },
    {
      label: chatbox.title,
      href: '/reception/chatbox',
      ai: true,
      icon: 'info',
      permission: Permission.ManageLeads,
    },
    {
      label: NAV_LABELS.leads,
      href: '/reception/leads',
      icon: 'message',
      permission: Permission.ManageLeads,
    },
    {
      label: NAV_LABELS.customers,
      href: '/reception/customers',
      icon: 'customers',
      permission: Permission.ViewAllCustomers,
    },
  ],

  account: [
    { label: PANEL_HOMES.account, href: '/account', icon: 'dashboard' },
    { label: NAV_LABELS.accountAppointments, href: '/account/appointments', icon: 'appointment' },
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

/**
 * The menu a person sees in their panel.
 *
 * `options.ai` is the installation's `AI_ENABLED` switch, passed in by the shell so
 * that this table stays a pure function of its arguments: `false` leaves out every
 * assistant's page, whatever the person's permissions are.
 */
export function staffNavigation(
  panel: Panel,
  ctx: TenantContext,
  options: { readonly ai?: boolean } = {},
): readonly NavItem[] {
  const shown = (item: NavItem) => (options.ai !== false || item.ai !== true) && allowed(item, ctx)
  return PANEL_PAGES[panel]
    .map((item) => {
      if (item.children) {
        const allowedChildren = item.children.filter(shown)
        if (allowedChildren.length === 0) return null
        return { ...item, children: allowedChildren }
      }
      return shown(item) ? item : null
    })
    .filter((item): item is NavItem => item !== null)
}

/** Whether a person may open the page an entry points at. */
function allowed(item: NavItem, ctx: TenantContext): boolean {
  if (item.anyOf !== undefined) return item.anyOf.some((permission) => can(ctx, permission))
  return item.permission === undefined || can(ctx, item.permission)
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
