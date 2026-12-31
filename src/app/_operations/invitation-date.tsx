'use client'

import { useState } from 'react'
import { Field } from '@/core/components/form'
import { JalaliDatePicker } from '@/core/components/date-picker'
import { copy } from './catalog'

export function InvitationDate({ initial, min }: { initial: string; min?: string }) {
  const [day, setDay] = useState(initial)
  return (
    <Field label={copy.dayLabel} required>
      <JalaliDatePicker name="day" value={day} onChange={setDay} min={min} />
    </Field>
  )
}
