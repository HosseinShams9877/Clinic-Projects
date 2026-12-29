// @vitest-environment jsdom
/**
 * «اختیارات» — the Options tab as a form a manager can actually use.
 *
 * The tab used to render eight disabled checkboxes with no submit, and showed any
 * toggle whose label mentioned «پزشک» or «قیمت» as off whatever the row held. These
 * cases pin the three things that made it symbolic and no longer are:
 *
 * - every box shows the **stored** value, the doctor's and the price one included;
 * - every box can be ticked and unticked;
 * - the save posts the form to `saveTogglesAction` — ticked boxes only, which is how a
 *   browser sends them and why the action walks the closed list instead of the keys —
 *   and then says so.
 *
 * The action is mocked: what it does with the post is `tabs.test.ts`'s subject, against
 * a real database. Here the question is what the form sends and what it shows.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TOGGLE_DEFAULTS, TOGGLES, type Toggle } from '@/modules/roles-permissions'

import type { ActionResult } from './actions'
import { OptionsForm } from './settings-forms'

const saveToggles = vi.hoisted(() => vi.fn())

vi.mock('./actions', () => ({ saveTogglesAction: saveToggles }))

/** One label per toggle, in the list's order — the doctor's and the price one named as the page names them. */
const TOGGLE_LABELS = Object.fromEntries(
  TOGGLES.map((toggle) => [toggle, { label: `label ${toggle}`, description: `about ${toggle}` }]),
) as Readonly<Record<Toggle, { readonly label: string; readonly description: string }>>

const LABELS = {
  toggles: 'toggles',
  overrides: 'overrides',
  overrideModule: 'module',
  overrideImplementation: 'implementation',
  addOverride: 'add',
  removeOverride: 'remove',
  save: 'save options',
  saved: 'options saved',
  noOverrides: 'none',
}

/** Every toggle on — the row a manager who ticked all eight would have stored. */
const ALL_ON = Object.fromEntries(TOGGLES.map((toggle) => [toggle, true])) as Record<
  Toggle,
  boolean
>

function box(toggle: Toggle): HTMLInputElement {
  return screen.getByRole('checkbox', { name: new RegExp(`label ${toggle}`) })
}

/** The toggle names the last submit posted as ticked. */
function postedToggles(): string[] {
  const form = saveToggles.mock.calls.at(-1)?.[1] as FormData
  return [...form.keys()]
}

beforeEach(() => {
  saveToggles.mockReset()
  saveToggles.mockResolvedValue({ ok: true, message: null } satisfies ActionResult)
})

describe('OptionsForm', () => {
  it('shows each toggle at its stored value, the doctor and price toggles included', () => {
    render(<OptionsForm toggles={ALL_ON} toggleLabels={TOGGLE_LABELS} labels={LABELS} />)

    for (const toggle of TOGGLES) {
      expect(box(toggle)).toBeChecked()
      expect(box(toggle)).toBeEnabled()
    }
  })

  it('shows the documented defaults as they are: four on, four off', () => {
    render(<OptionsForm toggles={TOGGLE_DEFAULTS} toggleLabels={TOGGLE_LABELS} labels={LABELS} />)

    for (const toggle of TOGGLES) {
      expect(box(toggle).checked).toBe(TOGGLE_DEFAULTS[toggle])
    }
  })

  it('posts the ticked boxes and leaves an unticked one out, then confirms the save', async () => {
    const user = userEvent.setup()
    render(<OptionsForm toggles={ALL_ON} toggleLabels={TOGGLE_LABELS} labels={LABELS} />)
    expect(screen.queryByText(LABELS.saved)).not.toBeInTheDocument()

    await user.click(box('SECRETARY_DISCOUNT'))
    expect(box('SECRETARY_DISCOUNT')).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: LABELS.save }))

    await waitFor(() => expect(saveToggles).toHaveBeenCalledTimes(1))
    expect(postedToggles()).toEqual(TOGGLES.filter((toggle) => toggle !== 'SECRETARY_DISCOUNT'))
    expect(await screen.findByText(LABELS.saved)).toBeInTheDocument()
    // The box keeps what the manager chose; it does not spring back to the old value.
    expect(box('SECRETARY_DISCOUNT')).not.toBeChecked()
  })

  it('ticks a default-off toggle on and posts it', async () => {
    const user = userEvent.setup()
    render(<OptionsForm toggles={TOGGLE_DEFAULTS} toggleLabels={TOGGLE_LABELS} labels={LABELS} />)

    await user.click(box('SECRETARY_EDIT_PRICE'))
    await user.click(screen.getByRole('button', { name: LABELS.save }))

    await waitFor(() => expect(saveToggles).toHaveBeenCalledTimes(1))
    expect(postedToggles()).toContain('SECRETARY_EDIT_PRICE')
    expect(postedToggles()).not.toContain('DOCTOR_CLOSE_OWN_HOURS')
  })

  it('shows the refusal and no confirmation when the server does not keep the change', async () => {
    saveToggles.mockResolvedValue({ ok: false, message: 'refused' } satisfies ActionResult)
    const user = userEvent.setup()
    render(<OptionsForm toggles={ALL_ON} toggleLabels={TOGGLE_LABELS} labels={LABELS} />)

    await user.click(screen.getByRole('button', { name: LABELS.save }))

    expect(await screen.findByText('refused')).toBeInTheDocument()
    expect(screen.queryByText(LABELS.saved)).not.toBeInTheDocument()
  })
})
