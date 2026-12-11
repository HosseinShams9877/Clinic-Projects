import { generateKeyPairSync, sign } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assertStaffLicense, deploymentLicenseStatus } from '@/modules/license'

const NOW = new Date('2026-10-06T10:00:00Z')
const EXPIRATION = '2026-10-06T10:00:00Z'
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const verificationKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url')

function issue(term: string): string {
  const payload = `v1.${term}`
  return `${payload}.${sign(null, Buffer.from(payload), privateKey).toString('base64url')}`
}

describe('deployment licensing', () => {
  beforeEach(() => {
    vi.stubEnv('CLINIC_LICENSE_PUBLIC_KEY', verificationKey)
  })

  it.each([undefined, '', '   '])('is unlimited with no configured token (%j)', (value) => {
    vi.stubEnv('CLINIC_LICENSE', value)
    vi.stubEnv('CLINIC_LICENSE_PUBLIC_KEY', 'unused')
    vi.stubEnv('LICENSE_KEY', 'existing-deployment-value')

    expect(deploymentLicenseStatus(NOW)).toBe('unlimited')
    expect(() => assertStaffLicense(NOW)).not.toThrow()
  })

  it('accepts a signed permanent license', () => {
    vi.stubEnv('CLINIC_LICENSE', issue('permanent'))
    expect(deploymentLicenseStatus(new Date('2100-01-01T00:00:00Z'))).toBe('valid')
  })

  it('expires at the signed UTC instant even after a successful check', () => {
    vi.stubEnv('CLINIC_LICENSE', issue(EXPIRATION))
    expect(deploymentLicenseStatus(new Date(NOW.getTime() - 1))).toBe('valid')
    expect(deploymentLicenseStatus(NOW)).toBe('expired')
    expect(() => assertStaffLicense(NOW)).toThrow(expect.objectContaining({ status: 'expired' }))
  })

  it.each(['2026-02-30T00:00:00Z', '2027-01-01T00:00:00+03:30', '2027-01-01', 'Permanent'])(
    'rejects a signed invalid expiration (%s)',
    (value) => {
      vi.stubEnv('CLINIC_LICENSE', issue(value))
      expect(deploymentLicenseStatus(NOW)).toBe('invalid')
    },
  )

  it('rejects malformed and modified tokens', () => {
    vi.stubEnv('CLINIC_LICENSE', 'malformed')
    expect(deploymentLicenseStatus(NOW)).toBe('invalid')

    vi.stubEnv('CLINIC_LICENSE', issue(EXPIRATION).replace(EXPIRATION, '2027-04-06T10:00:00Z'))
    expect(() => assertStaffLicense(NOW)).toThrow(expect.objectContaining({ status: 'invalid' }))
  })

  it('rejects missing, corrupt and mismatched verification keys', () => {
    const otherKey = generateKeyPairSync('ed25519').publicKey
    vi.stubEnv('CLINIC_LICENSE', issue('permanent'))
    for (const value of [undefined, '', 'a'.repeat(59), otherKey.export({ type: 'spki', format: 'der' }).toString('base64url')]) {
      vi.stubEnv('CLINIC_LICENSE_PUBLIC_KEY', value)
      expect(deploymentLicenseStatus(NOW)).toBe('invalid')
    }
  })

  it('restores access when the license is replaced', () => {
    vi.stubEnv('CLINIC_LICENSE', issue(EXPIRATION))
    expect(deploymentLicenseStatus(NOW)).toBe('expired')

    vi.stubEnv('CLINIC_LICENSE', issue('2027-10-06T10:00:00Z'))
    expect(deploymentLicenseStatus(NOW)).toBe('valid')
  })
})
