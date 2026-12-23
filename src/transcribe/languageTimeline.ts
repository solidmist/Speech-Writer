/**
 * Remembers which language was selected at each moment of the recording, so the
 * finished audio can be split by language for re-transcription.
 *
 * Time here is "recorded time": it only advances while recording, so it lines up
 * with the audio file, which does not contain the paused stretches.
 */

export interface LanguageSpan {
  code: string
  /** Seconds from the start of the recording. */
  from: number
  to: number
}

interface Change {
  at: number
  code: string
}

export class LanguageTimeline {
  private changes: Change[]
  private banked = 0
  private runningSince: number | null = null

  constructor(initial: string) {
    this.changes = [{ at: 0, code: initial }]
  }

  /** Seconds of audio recorded so far; `now` is a millisecond clock such as Date.now(). */
  elapsed(now: number): number {
    return this.banked + (this.runningSince === null ? 0 : (now - this.runningSince) / 1000)
  }

  /** Recording started or resumed. */
  resume(now: number) {
    if (this.runningSince === null) this.runningSince = now
  }

  pause(now: number) {
    if (this.runningSince === null) return
    this.banked = this.elapsed(now)
    this.runningSince = null
  }

  /** The user picked another language (also fine before recording starts). */
  setLanguage(code: string, now: number) {
    const at = this.elapsed(now)
    const last = this.changes[this.changes.length - 1]
    if (last.code === code) return
    if (last.at === at) last.code = code
    else this.changes.push({ at, code })
    // A change that lands exactly on its predecessor's language adds nothing.
    this.changes = this.changes.filter((change, i, all) => i === 0 || all[i - 1].code !== change.code)
  }

  /** Back to an empty recording. */
  reset(initial: string) {
    this.changes = [{ at: 0, code: initial }]
    this.banked = 0
    this.runningSince = null
  }

  /**
   * One span per stretch of a single language, covering 0..totalSeconds, where
   * `totalSeconds` is the real length of the audio (the last span is stretched
   * or trimmed to fit it).
   */
  spans(totalSeconds: number): LanguageSpan[] {
    const spans: LanguageSpan[] = []
    this.changes.forEach((change, i) => {
      const from = Math.min(change.at, totalSeconds)
      const to = i + 1 < this.changes.length ? Math.min(this.changes[i + 1].at, totalSeconds) : totalSeconds
      if (to > from) spans.push({ code: change.code, from, to })
    })
    return spans
  }
}
