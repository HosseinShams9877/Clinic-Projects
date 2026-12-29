/**
 * The same page under each staff panel.
 *
 * A permission is what opens a page, and a role is only the door a person walks
 * in by: the manager's services page, a secretary's and a doctor's are one page
 * at three addresses. Whatever one of them writes, all three are showing.
 */

import { revalidatePath } from 'next/cache'

import type { Panel } from './navigation'

/** The three panels a staff member's role opens. */
export type StaffPanel = Exclude<Panel, 'account'>

export const STAFF_PANELS = [
  'admin',
  'reception',
  'doctor',
] as const satisfies readonly StaffPanel[]

/** Marks one page stale under every staff panel, e.g. `revalidatePanels('services')`. */
export function revalidatePanels(...pages: readonly string[]): void {
  for (const panel of STAFF_PANELS) {
    for (const page of pages) revalidatePath(`/${panel}/${page}`)
  }
}

/**
 * Marks every panel's shell stale: its sidebar is built from what the person may
 * do, so a change to anyone's permissions is a change to a sidebar.
 */
export function revalidatePanelShells(): void {
  for (const panel of STAFF_PANELS) revalidatePath(`/${panel}`, 'layout')
}
