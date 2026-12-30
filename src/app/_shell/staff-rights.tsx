'use client'
import { createContext, useContext, type ReactNode } from 'react'
import type { Permission } from '@/core/constants'
const Rights = createContext<readonly Permission[]>([])
export function StaffRights({
  children,
  grants,
}: {
  children: ReactNode
  grants: readonly Permission[]
}) {
  return <Rights.Provider value={grants}>{children}</Rights.Provider>
}
export function useRight(permission: Permission) {
  return useContext(Rights).includes(permission)
}
