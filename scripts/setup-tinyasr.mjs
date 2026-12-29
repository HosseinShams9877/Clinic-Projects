// Optional local assets. See docs/reception-assistant.md for distribution terms.
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'

const repo =
  'https://raw.githubusercontent.com/dkaraush/tinyasr/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0/web/'
const models =
  'https://huggingface.co/TelegramMessenger/TinyASR/resolve/fd84d0d9d53869464859e521b7e783ddae89f056/models/'
const target = new URL('../public/tinyasr/', import.meta.url)
await mkdir(target, { recursive: true })
const parts = []
for (const [name, base, sha] of [
  ['tinyasr.wasm', repo, 'FEAF674F85B66FF80243397F3C10F103D5EEF92FFAE277490601EA45AF2EB0E7'],
  [
    'silero_vad.onnx.gz',
    models,
    '4F4FD094F7D05A852D037C5C190C91FD2C0B87047F4F788DA63AD7322E7FBC13',
  ],
  ['en-fa.tzf.gz', models, '026EC5DA9F9EEDE7619F2C18E1FE2766A389DD6368F998572D2EDC7CB9E36411'],
]) {
  const response = await fetch(base + name)
  if (!response.ok) throw Error(name + ' HTTP ' + response.status)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex').toUpperCase() !== sha) throw Error(name)
  if (name.endsWith('.wasm')) await writeFile(new URL(name, target), bytes)
  else parts.push(Buffer.from(bytes))
  console.log(name, bytes.length)
}
// Bundle both compressed model files in one versioned asset.
const size = Buffer.alloc(4)
size.writeUInt32LE(parts[0].length)
const pack = Buffer.concat([size, ...parts])
const chunk = 1_000_000
for (let offset = 0; offset < pack.length; offset += chunk) {
  await writeFile(
    new URL('fa-fd84d0d9-' + offset / chunk + '.data', target),
    pack.subarray(offset, offset + chunk),
  )
}
