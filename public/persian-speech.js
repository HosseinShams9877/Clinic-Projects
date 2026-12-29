// Single-threaded TinyASR file API. Audio never leaves this worker's origin.
async function asset(name) {
  const response = await fetch('/tinyasr/' + name)
  if (response.status !== 200) throw Error(name)
  return new Uint8Array(await response.arrayBuffer())
}
async function unpack(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function initialize() {
  const wasm = await asset('tinyasr.wasm')
  // Fixed revision in scripts/setup-tinyasr.mjs, four concurrent downloads at most.
  const pack = new Uint8Array(32_048_496)
  const chunk = 1_000_000
  const count = Math.ceil(pack.length / chunk)
  for (let i = 0; i < count; i += 4) {
    await Promise.all(
      Array.from({ length: Math.min(4, count - i) }, async (_, j) => {
        const index = i + j
        const bytes = await asset('fa-fd84d0d9-' + index + '.data')
        if (bytes.length !== Math.min(chunk, pack.length - index * chunk))
          throw Error('Incomplete model')
        pack.set(bytes, index * chunk)
      }),
    )
  }
  const split = 4 + new DataView(pack.buffer).getUint32(0, true)
  const [vad, model] = await Promise.all([
    unpack(pack.subarray(4, split)),
    unpack(pack.subarray(split)),
  ])
  const { instance } = await WebAssembly.instantiate(wasm, {
    env: { now: () => performance.now() / 1000 },
  })
  const x = instance.exports
  function put(bytes) {
    const pointer = x.tinyasr_alloc(bytes.length)
    new Uint8Array(x.memory.buffer, pointer, bytes.length).set(bytes)
    return pointer
  }
  const a = put(model),
    b = put(vad),
    error = x.tinyasr_alloc(512)
  const engine = x.tinyasr_load(a, model.length, b, vad.length, error, 512)
  x.tinyasr_dealloc(a, model.length)
  x.tinyasr_dealloc(b, vad.length)
  const lang = put(new TextEncoder().encode('fa\0'))
  if (!engine) throw Error('model')
  return (samples) => {
    const file = x.tinyasr_file_new(engine, lang, 1, error, 512)
    if (!file) throw Error('decoder')
    const words = []
    function drain() {
      for (let p; (p = x.tinyasr_file_next(file));) {
        const memory = new Uint8Array(x.memory.buffer)
        const json = new TextDecoder().decode(memory.subarray(p, memory.indexOf(0, p)))
        for (const word of JSON.parse(json)) words.push(word.text)
      }
    }
    try {
      const pcm = put(new Uint8Array(samples.buffer))
      try {
        x.tinyasr_file_push(file, pcm, samples.length)
      } finally {
        x.tinyasr_dealloc(pcm, samples.byteLength)
      }
      drain()
      x.tinyasr_file_finish(file)
      drain()
      return words.join(' ').trim()
    } finally {
      x.tinyasr_file_free(file)
    }
  }
}

let ready
self.onmessage = async ({ data }) => {
  try {
    ready ??= initialize()
    const decode = await ready
    self.postMessage({ text: decode(data) })
  } catch {
    ready = null
    self.postMessage({ failed: true })
  }
}
