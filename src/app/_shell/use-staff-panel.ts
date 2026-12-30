'use client'
import { usePathname } from 'next/navigation'
// Select links and action parameters only. The server independently resolves the session.
export function useStaffPanel() {
  const path = usePathname()
  return path.startsWith('/admin/') ? 'admin' : path.startsWith('/doctor/') ? 'doctor' : 'reception'
}
