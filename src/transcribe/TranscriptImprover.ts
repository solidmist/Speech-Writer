import type { AudioPart } from './splitAudio.ts'
import type { WhisperProgress } from './whisperCore.ts'

export type WorkerRequest = { type: 'run'; id: number; parts: AudioPart[] }

export type WorkerResponse =
  | ({ type: 'progress'; id: number } & WhisperProgress)
  | { type: 'done'; id: number; text: string; reduced: boolean }
  | { type: 'error'; id: number; message: string }

export interface ImproverWorker {
  onmessage: ((event: { data: WorkerResponse }) => void) | null
  onerror: ((event: { message?: string }) => void) | null
  postMessage(message: WorkerRequest, transfer?: Transferable[]): void
  terminate(): void
}

export interface ImproveResult {
  text: string
  /** The small fallback model was used (no GPU), so Urdu in particular may be less accurate. */
  reduced: boolean
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled')
    this.name = 'CancelledError'
  }
}

/**
 * Runs re-transcription in a worker. The worker is kept after a run so the
 * model stays loaded, and thrown away on cancel or failure.
 */
export class TranscriptImprover {
  private readonly createWorker: () => ImproverWorker
  private worker: ImproverWorker | null = null
  private nextId = 1
  private active: { id: number; reject: (error: Error) => void } | null = null

  constructor(createWorker: () => ImproverWorker) {
    this.createWorker = createWorker
  }

  get busy(): boolean {
    return this.active !== null
  }

  run(parts: AudioPart[], onProgress: (progress: WhisperProgress) => void): Promise<ImproveResult> {
    if (this.active) return Promise.reject(new Error('Already transcribing.'))
    const worker = this.worker ?? this.createWorker()
    this.worker = worker
    const id = this.nextId++

    return new Promise<ImproveResult>((resolve, reject) => {
      const finish = () => {
        if (this.active?.id === id) this.active = null
      }
      this.active = {
        id,
        reject: (error) => {
          finish()
          reject(error)
        },
      }

      worker.onmessage = ({ data }) => {
        if (data.id !== id) return
        if (data.type === 'progress') {
          onProgress({ phase: data.phase, fraction: data.fraction })
        } else if (data.type === 'done') {
          finish()
          resolve({ text: data.text, reduced: data.reduced })
        } else {
          finish()
          reject(new Error(data.message))
        }
      }
      worker.onerror = (event) => {
        this.discardWorker()
        finish()
        reject(new Error(event.message || 'The transcription worker crashed.'))
      }

      // The audio is copied into the worker's request, so the caller's data stays usable.
      worker.postMessage({ type: 'run', id, parts })
    })
  }

  /** Stops a run in progress. The model has to be loaded again next time. */
  cancel() {
    const active = this.active
    if (!active) return
    this.discardWorker()
    active.reject(new CancelledError())
  }

  dispose() {
    this.cancel()
    this.discardWorker()
  }

  private discardWorker() {
    this.worker?.terminate()
    this.worker = null
  }
}
