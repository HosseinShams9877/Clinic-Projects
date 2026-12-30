'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@/core/components/icons'
import { cx } from '@/core/lib'
import { SHELL_ARIA } from '@/app/catalog'
import type { NavItem } from './navigation'

type SidebarProps = { nav: readonly NavItem[]; pathname: string; home: string }

export function SidebarNav(props: SidebarProps) {
  return <SidebarLinks key={props.pathname} {...props} />
}

function SidebarLinks({ nav, pathname, home }: SidebarProps) {
  const region = useRef<HTMLElement>(null)
  useEffect(() => {
    const menu = region.current
    const current = menu?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!menu || !current) return
    const delta = current.getBoundingClientRect().bottom - menu.getBoundingClientRect().bottom
    if (delta > 0) menu.scrollTop += delta + 12
  }, [])
  const [expanded, setExpanded] = useState(
    () =>
      nav.find((item) => item.children?.some((child) => isActive(pathname, child, home)))?.label,
  )
  return (
    <nav
      ref={region}
      className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pt-2 pb-5"
      aria-label={SHELL_ARIA.navigation}
    >
      {nav.map((item) => (
        <SidebarItem
          key={item.href ?? item.label}
          item={item}
          pathname={pathname}
          home={home}
          shouldBeOpen={expanded === item.label}
          toggle={() => setExpanded((current) => (current === item.label ? undefined : item.label))}
        />
      ))}
    </nav>
  )
}

function SidebarItem({
  item,
  pathname,
  home,
  shouldBeOpen,
  toggle,
}: {
  item: NavItem
  pathname: string
  home: string
  shouldBeOpen: boolean
  toggle: () => void
}) {
  const isItemActive = isActive(pathname, item, home)
  const isChildActive = item.children?.some(
    (child) => child.href && isActive(pathname, child, home),
  )

  // اگر آیتم زیرمنو داشت
  if (item.children && item.children.length > 0) {
    return (
      <div className="flex shrink-0 flex-col">
        <button
          type="button"
          aria-expanded={shouldBeOpen}
          onClick={toggle}
          className={cx(
            'flex w-full items-center gap-3 rounded-sm px-3 py-[10px] text-sm font-semibold no-underline',
            '[color:color-mix(in_srgb,var(--ink),transparent_25%)]',
            '[transition:background-color_var(--transition-control),color_var(--transition-control)]',
            'hover:bg-brand-50 hover:text-brand-700',
            (isItemActive || isChildActive) && 'bg-brand text-ink-inverse!',
          )}
        >
          <Icon name={item.icon} size="nav" />
          <span className="flex-1 text-start">{item.label}</span>
          <Icon
            name="chevronDown"
            size="compact"
            className={cx('transition-transform', shouldBeOpen && 'rotate-180')}
          />
        </button>

        {shouldBeOpen && (
          <div className="ms-5 my-1 flex flex-col gap-0.5 border-s border-line ps-2">
            {item.children.map((child) => (
              <Link
                key={child.href ?? child.label}
                href={child.href ?? '#'}
                aria-current={isActive(pathname, child, home) ? 'page' : undefined}
                className={cx(
                  'flex items-center gap-2 rounded-sm px-2 py-[8px] text-sm font-semibold no-underline',
                  '[color:color-mix(in_srgb,var(--ink),transparent_25%)]',
                  '[transition:background-color_var(--transition-control),color_var(--transition-control)]',
                  isActive(pathname, child, home)
                    ? 'bg-brand-50 text-brand-700!'
                    : 'hover:bg-brand-100 hover:text-brand-800',
                )}
              >
                <Icon name={child.icon} size="compact" />
                <span className="flex-1">{child.label}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    )
  }

  // اگر آیتم معمولی بود
  return (
    <Link
      href={item.href ?? '#'}
      className={cx(
        'flex items-center gap-3 rounded-sm px-3 py-[10px] text-sm font-semibold no-underline',
        '[color:color-mix(in_srgb,var(--ink),transparent_25%)]',
        '[transition:background-color_var(--transition-control),color_var(--transition-control)]',
        isItemActive
          ? 'bg-brand text-ink-inverse! hover:bg-brand-600'
          : 'hover:bg-brand-100 hover:text-brand-800',
      )}
      aria-current={isItemActive ? 'page' : undefined}
    >
      <Icon name={item.icon} size="nav" />
      <span className="flex-1">{item.label}</span>
      {item.badge === undefined ? null : (
        <span className="grid min-w-5 place-items-center rounded-pill bg-danger px-[6px] py-[1px] text-xs font-bold text-ink-inverse tabular-nums">
          {item.badge}
        </span>
      )}
    </Link>
  )
}

function isActive(pathname: string, item: NavItem, home: string): boolean {
  if (item.activePaths?.includes(pathname)) return true
  if (item.href === undefined) return false
  if (item.href === home) return pathname === home
  if (item.href === '/admin/customers' && pathname.startsWith('/admin/customer/')) return true
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}
