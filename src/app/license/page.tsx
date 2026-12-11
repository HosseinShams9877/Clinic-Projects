import { notFound } from 'next/navigation'
import { connection } from 'next/server'

import { signOut } from '@/app/_shell/actions'
import { realClock } from '@/core/lib/clock'
import { deploymentLicenseStatus, LICENSE_BLOCK_SENTENCES, LICENSE_SIGN_OUT } from '@/modules/license'

export default async function LicensePage() {
  await connection()

  const status = deploymentLicenseStatus(realClock())
  if (status !== 'expired' && status !== 'invalid') notFound()

  const message = LICENSE_BLOCK_SENTENCES[status === 'expired' ? 'EXPIRED' : 'INVALID']

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-4 px-6 py-12">
      <h1 className="text-2xl font-bold">{message.title}</h1>
      <p>{message.fix}</p>
      <form action={signOut}>
        <button className="rounded-md border px-4 py-2" type="submit">
          {LICENSE_SIGN_OUT}
        </button>
      </form>
    </main>
  )
}
