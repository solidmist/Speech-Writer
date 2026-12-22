/**
 * Records the microphone alongside the transcript.
 *
 * One MediaRecorder is used for the whole session and paused/resumed, rather
 * than stopped and recreated: separately recorded WebM/MP4 segments cannot
 * simply be concatenated into one playable file. The microphone stream is kept
 * open between pauses for the same reason, and released by `reset()`.
 *
 * Audio only ever lives in memory; nothing is uploaded.
 *
 * Framework-free and driven through `AudioRecorderDeps`, so it can be tested
 * with fakes.
 */

export interface StreamLike {
  getTracks(): { stop(): void }[]
}

export interface RecorderLike {
  readonly state: 'inactive' | 'recording' | 'paused'
  readonly mimeType: string
  ondataavailable: ((event: { data: Blob }) => void) | null
  onerror: ((event: unknown) => void) | null
  start(timeslice?: number): void
  stop(): void
  pause(): void
  resume(): void
  requestData(): void
  addEventListener(type: 'dataavailable', listener: (event: { data: Blob }) => void): void
  removeEventListener(type: 'dataavailable', listener: (event: { data: Blob }) => void): void
}

export interface RecorderConstructor {
  new (stream: StreamLike, options?: { mimeType?: string }): RecorderLike
  isTypeSupported?(mimeType: string): boolean
}

export interface AudioRecorderDeps {
  getUserMedia(constraints: { audio: boolean }): Promise<StreamLike>
  MediaRecorder: RecorderConstructor
}

/** Preference order: Chrome/Edge/Firefox produce WebM or Ogg, Safari produces MP4. */
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

/** Data is requested this often, so little is lost if the page dies mid-recording. */
const TIMESLICE_MS = 1000
/** Never wait longer than this for the recorder to hand over its last chunk. */
const FLUSH_TIMEOUT_MS = 1000

export function extensionForMime(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'm4a'
  if (mimeType.includes('ogg')) return 'ogg'
  return 'webm'
}

function defaultDeps(): AudioRecorderDeps | undefined {
  const scope = globalThis as unknown as {
    MediaRecorder?: RecorderConstructor
    navigator?: { mediaDevices?: { getUserMedia?: AudioRecorderDeps['getUserMedia'] } }
  }
  const getUserMedia = scope.navigator?.mediaDevices?.getUserMedia
  if (!scope.MediaRecorder || !getUserMedia) return undefined
  const devices = scope.navigator!.mediaDevices!
  return {
    MediaRecorder: scope.MediaRecorder,
    getUserMedia: (constraints) => getUserMedia.call(devices, constraints),
  }
}

function stopTracks(stream: StreamLike | null) {
  stream?.getTracks().forEach((track) => track.stop())
}

export class AudioRecorder {
  private readonly deps: AudioRecorderDeps | undefined
  private readonly onChunk: () => void

  private stream: StreamLike | null = null
  private recorder: RecorderLike | null = null
  private chunks: Blob[] = []
  private mimeType = ''

  /** Whether the session wants audio flowing right now. */
  private wanted = false
  private opening: Promise<void> | null = null
  /** Bumped by reset() so an in-flight getUserMedia knows it is stale. */
  private generation = 0

  constructor(onChunk: () => void = () => {}, deps: AudioRecorderDeps | undefined = defaultDeps()) {
    this.onChunk = onChunk
    this.deps = deps
  }

  get isSupported(): boolean {
    return this.deps !== undefined
  }

  get hasAudio(): boolean {
    return this.chunks.length > 0
  }

  /**
   * Starts recording, or resumes after a pause. Rejects if the microphone
   * cannot be opened, in which case a later call tries again.
   */
  start(): Promise<void> {
    this.wanted = true
    const recorder = this.recorder
    if (recorder) {
      if (recorder.state === 'paused') recorder.resume()
      return Promise.resolve()
    }
    if (this.opening) return this.opening

    const opening = this.open()
    this.opening = opening
    const clear = () => {
      if (this.opening === opening) this.opening = null
    }
    opening.then(clear, clear)
    return opening
  }

  /** Pauses recording. Safe to call before the microphone has finished opening. */
  pause() {
    this.wanted = false
    const recorder = this.recorder
    if (recorder?.state !== 'recording') return
    recorder.pause()
    try {
      recorder.requestData() // hand over what has been captured so far
    } catch {
      // Nothing to flush.
    }
  }

  /** Everything recorded so far as one file, or null if nothing has been captured. */
  async snapshot(): Promise<{ blob: Blob; extension: string } | null> {
    const recorder = this.recorder
    if (recorder && recorder.state !== 'inactive') await this.flush(recorder)
    if (this.chunks.length === 0) return null
    return {
      blob: new Blob(this.chunks, { type: this.mimeType }),
      extension: extensionForMime(this.mimeType),
    }
  }

  /** Discards the recording and releases the microphone. */
  reset() {
    this.generation += 1
    this.wanted = false
    this.opening = null
    const recorder = this.recorder
    if (recorder) {
      recorder.ondataavailable = null
      recorder.onerror = null
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // Already stopping.
        }
      }
    }
    stopTracks(this.stream)
    this.recorder = null
    this.stream = null
    this.chunks = []
    this.mimeType = ''
  }

  // ---------------------------------------------------------------------------

  private async open(): Promise<void> {
    const deps = this.deps
    if (!deps) throw new Error('Audio recording is not supported in this browser.')

    const generation = this.generation
    const stream = await deps.getUserMedia({ audio: true })
    if (generation !== this.generation) {
      // Reset while the permission prompt was open: this stream is nobody's.
      stopTracks(stream)
      return
    }

    const supported = MIME_CANDIDATES.find((type) => deps.MediaRecorder.isTypeSupported?.(type))
    let recorder: RecorderLike
    try {
      recorder = new deps.MediaRecorder(stream, supported ? { mimeType: supported } : undefined)
    } catch (error) {
      stopTracks(stream)
      throw error
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size === 0) return
      this.chunks.push(event.data)
      this.onChunk()
    }
    this.stream = stream
    this.recorder = recorder
    this.mimeType = recorder.mimeType || supported || ''

    recorder.start(TIMESLICE_MS)
    // Paused again before the microphone finished opening.
    if (!this.wanted) recorder.pause()
  }

  private flush(recorder: RecorderLike): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        recorder.removeEventListener('dataavailable', done)
        resolve()
      }
      const timer = setTimeout(done, FLUSH_TIMEOUT_MS)
      recorder.addEventListener('dataavailable', done)
      try {
        recorder.requestData()
      } catch {
        done()
      }
    })
  }
}
