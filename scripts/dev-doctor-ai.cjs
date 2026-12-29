// Local demo only. Keep the normal PostgreSQL client and .env untouched.
const { existsSync } = require('node:fs')
const { createServer } = require('node:http')
const { randomUUID } = require('node:crypto')
const path = require('node:path')

const directory = path.join(__dirname, '..', 'scratch', 'doctor-ai')
if (process.env.NODE_ENV === 'production' || !existsSync(path.join(directory, 'doctor-ai.db'))) {
  throw new Error('Use development mode and run node scripts/seed-doctor-ai.cjs first')
}
process.env.NODE_ENV = 'development'
process.env.DATABASE_URL = 'file:./doctor-ai.db'
process.env.DIRECT_URL = process.env.DATABASE_URL
process.env.NEXTAUTH_SECRET = randomUUID() + randomUUID()
process.env.MULTI_TENANT = 'true'
process.env.SMS_PROVIDER_KEY = ''
const clientPath = require.resolve(path.join(directory, 'client'))
require(clientPath)
require.cache[require.resolve('@prisma/client')] = require.cache[clientPath]

const hostname = '127.0.0.1'
const port = 3297
const app = require('next')({ dev: true, webpack: true, hostname, port })
app.prepare().then(() => {
  createServer(app.getRequestHandler()).listen(port, hostname, () => {
    console.log('SQLite demo on http://127.0.0.1:3297/admin/assistant?report=doctors')
  })
})
