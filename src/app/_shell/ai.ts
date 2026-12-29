/**
 * The `AI_ENABLED` switch, at the two places the app router meets it.
 *
 * With the switch off the product has no assistants: their pages are not found —
 * the answer any other missing page gives, and not a redirect that would admit a
 * page is there — and their server actions refuse, because a hidden button is not
 * what stops a request written by hand.
 */

import { notFound } from 'next/navigation'

import { AI_VARIABLE, aiEnabled } from '@/core/config'

/** For an assistant's page: renders the not-found page while the switch is off. */
export function requireAiPage(): void {
  if (!aiEnabled()) notFound()
}

/** For an assistant's server action: refuses while the switch is off. */
export function requireAi(): void {
  if (!aiEnabled()) throw new AiDisabledError()
}

export class AiDisabledError extends Error {
  constructor() {
    super(`The assistants are switched off (${AI_VARIABLE}=false).`)
    this.name = 'AiDisabledError'
  }
}
