/**
 * The one switch for everything the product calls an assistant.
 *
 * `AI_ENABLED=false` turns the whole of it off — the manager's and the desk's
 * assistants, the campaign assistant's card, the public chat box and the page that
 * sets it up — as if the product had none of them. Leaving the variable out, or
 * giving it any other value, leaves them on: a clinic that never heard of the
 * variable keeps what it has.
 *
 * It is read here and not through `getEnv()`: that loader validates the whole
 * environment and throws on a missing secret, and a page deciding whether to draw a
 * button must not be the place a boot error surfaces. The variable is server-side
 * only (no `NEXT_PUBLIC_` copy), so a client component is told by the server
 * component that renders it.
 */

/** The values that switch the assistants off, compared case-insensitively. */
const OFF = new Set(['false', '0', 'off', 'no'])

/** The variable's name, for the messages and documents that mention it. */
export const AI_VARIABLE = 'AI_ENABLED'

/** Whether the assistants are on. `source` is the environment to read, for tests. */
export function aiEnabled(
  source: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const value = source[AI_VARIABLE]
  if (value === undefined) return true
  return !OFF.has(value.trim().toLowerCase())
}
