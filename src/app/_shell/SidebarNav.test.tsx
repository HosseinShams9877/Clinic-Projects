// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SidebarNav } from './SidebarNav'
import type { NavItem } from './navigation'

afterEach(cleanup)

const nav: NavItem[] = [
  {
    label: 'Finance',
    icon: 'invoice',
    children: [{ label: 'Expenses', icon: 'money', href: '/admin/operations/expenses' }],
  },
  {
    label: 'Team',
    icon: 'staff',
    children: [{ label: 'Attendance', icon: 'clock', href: '/admin/operations/attendance' }],
  },
]

it('expands the current section, supports collapsing it and keeps a single section open', () => {
  const { rerender } = render(
    <SidebarNav nav={nav} pathname="/admin/operations/expenses" home="/admin" />,
  )
  const button = (name: string) => screen.getByRole('button', { name })
  expect(screen.getByRole('link', { name: 'Expenses' }).getAttribute('aria-current')).toBe('page')
  fireEvent.click(button('Finance'))
  expect(screen.queryByRole('link')).toBeNull()
  fireEvent.click(button('Finance'))
  fireEvent.click(button('Team'))
  expect(button('Finance').getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('link').textContent).toBe('Attendance')
  fireEvent.click(button('Finance'))
  rerender(<SidebarNav nav={nav} pathname="/admin/operations/attendance" home="/admin" />)
  expect(button('Team').getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('link', { name: 'Attendance' }).getAttribute('aria-current')).toBe('page')
})
