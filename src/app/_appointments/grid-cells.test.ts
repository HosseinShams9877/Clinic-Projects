/**
 * The day grid's cell arithmetic.
 *
 * The case these exist for: the clinic changes «مدت هر نوبت» from ۳۰ to ۴۵ after a
 * day was already booked. The grid is cut to the new step, and every row booked under
 * the old one must still be on it, and no slot a session is running through may read
 * as free.
 */

import { describe, expect, it } from 'vitest'

import type { AppointmentRow, DoctorDayWindow } from '@/modules/appointments'

import { axisMinutes, cellAt, rowCoveringMinute, rowsStartingIn, stepOf } from './grid-cells'

const DOCTOR = 'doctor-1'

/** A doctor's day ۰۹:۰۰ تا ۱۲:۰۰ at the step a case names. */
function windowOf(slotMinutes: number): DoctorDayWindow {
  return {
    id: DOCTOR,
    name: 'پزشک',
    startMinute: 540,
    endMinute: 720,
    ranges: [{ startMinute: 540, endMinute: 720, slotMinutes }],
  }
}

/** One appointment row, as far as the arithmetic reads it. */
function row(id: string, localTime: string, durationMinutes: number, doctorId = DOCTOR) {
  return { id, doctorId, localTime, durationMinutes } as unknown as AppointmentRow
}

describe('stepOf', () => {
  it('is the range own step, and the clinic length for a range that carries none', () => {
    expect(stepOf(45, 30)).toBe(45)
    expect(stepOf(0, 45)).toBe(45)
  })
})

describe('cellAt', () => {
  it('spans one whole slot at the configured step', () => {
    expect(cellAt(windowOf(45), 540, 30)).toEqual({ start: 540, end: 585 })
    expect(cellAt(windowOf(45), 585, 30)).toEqual({ start: 585, end: 630 })
  })

  it('draws nothing at a minute inside a slot, because the slot cell already spans it', () => {
    // ۱۰:۰۰ is inside the ۰۹:۴۵ slot once the step is forty-five.
    expect(cellAt(windowOf(45), 600, 30)).toBeNull()
  })

  it('cuts the last slot at the end of the range', () => {
    // ۰۹:۰۰ تا ۱۲:۰۰ in fifty-minute steps: the last slot starts ۱۱:۳۰ and ends ۱۲:۰۰.
    expect(cellAt(windowOf(50), 690, 30)).toEqual({ start: 690, end: 720 })
  })

  it('is the minute alone outside every working range, and for a doctor with no window', () => {
    expect(cellAt(windowOf(45), 780, 30)).toEqual({ start: 780, end: 781 })
    expect(cellAt(null, 600, 30)).toEqual({ start: 600, end: 601 })
  })
})

describe('rowsStartingIn', () => {
  const rows = [
    row('a', '10:00', 30),
    row('b', '09:45', 15),
    row('c', '10:30', 30),
    row('d', '10:00', 30, 'doctor-2'),
  ]

  it('finds a row booked under the old step inside the new step slot', () => {
    // ۰۹:۴۵ تا ۱۰:۳۰ holds the ۰۹:۴۵ row and the off-step ۱۰:۰۰ one, in start order.
    expect(rowsStartingIn(rows, DOCTOR, 585, 630).map((r) => r.id)).toEqual(['b', 'a'])
  })

  it('leaves out a row that starts at the slot end, and another doctor rows', () => {
    expect(rowsStartingIn(rows, DOCTOR, 540, 585)).toEqual([])
    expect(rowsStartingIn(rows, 'doctor-2', 585, 630).map((r) => r.id)).toEqual(['d'])
  })
})

describe('rowCoveringMinute', () => {
  const rows = [row('long', '10:00', 60)]

  it('finds the earlier session still running through a later slot', () => {
    expect(rowCoveringMinute(rows, DOCTOR, 630)?.id).toBe('long')
  })

  it('is null at the row own start, at its end, and for another doctor', () => {
    expect(rowCoveringMinute(rows, DOCTOR, 600)).toBeNull()
    expect(rowCoveringMinute(rows, DOCTOR, 660)).toBeNull()
    expect(rowCoveringMinute(rows, 'doctor-2', 630)).toBeNull()
  })
})

describe('axisMinutes', () => {
  it('lists every slot start at the range step', () => {
    expect(axisMinutes([windowOf(45)], [], 30)).toEqual([540, 585, 630, 675])
  })

  it('keeps a line for a row that is off the step or outside the working hours', () => {
    const rows = [row('off-step', '10:00', 30), row('late', '13:15', 30)]

    expect(axisMinutes([windowOf(45)], rows, 30)).toEqual([540, 585, 600, 630, 675, 795])
  })

  it('uses the clinic length for a range with no step of its own', () => {
    expect(axisMinutes([windowOf(0)], [], 45)).toEqual([540, 585, 630, 675])
  })
})

describe('a day booked under thirty minutes, drawn at forty-five', () => {
  // Booked while the clinic was on ۳۰: ۰۹:۰۰, ۰۹:۳۰, ۱۰:۰۰ and a ۶۰-minute ۱۱:۰۰.
  const rows = [
    row('r1', '09:00', 30),
    row('r2', '09:30', 30),
    row('r3', '10:00', 30),
    row('r4', '11:00', 60),
  ]
  const window = windowOf(45)

  it('draws every row exactly once', () => {
    const drawn: string[] = []
    for (const minute of axisMinutes([window], rows, 30)) {
      const cell = cellAt(window, minute, 30)
      if (cell === null) continue
      drawn.push(...rowsStartingIn(rows, DOCTOR, cell.start, cell.end).map((r) => r.id))
    }

    expect(drawn.sort()).toEqual(['r1', 'r2', 'r3', 'r4'])
  })

  it('does not leave a slot a session is running through looking free', () => {
    // The ۱۱:۱۵ slot starts nothing, and the ۱۱:۰۰ session runs through all of it.
    const cell = cellAt(window, 675, 30)
    expect(cell).toEqual({ start: 675, end: 720 })
    expect(rowsStartingIn(rows, DOCTOR, 675, 720)).toEqual([])
    expect(rowCoveringMinute(rows, DOCTOR, 675)?.id).toBe('r4')
  })
})
