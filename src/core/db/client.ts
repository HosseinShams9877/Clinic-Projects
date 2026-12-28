import { PrismaClient } from '@prisma/client'

import { getEnv } from '@/core/config/env'

import { tenantExtension } from './extension'

/**
 * The client for a URL, with the tenant extension applied.
 */
export function createPrismaClient(url: string): PrismaClient {
  return new PrismaClient({ datasources: { db: { url } } }).$extends(tenantExtension) as unknown as PrismaClient
}

/**
 * A client without the tenant extension.
 */
export function createUnscopedClient(url: string): PrismaClient {
  return new PrismaClient({ datasources: { db: { url } } })
}

interface WebClients {
  readonly url: string
  scoped?: PrismaClient
  unscoped?: PrismaClient
}

const devGlobal = globalThis as typeof globalThis & { clinicPrismaClients?: WebClients }
let webClients: WebClients | undefined

function clientsForWeb(): WebClients {
  const url = getEnv().databaseUrl
  const development = process.env.NODE_ENV === 'development'
  const cached = development ? devGlobal.clinicPrismaClients : webClients
  if (cached?.url === url) return cached

  const next: WebClients = { url }
  if (development) devGlobal.clinicPrismaClients = next
  else webClients = next
  return next
}

export function prisma(): PrismaClient {
  const clients = clientsForWeb()
  return (clients.scoped ??= createPrismaClient(clients.url))
}

export function unscopedPrisma(): PrismaClient {
  const clients = clientsForWeb()
  return (clients.unscoped ??= createUnscopedClient(clients.url))
}
