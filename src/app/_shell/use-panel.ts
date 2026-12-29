'use client'

/**
 * The panel a client component is rendered in, read from the address.
 *
 * A form shared by the three panels calls an action that resolves the caller's own
 * panel, and the address is where that is written: `/reception/leads` is the
 * secretary's, `/doctor/leads` a doctor's who was given the same permission. The
 * action still resolves the session and refuses a panel the role does not open, so
 * this decides nothing — it only saves every shared form a `panel` prop.
 */

import { usePathname } from 'next/navigation'

import type { StaffPanel } from './panel-paths'

export function useStaffPanel(): StaffPanel {
  const first = usePathname().split('/')[1]
  return first === 'reception' || first === 'doctor' ? first : 'admin'
}
