'use server'
import { copy } from '@/app/_operations/catalog'
import { revalidatePath } from 'next/cache'
import { prisma, runInTenantScope, type TransactionClient } from '@/core/db'
import { authorize, load } from './store'
import { change } from './transactions'
import { check, Invalid } from './rules'
import type { Area, Staff, Data } from './catalog'

export async function submit(
  panel: Staff,
  area: Area,
  scope: string,
  version: number,
  form: FormData,
) {
  const session = await authorize(panel, area)
  const transaction = <T>(fn: (tx: TransactionClient) => Promise<T>) =>
    runInTenantScope(session.permissions, prisma(), fn, { timeout: 20000, maxWait: 5000 })
  try {
    const task = await transaction(async (tx) => {
      const s = await load(tx, session, panel, area, scope)
      await s.lock(version)
      return change(s, form)
    })
    if (task) {
      const result = await task.run()
      check(result, copy.unknownResult)
      await transaction(async (tx) => {
        const where = { tenantId: session.tenantId, scope, area, kind: 'recipient', ref: task.ref }
        await tx.operationRecord.updateMany({
          where: { tenantId: session.tenantId, scope, area, kind: 'version' },
          data: { revision: { increment: 1 } },
        })
        const row = await tx.operationRecord.findFirstOrThrow({ where })
        const d = JSON.parse(row.payload) as Data
        check(
          d.attempt === task.attempt &&
            ['SENDING', 'UNKNOWN', 'SENT', 'SUBMITTED'].includes(d.status!),
        )
        const payload = JSON.stringify({
          ...d,
          status: result.status,
          error: result.error || '',
          provider: result.providerMessageId || d.provider || '',
        })
        check(
          (
            await tx.operationRecord.updateMany({
              where: { ...where, revision: row.revision },
              data: { payload, revision: { increment: 1 } },
            })
          ).count === 1,
        )
      })
    }
    revalidatePath('/' + panel + '/operations/' + area)
    if (area === 'cms') revalidatePath('/', 'layout')
    if (area === 'receivables') {
      revalidatePath('/account/payments')
      revalidatePath('/admin/customer/[id]', 'page')
      revalidatePath('/reception/customers/[id]', 'page')
      revalidatePath('/doctor/customers/[id]', 'page')
    }
    return { ok: true, message: task ? copy.checkResult : copy.saved }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, message: e.message }
    console.error(
      'operation',
      area,
      e instanceof Error ? e.name : 'error',
      e && typeof e === 'object' && 'code' in e ? e.code : '',
    )
    return { ok: false, message: copy.failed }
  }
}
