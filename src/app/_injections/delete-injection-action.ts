'use server'

import { revalidatePath } from 'next/cache'

import { prisma } from '@/core/db'
import { realClock } from '@/core/lib/clock'
import { assertStaffLicense } from '@/modules/license'

export async function deleteInjection(
  id: string,
): Promise<{ readonly ok: true } | { readonly ok: false }> {
  try {
    assertStaffLicense(realClock())
    await prisma().injectionRecord.delete({ where: { id } })
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch {
    return { ok: false }
  }
}