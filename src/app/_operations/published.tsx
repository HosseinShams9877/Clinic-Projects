import { copy } from '@/app/_operations/catalog'
import { connection } from 'next/server'
import Link from 'next/link'
import { Block } from './block'
export { Block } from './block'
import { cache } from 'react'
import { resolveTenantId } from '@/app/_shell/tenant'
import { prisma, runInTenantReadScope, tenantContextOf } from '@/core/db'
import { fromUtcInstant } from '@/core/localization'
import { realClock } from '@/core/lib/clock'
import { visible } from './rules'
import type { Data } from './catalog'

export const published = cache(async () => {
  await connection()
  const tenantId = await resolveTenantId()
  if (!tenantId) return []
  const now = fromUtcInstant(realClock())
  const rows = await runInTenantReadScope(
    tenantContextOf({ tenantId, role: 'public' }),
    prisma(),
    (tx) =>
      tx.operationRecord.findMany({
        where: {
          tenantId,
          scope: 'site',
          area: 'cms',
          kind: { in: ['live', 'content', 'layout'] },
        },
        select: { kind: true, ref: true, payload: true },
      }),
  )
  const layout = rows.find((r) => r.kind === 'layout')
  return [
    ...visible(
      rows.map((r) => ({ ...r, data: JSON.parse(r.payload) as Data })),
      now.localDate,
      now.localTime,
    ),
    ...(layout ? [JSON.parse(layout.payload) as Data] : []),
  ]
})

export async function Published({ page }: { page: string }) {
  const blocks = (await published()).filter((d) => d.page === page)
  return (
    <>
      {blocks.map((d, i) =>
        d.slug && page === copy.articles ? (
          <Link
            className="mx-auto my-6 block max-w-4xl rounded-xl border border-line bg-surface p-6 text-lg font-bold"
            key={i}
            href={'/articles/' + d.slug}
          >
            {d.title}
          </Link>
        ) : (
          <Block key={i} d={d} />
        ),
      )}
    </>
  )
}
