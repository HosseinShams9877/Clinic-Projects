import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

import { parseKey, publicPathOf } from '@/modules/storage'

// The production static-file index does not include uploads written after startup.
export const dynamic = 'force-dynamic'

const contentTypes = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
])

type UploadContext = { params: Promise<{ key: string[] }> }

export async function GET(request: Request, { params }: UploadContext) {
  const { key: segments } = await params
  if (!segments.every((segment) => /^[a-zA-Z0-9._-]+$/.test(segment) && !segment.endsWith('.'))) {
    return new Response(null, { status: 404 })
  }

  const key = segments.join('/')
  if (parseKey(key) === null) return new Response(null, { status: 404 })

  try {
    const bytes = await readFile(publicPathOf(key))
    const contentType = contentTypes.get(extname(key).toLowerCase()) ?? 'application/octet-stream'
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
      headers: {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'Content-Length': String(bytes.byteLength),
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR') {
      return new Response(null, { status: 404 })
    }
    throw error
  }
}

export const HEAD = GET
