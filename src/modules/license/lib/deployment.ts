import { createPublicKey, verify } from 'node:crypto'

import { PermissionError } from '@/core/types'

type LicenseStatus = 'unlimited' | 'valid' | 'expired' | 'invalid'
type VerifiedLicense = { readonly expiresAt: number | null } | 'invalid'

const TOKEN = /^v1\.(permanent|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\.[A-Za-z0-9_-]{86}$/
// Ed25519 uses a 64-byte signature and a 44-byte SPKI DER public key.
const PUBLIC_KEY = /^[A-Za-z0-9_-]{59}$/

// A Node process reuses the verification result. Expiration is evaluated on every check.
let cached: { token: string; publicKey: string; license: VerifiedLicense } | undefined

export function deploymentLicenseStatus(now: Date): LicenseStatus {
  const token = process.env.CLINIC_LICENSE?.trim()
  if (!token) return 'unlimited'

  const publicKey = process.env.CLINIC_LICENSE_PUBLIC_KEY?.trim() ?? ''
  if (cached?.token !== token || cached.publicKey !== publicKey) {
    cached = { token, publicKey, license: verifyLicense(token, publicKey) }
  }

  const { license } = cached
  if (license === 'invalid') return 'invalid'
  if (license.expiresAt !== null && now.getTime() >= license.expiresAt) return 'expired'
  return 'valid'
}

export class StaffLicenseError extends PermissionError {
  constructor(readonly status: 'expired' | 'invalid') {
    super('The deployment license does not allow staff access.', {
      messageKey: status === 'expired' ? 'license.expired' : 'license.invalidKey',
    })
  }
}

export function assertStaffLicense(now: Date): void {
  const status = deploymentLicenseStatus(now)
  if (status === 'expired' || status === 'invalid') throw new StaffLicenseError(status)
}

function verifyLicense(token: string, publicKey: string): VerifiedLicense {
  if (!TOKEN.test(token) || !PUBLIC_KEY.test(publicKey)) return 'invalid'
  const signatureStart = token.lastIndexOf('.')
  const payload = token.slice(0, signatureStart)
  const term = payload.slice('v1.'.length)
  const encodedSignature = token.slice(signatureStart + 1)

  const date = term === 'permanent' ? null : new Date(term)
  if (
    date !== null &&
    (!Number.isFinite(date.getTime()) || date.toISOString() !== term.replace('Z', '.000Z'))
  ) {
    return 'invalid'
  }

  try {
    const keyBytes = Buffer.from(publicKey, 'base64url')
    const signature = Buffer.from(encodedSignature, 'base64url')
    if (
      keyBytes.toString('base64url') !== publicKey ||
      signature.toString('base64url') !== encodedSignature
    ) {
      return 'invalid'
    }

    const key = createPublicKey({ key: keyBytes, format: 'der', type: 'spki' })
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(payload), key, signature)) {
      return 'invalid'
    }
  } catch {
    return 'invalid'
  }

  return { expiresAt: date?.getTime() ?? null }
}
