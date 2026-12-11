import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [privateKeyPath, term, ...extra] = process.argv.slice(2)

try {
  if (!privateKeyPath || !term || extra.length) throw new Error()
  if (term !== 'permanent') {
    const date = new Date(term)
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(term) ||
        date.toISOString() !== term.replace('Z', '.000Z')) {
      throw new Error()
    }
  }

  const key = createPrivateKey(readFileSync(privateKeyPath))
  if (key.asymmetricKeyType !== 'ed25519') throw new Error()

  const payload = `v1.${term}`
  console.log(`${payload}.${sign(null, Buffer.from(payload), key).toString('base64url')}`)
} catch {
  console.error('Usage: node scripts/issue-license.mjs <Ed25519 private PEM path> <permanent|YYYY-MM-DDTHH:mm:ssZ>')
  process.exitCode = 1
}
