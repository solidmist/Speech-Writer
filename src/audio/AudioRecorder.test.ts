import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import {
  AudioRecorder,
  extensionForMime,
  type AudioRecorderDeps,
  type RecorderConstructor,
  type RecorderLike,
  type StreamLike,
} from './AudioRecorder.ts'

/** A microphone stream whose tracks can be checked for release. */
function createStream() {
  const track = { stopped: false, stop() { this.stopped = true } }
  const stream: StreamLike = { getTracks: () => [track] }
  return { stream, track }
}

/**
 * A stand-in for MediaRecorder: `data(n)` simulates the browser delivering a
 * chunk, and `requestData()` delivers one on the next tick like the real one.
 */
function createHarness(options: { mimeTypes?: string[]; deferMic?: boolean; micFails?: boolean } = {}) {
  const recorders: FakeRecorder[] = []
  const streams: ReturnType<typeof createStream>[] = []
  // Pending permission prompts, resolved oldest-first by mic.resolve().
  const pendingMics: (() => void)[] = []
  const mic = { resolve: () => pendingMics.splice(0).forEach((release) => release()) }
  let micCalls = 0

  class FakeRecorder implements RecorderLike {
    state: 'inactive' | 'recording' | 'paused' = 'inactive'
    mimeType: string
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onerror: ((event: unknown) => void) | null = null
    private listeners = new Set<(event: { data: Blob }) => void>()
    startedWith: number | undefined
    stream: StreamLike
    opts: { mimeType?: string } | undefined
    constructor(stream: StreamLike, opts?: { mimeType?: string }) {
      this.stream = stream
      this.opts = opts
      this.mimeType = opts?.mimeType ?? ''
      recorders.push(this)
    }
    static isTypeSupported(type: string) {
      return (options.mimeTypes ?? ['audio/webm;codecs=opus']).includes(type)
    }
    start(timeslice?: number) {
      this.state = 'recording'
      this.startedWith = timeslice
    }
    pause() {
      this.state = 'paused'
    }
    resume() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
    }
    requestData() {
      queueMicrotask(() => this.emit(new Blob(['x'.repeat(1)])))
    }
    addEventListener(_type: 'dataavailable', listener: (event: { data: Blob }) => void) {
      this.listeners.add(listener)
    }
    removeEventListener(_type: 'dataavailable', listener: (event: { data: Blob }) => void) {
      this.listeners.delete(listener)
    }
    /** Simulate the browser delivering a chunk of `size` bytes. */
    data(size: number) {
      this.emit(new Blob(['a'.repeat(size)]))
    }
    private emit(blob: Blob) {
      this.ondataavailable?.({ data: blob })
      for (const listener of [...this.listeners]) listener({ data: blob })
    }
  }

  const deps: AudioRecorderDeps = {
    MediaRecorder: FakeRecorder as unknown as RecorderConstructor,
    getUserMedia: async () => {
      micCalls += 1
      if (options.micFails) throw new Error('NotAllowedError')
      const made = createStream()
      streams.push(made)
      if (options.deferMic) await new Promise<void>((release) => pendingMics.push(release))
      return made.stream
    },
  }

  const chunks = { count: 0 }
  const recorder = new AudioRecorder(() => (chunks.count += 1), deps)
  return { recorder, recorders, streams, mic, chunks, micCalls: () => micCalls }
}

// Fake timers are only needed for the flush-timeout test; microtasks are unaffected.
beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
afterEach(() => mock.timers.reset())

describe('recording', () => {
  it('opens the microphone once and records with a timeslice, preferring WebM/Opus', async () => {
    const h = createHarness({ mimeTypes: ['audio/webm', 'audio/webm;codecs=opus', 'audio/mp4'] })
    await h.recorder.start()
    assert.equal(h.micCalls(), 1)
    assert.equal(h.recorders.length, 1)
    assert.equal(h.recorders[0].state, 'recording')
    assert.equal(h.recorders[0].startedWith, 1000)
    assert.equal(h.recorders[0].opts?.mimeType, 'audio/webm;codecs=opus')
  })

  it('falls back to MP4 when WebM is unavailable (Safari)', async () => {
    const h = createHarness({ mimeTypes: ['audio/mp4'] })
    await h.recorder.start()
    h.recorders[0].data(10)
    const file = await h.recorder.snapshot()
    assert.equal(file?.extension, 'm4a')
    assert.equal(file?.blob.type, 'audio/mp4')
  })

  it('lets the browser choose when none of the preferred types is supported', async () => {
    const h = createHarness({ mimeTypes: [] })
    await h.recorder.start()
    assert.equal(h.recorders[0].opts, undefined)
  })

  it('collects chunks and reports when audio exists', async () => {
    const h = createHarness()
    assert.equal(h.recorder.hasAudio, false)
    await h.recorder.start()
    h.recorders[0].data(100)
    h.recorders[0].data(50)
    assert.equal(h.recorder.hasAudio, true)
    assert.equal(h.chunks.count, 2)
    const file = await h.recorder.snapshot()
    assert.equal(file?.blob.size, 100 + 50 + 1, 'both chunks plus the 1-byte chunk the flush delivers')
  })

  it('ignores empty chunks', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(0)
    assert.equal(h.recorder.hasAudio, false)
  })
})

describe('pause and resume', () => {
  it('pauses and resumes the same recorder, so the result is one continuous file', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(10)
    h.recorder.pause()
    assert.equal(h.recorders[0].state, 'paused')
    await h.recorder.start()
    assert.equal(h.recorders[0].state, 'recording')
    assert.equal(h.recorders.length, 1)
    assert.equal(h.micCalls(), 1, 'the microphone is not reopened')
    assert.equal(h.streams[0].track.stopped, false, 'the microphone stays open while paused')
  })

  it('flushes the last chunk when pausing so a download straight after is complete', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(10)
    h.recorder.pause()
    await Promise.resolve() // let the requested chunk arrive
    assert.equal(h.chunks.count, 2)
  })

  it('stays paused if paused before the microphone finished opening', async () => {
    const h = createHarness({ deferMic: true })
    const started = h.recorder.start()
    h.recorder.pause()
    h.mic.resolve()
    await started
    assert.equal(h.recorders[0].state, 'paused')
  })

  it('records if resumed again before the microphone finished opening', async () => {
    const h = createHarness({ deferMic: true })
    const first = h.recorder.start()
    h.recorder.pause()
    const second = h.recorder.start()
    assert.equal(h.micCalls(), 1, 'one microphone request, shared')
    h.mic.resolve()
    await Promise.all([first, second])
    assert.equal(h.recorders[0].state, 'recording')
  })

  it('does not throw when paused before anything started', () => {
    const h = createHarness()
    assert.doesNotThrow(() => h.recorder.pause())
  })
})

describe('snapshot', () => {
  it('is null when nothing was recorded', async () => {
    const h = createHarness()
    assert.equal(await h.recorder.snapshot(), null)
  })

  it('does not hang if the recorder never hands over a final chunk', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(5)
    h.recorders[0].requestData = () => {} // the browser stays silent
    const pending = h.recorder.snapshot()
    mock.timers.tick(1000)
    const file = await pending
    assert.equal(file?.blob.size, 5)
  })

  it('can be taken repeatedly while paused', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(10)
    h.recorder.pause()
    const first = await h.recorder.snapshot()
    const second = await h.recorder.snapshot()
    assert.ok(first && second)
    assert.ok(second.blob.size >= first.blob.size)
  })
})

describe('reset', () => {
  it('discards the audio and releases the microphone', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(10)
    h.recorder.reset()
    assert.equal(h.recorders[0].state, 'inactive')
    assert.equal(h.streams[0].track.stopped, true)
    assert.equal(h.recorder.hasAudio, false)
    assert.equal(await h.recorder.snapshot(), null)
    // Anything the old recorder delivers afterwards is ignored.
    h.recorders[0].data(99)
    assert.equal(h.recorder.hasAudio, false)
  })

  it('starts a clean recording afterwards with a new microphone stream', async () => {
    const h = createHarness()
    await h.recorder.start()
    h.recorders[0].data(10)
    h.recorder.reset()
    await h.recorder.start()
    assert.equal(h.recorders.length, 2)
    assert.equal(h.micCalls(), 2)
    h.recorders[1].data(7)
    const file = await h.recorder.snapshot()
    assert.equal(file?.blob.size, 7 + 1)
  })

  it('releases a microphone that was granted after the user had already reset', async () => {
    const h = createHarness({ deferMic: true })
    const started = h.recorder.start()
    h.recorder.reset()
    h.mic.resolve()
    await started
    assert.equal(h.recorders.length, 0)
    assert.equal(h.streams[0].track.stopped, true)
  })

  it('does not lose a new recording when an older microphone request resolves late', async () => {
    const h = createHarness({ deferMic: true })
    const stale = h.recorder.start()
    h.recorder.reset()
    const fresh = h.recorder.start()
    assert.equal(h.micCalls(), 2, 'a reset must not reuse the abandoned request')
    h.mic.resolve() // the abandoned request completes first, then the new one
    await Promise.all([stale, fresh])
    assert.equal(h.recorders.length, 1, 'only the new request builds a recorder')
    assert.equal(h.recorders[0].state, 'recording')
    assert.equal(h.streams[0].track.stopped, true, 'the abandoned stream is released')
    assert.equal(h.streams[1].track.stopped, false, 'the live stream is untouched')
  })
})

describe('failures', () => {
  it('rejects when the microphone is refused and allows a retry', async () => {
    const h = createHarness({ micFails: true })
    await assert.rejects(h.recorder.start(), /NotAllowedError/)
    assert.equal(h.recorders.length, 0)
    await assert.rejects(h.recorder.start(), /NotAllowedError/)
    assert.equal(h.micCalls(), 2)
  })

  it('releases the microphone if the recorder cannot be created', async () => {
    const h = createHarness()
    const original = h.recorder as unknown as { deps: AudioRecorderDeps }
    original.deps.MediaRecorder = class {
      constructor() {
        throw new Error('NotSupportedError')
      }
    } as unknown as RecorderConstructor
    await assert.rejects(h.recorder.start(), /NotSupportedError/)
    assert.equal(h.streams[0].track.stopped, true)
  })

  it('reports unsupported browsers and rejects start()', async () => {
    const recorder = new AudioRecorder(() => {})
    assert.equal(recorder.isSupported, false)
    await assert.rejects(recorder.start(), /not supported/)
  })
})

describe('extensionForMime', () => {
  it('maps container types to file extensions', () => {
    assert.equal(extensionForMime('audio/webm;codecs=opus'), 'webm')
    assert.equal(extensionForMime('audio/mp4'), 'm4a')
    assert.equal(extensionForMime('audio/ogg;codecs=opus'), 'ogg')
    assert.equal(extensionForMime(''), 'webm')
  })
})
