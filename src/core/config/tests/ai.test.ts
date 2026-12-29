import { describe, expect, it } from 'vitest'

import { aiEnabled } from '../ai'

describe('AI_ENABLED', () => {
  it('leaves the assistants on when the variable is not set at all', () => {
    expect(aiEnabled({})).toBe(true)
  })

  it.each(['true', 'TRUE', '1', 'yes', '', '  ', 'anything'])('is on for «%s»', (value) => {
    expect(aiEnabled({ AI_ENABLED: value })).toBe(true)
  })

  it.each(['false', 'False', 'FALSE', ' false ', '0', 'off', 'no'])('is off for «%s»', (value) => {
    expect(aiEnabled({ AI_ENABLED: value })).toBe(false)
  })
})
