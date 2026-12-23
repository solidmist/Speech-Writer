import type { LanguageSpan } from './languageTimeline.ts'

export interface AudioPart {
  code: string
  audio: Float32Array
}

/** Stretches shorter than this are boundary noise, and Whisper makes things up on them. */
const MIN_PART_SECONDS = 0.3

/** Cuts the audio at the language changes. Neighbouring parts in the same language are joined. */
export function splitByLanguage(samples: Float32Array, sampleRate: number, spans: LanguageSpan[]): AudioPart[] {
  const parts: AudioPart[] = []
  for (const span of spans) {
    const start = Math.max(0, Math.round(span.from * sampleRate))
    const end = Math.min(samples.length, Math.round(span.to * sampleRate))
    if (end - start < MIN_PART_SECONDS * sampleRate) continue
    const slice = samples.slice(start, end)
    const previous = parts[parts.length - 1]
    if (previous && previous.code === span.code) {
      const joined = new Float32Array(previous.audio.length + slice.length)
      joined.set(previous.audio)
      joined.set(slice, previous.audio.length)
      previous.audio = joined
    } else {
      parts.push({ code: span.code, audio: slice })
    }
  }
  return parts
}
