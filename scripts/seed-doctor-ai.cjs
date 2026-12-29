const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')

const root = path.resolve(__dirname, '..')
const directory = path.join(root, 'scratch', 'doctor-ai')
fs.mkdirSync(directory, { recursive: true })
const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8')
  .replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"')
  .replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "./client"')
if (!/provider\s*=\s*"sqlite"/.test(schema) || !schema.includes('output = "./client"')) {
  throw new Error('Expected an isolated SQLite schema')
}
fs.writeFileSync(path.join(directory, 'schema.prisma'), schema)
process.env.DATABASE_URL = 'file:./doctor-ai.db'
process.env.DIRECT_URL = process.env.DATABASE_URL
process.env.NEXTAUTH_SECRET = randomUUID() + randomUUID()
process.env.DOCTOR_AI_SEED = '1'
fs.closeSync(fs.openSync(path.join(directory, 'doctor-ai.db'), 'a'))
const cli = path.join(root, 'node_modules/prisma/build/index.js')
for (const args of [['generate'], ['db', 'push', '--skip-generate']]) {
  execFileSync(process.execPath, [cli, ...args, '--schema', path.join(directory, 'schema.prisma')], {
    cwd: root, stdio: 'inherit',
  })
}
// Only this seed process imports the SQLite client. The web app keeps its own client.
const client = require(path.join(directory, 'client'))
require.cache[require.resolve('@prisma/client')] = require.cache[require.resolve(path.join(directory, 'client'))]
if (!client.PrismaClient) throw new Error('Missing SQLite client')
require('tsx/cjs')
require('../prisma/seed.ts')
