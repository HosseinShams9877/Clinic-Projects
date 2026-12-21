/**
 * Writes use Blob on Vercel and the public folder on self-hosted installations.
 */

import { put } from '@vercel/blob'

import { realClock } from '@/core/lib/clock'
import { ValidationError, DomainError } from '@/core/types'

import {
  ALLOWED_IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  type StoredFile,
  type UploadInput,
} from '../types'
import {
  filenameFor,
  keyOf,
  publicPathOf,
  publicUrlOf,
  TENANT_WIDE_CLINIC_SEGMENT,
} from './paths'
import { storageMode } from './resolve'

/** Stores one file in the configured writable backend. */
export async function storeFile(input: UploadInput): Promise<StoredFile> {
  const mode = storageMode()
  if (mode === 'read-only') {
    throw new DomainError('Image storage on Vercel requires BLOB_READ_WRITE_TOKEN for uploads.', {
      messageKey: 'storage.readOnly',
    })
  }

  if (input.bytes.byteLength === 0) {
    throw new ValidationError('The uploaded file is empty.', {
      messageKey: 'storage.emptyFile',
    })
  }
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new ValidationError('The uploaded file is too large.', {
      messageKey: 'storage.fileTooLarge',
    })
  }
  if (!ALLOWED_IMAGE_TYPES.includes(input.contentType)) {
    throw new ValidationError('The uploaded file type is not supported.', {
      messageKey: 'storage.unsupportedType',
    })
  }

  const filename = filenameFor(input.filename, realClock())
  const key = keyOf({
    tenantSlug: input.scope.tenantId,
    clinicSegment: input.scope.clinicId ?? TENANT_WIDE_CLINIC_SEGMENT,
    kind: input.kind,
    ownerId: input.ownerId,
    filename,
  })

  const contentType = input.contentType
  const size = input.bytes.byteLength
  const buffer = Buffer.from(input.bytes)

  if (mode === 'blob') {
    try {
      const result = await put(key, buffer, {
        access: 'public',
        contentType,
        addRandomSuffix: false,
      })
      return { url: result.url, backend: 'vercel-blob', key, size, contentType }
    } catch (error) {
      throw blobFailure(error, key)
    }
  }

  if (await tryPublicWrite(key, buffer)) {
    return { url: publicUrlOf(key), backend: 'public', key, size, contentType }
  }

  throw new DomainError('The public uploads directory rejected the write.', {
    messageKey: 'storage.writeFailed',
  })
}

/**
 * The public-folder write, as a value rather than a throw.
 */
async function tryPublicWrite(key: string, buffer: Buffer): Promise<boolean> {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const { dirname } = await import('node:path')
  try {
    const absolute = publicPathOf(key)
    await mkdir(dirname(absolute), { recursive: true })
    await writeFile(absolute, buffer)
    return true
  } catch {
    return false
  }
}

/**
 * The failure a blob write becomes when the fallback is unavailable.
 */
function blobFailure(error: unknown, key: string): DomainError {
  return new DomainError('The blob store rejected the write.', {
    messageKey: 'storage.blobUnavailable',
    detail: { key },
    cause: error,
  })
}
