import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chooseModel, isSilent, transcribeParts, type Transcriber, type WhisperProgress } from './whisperCore.ts'
import { CancelledError, TranscriptImprover, type ImproverWorker, type WorkerRequest, type WorkerResponse } from './TranscriptImprover.ts'

const loud = (n: number) => new Float32Array(n).fill(0.2)
const quiet = (n: number) => new Float32Array(n).fill(0.0001)

describe('chooseModel', () => {
  it('uses the large model with a GPU and a small one without', () => {
    assert.equal(chooseModel(true).device, 'webgpu')
    assert.equal(chooseModel(true).reduced, false)
    assert.match(chooseModel(true).id, /large-v3-turbo/)
    assert.equal(chooseModel(false).device, 'wasm')
    assert.equal(chooseModel(false).reduced, true)
  })
})

describe('isSilent', () => {
  it('detects silence and empty audio', () => {
    assert.equal(isSilent(quiet(1000)), true)
    assert.equal(isSilent(new Float32Array(0)), true)
    assert.equal(isSilent(loud(1000)), false)
  })
})

describe('transcribeParts', () => {
  function fakeTranscriber(replies: string[]) {
    const calls: { length: number; options: Record<string, unknown> }[] = []
    const transcriber: Transcriber = async (audio, options) => {
      calls.push({ length: audio.length, options })
      return { text: replies[calls.length - 1] ?? '' }
    }
    return { transcriber, calls }
  }

  it('transcribes each part in its own language and joins the text', async () => {
    const { transcriber, calls } = fakeTranscriber([' Hello there. ', ' Bonjour. ', ' سلام '])
    const progress: WhisperProgress[] = []
    const result = await transcribeParts(
      [
        { code: 'en', audio: loud(100) },
        { code: 'fr', audio: loud(100) },
        { code: 'ur', audio: loud(200) },
      ],
      true,
      async (_model, onDownload) => {
        onDownload({ status: 'progress', file: 'm', loaded: 50, total: 100 })
        return transcriber
      },
      (p) => progress.push(p),
    )
    assert.equal(result.text, 'Hello there. Bonjour. سلام')
    assert.deepEqual(calls.map((c) => c.options.language), ['english', 'french', 'urdu'])
    assert.ok(calls.every((c) => c.options.task === 'transcribe'))
    assert.deepEqual(progress[0], { phase: 'loading', fraction: null })
    assert.ok(progress.some((p) => p.phase === 'loading' && p.fraction === 0.5))
    assert.deepEqual(progress.at(-1), { phase: 'transcribing', fraction: 1 })
    assert.equal(result.model.reduced, false)
  })

  it('skips silent parts instead of letting the model invent words', async () => {
    const { transcriber, calls } = fakeTranscriber(['Real words.'])
    const result = await transcribeParts(
      [
        { code: 'en', audio: quiet(100) },
        { code: 'en', audio: loud(100) },
      ],
      false,
      async () => transcriber,
      () => {},
    )
    assert.equal(calls.length, 1)
    assert.equal(result.text, 'Real words.')
    assert.equal(result.model.reduced, true)
  })

  it('returns an empty transcript for no audio', async () => {
    const result = await transcribeParts([], true, async () => fakeTranscriber([]).transcriber, () => {})
    assert.equal(result.text, '')
  })

  it('accepts a model that answers with a list of chunks', async () => {
    const transcriber: Transcriber = async () => [{ text: 'one' }, { text: 'two' }]
    const result = await transcribeParts([{ code: 'en', audio: loud(10) }], true, async () => transcriber, () => {})
    assert.equal(result.text, 'one two')
  })

  it('leaves the language to the model for codes it does not know', async () => {
    const { transcriber, calls } = fakeTranscriber(['x'])
    await transcribeParts([{ code: 'xx', audio: loud(10) }], true, async () => transcriber, () => {})
    assert.equal('language' in calls[0].options, false)
  })
})

describe('TranscriptImprover', () => {
  function createWorkers() {
    const workers: FakeWorker[] = []
    class FakeWorker implements ImproverWorker {
      onmessage: ((event: { data: WorkerResponse }) => void) | null = null
      onerror: ((event: { message?: string }) => void) | null = null
      terminated = false
      requests: WorkerRequest[] = []
      postMessage(message: WorkerRequest) {
        this.requests.push(message)
      }
      terminate() {
        this.terminated = true
      }
      send(data: WorkerResponse) {
        this.onmessage?.({ data })
      }
    }
    return { workers, create: () => { const w = new FakeWorker(); workers.push(w); return w } }
  }
  const parts = [{ code: 'en', audio: loud(10) }]

  it('resolves with the transcript and reports progress', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    const seen: WhisperProgress[] = []
    const run = improver.run(parts, (p) => seen.push(p))
    assert.equal(improver.busy, true)
    const id = workers[0].requests[0].id
    workers[0].send({ type: 'progress', id, phase: 'loading', fraction: 0.4 })
    workers[0].send({ type: 'done', id, text: 'hi', reduced: false })
    assert.deepEqual(await run, { text: 'hi', reduced: false })
    assert.deepEqual(seen, [{ phase: 'loading', fraction: 0.4 }])
    assert.equal(improver.busy, false)
  })

  it('keeps the worker, and so the loaded model, between runs', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    for (let i = 0; i < 2; i++) {
      const run = improver.run(parts, () => {})
      const request = workers[0].requests.at(-1)!
      workers[0].send({ type: 'done', id: request.id, text: 'ok', reduced: false })
      await run
    }
    assert.equal(workers.length, 1)
  })

  it('refuses to run two at once', async () => {
    const { create } = createWorkers()
    const improver = new TranscriptImprover(create)
    void improver.run(parts, () => {}).catch(() => {})
    await assert.rejects(improver.run(parts, () => {}), /Already/)
  })

  it('cancel stops the worker and rejects, and the next run starts a fresh worker', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    const run = improver.run(parts, () => {})
    improver.cancel()
    await assert.rejects(run, CancelledError)
    assert.equal(workers[0].terminated, true)
    assert.equal(improver.busy, false)
    void improver.run(parts, () => {}).catch(() => {})
    assert.equal(workers.length, 2)
  })

  it('ignores late messages from a cancelled run', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    const first = improver.run(parts, () => {})
    const staleId = workers[0].requests[0].id
    improver.cancel()
    await assert.rejects(first, CancelledError)
    const second = improver.run(parts, () => {})
    workers[0].send({ type: 'done', id: staleId, text: 'old', reduced: false }) // dead worker
    workers[1].send({ type: 'done', id: workers[1].requests[0].id, text: 'new', reduced: false })
    assert.equal((await second).text, 'new')
  })

  it('rejects with the worker error message and stays usable', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    const run = improver.run(parts, () => {})
    workers[0].send({ type: 'error', id: workers[0].requests[0].id, message: 'out of memory' })
    await assert.rejects(run, /out of memory/)
    assert.equal(improver.busy, false)
  })

  it('discards a worker that crashes', async () => {
    const { workers, create } = createWorkers()
    const improver = new TranscriptImprover(create)
    const run = improver.run(parts, () => {})
    workers[0].onerror?.({ message: 'boom' })
    await assert.rejects(run, /boom/)
    assert.equal(workers[0].terminated, true)
  })
})
