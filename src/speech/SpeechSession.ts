/**
 * Live transcription on top of the browser's Web Speech API.
 *
 * The API is awkward in ways this class hides:
 *  - A continuous session ends by itself after a stretch of silence, so we
 *    restart it for as long as the caller wants to be listening.
 *  - `lang` can only be set before `start()`, so switching language mid-session
 *    means stopping the running instance, waiting for it to actually end, and
 *    starting a fresh one. Words already captured are kept, and the old
 *    instance may still deliver a trailing result while it winds down.
 *  - Failures arrive as `error` events and are otherwise silent, and a
 *    persistent failure would restart forever, so they are classified and
 *    reported through `onFatal`.
 *  - Chrome can transcribe on the device (no network round trip, so words
 *    appear sooner). It is used for a language only once the browser says the
 *    language pack is installed; otherwise, or if it fails, the normal cloud
 *    engine is used. A language pack that needs downloading is fetched in the
 *    background and takes effect the next time an instance starts.
 *
 * It has no React or DOM dependencies, so it can be tested with a fake engine.
 */

// The Web Speech API is not reliably in the TypeScript DOM lib, so describe the bits we use.
export interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}

export interface RecognitionEvent {
  resultIndex: number
  results: { length: number; [index: number]: RecognitionResult }
}

export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  /** Chrome 139+: transcribe on the device instead of sending audio to a server. */
  processLocally?: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

export type LocalAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

export interface RecognitionConstructor {
  new (): Recognition
  /** Present in browsers with on-device recognition. */
  available?(options: { langs: string[]; processLocally: boolean }): Promise<LocalAvailability>
  install?(options: { langs: string[]; processLocally: boolean }): Promise<boolean>
}

/** What is known about on-device recognition for one language code. */
type LocalState = 'ready' | 'downloadable' | 'installing' | 'no'

export type SpeechErrorKind =
  | 'unsupported' // the browser has no speech recognition
  | 'blocked' // microphone permission denied
  | 'no-microphone'
  | 'network'
  | 'language' // every candidate code for the language was rejected
  | 'stopped' // the engine kept ending immediately

export interface SpeechSessionEvents {
  /** Full transcript so far: confirmed text plus the words still being recognised. */
  onText(text: string): void
  /** Listening has stopped by itself and cannot continue. */
  onFatal(kind: SpeechErrorKind): void
}

/** How long to wait for a stopped instance to report `end` before aborting it. */
const END_TIMEOUT_MS = 1500
/** Pause before restarting after the engine ends on its own. */
const RESTART_DELAY_MS = 100
/** An instance that ends this soon without producing a result counts as a failure. */
const QUICK_END_MS = 1000
const MAX_QUICK_FAILURES = 3

export function findRecognitionConstructor(): RecognitionConstructor | undefined {
  const scope = globalThis as unknown as {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition
}

export class SpeechSession {
  private readonly events: SpeechSessionEvents
  private readonly engine: RecognitionConstructor | undefined

  private langs: readonly string[]
  /** Index into `langs`; advances when the engine rejects a code. */
  private candidate = 0

  private finalText = ''
  private interimText = ''

  private listening = false
  /** The instance whose results and lifecycle we are following. */
  private current: Recognition | null = null
  /** Instances that have been started and have not yet reported `end`. */
  private readonly unended = new Set<Recognition>()

  private readonly local = new Map<string, LocalState>()
  private readonly probing = new Set<string>()

  private quickFailures = 0
  private restartTimer: ReturnType<typeof setTimeout> | undefined
  private endTimer: ReturnType<typeof setTimeout> | undefined

  constructor(
    langs: readonly string[],
    events: SpeechSessionEvents,
    engine: RecognitionConstructor | undefined = findRecognitionConstructor(),
  ) {
    this.langs = langs
    this.events = events
    this.engine = engine
    this.probeLocal()
  }

  get isSupported(): boolean {
    return this.engine !== undefined
  }

  /** The BCP 47 code currently being tried. */
  get activeLang(): string {
    return this.langs[this.candidate]
  }

  /**
   * Starts or resumes listening. Words already captured are kept.
   * Returns false when listening could not begin (`onFatal` says why).
   */
  start(): boolean {
    if (!this.engine) {
      this.events.onFatal('unsupported')
      return false
    }
    this.listening = true
    this.quickFailures = 0
    this.probeLocal()
    this.installLocal() // needs a user gesture, which pressing Record is
    this.ensureRunning()
    return this.listening
  }

  /** Stops listening but keeps the transcript. Trailing results are still delivered. */
  stop() {
    this.listening = false
    this.clearTimers()
    this.retireCurrent()
  }

  /** Stops listening and clears the transcript. Nothing from old instances arrives afterwards. */
  reset() {
    this.listening = false
    this.clearTimers()
    this.detachAll()
    this.finalText = ''
    this.interimText = ''
    this.events.onText('')
  }

  /** Like reset, but silent: for unmounting. */
  dispose() {
    this.listening = false
    this.clearTimers()
    this.detachAll()
  }

  /**
   * Changes the language. While listening this restarts the engine in the new
   * language without losing the transcript.
   */
  setLangs(langs: readonly string[]) {
    if (langs === this.langs) return
    this.langs = langs
    this.candidate = 0
    this.quickFailures = 0
    this.probeLocal()
    if (!this.listening) return

    // `lang` is only read by start(), so replace the running instance.
    this.clearRestartTimer()
    this.retireCurrent()
    this.setInterim('')
    this.ensureRunning()
  }

  // ---------------------------------------------------------------------------

  /** Starts a new instance if we should be listening and nothing is in the way. */
  private ensureRunning() {
    if (!this.listening || this.current) return

    if (this.unended.size > 0) {
      // Never run two instances at once: wait for the old one to finish.
      if (this.endTimer === undefined) {
        this.endTimer = setTimeout(() => {
          this.endTimer = undefined
          for (const stale of [...this.unended]) {
            this.detach(stale)
            this.safely(() => stale.abort())
          }
          this.unended.clear()
          this.ensureRunning()
        }, END_TIMEOUT_MS)
      }
      return
    }

    this.clearEndTimer()
    this.launch()
  }

  /** Finds out, in the background, which of the current language codes can run on-device. */
  private probeLocal() {
    const engine = this.engine
    if (!engine?.available) return
    for (const code of this.langs) {
      if (this.local.has(code) || this.probing.has(code)) continue
      this.probing.add(code)
      engine
        .available({ langs: [code], processLocally: true })
        .then((state) => {
          if (state === 'available') this.local.set(code, 'ready')
          else if (state === 'downloadable') this.local.set(code, 'downloadable')
          else if (state === 'unavailable') this.local.set(code, 'no')
          // 'downloading': ask again next time.
        })
        .catch(() => this.local.set(code, 'no'))
        .finally(() => this.probing.delete(code))
    }
  }

  /** Starts downloading the on-device pack for the language in use, if it needs one. */
  private installLocal() {
    const engine = this.engine
    const code = this.activeLang
    if (!engine?.install || this.local.get(code) !== 'downloadable') return
    this.local.set(code, 'installing')
    engine
      .install({ langs: [code], processLocally: true })
      .then((ok) => this.local.set(code, ok ? 'ready' : 'no'))
      .catch(() => this.local.set(code, 'no'))
  }

  private launch() {
    if (!this.engine) return
    const recognition = new this.engine()
    const code = this.activeLang
    recognition.lang = code
    recognition.continuous = true
    recognition.interimResults = true

    let onDevice = false
    if (this.local.get(code) === 'ready') {
      try {
        recognition.processLocally = true
        onDevice = true
      } catch {
        // Not settable here: use the cloud engine.
      }
    }

    const startedAt = Date.now()
    let gotResult = false

    recognition.onresult = (event) => {
      gotResult = true
      this.quickFailures = 0
      this.handleResult(recognition, event)
    }

    recognition.onerror = (event) => {
      if (recognition !== this.current) return
      if (onDevice && event.error === 'language-not-supported') {
        // The on-device pack did not work after all: use the cloud engine for
        // this code from now on, without moving on to the next code.
        this.local.set(code, 'no')
        return
      }
      this.handleError(event.error)
    }

    recognition.onend = () => {
      this.unended.delete(recognition)
      if (recognition === this.current) {
        // Ended without being asked to: a silence timeout, or a failure.
        this.current = null
        this.setInterim('')
        if (!this.listening) return
        const quick = !gotResult && Date.now() - startedAt < QUICK_END_MS
        this.quickFailures = quick ? this.quickFailures + 1 : 0
        if (this.quickFailures >= MAX_QUICK_FAILURES) {
          this.fatal('stopped')
          return
        }
        this.clearRestartTimer()
        this.restartTimer = setTimeout(() => {
          this.restartTimer = undefined
          this.ensureRunning()
        }, RESTART_DELAY_MS)
      } else if (this.listening && !this.current) {
        // A retired instance finished; if we were waiting on it, carry on.
        this.ensureRunning()
      }
    }

    this.current = recognition
    this.unended.add(recognition)
    try {
      recognition.start()
    } catch {
      this.fatal('stopped')
    }
  }

  private handleResult(recognition: Recognition, event: RecognitionEvent) {
    let finals = ''
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]
      if (result.isFinal) finals += result[0].transcript
      else interim += result[0].transcript
    }
    finals = finals.trim()
    if (finals) {
      this.finalText = this.finalText ? `${this.finalText} ${finals}` : finals
    }
    // Only the live instance owns the in-progress words.
    this.interimText = recognition === this.current ? interim.trim() : ''
    this.emitText()
  }

  private handleError(code: string) {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed':
        this.fatal('blocked')
        break
      case 'audio-capture':
        this.fatal('no-microphone')
        break
      case 'network':
        this.fatal('network')
        break
      case 'language-not-supported':
        if (this.candidate + 1 < this.langs.length) {
          // Try the next code for this language; the instance ends next and
          // is restarted with it.
          this.candidate += 1
          this.quickFailures = 0
        } else {
          this.fatal('language')
        }
        break
      default:
        // 'no-speech' and 'aborted' are routine; the end handler restarts us.
        break
    }
  }

  private fatal(kind: SpeechErrorKind) {
    this.listening = false
    this.clearTimers()
    this.retireCurrent(true)
    this.setInterim('')
    this.events.onFatal(kind)
  }

  /**
   * Asks the live instance to stop. Its handlers stay attached so a trailing
   * final result still lands in the transcript; `abort` skips that.
   */
  private retireCurrent(abort = false) {
    const old = this.current
    if (!old) return
    this.current = null
    this.safely(() => (abort ? old.abort() : old.stop()))
  }

  private detachAll() {
    if (this.current) this.detach(this.current)
    for (const instance of this.unended) this.detach(instance)
    const all = new Set([...(this.current ? [this.current] : []), ...this.unended])
    this.current = null
    this.unended.clear()
    for (const instance of all) this.safely(() => instance.abort())
  }

  private detach(instance: Recognition) {
    instance.onresult = null
    instance.onerror = null
    instance.onend = null
  }

  private setInterim(text: string) {
    if (this.interimText === text) return
    this.interimText = text
    this.emitText()
  }

  private emitText() {
    const { finalText, interimText } = this
    this.events.onText(interimText ? (finalText ? `${finalText} ${interimText}` : interimText) : finalText)
  }

  private clearRestartTimer() {
    if (this.restartTimer !== undefined) clearTimeout(this.restartTimer)
    this.restartTimer = undefined
  }

  private clearEndTimer() {
    if (this.endTimer !== undefined) clearTimeout(this.endTimer)
    this.endTimer = undefined
  }

  private clearTimers() {
    this.clearRestartTimer()
    this.clearEndTimer()
  }

  private safely(action: () => void) {
    try {
      action()
    } catch {
      // The engine throws if asked to stop something that already ended.
    }
  }
}
