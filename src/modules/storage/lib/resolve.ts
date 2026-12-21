import type { StorageBackend } from '../types'
import { parseKey, publicUrlOf } from './paths'

/** The backend available to this process for image writes. */
export function storageMode(): 'public' | 'blob' | 'read-only' {
  if (process.env.VERCEL !== '1' && process.env.VERCEL !== 'true') return 'public'
  return process.env.BLOB_READ_WRITE_TOKEN?.trim() ? 'blob' : 'read-only'
}

/** Resolves the image URL without requesting the Blob API. */
export function resolveStoredUrl(stored: string, key: string | null = null): string | null {
  if (storageMode() !== 'read-only') return stored

  const local = stored.startsWith('uploads/') ? `/${stored}` : stored
  if (local.startsWith('/uploads/')) {
    const base = 'https://storage.invalid'
    const url = new URL(local, base)
    if (url.origin === base && url.pathname.startsWith('/uploads/') && !/%(?:2f|5c)/i.test(url.pathname)) {
      return `${url.pathname}${url.search}${url.hash}`
    }
    return null
  }

  return publicFallbackOf(stored, key)
}

/** Which backend a stored value names, from the value's shape alone. */
export function classifyStoredUrl(stored: string): StorageBackend {
  if (stored.startsWith('http://') || stored.startsWith('https://')) return 'vercel-blob'
  return 'public'
}

/** The local path for a legacy Blob record that has a copy under public/uploads. */
export function publicFallbackOf(stored: string, key: string | null): string | null {
  if (classifyStoredUrl(stored) !== 'vercel-blob') return null
  if (key !== null && parseKey(key) !== null) return publicUrlOf(key)

  if (!URL.canParse(stored)) return null
  const url = new URL(stored)
  if (!url.hostname.endsWith('.public.blob.vercel-storage.com')) return null
  const pathname = url.pathname.slice(1)
  return parseKey(pathname) === null ? null : publicUrlOf(pathname)
}
