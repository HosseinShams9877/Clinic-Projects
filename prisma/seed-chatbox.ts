/**
 * The chat box's own seed: the starting questions and answers, published.
 *
 *   npm run db:seed:chatbox            every active clinic
 *   npm run db:seed:chatbox -- aria    one clinic, by its slug
 *
 * It is apart from `seed.ts` because it is safe where that one is not: it adds
 * only the questions a clinic does not hold yet and changes nothing else, so it
 * can be run on a database with real data, and run again after the catalog grows.
 * The questions are the catalog's (`src/app/_chat-faq/catalog.ts`); none states a
 * fact about one clinic. What a clinic's services cost and who its doctors are is
 * not seeded at all — the chat box reads those rows live on every question.
 */

import { loadEnvConfig } from '@next/env'

import { storeSamples } from '@/app/_chat-faq/samples'
import { unscopedPrisma } from '@/core/db'
import { realClock } from '@/core/lib'

async function main(now: Date, slug: string | undefined): Promise<void> {
  // Before `unscopedPrisma()`, which is the first thing here to ask for the
  // database's address; `.env` is in the project root, wherever this was run from.
  loadEnvConfig(process.cwd())

  const client = unscopedPrisma()
  const tenants = await client.tenant.findMany({
    where: { isActive: true, ...(slug === undefined ? {} : { slug }) },
    orderBy: { createdAt: 'asc' },
    select: { id: true, slug: true, name: true },
  })
  if (tenants.length === 0) {
    console.log(slug === undefined ? 'No active clinic to seed.' : `No active clinic "${slug}".`)
    return
  }
  for (const tenant of tenants) {
    const added = await storeSamples(client, tenant.id, { userId: null, publish: true, now })
    const held = await client.chatFaq.count({ where: { tenantId: tenant.id } })
    console.log(`  ${tenant.slug} — ${tenant.name}: ${added} questions added, ${held} held.`)
  }
  console.log('Chat box seeded. Services, prices and doctors are read live and need no seed.')
}

main(realClock(), process.argv[2]).catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
