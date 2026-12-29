import { describe, expect, it } from 'vitest'
import { predict, shiftMinutes } from './report'

describe('scheduled doctor hours', () => {
  it('counts overlaps once and excludes gaps between split shifts', () => {
    expect(shiftMinutes([
      { startTime: '13:00', endTime: '14:30' },
      { startTime: '08:00', endTime: '10:00' },
      { startTime: '09:00', endTime: '11:00' },
    ])).toBe(270)
    expect(shiftMinutes([])).toBe(0)
  })
})

describe('hourly forecast', () => {
  const week = { count: 20, completed: 15, patients: 7, absent: 3, net: 6000000, hours: 42, hourly: 6000000 / 42 }
  it('requires four complete weekly observations', () => {
    expect(predict([week, week, week])).toBeNull()
    expect(predict([week, week, week, { ...week, hours: 0 }])).toBeNull()
    expect(predict([week, week, week, { ...week, net: -1 }])).toBeNull()
    expect(predict([week, week, week, week])).toBeGreaterThan(0)
  })
})
