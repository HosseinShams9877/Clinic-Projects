'use client'

import { useEffect, useRef, useState } from 'react'
import { copy } from './catalog'

async function pcm(blob: Blob) {
  const context = new AudioContext({ sampleRate: 16000 })
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer())
    return audio.getChannelData(0).slice(0, 320000)
  } finally {
    await context.close()
  }
}

export function Voice({ onText, disabled }: { onText: (text: string) => void; disabled: boolean }) {
  const [phase, setPhase] = useState<'idle' | 'record' | 'busy'>('idle')
  const [error, setError] = useState('')
  const worker = useRef<Worker | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<number>(0)
  const live = useRef(false)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      window.clearTimeout(timer.current)
      recorder.current?.stream.getTracks().forEach((track) => track.stop())
      worker.current?.terminate()
    }
  }, [])
  function failed() {
    window.clearTimeout(timer.current)
    worker.current?.terminate()
    worker.current = null
    setPhase('idle')
    setError(copy.audioError)
  }
  async function listen() {
    if (phase === 'record') {
      if (recorder.current?.state === 'recording') recorder.current.stop()
      setPhase('busy')
      return
    }
    setError('')
    setPhase('busy')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (!live.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const mic = new MediaRecorder(stream)
      recorder.current = mic
      const chunks: Blob[] = []
      mic.ondataavailable = (e) => chunks.push(e.data)
      mic.onstop = async () => {
        window.clearTimeout(timer.current)
        mic.stream.getTracks().forEach((track) => track.stop())
        if (!live.current) return
        setPhase('busy')
        try {
          const samples = await pcm(new Blob(chunks, { type: mic.mimeType }))
          if (!live.current) return
          const engine = (worker.current ??= new Worker('/persian-speech.js'))
          timer.current = window.setTimeout(failed, 90000)
          engine.onerror = failed
          engine.onmessage = ({ data }) => {
            window.clearTimeout(timer.current)
            if (data.failed) return failed()
            if (data.text) onText(data.text)
            else setError(copy.silence)
            setPhase('idle')
          }
          engine.postMessage(samples, [samples.buffer])
        } catch {
          failed()
        }
      }
      mic.start()
      setPhase('record')
      timer.current = window.setTimeout(() => {
        if (mic.state === 'recording') mic.stop()
      }, 20000)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      setError(copy.denied)
      setPhase('idle')
    }
  }
  return (
    <>
      <button
        type="button"
        disabled={phase === 'busy' || (disabled && phase === 'idle')}
        aria-pressed={phase === 'record'}
        className="rounded-xl border border-line px-4 py-3 text-sm font-bold text-brand-700 aria-pressed:bg-danger aria-pressed:text-white"
        onClick={() => void listen()}
      >
        {phase === 'record' ? copy.stop : phase === 'busy' ? copy.working : copy.record}
      </button>
      {error && (
        <p className="basis-full text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
