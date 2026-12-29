'use client'

/**
 * What the signed-in person may do, for the buttons a client component draws.
 *
 * A button is not a permission: every action checks the session again on the
 * server, and this decides nothing there. It exists so that a tick in the staff
 * page changes what a person sees — a doctor given «ثبت نتیجه‌ی نوبت» gets the
 * result button, and a secretary who lost «ثبت پرداخت» stops seeing a button that
 * would only answer with a refusal. The panel's shell fills it from the same
 * `can()` the server uses, so the two never name different sets.
 */

import { createContext, useContext, type ReactNode } from 'react'

import type { Permission } from '@/core/constants'

/** `null` outside a panel shell, where there is no person to ask about. */
const Held = createContext<ReadonlySet<Permission> | null>(null)

export function Capabilities({
  held,
  children,
}: {
  readonly held: readonly Permission[]
  readonly children: ReactNode
}) {
  return <Held.Provider value={new Set(held)}>{children}</Held.Provider>
}

/**
 * Whether the signed-in person holds a permission.
 *
 * Outside a panel shell it answers `true`, so a component drawn on its own (a test,
 * a story) shows everything and the server's check stays the only gate.
 */
export function useCan(permission: Permission): boolean {
  const held = useContext(Held)
  return held === null || held.has(permission)
}
